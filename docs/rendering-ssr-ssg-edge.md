# Rendering: SSR, SSG, ISR, the edge and the Pages Router

**What this is.** How `@exponentialcms/next` fits each way Next.js renders: dynamic server rendering, static
generation, incremental static regeneration (ISR), route handlers on the edge runtime, and the Pages Router. **When
to use it.** Choosing a rendering mode for Exponential content, or moving between them.

Quick example, a static page that rebuilds when its content changes (ISR on demand):

```ts
// app/news/page.tsx (the data part)
import { cacheTag } from 'next/cache';
import { tagsOf } from '@exponentialcms/next';

export async function newsData() {
  'use cache';
  const result = await client.execute(ArticleQuery, { urlAlias: 'news' });
  cacheTag(...tagsOf(result));
  return result.data.node;
}
```

## Modes at a glance

| Mode | How with this package | Fresh after a publish |
|---|---|---|
| dynamic SSR (`dynamic = 'force-dynamic'`, or reading cookies) | no caching needed; the client queries per request | at once |
| static + on-demand revalidation | cached functions tagged with `tagsOf()`, the revalidate route | seconds after the webhook |
| static + time-based (ISR with `revalidate`) | `export const revalidate = 600`, or `revalidate` in `nextFetch` | up to that long |
| fully static export (`output: 'export'`) | no server: no route handlers, no revalidation | at the next build |
| draft preview | draft mode via the preview route | always (dynamic) |

## Dynamic server rendering

Nothing of this package is needed except previews. Use one client from `lib/exponential.ts`, pass the visitor's OAuth
token with `client.with({ auth })` when pages are per visitor, and never cache those.

## Static generation

`generateStaticParams` lists the pages at build time. Walk the tree with cursors (pages of 100):

```ts
import { gql } from '@exponentialcms/client';

interface AllData {
  children: { edges: { node: { urlAlias: string | null } }[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } };
}
const All = gql<AllData, { after: string | null }>`
  query All($after: String) {
    children(parentId: 2, depth: 10, first: 100, after: $after) { edges { node { urlAlias } } pageInfo { hasNextPage endCursor } }
  }
`;

export async function generateStaticParams(): Promise<{ slug: string[] }[]> {
  const params: { slug: string[] }[] = [];
  let after: string | null = null;
  for (;;) {
    const { children }: AllData = await client.request(All, { after });
    for (const edge of children.edges) if (edge.node.urlAlias) params.push({ slug: edge.node.urlAlias.split('/') });
    if (!children.pageInfo.hasNextPage) return params;
    after = children.pageInfo.endCursor;
  }
}
```

Pages published after the build are rendered on first request (unless `dynamicParams = false`) and cached like the
others.

## On-demand ISR

The combination this package is built for: pages static, each data function tagged with `tagsOf()`, the revalidate
route revalidating exactly the changed tags. See [revalidation.md](revalidation.md) and [caching.md](caching.md).

## Route handlers on the edge runtime

`createRevalidateHandler`, `createRevalidator` and `createPreviewHandler` use only `Request`, `Response`, `URL` and
Web Crypto, so they run with `export const runtime = 'edge'` too:

```ts
// app/api/revalidate/route.ts
import { revalidateTag } from 'next/cache';
import { createRevalidateHandler } from '@exponentialcms/next';

export const runtime = 'edge';
export const POST = createRevalidateHandler({ secret: process.env['EXPONENTIAL_WEBHOOK_SECRET'] ?? 'set-me', revalidateTag });
```

Not tested in CI. Edge instances are short-lived, so the duplicate memory (`rememberDeliveries`) lasts only as long as
an instance; that is harmless for revalidation. For caching at the edge outside Next.js, see `@exponentialcms/edge`.

## The Pages Router

The handlers take a Web `Request`. API routes of the Pages Router (`pages/api/*.ts`) on the Node runtime get Node's
`req`/`res` instead, so the handlers do not fit there directly. Options:

1. **Add App Router route handlers** (`app/api/revalidate/route.ts`) next to the Pages Router: both routers live in
   one app, and the routes work for all pages. On-demand revalidation of Pages Router pages is then
   `res.revalidate(path)`, which needs paths, not tags; prefer moving tagged data into the App Router.
2. **Use the client directly** in `getStaticProps` with `revalidate` (time-based ISR), and the client's
   `verifyWebhook` and `tagsForEvent` in a `pages/api` route to map events to paths yourself.

`tagsOf()` and `nextFetch()` work anywhere; they do not depend on the router.

## Server components and client components

All of this package runs on the server. Never import `lib/exponential.ts` (or anything holding a key or the webhook
secret) into a `'use client'` component. A client component that needs content gets it as props from a server
component, or calls the API anonymously with its own client.
