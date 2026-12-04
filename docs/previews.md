# Draft previews (deep dive)

**What this is.** How editors see a draft rendered by your Next.js app before it is published: preview tokens, the
preview route, draft mode, reading the draft on a page, leaving the preview, and the security of each step. **When
to use it.** Setting up previews, or debugging one that does not show the draft.

Quick example:

```ts
// app/api/preview/route.ts
import { draftMode } from 'next/headers';
import { createPreviewHandler } from '@exponentialcms/next';

export const GET = createPreviewHandler({ client, draftMode });
```

## The flow

| Step | Who | What |
|---|---|---|
| 1 | editor or admin plugin | `createPreviewToken(id, version, language, ttl)` on the site: a signed token for one version, valid `ttl` seconds (default 3600) |
| 2 | editor | opens `https://www.example.com/api/preview?token=<token>&to=/news/item` |
| 3 | preview route | asks the site `preview(token:)`; if it answers, switches draft mode on, sets the `exp_preview` cookie, redirects (307) to `to` |
| 4 | page | sees draft mode on, reads the token with `previewToken(await cookies())`, queries `preview(token:)` |
| 5 | Next.js | renders the page dynamically (draft mode bypasses the cache) |

Making a token (with `@exponentialcms/write`, or the mutation directly, with a key or an editor's token that may
read the draft):

```ts
const { createPreviewToken } = await client.request<{ createPreviewToken: { token: string; expires: string } }>(
  'mutation Token($id: Int!, $version: Int!) { createPreviewToken(id: $id, version: $version, ttl: 1800) { token expires } }',
  { id: 59338, version: 2 },
);
const link = `https://www.example.com/api/preview?token=${encodeURIComponent(createPreviewToken.token)}&to=/news`;
```

## The route's answers

| Request | Answer | Draft mode |
|---|---|---|
| a token the site accepts | `307`, `Location: <to>`, `Set-Cookie: exp_preview=<token>; Path=/; HttpOnly; SameSite=Lax; Max-Age=600[; Secure]`, `Cache-Control: no-store` | switched on |
| no `token`, or one with characters other than letters, digits, `_ . -` | `400 a preview token is needed` | unchanged |
| a token the site answers with `preview: null` | `401 the preview token is not valid` | unchanged |
| the site answers with an error, or cannot be reached | `401 the preview token is not valid or has expired` | unchanged |

`to` passes through `safeRedirectPath()`: only an absolute path of this site; anything else redirects to `/`.

## Reading the draft on a page

```ts
import { cookies, draftMode } from 'next/headers';
import { notFound } from 'next/navigation';
import { gql } from '@exponentialcms/client';
import { previewToken } from '@exponentialcms/next';

const Draft = gql<{ preview: { name: string } | null }, { token: string }>`
  query Draft($token: String!) { preview(token: $token) { name } }
`;

export async function loadNews() {
  const token = (await draftMode()).isEnabled ? previewToken(await cookies()) : null;
  if (token) {
    const { preview } = await client.request(Draft, { token });
    if (!preview) notFound(); // the token expired since the preview started
    return preview;
  }
  return (await client.request(ArticleQuery, { urlAlias: 'news' })).node;
}
```

- `preview(token:)` reads **that version** in its language, whoever asks: the token is the permission. Do not use
  a key for it.
- The token names one object version. A page that shows other content too (a menu) reads that content normally.
- Draft mode makes Next.js render dynamically and skip the data cache for that request, so a draft never lands in a
  cached entry.

## Leaving the preview

The package has no exit handler for Next.js. A route of your own:

```ts
// app/api/preview/exit/route.ts
import { draftMode } from 'next/headers';
import { PREVIEW_COOKIE, safeRedirectPath } from '@exponentialcms/next';

export async function GET(request: Request): Promise<Response> {
  (await draftMode()).disable();
  return new Response(null, {
    status: 307,
    headers: {
      Location: safeRedirectPath(new URL(request.url).searchParams.get('to')),
      'Set-Cookie': `${PREVIEW_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
      'Cache-Control': 'no-store',
    },
  });
}
```

## Security

| Concern | How it is handled |
|---|---|
| a forged token | the site checks every token (signed with its secret key; a changed token is refused) |
| an expired token | refused by the site (`FORBIDDEN`), both in the route and on the page |
| an open redirect via `to` | `safeRedirectPath` allows only paths of this site |
| scripts reading the token | the cookie is `HttpOnly` |
| cross-site requests sending the cookie | `SameSite=Lax` |
| the token over plain http | `Secure` on https requests; set `secure: true` behind a TLS-terminating proxy |
| drafts in a shared cache | draft mode renders dynamically; the redirect is `no-store` |
| a sibling subdomain planting a cookie | name it `__Host-exp_preview` (`cookieName` and `previewToken(cookies, '__Host-exp_preview')`); browsers then accept it only with `Secure`, `Path=/` and no `Domain` |
| the token in the address | it is in the preview link by design (short-lived); keep `ttl` short, and do not log full request URLs of `/api/preview` |

## Differences from the client's generic preview handler

`@exponentialcms/client` has a framework-neutral `createPreviewHandler` for non-Next.js frameworks. This one adds
draft mode and differs in small ways:

| | `@exponentialcms/next` | `@exponentialcms/client` |
|---|---|---|
| draft mode | switched on | (none) |
| site unreachable | `401` | `503` |
| other HTTP methods | handled like `GET` | `405` |
| cookie `Path` | always `/` | `path` option |
| invalid `cookieName` / `maxAgeSeconds` | not validated | `TypeError` |
| token length | not limited | up to 4096 characters |
| `previewToken()` without a token | `null` | `undefined` (`previewTokenFromRequest`) |
