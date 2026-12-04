# 05: The preview route

**Shows:** `createPreviewHandler()`, `PreviewOptions`, `createPreviewExitHandler()`, `PreviewExitOptions`,
`PREVIEW_COOKIE`.

```bash
npm run build && npm run examples -- 05
```

In an application:

```ts
// app/api/preview/route.ts
import { draftMode } from 'next/headers';
import { createPreviewHandler } from '@exponentialcms/next';

export const GET = createPreviewHandler({ client, draftMode });
```

```ts
// app/api/preview/exit/route.ts
import { draftMode } from 'next/headers';
import { createPreviewExitHandler } from '@exponentialcms/next';

export const GET = createPreviewExitHandler({ draftMode });
```

| Request | Answer |
|---|---|
| a token the site accepts | `307` to `to` (a path of this site, else `/`), `Set-Cookie: exp_preview=...`, draft mode on |
| no token, not letters/digits/`_ . -`, or longer than 4096 characters | `400` |
| a token the site refuses | `401`; draft mode is not switched on |
| the site cannot be asked (network, 5xx, rate limit, timeout) | `503`; draft mode is not switched on |
| a method other than `GET` or `HEAD` | `405` |
| the exit route | `307` to `to`, the cookie dropped (`Max-Age=0`), draft mode off |

An invalid `cookieName`, `path` or `maxAgeSeconds` throws a `TypeError` when the handler is created.

The site check is `preview(token:)` with the client you pass; a preview needs no sign-in. The example uses a fake
`draftMode`; in Next.js it is the one of `next/headers`.
