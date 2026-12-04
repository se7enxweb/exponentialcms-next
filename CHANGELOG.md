# Changelog

## 0.1.0 (not released yet)

- Added: `createRevalidateHandler()` and `createRevalidator()`: the webhook route that revalidates by cache tags.
- Added: `tagsOf()` for `cacheTag()`, `nextFetch()` for the Next.js data cache.
- Added: `createPreviewHandler()`, `previewToken()`, `safeRedirectPath()`: draft previews with preview tokens.
- Updated: `safeRedirectPath()` refuses a path whose dot segments collapse into another host (`/..//evil.com`).
