# Documentation of @exponentialcms/next

**What this is.** The map of every page about `@exponentialcms/next`: on-demand revalidation by Exponential's cache
tags and draft previews for the Next.js App Router. **When to use it.** Start here.

Quick example:

```ts
import { revalidateTag } from 'next/cache';
import { createRevalidateHandler } from '@exponentialcms/next';

export const POST = createRevalidateHandler({ secret: process.env['EXPONENTIAL_WEBHOOK_SECRET'] ?? 'set-me', revalidateTag });
```

## Start here

| You are | Read, in this order |
|---|---|
| **new to Exponential or this package** | [getting-started.md](getting-started.md), [how-revalidation-works.md](how-revalidation-works.md), [exponential-background.md](exponential-background.md), [examples](../examples/README.md), [glossary.md](glossary.md) |
| **a Next.js developer** | [caching.md](caching.md), [revalidation.md](revalidation.md), [previews.md](previews.md), [rendering-ssr-ssg-edge.md](rendering-ssr-ssg-edge.md), [testing.md](testing.md), [configuration.md](configuration.md) |
| **operations** (deploying, the CMS side) | [revalidation.md](revalidation.md#setting-up-the-webhook), [security.md](security.md), [performance.md](performance.md), [troubleshooting.md](troubleshooting.md), [errors-and-retries.md](errors-and-retries.md) |
| **a maintainer** | [maintainers.md](maintainers.md), [api-reference.md](api-reference.md), [upgrading.md](upgrading.md) |

## All pages

| Page | What it covers |
|---|---|
| [getting-started.md](getting-started.md) | from install to cached pages, revalidation and previews |
| [installation.md](installation.md) | package managers, GitHub installs, compatibility, environment variables |
| [configuration.md](configuration.md) | every option of every function |
| [api-reference.md](api-reference.md) | every export, generated from the source |
| [how-revalidation-works.md](how-revalidation-works.md) | the five-step summary |
| [revalidation.md](revalidation.md) | deep dive: the webhook, the route step by step, tags per event, duplicates, failures |
| [previews.md](previews.md) | deep dive: tokens, the route, reading drafts, leaving, security |
| [caching.md](caching.md) | `"use cache"`, `unstable_cache`, `nextFetch`, what to tag |
| [rendering-ssr-ssg-edge.md](rendering-ssr-ssg-edge.md) | SSR, SSG, ISR, the edge runtime, the Pages Router |
| [authentication.md](authentication.md) | signatures, preview tokens, credentials of pages |
| [errors-and-retries.md](errors-and-retries.md) | every answer of both routes and who retries |
| [i18n.md](i18n.md) | locales, siteaccesses, caching and previews per language |
| [testing.md](testing.md) | testing routes without Next.js or a site |
| [security.md](security.md) | what is protected and what you must do |
| [performance.md](performance.md) | costs and keeping rebuilds low |
| [troubleshooting.md](troubleshooting.md), [faq.md](faq.md) | help |
| [exponential-background.md](exponential-background.md) | the server: end point, keys, siteaccesses, content model, cache tags, events, webhooks |
| [glossary.md](glossary.md), [upgrading.md](upgrading.md), [maintainers.md](maintainers.md) | terms, policy, development |

Every TypeScript block of these pages is compiled in CI against the built package; `next/*` imports compile against
declarations in `scripts/doc-shims.d.ts`.
