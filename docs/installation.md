# Installation

**What this is.** How to add `@exponentialcms/next` to a Next.js app with each package manager, what it needs, and
which Next.js versions and runtimes it works with. **When to use it.** Setting up a project.

Quick example:

```bash
npm install @exponentialcms/next @exponentialcms/client
```

## Package managers

| Tool | Command |
|---|---|
| npm | `npm install @exponentialcms/next @exponentialcms/client` |
| pnpm | `pnpm add @exponentialcms/next @exponentialcms/client` |
| Yarn | `yarn add @exponentialcms/next @exponentialcms/client` |
| Bun | `bun add @exponentialcms/next @exponentialcms/client` |
| Deno | `deno add npm:@exponentialcms/next npm:@exponentialcms/client` (Next.js itself on Deno is outside this package's scope) |

`@exponentialcms/client` is a **peer dependency** (`^1.0.0`): your app installs it once, and this package uses that
copy. The package has no other dependency; Next.js is your app's, not a dependency of this package.

### Before the first npm release

Install both from GitHub. Both build themselves on install (`prepare` runs `npm run build`):

```bash
npm install github:se7enxweb/exponentialcms-next github:se7enxweb/exponentialcms-client
pnpm add github:se7enxweb/exponentialcms-next github:se7enxweb/exponentialcms-client
yarn add @exponentialcms/next@github:se7enxweb/exponentialcms-next @exponentialcms/client@github:se7enxweb/exponentialcms-client
bun add github:se7enxweb/exponentialcms-next github:se7enxweb/exponentialcms-client
```

Pin commits for reproducible builds (`github:se7enxweb/exponentialcms-next#<commit>`).

## Compatibility

| | Version | Tested in CI | Notes |
|---|---|---|---|
| Node.js | 20, 22, 24 | yes, every push | the package's tests, docs check and examples |
| Next.js App Router | 14 and later | no (Next.js is not installed in CI); a daily live job runs against a real site | route handlers take a Web `Request`; `draftMode` may be sync (14) or async (15+) |
| `"use cache"` and `cacheTag()` | where your Next.js has them | no | Next.js 15 behind `useCache`/`dynamicIO`, stable later; see [caching.md](caching.md) |
| Next.js Pages Router | | no | its API routes get Node `req`/`res`, which these handlers do not take: see [rendering-ssr-ssg-edge.md](rendering-ssr-ssg-edge.md#the-pages-router) |
| `runtime = 'edge'` route handlers | | no | the handlers use Web APIs and Web Crypto only |
| Vercel, Netlify, self-hosted `next start`, Docker | | no | nothing platform-specific; the revalidate route must be reachable from the CMS |

"No" means: the code uses only what these setups provide, but CI does not run there. Report a problem as a bug.

## Module formats

| Import | Resolves to |
|---|---|
| `import { tagsOf } from '@exponentialcms/next'` | `dist/esm/index.js` with types |
| `require('@exponentialcms/next')` | `dist/cjs/index.js` with types |

`sideEffects: false`: a route that only imports `createRevalidateHandler` carries nothing else. Next.js compiles
both formats; there is nothing to add to `next.config`.

## Environment variables

The package reads none itself. These names are the convention of the docs and examples:

| Name | Holds | Where |
|---|---|---|
| `EXPONENTIAL_URL` | the site address | server |
| `EXPONENTIAL_SITEACCESS` | the siteaccess | server |
| `EXPONENTIAL_WEBHOOK_SECRET` | the webhook end point's signing secret | server only; never `NEXT_PUBLIC_*` |
| `EXPONENTIAL_API_KEY` | a personal API key, if pages need one | server only; never `NEXT_PUBLIC_*` |

## Checking the installation

```bash
node --input-type=module -e "import('@exponentialcms/next').then((m) => console.log(m.tagsOf({ cacheTags: ['c1'] })))"
# [ 'c1' ]
```
