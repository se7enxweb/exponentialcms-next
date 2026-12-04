# 05: The preview route

**Shows:** `createPreviewHandler()`, `PreviewOptions`, `PREVIEW_COOKIE`.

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

| Request | Answer |
|---|---|
| a token the site accepts | `307` to `to` (a path of this site, else `/`), `Set-Cookie: exp_preview=...`, draft mode on |
| no token, or not letters/digits/`_ . -` | `400` |
| a token the site refuses, or the site cannot be asked | `401`; draft mode is not switched on |

The site check is `preview(token:)` with the client you pass; a preview needs no sign-in. The example uses a fake
`draftMode`; in Next.js it is the one of `next/headers`.
