# Changelog

## 1.0.3 (2026-12-10)

- Updated: Published from GitHub Actions with npm provenance: the package page on npmjs.com links the commit
  and the workflow run that built this version. The code is the same as in 1.0.2.

## 1.0.2 (2026-12-09)

The first release on npm. The GitHub tag v1.0.0 marks an earlier state of this work and was never published
to npm; everything since the start of the package is listed here.

- Added: `RichText`, `ExpImage` and `safeImageUrl`, the components of `@exponentialcms/react` (its server entry, so
  they render in server components), and `expImageLoader()`, a `next/image` loader that answers every width with the
  narrowest image alias at least that wide. `@exponentialcms/react`, `@exponentialcms/richtext` and `react` are peers
  now.
- Updated: README follows the package standard (install, quick start, API reference, configuration, errors,
  runtime compatibility with what CI really tests, security, related packages, documentation, contributing).
- Updated: The license expression is `MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later`, in that order everywhere.
  LICENSING.md explains the choice, the texts are in the root (LICENSE-*) and in LICENSES/ with REUSE.toml, so
  GitHub and npm both detect the licenses.
- Added: CONTRIBUTING.md, and the release workflow: a tag `v<version>` on main publishes the package to npm with
  provenance after the release gates (metadata, license, docs, npm pack contents, publint, Are the types wrong?).
- Added: `createPreviewExitHandler()` and `PreviewExitOptions`: ends a preview (draft mode off, cookie dropped, a
  redirect to a path of this site only).
- Updated: the preview route answers `503` when the site cannot be asked (`401` only when it refuses the token),
  takes `GET` and `HEAD` only (`405`), validates `maxAgeSeconds`, `cookieName` and the new `path` option (`TypeError`),
  and refuses tokens longer than 4096 characters.
- Updated: the revalidate route reads at most `maxBodyBytes` (1 MiB, `413` beyond) and verifies the signature over
  the raw bytes; it revalidates the tags of the current client's `tagsForEvent()` (`p<parent>` and `dq` too).
- Updated: documentation: guides (getting started, installation, configuration, authentication, errors, caching,
  rendering modes, languages, testing, security, performance, troubleshooting, FAQ, upgrading, maintainers, glossary),
  deep dives on revalidation and previews, an API reference generated from TSDoc with an example for every export,
  and 7 runnable examples; CI type-checks every code block of the docs and runs the examples.
- Added: `createRevalidateHandler()` and `createRevalidator()`: the webhook route that revalidates by cache tags.
- Added: `tagsOf()` for `cacheTag()`, `nextFetch()` for the Next.js data cache.
- Added: `createPreviewHandler()`, `previewToken()`, `safeRedirectPath()`: draft previews with preview tokens.
- Updated: `safeRedirectPath()` refuses a path whose dot segments collapse into another host (`/..//evil.com`).
