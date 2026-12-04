# Security

**What this is.** What `@exponentialcms/next` protects, what it relies on, and what you must do. **When to use it.**
Before going to production and in code review of the routes.

Quick example, the routes as they should be in production:

```ts
// app/api/revalidate/route.ts
import { revalidateTag } from 'next/cache';
import { createRevalidateHandler } from '@exponentialcms/next';

const secret = process.env['EXPONENTIAL_WEBHOOK_SECRET'];
if (!secret) throw new Error('EXPONENTIAL_WEBHOOK_SECRET is not set'); // fail the deploy, not the first webhook
export const POST = createRevalidateHandler({ secret, revalidateTag });
```

## What the package does

| Risk | Protection |
|---|---|
| anybody triggering revalidations | every request must carry a valid HMAC-SHA-256 signature of the end point's secret |
| replaying a recorded webhook | timestamps more than 300 s away are refused; repeated delivery ids are answered without work |
| timing attacks on the signature | constant-time comparison (`verifyWebhook` of the client) |
| open redirects through the preview route | `to` passes `safeRedirectPath`: same-site absolute paths only (dot segments, backslashes, control characters refused) |
| forged preview tokens | the site checks every token; the route accepts only tokens the site answers for |
| token theft by scripts | the preview cookie is `HttpOnly`, `SameSite=Lax`, `Secure` on https |
| drafts cached for everyone | draft mode renders dynamically; the redirect is `no-store` |
| odd cookie values | `previewToken` returns only tokens of letters, digits, `_ . -` |

## What you must do

- **Secrets server-only.** `EXPONENTIAL_WEBHOOK_SECRET` and API keys never in `NEXT_PUBLIC_*`, never imported by
  client components.
- **Refuse to start without the secret** (above): an empty secret throws `TypeError` when the handler is created; a
  placeholder like `'set-me'` would accept requests signed with it.
- **Behind a TLS-terminating proxy**, pass `secure: true` to `createPreviewHandler`.
- **Shared parent domains**: name the cookie `__Host-exp_preview`.
- **Request size**: the revalidate route reads the whole body; rely on your platform's body limit (Next.js and most
  hosts limit route bodies) or use the client's `createWebhookReceiver` with `maxBodyBytes`.
- **Do not log full preview URLs**: they contain the token. It is short-lived, but a log outlives it.
- **Rich text**: rendering `html` of a RichText field is rendering editors' HTML; use `@exponentialcms/richtext` or
  `@exponentialcms/react` for safe rendering.
- **Keys for pages**: give a key's owner only the read policies visitors have, so a static page never shows more than
  visitors may see.

## Reporting a vulnerability

Privately to the maintainers (see the repository's security policy, or info@se7enx.com), not in a public issue.
