# Configuration reference

**What this is.** Every option of every function of `@exponentialcms/next`, with type, default and an example.
**When to use it.** Whenever you set an option and want to know exactly what it does.

Quick example, the revalidate route with every option:

```ts
import { revalidateTag } from 'next/cache';
import { createRevalidateHandler } from '@exponentialcms/next';

export const POST = createRevalidateHandler({
  secret: process.env['EXPONENTIAL_WEBHOOK_SECRET'] ?? 'set-me', // required
  revalidateTag,                                                  // required
  tagPrefix: '',                                                  // several sites in one app
  toleranceSeconds: 300,                                          // replay window
  rememberDeliveries: 1000,                                       // duplicate memory
  maxBodyBytes: 1_048_576,                                        // largest body read (413 beyond)
  onEvent: (event, info) => console.log(info.name, event.objectId, info.tags),
});
```

## `createRevalidateHandler(options)` and `createRevalidator(options)` (`RevalidateOptions`)

| Option | Type | Default | Description |
|---|---|---|---|
| `secret` | `string` | (required) | The webhook end point's signing secret (`exp:graphql:webhooks --add` shows it once). An empty secret throws `TypeError` when the handler is created. |
| `revalidateTag` | `(tag: string) => void \| Promise<void>` | (required) | Called once per tag of an event, one after the other, awaited. `revalidateTag` of `next/cache`, or any function that drops a tag of your cache. |
| `tagPrefix` | `string` | `''` | Put in front of every tag. Must equal the `prefix` your cached functions pass to `tagsOf()`. |
| `onEvent` | `(event, info) => void \| Promise<void>` | none | Called for every verified new delivery after the tags were revalidated, with `info.name` (the SDK name: `content.published` ...), `info.tags` (prefixed) and `info.delivery` (the delivery id or null). |
| `toleranceSeconds` | `number` | `300` | How far `X-Exponential-Timestamp` may be from now. |
| `rememberDeliveries` | `number` | `1000` | Delivery ids remembered (in this process) to answer a repeat with `200 duplicate`. `0`: every delivery is processed. Negative values count as `0`. |
| `maxBodyBytes` | `number` | `1048576` | The largest body read. A larger declared `Content-Length` is refused before reading, a larger streamed body as soon as it passes the limit: `413`. A positive integer, else `TypeError` when the handler is created. The signature is verified over these bytes exactly as received. |

```ts
import { revalidateTag } from 'next/cache';
import { createRevalidateHandler } from '@exponentialcms/next';

// two Exponential sites in one Next.js app: two routes, two prefixes, two secrets
export const POST = createRevalidateHandler({ secret: process.env['BLOG_WEBHOOK_SECRET'] ?? 'set-me', revalidateTag, tagPrefix: 'blog:' });
```

## `createPreviewHandler(options)` (`PreviewOptions`)

| Option | Type | Default | Description |
|---|---|---|---|
| `client` | `Pick<ExponentialClient, 'request'>` | (required) | Checks the token with `preview(token:)`. A preview needs no sign-in; an anonymous client is enough. |
| `draftMode` | `() => { enable(): void } \| Promise<{ enable(): void }>` | (required) | `draftMode` of `next/headers` (sync in Next.js 14, async in 15+). Called only after the token was accepted. |
| `maxAgeSeconds` | `number` | `600` | `Max-Age` of the cookie, rounded down, at least 1. The token's own expiry (set by `createPreviewToken`'s `ttl`) still applies. A value that is not a finite number throws `TypeError` when the handler is created. |
| `cookieName` | `string` | `exp_preview` | The cookie that keeps the token. Use the same name in `previewToken()` and `createPreviewExitHandler()`. Letters, digits, `_` and `-` only, else `TypeError`. |
| `secure` | `boolean` | `true` when the request is `https:` | The `Secure` flag. Set `true` behind a proxy that ends TLS (the route then sees `http:`). |
| `path` | `string` | `/` | The cookie's `Path`: an absolute path of letters, digits, `_ . / -`, else `TypeError`. Use `/` with a `__Host-` cookie name. |

The cookie always has `HttpOnly` and `SameSite=Lax`. The handler answers `GET` and `HEAD` only (`405` otherwise),
`401` when the site refuses the token, `503` when the site cannot be asked; see [previews.md](previews.md).

```ts
import { draftMode } from 'next/headers';
import { createPreviewHandler } from '@exponentialcms/next';

export const GET = createPreviewHandler({ client, draftMode, maxAgeSeconds: 1800, cookieName: '__Host-exp_preview', secure: true });
```

## `createPreviewExitHandler(options?)` (`PreviewExitOptions`)

| Option | Type | Default | Description |
|---|---|---|---|
| `draftMode` | `() => { disable(): void } \| Promise<{ disable(): void }>` | none | `draftMode` of `next/headers`: switched off when the preview ends. Without it only the cookie is dropped. |
| `cookieName` | `string` | `exp_preview` | as given to `createPreviewHandler`; validated the same way |
| `path` | `string` | `/` | as given to `createPreviewHandler`; validated the same way |

```ts
// app/api/preview/exit/route.ts
import { draftMode } from 'next/headers';
import { createPreviewExitHandler } from '@exponentialcms/next';

export const GET = createPreviewExitHandler({ draftMode, cookieName: '__Host-exp_preview' });
```

## `previewToken(cookies, cookieName?)`

| Parameter | Type | Default | Description |
|---|---|---|---|
| `cookies` | `{ get(name): { value: string } \| undefined }` | (required) | `await cookies()` of `next/headers`, or anything with `get(name)` |
| `cookieName` | `string` | `exp_preview` | as given to `createPreviewHandler` |

Returns the token, or `null` when there is none, it is longer than 4096 characters, or it has characters a token
never has.

## `tagsOf(result, options?)` (`TagOptions`)

| Option | Type | Default | Description |
|---|---|---|---|
| `prefix` | `string` | `''` | Put in front of every tag. The same as `tagPrefix` of the revalidate route. |
| `max` | `number` | `128` (`MAX_TAGS`) | More tags than this give the single tag `ez-all` (prefixed). Values below 1 count as 1. |

## `nextFetch(options?)` (`NextFetchOptions`)

| Option | Type | Default | Description |
|---|---|---|---|
| `tags` | `string[]` | none | `next.tags` of every request; at most the first 128 are used. |
| `revalidate` | `number \| false` | none | `next.revalidate`: seconds, or `false` (until a tag is revalidated). |
| `fetch` | `FetchLike` | `globalThis.fetch` | The fetch to wrap (in Next.js, the global fetch is the one Next.js extends). |

`next` options a request already carries win over these. With neither `tags` nor `revalidate`, the base fetch is
returned unchanged.

```ts
import { createClient } from '@exponentialcms/client';
import { nextFetch } from '@exponentialcms/next';

export const hourly = createClient({ url: 'https://www.example.com', fetch: nextFetch({ tags: ['ez-all'], revalidate: 3600 }) });
```

## `safeRedirectPath(to)`

| Parameter | Type | Description |
|---|---|---|
| `to` | `string \| null` | The requested target. Returns it normalized when it is an absolute path of this site, else `/`. |

## Constants

| Constant | Value | |
|---|---|---|
| `MAX_TAGS` | `128` | tags per cache entry that Next.js accepts |
| `PREVIEW_COOKIE` | `'exp_preview'` | the default preview cookie name |

## The site's side

The route can only revalidate what the site tells it. The webhook settings (events, classes, siteaccesses, delivery
by queue) are set on the server: see [revalidation.md](revalidation.md#setting-up-the-webhook) and
[exponential-background.md](exponential-background.md#webhooks).
