# Authentication

**What this is.** Which credentials each part of `@exponentialcms/next` uses: none for revalidation (it is signed),
none for previews (the token is the permission), and whatever your client carries for pages. **When to use it.**
Before deploying, and when a page reads less than you expect.

Quick example, the three secrets of a typical app, all server-only:

```ts
import { apiKey, createClient } from '@exponentialcms/client';

const secret = process.env['EXPONENTIAL_WEBHOOK_SECRET'] ?? 'set-me'; // verifies webhooks
export const exponential = createClient({                              // pages
  url: process.env['EXPONENTIAL_URL'] ?? 'https://www.example.com',
  ...(process.env['EXPONENTIAL_API_KEY'] ? { auth: apiKey(process.env['EXPONENTIAL_API_KEY']) } : {}),
});
// previews: no secret; the preview token in the link is the permission
```

## The revalidate route: signatures, not sign-in

The route trusts a request only when its `X-Exponential-Signature` is the HMAC-SHA-256 of `<timestamp>.<body>` with
the end point's signing secret, and its timestamp is at most 300 seconds away. It needs no API key and calls nothing
on the site.

| | |
|---|---|
| Where the secret comes from | `./console exp:graphql:webhooks --add=... --apply` shows it once; Setup > Secrets on the site keeps it encrypted |
| Where it goes | `EXPONENTIAL_WEBHOOK_SECRET`, a server-only environment variable of the deployment |
| Rotating it | set a new value in Setup > Secrets on the site and in the deployment at the same time; deliveries signed with the old secret in between fail with `401` and are retried by the site |

## The preview route: the token is the permission

`createPreviewHandler` checks the token with `preview(token:)`, which needs no sign-in: pass an anonymous client (or
your normal one). A preview token is signed by the site, names one version, and expires.

## Pages: the client's credentials

Pages read with the credentials of the client you create:

| Client | Pages show |
|---|---|
| anonymous (the default) | what the role *Anonymous* may read: exactly what visitors may see |
| a personal API key (`graphql:read`) | what the key's owner may read; give the owner the read policies of *Anonymous* so the site shows nothing extra |
| a visitor's OAuth token (`client.with({ auth: bearerToken(token) })`) | what that visitor may read; never cache such pages |

Keys and the webhook secret are server-only: never in `NEXT_PUBLIC_*` variables, never imported by a client
component. See [security.md](security.md).
