# Testing

**What this is.** How to test the revalidate route, the preview route and tagged cached functions without Next.js
running and without a site: signed webhook requests, stand-ins for `revalidateTag` and `draftMode`, and the mock
site. **When to use it.** Unit tests and CI of your app.

Quick example, a test of your revalidate route:

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signWebhook } from '@exponentialcms/client';
import { createRevalidateHandler } from '@exponentialcms/next';

test('a publish revalidates the object, its node and its parent', async () => {
  const revalidated: string[] = [];
  const POST = createRevalidateHandler({ secret: 'test-secret', revalidateTag: (tag) => void revalidated.push(tag) });
  const body = JSON.stringify({ data: { contentEvent: { id: 'e1', event: 'publish', time: '2026-01-01T00:00:00Z', objectId: 7, nodeIds: [9], parentNodeIds: [2] } } });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const response = await POST(new Request('https://app.test/api/revalidate', {
    method: 'POST',
    body,
    headers: { 'X-Exponential-Timestamp': timestamp, 'X-Exponential-Signature': await signWebhook('test-secret', timestamp, body) },
  }));
  assert.equal(response.status, 204);
  assert.deepEqual(revalidated, ['c7', 'l9', 'pl2', 'l2', 'p2', 'dq']);
});
```

## Why it is easy

Every function of this package takes the Next.js parts as arguments (`revalidateTag`, `draftMode`, `cookies()`) and
works on Web `Request`/`Response`. A test passes stand-ins of the same shape; no Next.js, no server.

## Stand-ins

[`examples/_mock/next.ts`](../examples/_mock/next.ts) has them, ready to copy:

| Helper | Stands for |
|---|---|
| `fakeRevalidateTag()` | `revalidateTag` of `next/cache`, recording the tags |
| `fakeDraftMode()` | `draftMode` of `next/headers`, with `isEnabled` |
| `cookieStore(header)` | `cookies()` of `next/headers` |
| `webhookRequest(secret, event, delivery, { timestamp })` | a signed webhook request as the site sends it |

[`examples/_mock/site.ts`](../examples/_mock/site.ts) is a mock site for the client (answers by operation name,
real headers and cache tags); use it for the preview check and for cached functions.

## What to test

| Route | Cases |
|---|---|
| revalidate | a publish, a move (both parents), a `clear` (`ez-all`), a ping (nothing), a duplicate (200), a wrong secret (401), an old timestamp (401), your prefix, `onEvent` |
| preview | a valid token (307, cookie, draft mode on), a refused token (401, draft mode off), no token (400), `to` to another host (`/`) |
| cached functions | the tags they pass to `cacheTag` (spy on it), that a second call is cached in your stand-in |

## End-to-end

To run the real loop against a test site (never production): add a webhook pointing at your preview deployment, then
publish and watch `./console exp:graphql:webhooks --log` on the site and your `onEvent` logs. This repository's own
daily live job does a similar check against an Exponential 6 site.
