# How revalidation works (summary)

**What this is.** The five-step summary of on-demand revalidation with `@exponentialcms/next`. **When to use it.** A
quick refresher; the full story is [revalidation.md](revalidation.md).

Quick example, the two halves:

```ts
import { cacheTag, revalidateTag } from 'next/cache';
import { createRevalidateHandler, tagsOf } from '@exponentialcms/next';

export async function article(urlAlias: string) {
  'use cache';
  const result = await client.execute(ArticleQuery, { urlAlias });
  cacheTag(...tagsOf(result)); // 1-2: tag the entry with what it shows
  return result.data;
}

export const POST = createRevalidateHandler({ secret: process.env['EXPONENTIAL_WEBHOOK_SECRET'] ?? 'set-me', revalidateTag }); // 3-5
```

1. A query answer carries `X-Exponential-Cache-Tags` (`ez-all c312 ct16 s1 l868 pl556 p2 p556 p868`);
   `client.execute()` returns them as `cacheTags`.
2. A cached function tags its entry with them (`cacheTag(...tagsOf(result))`).
3. An editor publishes. Exponential writes the event to its journal; the cronjob part `graphqlwebhooks` (or an
   expqueue worker, with `Delivery=queue`) POSTs it to the route, signed.
4. The route verifies it and revalidates `c312`, `l868`, `pl556`, `l556`, `p556` and `dq`: every entry that showed the object, the
   location, or a list below its parent.
5. A whole cache clear on the site sends `clear`; the route revalidates `ez-all`, which every entry carries.
