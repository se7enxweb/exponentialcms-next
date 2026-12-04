# Changelog

## 1.0.0 (not released yet)

- Updated: documentation: guides (getting started, installation, configuration, authentication, errors, caching,
  rendering modes, languages, testing, security, performance, troubleshooting, FAQ, upgrading, maintainers, glossary),
  deep dives on revalidation and previews, an API reference generated from TSDoc with an example for every export,
  and 7 runnable examples; CI type-checks every code block of the docs and runs the examples.
- Added: `createRevalidateHandler()` and `createRevalidator()`: the webhook route that revalidates by cache tags.
- Added: `tagsOf()` for `cacheTag()`, `nextFetch()` for the Next.js data cache.
- Added: `createPreviewHandler()`, `previewToken()`, `safeRedirectPath()`: draft previews with preview tokens.
- Updated: `safeRedirectPath()` refuses a path whose dot segments collapse into another host (`/..//evil.com`).
