# Revalidation (deep dive)

**What this is.** Everything about the revalidate route: the webhook on the site, what the route checks and in which
order, which tags each event revalidates, duplicates, failures and retries, several sites, and running it at scale.
**When to use it.** Setting up or debugging on-demand revalidation.

Quick example:

```ts
// app/api/revalidate/route.ts
import { revalidateTag } from 'next/cache';
import { createRevalidateHandler } from '@exponentialcms/next';

export const POST = createRevalidateHandler({ secret: process.env['EXPONENTIAL_WEBHOOK_SECRET'] ?? 'set-me', revalidateTag });
```

## The model

```text
editor publishes ──> Exponential's event journal ──> webhook (signed POST) ──> /api/revalidate ──> revalidateTag(c312) ...
                                                                                              └──> entries tagged c312 rebuild
```

1. A query answer carries `X-Exponential-Cache-Tags` (`ez-all c312 ct16 s1 l868 pl556 p2 p556 p868`);
   `client.execute()` returns them as `cacheTags`.
2. A cached function tags its entry with them: `cacheTag(...tagsOf(result))`.
3. An editor publishes. Exponential writes the event to its journal; the cronjob part `graphqlwebhooks` (or a job
   queue worker, with `Delivery=queue`) POSTs it to the route, signed.
4. The route verifies it and revalidates `c312`, `l868`, `pl556` and `l556`: every entry that showed the object, the
   location, or a list below its parent.
5. A whole cache clear on the site sends `clear`; the route revalidates `ez-all`, which every entry carries.

## Setting up the webhook

On the site (an administrator; a dry run first, then `--apply`, which shows the signing secret once):

```bash
./console exp:graphql:webhooks --add=front --url=https://www.example.com/api/revalidate \
    --events=publish,update,move,hide,reveal,trash,delete,clear --siteaccess=site
./console exp:graphql:webhooks --add=front --url=https://www.example.com/api/revalidate \
    --events=publish,update,move,hide,reveal,trash,delete,clear --siteaccess=site --apply
./console exp:graphql:webhooks --test=front --apply     # sends a ping now
./console exp:graphql:webhooks --log --limit=20         # what was delivered, with status codes
```

| Choice | Recommendation |
|---|---|
| `--events` | name `clear` explicitly: an empty list sends every kernel kind **but** `clear` |
| `--siteaccess`, `--classes` | filter only if the app shows nothing else; a `clear` passes every filter |
| `--delivery=queue` | for busy sites with the job queue; same request, sent by queue workers |
| URL | the final address: redirects are not followed |

Put the secret into `EXPONENTIAL_WEBHOOK_SECRET` of the deployment (server-only).

## What the route does, in order

| Step | On failure |
|---|---|
| 1. method is `POST` | `405 POST only` |
| 2. read the body as text | |
| 3. verify `X-Exponential-Signature` (HMAC-SHA-256 of `<timestamp>.<body>`) and `X-Exponential-Timestamp` (at most `toleranceSeconds` away) | `401` with `missing`, `stale_timestamp` or `bad_signature` |
| 4. parse JSON | `400 not JSON` |
| 5. find `data.contentEvent` with an `event` | `400 no event (Payload=event is needed)` |
| 6. a delivery id (`X-Exponential-Delivery`) seen before | `200 duplicate` |
| 7. compute the tags (below), prefix them | |
| 8. `await revalidateTag(tag)` for each, in order | the error is thrown: Next.js answers 500 |
| 9. `await onEvent(event, { name, tags, delivery })` | the error is thrown |
| 10. remember the delivery id | |
| 11. answer | `204` |

The signature is checked before anything is parsed, so an unsigned request costs one HMAC and nothing else.

## Which tags each event revalidates

| Kind | SDK name | Tags |
|---|---|---|
| `publish`, `update` | `content.published` | `c<objectId>`, `l<node>` for each node and the main node, `pl<parent>` and `l<parent>` for each parent |
| `hide` / `reveal` | `node.hidden` / `node.revealed` | as above |
| `trash`, `delete` | `node.deleted` | as above |
| `move` | `node.moved` | as above, with the old and the new parent |
| `mutation` | `content.mutated` | as above, from the ids the event carries |
| `clear` | `cache.cleared` | `ez-all` |
| a package kind (`shop.order.paid`) | the kind itself | the ids it carries; `ez-all` when it carries none |
| any event that names no ids | | `ez-all` |
| `ping` | `webhook.ping` | none |

Why `l<parent>` as well as `pl<parent>`: the parent's own page usually lists its children, and that page's entry was
tagged `l<parent>` by its own answer.

**What is not caught.** An entry that shows content through a search (`dq`) or a relation the event does not name.
Tag such entries `dq` yourself and revalidate `dq` in `onEvent`, or give them a time-based lifetime too.

```ts
import { revalidateTag } from 'next/cache';
import { createRevalidateHandler } from '@exponentialcms/next';

export const POST = createRevalidateHandler({
  secret: process.env['EXPONENTIAL_WEBHOOK_SECRET'] ?? 'set-me',
  revalidateTag,
  onEvent: (event) => {
    if (event.event !== 'ping') revalidateTag('dq'); // search pages follow every change
  },
});
```

## Duplicates

Delivery is at least once: a delivery whose answer was lost is sent again with the same `X-Exponential-Delivery`. The
route remembers the last `rememberDeliveries` (1000) ids **in memory, per process**. On serverless platforms and with
several instances, a repeat may reach another instance and be processed again. For revalidation that is harmless:
revalidating a tag twice costs one extra rebuild.

## Failures and retries

If `revalidateTag` or `onEvent` throws, the route throws, Next.js answers 500, and Exponential retries after 30 s,
doubling up to an hour, at most 8 attempts. The delivery id is remembered only after success, so the retry is
processed. Keep `onEvent` fast and let it fail only when a retry would help.

## Several sites in one app

One route per site, each with its own secret and prefix, and the same prefix in that site's `tagsOf()` calls:

```ts
// app/api/revalidate/blog/route.ts
import { revalidateTag } from 'next/cache';
import { createRevalidateHandler } from '@exponentialcms/next';

export const POST = createRevalidateHandler({ secret: process.env['BLOG_WEBHOOK_SECRET'] ?? 'set-me', revalidateTag, tagPrefix: 'blog:' });
```

Without prefixes, `c58` of one site would revalidate `c58` of the other.

## Limits of this route

- It reads the whole body as text, with no size limit of its own; your platform's request size limit applies.
  `@exponentialcms/client`'s `createWebhookReceiver` has a `maxBodyBytes` limit if you need one.
- It verifies over the body decoded as UTF-8 text. Exponential sends UTF-8 JSON, so this matches; a proxy that
  re-encodes bodies would break signatures.
- It does not log. Use `onEvent` for an audit trail.

## Checking it works

1. `./console exp:graphql:webhooks --test=front --apply` on the site: the route answers `204` to the ping (the
   delivery log shows it).
2. Publish something, then look at `./console exp:graphql:webhooks --log`: status `204`.
3. In Next.js, log in `onEvent` to see which tags were revalidated.
