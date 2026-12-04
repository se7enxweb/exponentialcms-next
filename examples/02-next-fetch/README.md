# 02: nextFetch

**Shows:** `nextFetch()`, `NextFetchOptions`.

```bash
npm run build && npm run examples -- 02
```

`nextFetch()` wraps a fetch so every request carries `next: { tags, revalidate }`, which the fetch of Next.js reads
for its data cache. The example records what the wrapped fetch receives instead of running Next.js.

| Option | Effect on each request |
|---|---|
| `tags: ['ez-all']` | `next.tags` (at most 128) |
| `revalidate: 3600` | `next.revalidate`: seconds |
| `revalidate: false` | kept until a tag is revalidated |
| neither | the base fetch is returned unchanged |

Keep in mind: queries are `POST` requests, which the Next.js data cache keeps only inside cached functions. The tags
here are known before the request, so they are coarse. For exact tags use `tagsOf()` with `cacheTag()` (example 01).
