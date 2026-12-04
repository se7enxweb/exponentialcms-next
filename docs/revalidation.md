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
4. The route verifies it and revalidates `c312`, `l868`, `pl556`, `l556`, `p556` and `dq`: every entry that showed the object, the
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
| 2. read the body as bytes, at most `maxBodyBytes` (1 MiB) | `413 the body is larger than <n> bytes` |
| 3. verify `X-Exponential-Signature` (HMAC-SHA-256 of `<timestamp>.<body>`, over the raw bytes) and `X-Exponential-Timestamp` (at most `toleranceSeconds` away) | `401` with `missing`, `stale_timestamp` or `bad_signature` |
| 4. decode as UTF-8 (strict) and parse JSON | `400 not JSON` |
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
| `publish`, `update` | `content.published` | `c<objectId>`, `l<node>` for each node and the main node, `pl<parent>`, `l<parent>` and `p<parent>` for each parent, `p<node>` for every node of its paths when the event carries them, the server's own `purgeTags` when it sends them, and `dq` |
| `hide` / `reveal` | `node.hidden` / `node.revealed` | as above |
| `trash`, `delete` | `node.deleted` | as above |
| `move` | `node.moved` | as above, with the old and the new parent |
| `mutation` | `content.mutated` | as above, from the ids the event carries |
| `clear` | `cache.cleared` | `ez-all` |
| a package kind (`shop.order.paid`) | the kind itself | the ids it carries (no `dq`); `ez-all` when it carries none |
| a kernel kind without ids | | `dq` only |
| `ping` | `webhook.ping` | none |

Why `l<parent>` and `p<parent>` as well as `pl<parent>`: the parent's own page usually lists its children (its
entry was tagged `l<parent>` by its own answer), and lists deeper than the children name the ancestor they list below
(`p<node>`). Every kind that changes content also revalidates `dq`, so entries that show search answers are
refreshed too. The rule is the client's `tagsForEvent()`; this route uses whichever client the application installs.

**What is not caught.** An entry that shows content through a relation the event does not name: give it a time-based
lifetime too.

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

- It does not log. Use `onEvent` for an audit trail.
- Duplicate deliveries are remembered per process (`rememberDeliveries`); several instances may each handle a
  retried delivery once, which is harmless for revalidation.

## Body size and the signature

The route reads at most `maxBodyBytes` (1 MiB by default): a larger declared `Content-Length` is refused before
anything is read, and a body without one (chunked, or with a `Content-Length` that lies) is cancelled as soon as it
passes the limit. Both answer `413`. The signature is then verified over the bytes exactly as they arrived, never over
decoded text, so a byte-order mark or an invalid byte cannot make a forged body pass or a genuine one fail. Bytes that
are not valid UTF-8 answer `400 not JSON`. A proxy that re-encodes bodies still breaks signatures: let it pass the
route's body through unchanged.

## Checking it works

1. `./console exp:graphql:webhooks --test=front --apply` on the site: the route answers `204` to the ping (the
   delivery log shows it).
2. Publish something, then look at `./console exp:graphql:webhooks --log`: status `204`.
3. In Next.js, log in `onEvent` to see which tags were revalidated.
