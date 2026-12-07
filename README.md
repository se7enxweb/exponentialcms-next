# @exponentialcms/next

[![CI](https://github.com/se7enxweb/exponentialcms-next/actions/workflows/ci.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-next/actions/workflows/ci.yml) [![Live integration](https://github.com/se7enxweb/exponentialcms-next/actions/workflows/live.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-next/actions/workflows/live.yml) [![License: MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later](https://img.shields.io/badge/license-MIT%20OR%20LGPL--2.1--or--later%20OR%20GPL--2.0--or--later-blue)](LICENSING.md)

Next.js App Router integration for [Exponential](https://github.com/se7enxweb/exponential), for Next.js developers
who build a site on its GraphQL API: pages that stay cached until the content they show changes (cache tags and the
webhook route that revalidates them), draft previews for editors, and the rich text and image components.

## Install

```bash
npm i @exponentialcms/next @exponentialcms/client @exponentialcms/react @exponentialcms/richtext
```

> Not on npm yet: until the first release, install from GitHub instead:
> `npm i github:se7enxweb/exponentialcms-next github:se7enxweb/exponentialcms-client github:se7enxweb/exponentialcms-react github:se7enxweb/exponentialcms-richtext`.

Peer dependencies: `@exponentialcms/client` ^1.0.0, `@exponentialcms/react` ^1.0.0 and `@exponentialcms/richtext`
^1.0.0 (the components), `react` 18 or later; Next.js 14 or later (it is not a dependency: you pass its functions
in). Exponential 6.0 or later with the GraphQL API and its webhooks switched on. More:
[docs/installation.md](docs/installation.md).

New here? The [5-minute Hello World](https://github.com/se7enxweb/create-exponentialcms/blob/main/docs/getting-started.md)
runs Exponential 6 in a container and puts a typed query on a page.

## Quick start

### Revalidate on content changes

Every answer of Exponential's GraphQL API names the cache tags of what it shows. Tag your cached functions with them,
and let Exponential's webhooks revalidate exactly those tags.

```ts
// lib/exponential.ts
import { createClient } from '@exponentialcms/client';
export const client = createClient({ url: process.env.EXPONENTIAL_URL!, siteaccess: 'site' });

// a cached function (Next.js "use cache")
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
// app/api/revalidate/route.ts
import { revalidateTag } from 'next/cache';
import { createRevalidateHandler } from '@exponentialcms/next';

export const POST = createRevalidateHandler({ secret: process.env.EXPONENTIAL_WEBHOOK_SECRET!, revalidateTag });
```

On the site, add the webhook (it shows the signing secret once):

```bash
./console exp:graphql:webhooks --add=front --url=https://www.example.com/api/revalidate \
    --events=publish,update,move,hide,reveal,trash,delete,clear --apply
```

The route checks the signature and the timestamp, drops a delivery it has seen (delivery is at least once), and
revalidates `c<object>`, `l<node>`, `pl<parent>` of the event, or `ez-all` for `clear` (the site's caches were
cleared as a whole). `onEvent` gets each event with its SDK name (`content.published`, `node.moved` ...).
Several Exponential sites in one app: give each a `tagPrefix`, in `tagsOf()` and in the route.

Without "use cache", `nextFetch({ tags: ['ez-all'], revalidate: 3600 })` as the client's `fetch` caches answers with
tags known in advance: coarse, but every change revalidates them.

### Draft previews

```ts
// app/api/preview/route.ts
import { draftMode } from 'next/headers';
import { createPreviewHandler } from '@exponentialcms/next';
import { client } from '@/lib/exponential';

export const GET = createPreviewHandler({ client, draftMode });
```

An editor opens `/api/preview?token=<token>&to=/news/item`. The token comes from `createPreviewToken`
(`@exponentialcms/write`, or the mutation of the same name). The route checks it with the site, switches draft mode
on, keeps the token in the `exp_preview` cookie (HttpOnly, ten minutes) and redirects to the path; only paths of
this site are followed. A page reads the draft:

```ts
import { cookies, draftMode } from 'next/headers';
import { previewToken } from '@exponentialcms/next';

const token = (await draftMode()).isEnabled ? previewToken(await cookies()) : null;
const data = token
  ? await client.request('query ($token: String!) { preview(token: $token) { name } }', { token })
  : await article(alias);
```

### Rich text and images

`RichText` and `ExpImage` are the components of [@exponentialcms/react](https://github.com/se7enxweb/exponentialcms-react)
(the same functions, from its server entry), so a page that is a server component renders them as they are:

```tsx
// app/[[...path]]/page.tsx: a server component
import { ExpImage, RichText, type ImageValue } from '@exponentialcms/next';

export default function Article({ body, image }: { body: string | null; image: ImageValue | null }) {
  return (
    <article>
      <ExpImage image={image} alias="large" srcSetAliases={['small', 'large']} sizes="100vw" />
      <RichText xml={body} headingOffset={1} resolveLink={(l) => (l.nodeId ? `/node/${l.nodeId}` : undefined)} />
    </article>
  );
}
```

`ExpImage` writes a plain `<img>` with a `srcset` of the aliases Exponential already scaled, so the Next.js image
optimizer is not needed. To use `next/image` anyway, give it `expImageLoader(image, aliases)` as its `loader` (in a
component marked `'use client'`: a function cannot be passed from a server component to `next/image`).

## Features

- **On-demand revalidation by cache tags**: `createRevalidateHandler()` is the App Router route Exponential's
  webhooks call. It verifies the signature (HMAC-SHA-256) and timestamp, drops repeated deliveries, and revalidates
  exactly the tags of the event (`c<object>`, `l<node>`, `pl<parent>`; `ez-all` for a whole cache clear).
- **Exact tags for cached functions**: `tagsOf(result)` turns an answer's cache tags into `cacheTag()` arguments,
  capped at Next.js's 128 per entry.
- **Coarse data-cache tagging**: `nextFetch()` puts `next: { tags, revalidate }` on every request of a client.
- **Draft previews**: `createPreviewHandler()` checks a preview token with the site, switches draft mode on, keeps the
  token in an HttpOnly cookie and redirects only to paths of this site; `previewToken()` reads it on a page.
- **Several sites in one app** with tag prefixes; `onEvent` for logging and extra caches.
- **Rich text and images**: `RichText`, `ExpImage` and `safeImageUrl` of `@exponentialcms/react` (its server entry,
  so they render in server components), and `expImageLoader()`, a `loader` that lets `next/image` use the image
  aliases of the site.
- No dependency on `next`: the Next.js functions are passed in, so it works across Next.js versions and tests without
  Next.js.

## API reference

Every export with its signature and an example: [docs/api-reference.md](docs/api-reference.md) (generated from the
TSDoc of the source by `npm run docs:api`).

| Export | What it is |
|---|---|
| `createRevalidateHandler`, `createRevalidator`, `RevalidateOptions`, `RevalidateOutcome` | the webhook route and its core |
| `tagsOf`, `MAX_TAGS`, `TagOptions` | cache tags of an answer for `cacheTag()` |
| `nextFetch`, `NextFetchOptions` | a fetch with `next: { tags, revalidate }` |
| `createPreviewHandler`, `createPreviewExitHandler`, `previewToken`, `safeRedirectPath`, `PREVIEW_COOKIE` | draft previews |
| `RichText`, `ExpImage`, `safeImageUrl` (and their prop types) | the components of `@exponentialcms/react` |
| `expImageLoader`, `ImageLoaderPropsLike` | a `next/image` loader for image aliases |

## Configuration

The main options; every option with its full description: [docs/configuration.md](docs/configuration.md). The
props of `RichText` and `ExpImage` are those of
[@exponentialcms/react](https://github.com/se7enxweb/exponentialcms-react/blob/main/docs/configuration.md).

| Function | Option | Type | Default |
|---|---|---|---|
| `createRevalidateHandler` | `secret` | `string` | (required) |
| `createRevalidateHandler` | `revalidateTag` | `(tag: string) => void \| Promise<void>` | (required) |
| `createRevalidateHandler` | `tagPrefix` | `string` | `''` |
| `createRevalidateHandler` | `onEvent` | `(event, info) => void \| Promise<void>` | none |
| `createRevalidateHandler` | `toleranceSeconds` | `number` | `300` |
| `createRevalidateHandler` | `rememberDeliveries` | `number` | `1000` |
| `createRevalidateHandler` | `maxBodyBytes` | `number` | `1048576` |
| `createPreviewHandler` | `client`, `draftMode` | client, `draftMode` of `next/headers` | (required) |
| `createPreviewHandler` | `maxAgeSeconds` | `number` | `600` |
| `createPreviewHandler`, `createPreviewExitHandler`, `previewToken` | `cookieName` | `string` | `exp_preview` |
| `createPreviewHandler` | `secure` | `boolean` | `true` on `https:` |
| `tagsOf` | `prefix`, `max` | `string`, `number` | `''`, `128` |
| `nextFetch` | `tags`, `revalidate`, `fetch` | `string[]`, `number \| false`, `FetchLike` | none, none, `globalThis.fetch` |
| `expImageLoader` | `aliases` | `readonly string[]` | every variation of the image |

## Errors

The package defines no error classes of its own. Its routes answer with HTTP statuses; invalid options throw
`TypeError` when a handler is created. More: [docs/errors-and-retries.md](docs/errors-and-retries.md).

| Error / answer | When |
|---|---|
| `TypeError` (at start-up) | an empty `secret`, `maxBodyBytes` not a positive integer, a bad `cookieName`, `path` or `maxAgeSeconds` |
| `401` from the revalidate route | missing headers, a stale timestamp, a bad signature |
| `400` / `405` / `413` from the revalidate route | not JSON or no event; another method than POST; a body over `maxBodyBytes` |
| `400` / `401` from the preview route | no well-formed token; the site refused the token or could not be reached |
| errors of `revalidateTag` / `onEvent` | not caught: Next.js answers 500 and the site sends the delivery again |
| client errors (`ExponentialError` subclasses) | thrown by your queries in pages, as the client throws them |
| `XmlParseError` (of `@exponentialcms/richtext`) | `RichText` got XML that does not parse (during render) |

## Runtime compatibility

| Runtime | Supported | Tested in CI |
|---|---|---|
| Node.js 20, 22, 24 | yes | yes |
| Next.js App Router 14 and later | yes | not tested in CI: the Next.js functions are passed in, the tests use stand-ins; a daily live job runs the built package against a real site |
| `"use cache"` / `cacheTag()` | where your Next.js has them | not tested in CI |
| Edge runtime route handlers | yes (Web APIs only) | not tested in CI |
| Pages Router API routes | no (they get Node `req`/`res`); see [the Pages Router](docs/rendering-ssr-ssg-edge.md#the-pages-router) | |
| React 19 (`RichText`, `ExpImage`) | yes (18 and later) | yes: the tests render them with `react-dom/server`; React 18 not tested in CI |
| Module formats | ESM and CommonJS, typed | yes |

## Security

- **Secrets stay on the server**: the webhook secret (`EXPONENTIAL_WEBHOOK_SECRET`) and any API key of the client
  belong in route handlers and server components only, never in a client component or a `NEXT_PUBLIC_` variable.
- The revalidate route verifies an HMAC-SHA-256 signature over the raw body and the timestamp, and limits the body
  size; the preview route checks the token with the site, keeps it in an `HttpOnly` cookie and redirects only to
  paths of this site (`safeRedirectPath`). Pages that read drafts are private (draft mode).
- `RichText` builds React elements (no HTML string, unsafe link addresses become text); `ExpImage` and
  `expImageLoader` use only `http(s):` addresses and site paths. More: [docs/security.md](docs/security.md).

## Related packages

- [@exponentialcms/client](https://github.com/se7enxweb/exponentialcms-client): the GraphQL client, cache tags, webhooks.
- [@exponentialcms/react](https://github.com/se7enxweb/exponentialcms-react): the provider, `useQuery` and the components re-exported here.
- [@exponentialcms/richtext](https://github.com/se7enxweb/exponentialcms-richtext): the rich text parser.
- [@exponentialcms/write](https://github.com/se7enxweb/exponentialcms-write): `createPreviewToken` and other mutations.
- [@exponentialcms/react-router](https://github.com/se7enxweb/exponentialcms-react-router): the same for React Router 7 and Remix.

## Documentation

Start at **[docs/README.md](docs/README.md)**: reading paths for beginners, Next.js developers, operations and
maintainers.

| | |
|---|---|
| [Getting started](docs/getting-started.md) | install to cached pages, revalidation and previews |
| [Installation](docs/installation.md), [Configuration](docs/configuration.md), [API reference](docs/api-reference.md) | setup and every option |
| [Revalidation](docs/revalidation.md), [Previews](docs/previews.md), [Caching](docs/caching.md) | deep dives |
| [SSR, SSG, ISR, edge, Pages Router](docs/rendering-ssr-ssg-edge.md) | rendering modes |
| [Authentication](docs/authentication.md), [Errors](docs/errors-and-retries.md), [Security](docs/security.md), [Performance](docs/performance.md) | operations |
| [Languages](docs/i18n.md), [Testing](docs/testing.md), [Troubleshooting](docs/troubleshooting.md), [FAQ](docs/faq.md) | more |
| [Exponential background](docs/exponential-background.md), [Glossary](docs/glossary.md), [Upgrading](docs/upgrading.md), [Maintainers](docs/maintainers.md) | reference |
| [Examples](examples/README.md) | 7 runnable programs |


Exponential itself: [doc.exponential.earth](https://doc.exponential.earth/) and
[github.com/se7enxweb/exponential](https://github.com/se7enxweb/exponential).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The checks CI runs:

```bash
npm ci
npm run lint && npm run typecheck && npm test && npm run build && npm run docs:check && npm run examples
```

## License

Available under the MIT License, the GNU Lesser General Public License v2.1 or later, or the GNU General Public
License v2.0 or later, at your choice: `MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later`.

Copyright (c) 2026 7x (se7enx.com); Copyright (C) Exponential Foundation and 7x. See [LICENSING.md](LICENSING.md)
and the license texts [LICENSE-MIT](LICENSE-MIT), [LICENSE-LGPL-2.1-or-later](LICENSE-LGPL-2.1-or-later) and
[LICENSE-GPL-2.0-or-later](LICENSE-GPL-2.0-or-later).
