# 06: Reading the preview token, safe redirects

**Shows:** `previewToken()` and `safeRedirectPath()`.

```bash
npm run build && npm run examples -- 06
```

A page in the App Router:

```ts
import { cookies, draftMode } from 'next/headers';
import { previewToken } from '@exponentialcms/next';

const token = (await draftMode()).isEnabled ? previewToken(await cookies()) : null;
```

| `safeRedirectPath(input)` | Result |
|---|---|
| `/news/item?page=2#top` | unchanged |
| `/a b` | `/a%20b` (percent-encoded) |
| `https://evil.example/`, `//evil.example`, `/\evil.example`, `/..//evil.example` | `/` |
| a control character, a relative path, `null` | `/` |
