/**
 * Draft previews: an editor opens /api/preview?token=<preview token>&to=/path, the route checks the token with the
 * site, switches Next.js draft mode on, keeps the token in a cookie and redirects to the page, which reads the draft
 * with preview(token:). The token comes from the mutation createPreviewToken (@exponentialcms/write).
 *
 *   // app/api/preview/route.ts
 *   import { draftMode } from 'next/headers';
 *   export const GET = createPreviewHandler({ client, draftMode });
 */

import type { ExponentialClient } from '@exponentialcms/client';

/**
 * The default name of the cookie that keeps the preview token: `exp_preview`.
 *
 * @example
 * ```ts
 * import { cookies } from 'next/headers';
 * import { PREVIEW_COOKIE } from '@exponentialcms/next';
 *
 * const raw = (await cookies()).get(PREVIEW_COOKIE)?.value;
 * ```
 */
export const PREVIEW_COOKIE = 'exp_preview';

/**
 * Options of {@link createPreviewHandler}.
 *
 * @example
 * ```ts
 * import { draftMode } from 'next/headers';
 * import type { PreviewOptions } from '@exponentialcms/next';
 *
 * const options: PreviewOptions = { client, draftMode, maxAgeSeconds: 600, cookieName: 'exp_preview', secure: true };
 * ```
 */
export interface PreviewOptions {
  /** Checks the token: a client of the site (a preview needs no sign-in). */
  client: Pick<ExponentialClient, 'request'>;
  /** next/headers draftMode. */
  draftMode: () => { enable(): void } | Promise<{ enable(): void }>;
  /** Seconds the cookie lives (default 600; the token's own expiry still applies). */
  maxAgeSeconds?: number;
  /** The cookie name (default exp_preview). */
  cookieName?: string;
  /** The Secure flag of the cookie (default: when the request is https; set true behind a proxy that ends TLS). */
  secure?: boolean;
}

/**
 * A path on this site to redirect to: absolute paths only, never another host. Control characters and backslashes
 * are refused, dot segments are resolved first (`/..//evil.com` is `//evil.com`, refused), and the result is the
 * normalized, percent-encoded path with its query and fragment. Anything refused gives `/`.
 *
 * @param to - The requested target (`?to=` of the preview route), or null.
 *
 * @example
 * ```ts
 * import { safeRedirectPath } from '@exponentialcms/next';
 *
 * safeRedirectPath('/news/item?x=1');         // '/news/item?x=1'
 * safeRedirectPath('https://evil.example');   // '/'
 * safeRedirectPath('//evil.example');         // '/'
 * safeRedirectPath(null);                     // '/'
 * ```
 */
export function safeRedirectPath(to: string | null): string {
  // eslint-disable-next-line no-control-regex -- control characters are what is refused here
  if (!to || !to.startsWith('/') || /[\u0000-\u001f\u007f\\]/.test(to)) {
    return '/';
  }
  const base = 'https://same.invalid';
  let url: URL;
  try {
    url = new URL(to, base);
  } catch {
    return '/';
  }
  if (url.origin !== base) {
    return '/';
  }
  // dot segments collapse (/..//evil.com is //evil.com): a result that starts like another host is refused too
  const out = url.pathname + url.search + url.hash;
  return out.startsWith('//') || out.startsWith('/\\') ? '/' : out;
}

/**
 * The GET route handler of a draft preview (`/api/preview?token=<token>&to=/path`): checks the token with the site
 * (`preview(token:)`), switches Next.js draft mode on, keeps the token in an `HttpOnly`, `SameSite=Lax` cookie and
 * redirects (307) to `to` (only a path of this site). `400` without a well-formed token, `401` when the site refuses
 * it or cannot be asked. The redirect carries `Cache-Control: no-store`.
 *
 * @param options - See {@link PreviewOptions}.
 *
 * @example
 * ```ts
 * // app/api/preview/route.ts
 * import { draftMode } from 'next/headers';
 * import { createPreviewHandler } from '@exponentialcms/next';
 *
 * export const GET = createPreviewHandler({ client, draftMode });
 * ```
 */
export function createPreviewHandler(options: PreviewOptions): (request: Request) => Promise<Response> {
  const cookie = options.cookieName ?? PREVIEW_COOKIE;
  const maxAge = Math.max(1, options.maxAgeSeconds ?? 600);
  return async (request) => {
    const url = new URL(request.url);
    const token = url.searchParams.get('token');
    if (!token || !/^[\w.-]+$/.test(token)) {
      return new Response('a preview token is needed', { status: 400 });
    }
    try {
      const data = await options.client.request<{ preview: { id: number } | null }>(
        'query ExponentialPreviewCheck($token: String!) { preview(token: $token) { id } }',
        { token },
      );
      if (!data.preview) {
        return new Response('the preview token is not valid', { status: 401 });
      }
    } catch {
      return new Response('the preview token is not valid or has expired', { status: 401 });
    }
    const secure = (options.secure ?? url.protocol === 'https:') ? '; Secure' : '';
    // the answer first: a header that cannot be sent must not leave draft mode on
    const response = new Response(null, {
      status: 307,
      headers: {
        Location: safeRedirectPath(url.searchParams.get('to')),
        'Set-Cookie': `${cookie}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`,
        'Cache-Control': 'no-store',
      },
    });
    (await options.draftMode()).enable();
    return response;
  };
}

/**
 * The preview token of a request's cookies (`cookies()` of `next/headers`, or anything with `get(name)`), or
 * `null`. Only a well-formed token (letters, digits, `_`, `.`, `-`) is returned; the site still checks it.
 *
 * @param cookies - The request's cookies.
 * @param cookieName - Default `exp_preview`.
 *
 * @example
 * ```ts
 * import { cookies, draftMode } from 'next/headers';
 * import { previewToken } from '@exponentialcms/next';
 *
 * const token = (await draftMode()).isEnabled ? previewToken(await cookies()) : null;
 * const page = token
 *   ? await client.request('query Draft($token: String!) { preview(token: $token) { name } }', { token })
 *   : await client.request(ArticleQuery, { urlAlias: alias });
 * ```
 */
export function previewToken(cookies: { get(name: string): { value: string } | undefined }, cookieName = PREVIEW_COOKIE): string | null {
  const value = cookies.get(cookieName)?.value;
  return value && /^[\w.-]+$/.test(value) ? value : null;
}
