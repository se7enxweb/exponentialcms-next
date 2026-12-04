# Examples

**What this is.** Runnable programs that cover every export of `@exponentialcms/next`. They run with Node against the
mock site in [`_mock/site.ts`](_mock/site.ts) and small stand-ins for `next/cache` and `next/headers` in
[`_mock/next.ts`](_mock/next.ts), assert what they print, and run in CI. **When to use it.** Copy the one closest to
your need; each README shows the App Router code it stands for.

```bash
npm ci && npm run build && npm run examples
```

| # | Example | Shows |
|---|---|---|
| 01 | [tags-of](01-tags-of/) | `tagsOf`, `TagOptions`, `MAX_TAGS` |
| 02 | [next-fetch](02-next-fetch/) | `nextFetch`, `NextFetchOptions` |
| 03 | [revalidate-route](03-revalidate-route/) | `createRevalidateHandler`, `RevalidateOptions`, every answer of the route |
| 04 | [revalidator-outcomes](04-revalidator-outcomes/) | `createRevalidator`, `RevalidateOutcome`, `tagPrefix`, `onEvent`, `rememberDeliveries`, every event kind, failures |
| 05 | [preview-route](05-preview-route/) | `createPreviewHandler`, `PreviewOptions`, `PREVIEW_COOKIE` |
| 06 | [preview-token-and-redirects](06-preview-token-and-redirects/) | `previewToken`, `safeRedirectPath` |
| 07 | [cached-function-loop](07-cached-function-loop/) | the loop: tag entries, revalidate by webhook |

Why no Next.js here: Next.js is your application's dependency, not this package's. Every function of this package
takes plain Web `Request`s and the Next.js functions as arguments (`revalidateTag`, `draftMode`, `cookies()`), so the
examples pass stand-ins with the same shape. The live integration job of this repository runs against a real site.
