# Caching

**What this is.** The ways to cache Exponential content in Next.js with this package: `"use cache"` with exact tags,
`unstable_cache`, the fetch data cache with `nextFetch`, time-based lifetimes, and what to tag for what. **When to use
it.** Deciding how pages are cached and kept fresh.

Quick example, exact tags in a cached function:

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

## The options

| Way | Tags | Precision | Next.js |
|---|---|---|---|
| `"use cache"` + `cacheTag(...tagsOf(result))` | the answer's own tags | exact: only entries that show the changed content rebuild | where `"use cache"` is available |
| `unstable_cache(fn, keys, { tags })` | known before the call | coarse (`ez-all`) or what you can derive | 14+ |
| `nextFetch({ tags, revalidate })` as the client's fetch | known before the request | coarse | 14+; `POST` queries are kept only inside cached functions |
| time only (`revalidate: 600`) | none | stale up to that long | all |

Exact tags need the answer, which only exists after the request: that is why `cacheTag()` inside the cached function
is the precise way.

## Exact tags with "use cache"

- One cached function per query, keyed by its arguments (Next.js does that for `"use cache"`).
- Tag with **every** query the function runs: call `cacheTag(...tagsOf(r))` for each result.
- `tagsOf()` caps at 128 tags: more become `ez-all`, which every change revalidates. A page that shows more than 128
  pieces of content is rebuilt on every change; split it into smaller cached functions if that is too often.

## Without "use cache"

`unstable_cache` takes tags up front. Use `ez-all` (every change rebuilds it, still far fewer requests than none):

```ts
import { unstable_cache } from 'next/cache';

export const menu = unstable_cache(
  async () => (await client.request<{ children: { nodes: { name: string; url: string | null }[] } }>('{ children(parentId: 2) { nodes { name url } } }')).children.nodes,
  ['exponential-menu'],
  { tags: ['ez-all'], revalidate: 3600 },
);
```

When you know a node id in advance, `l<id>` is exact for that node (and `pl<id>` for lists below it), so a function
that reads the children of node 2 can be tagged `['pl2', 'l2']` instead of `ez-all`.

## nextFetch

```ts
import { createClient } from '@exponentialcms/client';
import { nextFetch } from '@exponentialcms/next';

export const hourly = createClient({
  url: process.env['EXPONENTIAL_URL'] ?? 'https://www.example.com',
  fetch: nextFetch({ tags: ['ez-all'], revalidate: 3600 }),
});
```

Every request of this client carries `next: { tags: ['ez-all'], revalidate: 3600 }`. Next.js's data cache keeps
`POST` requests only when they run inside a cached function; elsewhere use `client.persisted()` (a `GET`), which the
data cache keeps.

## Persisted queries

`client.persisted('articles')` sends a `GET`, which the Next.js data cache can keep and which Exponential answers
from its own response cache in about a millisecond. Combine with `nextFetch` tags or `"use cache"` like any request.

## Prefixes

Several Exponential sites in one app: `tagsOf(result, { prefix: 'blog:' })` and `tagPrefix: 'blog:'` in that site's
revalidate route. The prefixes must match exactly.

## What to tag with what

| Content | Tag with |
|---|---|
| one page by URL alias | `tagsOf(result)` |
| a list of children of a known node | `tagsOf(result)`, or `['pl<id>', 'l<id>']` up front |
| a search | `tagsOf(result)` contains `dq`: revalidate `dq` in `onEvent` (see [revalidation.md](revalidation.md#which-tags-each-event-revalidates)) |
| the whole navigation | `ez-all`, with a time-based `revalidate` |
| anything per visitor (signed in, drafts) | do not cache; draft mode already bypasses the cache |

## Always also a lifetime

A webhook can be missed (the site was down for hours beyond its retries, the secret was rotated). Give long-lived
entries a time-based lifetime as a safety net (`cacheLife('days')` or `revalidate: 86400`).
