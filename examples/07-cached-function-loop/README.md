# 07: The whole loop

**Shows:** `tagsOf()` and `createRevalidateHandler()` together: cached entries tagged by their answers, revalidated
exactly when an event names one of their tags.

```bash
npm run build && npm run examples -- 07
```

The example uses a small stand-in for the Next.js cache (a map of entries with tags). In Next.js the same steps are
`"use cache"` + `cacheTag(...tagsOf(result))` and `revalidateTag` from `next/cache`. Pages that do not show the
changed content stay cached.
