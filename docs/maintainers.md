# Maintainer guide

**What this is.** How `@exponentialcms/next` is built, tested, documented and released. **When to use it.** Before a
pull request or a release.

Quick example, the full local check that CI runs:

```bash
npm ci
npm run lint && npm run typecheck && npm test && npm run build && npm run docs:check && npm run examples && npm pack --dry-run
```

## Architecture

```text
src/
  index.ts       the public API
  revalidate.ts  createRevalidateHandler, createRevalidator: verify, de-duplicate, tags, revalidateTag
  preview.ts     createPreviewHandler, createPreviewExitHandler, previewToken, safeRedirectPath, PREVIEW_COOKIE
  tags.ts        tagsOf, nextFetch, MAX_TAGS
test/            node:test unit tests with fake Next.js functions
examples/        runnable examples; _mock/site.ts (mock site), _mock/next.ts (Next.js stand-ins)
scripts/         build, tests, docs and examples tooling; doc-shims.d.ts declares next/cache, next/headers, next/navigation for the doc check
docs/            these pages; api-reference.md is generated
```

Design rules:

- **Next.js is passed in, never imported.** `revalidateTag`, `draftMode`, `cookies` are arguments. The package has no
  dependency on `next`, works with several Next.js versions, and tests without it.
- **Web standards only**: `Request`, `Response`, `URL`, Web Crypto (through the client's `verifyWebhook`).
- **Built on the client**: signatures, tags of events and event names come from `@exponentialcms/client` (peer).

## Build and checks

| Script | Does |
|---|---|
| `npm run build` | ESM and CommonJS builds into `dist/` |
| `npm run typecheck`, `npm run lint`, `npm test` | as usual |
| `npm run docs:api` | regenerates `docs/api-reference.md` from TSDoc |
| `npm run docs:check` | fails on a stale API reference, an export without `@example`, an example whose fence a stray `@` cut, or a code block of the docs that does not compile against the built package |
| `npm run examples` | runs every example against the mock |

Doc blocks may import `next/cache`, `next/headers` and `next/navigation`: `scripts/doc-shims.d.ts` declares them
(Next.js is not installed). Keep those declarations in line with the Next.js API reference when Next.js changes.
Ambient names for short blocks are in `scripts/doc-globals.d.ts`.

Run builds niced on shared hosts: `nice -n 15 npm run build`.

## CI

`.github/workflows/ci.yml` runs lint, typecheck, tests, build, docs:check, examples and `npm pack --dry-run` on Node
20, 22 and 24 for every push to `main` and every pull request. `live.yml` runs a daily integration job against an
Exponential 6 site.

## Adding things

- **An option**: add it to the options interface with TSDoc stating the default; keep the default behavior; test it;
  add a row to [configuration.md](configuration.md) and a case to an example.
- **A new event kind of the site**: nothing to do here; `tagsForEvent` and `sdkEventName` of the client decide. Update
  the table in [revalidation.md](revalidation.md) when the client changes.
- **A datatype or field**: nothing to do here; this package does not read content. See
  `@exponentialcms/datatypes` and `@exponentialcms/codegen`.
- **A Next.js API change** (`draftMode`, `cacheTag`): accept both shapes when possible (as `draftMode` already does),
  update `scripts/doc-shims.d.ts`, the docs and the compatibility table.

## Regenerating from the schema

Nothing is generated from the GraphQL schema here. When the site's webhook payload changes, the client's
`WebhookPayload`/`ContentEvent` types change first; update the peer range and the docs.

## Release checklist

A published version is permanent: never changed, re-published, or re-tagged.

1. Choose the version by [upgrading.md](upgrading.md); check existing tags (`git tag -l 'v*' --sort=version:refname`)
   and `npm view @exponentialcms/next versions`.
2. `version` in `package.json` and the `CHANGELOG.md` heading in one commit; the peer range of the client if needed.
3. Clean checkout, full check, CI green.
4. `npm pack` and inspect: `dist/`, `src/`, `docs/`, README, LICENSE, CHANGELOG.
5. A maintainer tags `v<version>`, publishes, creates the GitHub release.
