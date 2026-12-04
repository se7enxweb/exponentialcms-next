# 03: The revalidate route

**Shows:** `createRevalidateHandler()`, `RevalidateOptions`.

```bash
npm run build && npm run examples -- 03
```

In an application:

```ts
// app/api/revalidate/route.ts
import { revalidateTag } from 'next/cache';
import { createRevalidateHandler } from '@exponentialcms/next';

export const POST = createRevalidateHandler({ secret: process.env['EXPONENTIAL_WEBHOOK_SECRET'] ?? 'set-me', revalidateTag });
```

| Request | Answer |
|---|---|
| a verified new delivery | `204`, after `revalidateTag` ran for every tag |
| the same `X-Exponential-Delivery` again | `200 duplicate` |
| a wrong secret, a changed body | `401 bad_signature` |
| a timestamp more than 300 s away | `401 stale_timestamp` |
| missing headers | `401 missing` |
| not JSON, or no `data.contentEvent` | `400` |
| not `POST` | `405` |
