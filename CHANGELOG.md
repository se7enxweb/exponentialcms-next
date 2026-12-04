# Changelog

## 1.0.0 (not released yet)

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
