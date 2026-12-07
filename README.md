# @exponentialcms/next

[![CI](https://github.com/se7enxweb/exponentialcms-next/actions/workflows/ci.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-next/actions/workflows/ci.yml) [![Live integration](https://github.com/se7enxweb/exponentialcms-next/actions/workflows/live.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-next/actions/workflows/live.yml) [![License: MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later](https://img.shields.io/badge/license-MIT%20OR%20LGPL--2.1--or--later%20OR%20GPL--2.0--or--later-blue)](LICENSING.md) ![npm: not published yet](https://img.shields.io/badge/npm-not%20published%20yet-lightgrey)

Next.js App Router integration for [Exponential](https://github.com/se7enxweb/exponential): pages that stay cached
until the content they show changes, and draft previews for editors.

> Status: 1.0.0, not published yet. Needs `@exponentialcms/client` (a peer dependency) and Next.js 14 or later.

> New here? The [5-minute Hello World](https://github.com/se7enxweb/create-exponentialcms/blob/main/docs/getting-started.md) runs Exponential 6 in a container and puts a typed query on a page.

## Revalidate on content changes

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

## Draft previews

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
- No dependency on `next`: the Next.js functions are passed in, so it works across Next.js versions and tests without
  Next.js.

## Compatibility

| | Supported | Tested in CI |
|---|---|---|
| Node.js | 20, 22, 24 | yes |
| Next.js App Router | 14 and later | no (a daily live job runs against a real site) |
| `"use cache"` / `cacheTag()` | where your Next.js has them | no |
| edge runtime route handlers | yes (Web APIs only) | no |
| Pages Router API routes | no (they get Node `req`/`res`); see [the Pages Router](docs/rendering-ssr-ssg-edge.md#the-pages-router) | |
| `@exponentialcms/client` | `^1.0.0` (peer) | yes |
| Module formats | ESM and CommonJS, typed | yes |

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

## Development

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
