# Errors and retries

**What this is.** Every answer and error of `@exponentialcms/next`, who retries what, and what to do about each.
**When to use it.** Reading a log line, a delivery log entry on the site, or an error page.

Quick example, logging every outcome of the revalidate route:

```ts
import { revalidateTag } from 'next/cache';
import { createRevalidator } from '@exponentialcms/next';

const revalidate = createRevalidator({ secret: process.env['EXPONENTIAL_WEBHOOK_SECRET'] ?? 'set-me', revalidateTag });

export async function POST(request: Request): Promise<Response> {
  const outcome = await revalidate(request);
  if (outcome.status >= 400) console.warn('revalidate refused', outcome);
  return new Response(outcome.status === 204 ? null : JSON.stringify(outcome), { status: outcome.status });
}
```

## The revalidate route

| Answer | Reason | Cause | What to do |
|---|---|---|---|
| `204` | | revalidated | nothing |
| `200` | `duplicate` | the site retried a delivery already handled | nothing |
| `401` | `missing` | no signature or timestamp header, or an empty secret | check the request reaches the route unchanged (a proxy may strip headers) |
| `401` | `stale_timestamp` | the timestamp is not digits or more than `toleranceSeconds` away | sync the server clock (NTP) |
| `401` | `bad_signature` | another secret, or the body changed on the way | compare `EXPONENTIAL_WEBHOOK_SECRET` with the site's; no proxy may rewrite the body |
| `400` | `not JSON` | the body is not JSON, or not valid UTF-8 | the URL reaches the wrong route |
| `400` | `no event (Payload=event is needed)` | the end point sends a persisted query's answer (`Payload=query`) | set `Payload=event` on the end point |
| `405` | `POST only` | another method | export the handler as `POST` |
| `413` | `the body is larger than <n> bytes` | a body over `maxBodyBytes` (1 MiB) | not a webhook of the site; raise `maxBodyBytes` only if a real event is that large |
| 500 (Next.js) | | `revalidateTag` or `onEvent` threw | fix the cause; the site retries |
| `TypeError` at start-up | | `secret` is empty, or `maxBodyBytes` is not a positive integer | set the variable; fix the option |

**The site retries** every answer that is not 2xx (and timeouts): after 30 s, doubling up to an hour, 8 attempts,
then the delivery is kept as failed (`./console exp:graphql:webhooks` lists them). A `401` is retried too, so a fixed
secret lets waiting deliveries through.

## The preview route

| Answer | Cause | What to do |
|---|---|---|
| `307` | the token is valid | |
| `400 a preview token is needed` | no `token`, or characters other than letters, digits, `_ . -` (a token with `+` or `/` copied unencoded) | URL-encode the token in the link |
| `401 the preview token is not valid` | the site answers `preview: null` | make a new token |
| `401 the preview token is not valid or has expired` | the site refused it (expired, changed, the site's secret key rotated), **or the site could not be reached** | make a new token; if new tokens fail too, check that the app can reach the site |

The preview route does not retry; the client's own retries apply to its check request (network errors, 502/503/504).

## Pages

Errors in pages come from `@exponentialcms/client`: `ExponentialGraphQLError` with server codes, rate limits,
timeouts. See the client's `docs/errors-and-retries.md`. Usual mapping in Next.js:

| Client error | In the page |
|---|---|
| `node` is `null` | `notFound()` |
| `ExponentialRateLimitError`, network, timeout, 5xx | throw: Next.js shows `error.tsx`, and a cached entry keeps serving the old version |
| `VALIDATION` | a deploy problem (the site's classes changed): regenerate types |

## nextFetch, tagsOf, safeRedirectPath, previewToken

These never throw for input: `tagsOf` returns `['ez-all']` for odd input, `safeRedirectPath` returns `/`,
`previewToken` returns `null`, `nextFetch` passes requests through.
