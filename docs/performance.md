# Performance

**What this is.** What the routes cost, how revalidation affects rebuilds and the CMS, and how to keep both low.
**When to use it.** Capacity planning, or when pages rebuild too often.

Quick example, measuring what each webhook revalidates:

```ts
import { revalidateTag } from 'next/cache';
import { createRevalidateHandler } from '@exponentialcms/next';

export const POST = createRevalidateHandler({
  secret: process.env['EXPONENTIAL_WEBHOOK_SECRET'] ?? 'set-me',
  revalidateTag,
  onEvent: (event, info) => console.log(JSON.stringify({ kind: event.event, tags: info.tags.length })),
});
```

## Costs

| Operation | Cost |
|---|---|
| a refused webhook (bad signature) | one HMAC over the body; nothing else |
| a revalidation | one HMAC, one `JSON.parse`, then `revalidateTag` per tag (4 to 6 tags per event; `ez-all` for a clear) |
| a duplicate | one HMAC and a set lookup |
| the preview route | one request to the site (`preview(token:)`) |
| `tagsOf`, `nextFetch` | negligible |

The real cost is the **rebuild**: every entry carrying a revalidated tag is rebuilt on its next request, which asks
the CMS again.

## Keep rebuilds low

1. **Exact tags** (`"use cache"` + `tagsOf`) rebuild only entries that show the changed content; `ez-all` rebuilds
   everything on every change.
2. **Small cached functions**: a function that reads one article and one that reads the menu rebuild independently.
   A function with more than 128 tags is tagged `ez-all` (rebuilt on every change).
3. **Filter the webhook** on the site (`--classes`, `--siteaccess`) when the app shows only some content.
4. **`clear` events** revalidate `ez-all`: everything rebuilds. They happen when an administrator clears all caches;
   expect a burst of CMS requests after one.
5. **Persisted queries** for the rebuild requests: answered from the CMS's response cache.

## The CMS side

- A rebuild that happens on a visitor's request runs as your server: anonymous requests share one rate-limit budget
  per IP address (120 per minute by default). Rebuild bursts after a `clear` can hit it; use persisted queries, a key,
  or ask for a higher `RateLimitAnonymous` for your server's address.
- Webhooks are sent by a cronjob on the site: revalidation follows a publish by the cronjob's interval (the `frequent`
  group, or a shorter dedicated interval), not instantly.
