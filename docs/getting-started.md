# Getting started

**What this is.** A guided first hour with `@exponentialcms/next`: a Next.js App Router site whose pages stay cached
until the content they show changes, with draft previews for editors. **When to use it.** You have (or are starting)
a Next.js app that reads an Exponential site through `@exponentialcms/client`.

Quick example, the three files of a cached site:

```ts
// lib/exponential.ts
import { createClient } from '@exponentialcms/client';

export const exponential = createClient({ url: process.env['EXPONENTIAL_URL'] ?? 'https://www.example.com', siteaccess: 'site' });
```

```ts
// lib/article.ts: a cached function, tagged with what it shows
import { cacheTag } from 'next/cache';
import { tagsOf } from '@exponentialcms/next';

export async function article(urlAlias: string) {
  'use cache';
  const result = await client.execute(ArticleQuery, { urlAlias });
  cacheTag(...tagsOf(result));
  return result.data;
}
```

```ts
// app/api/revalidate/route.ts: Exponential calls it when content changes
import { revalidateTag } from 'next/cache';
import { createRevalidateHandler } from '@exponentialcms/next';

export const POST = createRevalidateHandler({ secret: process.env['EXPONENTIAL_WEBHOOK_SECRET'] ?? 'set-me', revalidateTag });
```

## Before you start

| You need | Why |
|---|---|
| Next.js 14 or later with the App Router | the handlers are App Router route handlers (Web `Request` in, `Response` out) |
| Node.js 20 or later | the package's minimum |
| `@exponentialcms/client` | a peer dependency: the client does the requests |
| an Exponential 6 site with the GraphQL API on | see [exponential-background.md](exponential-background.md#switching-the-api-on) |
| (for revalidation) a webhook end point on the site | `exp:graphql:webhooks --add`, which needs an administrator |
| (for previews) editors who can create preview tokens | `createPreviewToken` |

## Step 1: install

```bash
npm install @exponentialcms/next @exponentialcms/client
```

Other package managers and installing from GitHub: [installation.md](installation.md).

## Step 2: one client for the app

```ts
// lib/exponential.ts
import { createClient } from '@exponentialcms/client';

export const exponential = createClient({
  url: process.env['EXPONENTIAL_URL'] ?? 'https://www.example.com',
  siteaccess: process.env['EXPONENTIAL_SITEACCESS'] ?? 'site',
});
```

Keep it in a server-only module. Add an API key only if pages must read more than anonymous visitors may (then
never import this module from a client component).

## Step 3: a page that reads content

```ts
// app/[...slug]/page.tsx (the data part)
import { notFound } from 'next/navigation';
import { gql } from '@exponentialcms/client';

const Page = gql<{ node: { name: string } | null }, { alias: string }>`
  query Page($alias: String) { node(urlAlias: $alias) { name } }
`;

export async function loadPage(slug: string[]) {
  const { node } = await client.request(Page, { alias: slug.join('/') });
  if (!node) notFound();
  return node;
}
```

Without caching, every view asks the CMS. The next steps cache it.

## Step 4: cache by cache tags

Every answer names the cache tags of what it shows (`c312` the object, `l868` its location, `pl556` its parent ...).
`tagsOf(result)` gives them in the form `cacheTag()` takes:

```ts
import { cacheTag } from 'next/cache';
import { gql } from '@exponentialcms/client';
import { tagsOf } from '@exponentialcms/next';

const Page = gql<{ node: { name: string } | null }, { alias: string }>`
  query Page($alias: String) { node(urlAlias: $alias) { name } }
`;

export async function page(alias: string) {
  'use cache';
  const result = await client.execute(Page, { alias });
  cacheTag(...tagsOf(result));
  return result.data.node;
}
```

`"use cache"` and `cacheTag()` need a Next.js version that has them (Next.js 15 behind the `useCache` or `dynamicIO`
flag, stable in later versions). On older versions see [caching.md](caching.md#without-use-cache).

## Step 5: revalidate when content changes

Add the route:

```ts
// app/api/revalidate/route.ts
import { revalidateTag } from 'next/cache';
import { createRevalidateHandler } from '@exponentialcms/next';

export const POST = createRevalidateHandler({ secret: process.env['EXPONENTIAL_WEBHOOK_SECRET'] ?? 'set-me', revalidateTag });
```

Ask the site's administrator to add the webhook. The second command writes it and shows the signing secret once; put
it into `EXPONENTIAL_WEBHOOK_SECRET`:

```bash
./console exp:graphql:webhooks --add=front --url=https://www.example.com/api/revalidate \
    --events=publish,update,move,hide,reveal,trash,delete,clear
./console exp:graphql:webhooks --add=front --url=https://www.example.com/api/revalidate \
    --events=publish,update,move,hide,reveal,trash,delete,clear --apply
./console exp:graphql:webhooks --test=front --apply
```

Now an editor publishes, and only the entries that showed that content are rebuilt.

## Step 6: draft previews

```ts
// app/api/preview/route.ts
import { draftMode } from 'next/headers';
import { createPreviewHandler } from '@exponentialcms/next';

export const GET = createPreviewHandler({ client, draftMode });
```

A page reads the draft while draft mode is on:

```ts
import { cookies, draftMode } from 'next/headers';
import { previewToken } from '@exponentialcms/next';

const token = (await draftMode()).isEnabled ? previewToken(await cookies()) : null;
const node = token
  ? (await client.request<{ preview: { name: string } | null }>('query Draft($token: String!) { preview(token: $token) { name } }', { token })).preview
  : (await client.request(ArticleQuery, { urlAlias: alias })).node;
```

Editors open `https://www.example.com/api/preview?token=<token>&to=/the/page`. Details: [previews.md](previews.md).

## Where next

| You want to | Read |
|---|---|
| understand every option | [configuration.md](configuration.md) |
| the revalidation model in depth | [revalidation.md](revalidation.md), [caching.md](caching.md) |
| previews in depth | [previews.md](previews.md) |
| ISR, SSG, the edge runtime, the Pages Router | [rendering-ssr-ssg-edge.md](rendering-ssr-ssg-edge.md) |
| test your routes | [testing.md](testing.md) |
| copy working code | [examples/](../examples/README.md) |
