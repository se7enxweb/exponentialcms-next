# 01: Tags of an answer

**Shows:** `tagsOf()`, `TagOptions`, `MAX_TAGS`.

```bash
npm run build && npm run examples -- 01
```

In an application the result goes straight into `cacheTag()` inside a `"use cache"` function (Next.js 15):

```ts
import { cacheTag } from 'next/cache';
import { tagsOf } from '@exponentialcms/next';

export async function article(urlAlias: string) {
  'use cache';
  const result = await client.execute(ArticleQuery, { urlAlias });
  cacheTag(...tagsOf(result));
  return result.data;
}
```

| Input | `tagsOf()` gives |
|---|---|
| tags `c1 l2` | `['c1', 'l2']` |
| tags `c1 l2`, `prefix: 'blog:'` | `['blog:c1', 'blog:l2']` |
| no tags | `['ez-all']` |
| more than `max` (128) tags | `['ez-all']` (with the prefix) |
