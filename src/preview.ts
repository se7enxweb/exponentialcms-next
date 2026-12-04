/**
 * Draft previews: an editor opens /api/preview?token=<preview token>&to=/path, the route checks the token with the
 * site, switches Next.js draft mode on, keeps the token in a cookie and redirects to the page, which reads the draft
 * with preview(token:). The token comes from the mutation createPreviewToken (@exponentialcms/write).
 *
 *   // app/api/preview/route.ts
 *   import { draftMode } from 'next/headers';
 *   export const GET = createPreviewHandler({ client, draftMode });
 */

import { ExponentialGraphQLError, type ExponentialClient } from '@exponentialcms/client';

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

/** A well-formed preview token: letters, digits, `_`, `.` and `-`, at most 4096 characters. */
const TOKEN = /^[\w.-]{1,4096}$/;

function cookieSettings(cookieName: string | undefined, path: string | undefined): { cookie: string; path: string } {
  const cookie = cookieName ?? PREVIEW_COOKIE;
  if (!/^[\w-]+$/.test(cookie)) {
    throw new TypeError('the cookie name may hold letters, digits, _ and - only');
  }
  const cookiePath = path ?? '/';
  if (!/^\/[\w./-]*$/.test(cookiePath)) {
    throw new TypeError('the cookie path is an absolute path of letters, digits, _ . / and -');
  }
  return { cookie, path: cookiePath };
}

function noStore(text: string, status: number, headers: Record<string, string> = {}): Response {
  return new Response(text, { status, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8', ...headers } });
}

/**
 * Options of {@link createPreviewHandler}.
 *
 * @example
 * ```ts
 * import { draftMode } from 'next/headers';
 * import type { PreviewOptions } from '@exponentialcms/next';
 *
 * const options: PreviewOptions = { client, draftMode, maxAgeSeconds: 600, cookieName: 'exp_preview', secure: true, path: '/' };
 * ```
 */
export interface PreviewOptions {
  /** Checks the token: a client of the site (a preview needs no sign-in). */
  client: Pick<ExponentialClient, 'request'>;
  /** next/headers draftMode. */
  draftMode: () => { enable(): void } | Promise<{ enable(): void }>;
  /**
   * Seconds the cookie lives (default 600; at least 1, rounded down; the token's own expiry still applies). A value
   * that is not a finite number throws a TypeError when the handler is created.
   */
  maxAgeSeconds?: number;
  /** The cookie name (default exp_preview): letters, digits, _ and - only, else a TypeError. */
  cookieName?: string;
  /** The Secure flag of the cookie (default: when the request is https; set true behind a proxy that ends TLS). */
  secure?: boolean;
  /** The cookie's Path (default /): an absolute path of letters, digits, _ . / and -, else a TypeError. */
  path?: string;
}

/**
 * Options of {@link createPreviewExitHandler}.
 *
 * @example
 * ```ts
 * import { draftMode } from 'next/headers';
 * import type { PreviewExitOptions } from '@exponentialcms/next';
 *
 * const options: PreviewExitOptions = { draftMode, cookieName: 'exp_preview', path: '/' };
 * ```
 */
export interface PreviewExitOptions {
  /** next/headers draftMode: switched off when the preview ends. */
  draftMode?: () => { disable(): void } | Promise<{ disable(): void }>;
  /** The cookie name, as given to createPreviewHandler (default exp_preview). */
  cookieName?: string;
  /** The cookie's Path, as given to createPreviewHandler (default /). */
  path?: string;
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
 * redirects (307) to `to` (only a path of this site). `400` without a well-formed token (letters, digits, `_ . -`,
 * at most 4096 characters), `401` when the site refuses it, `503` when the site cannot be asked (network, 5xx, rate
 * limit, timeout), `405` for a method other than GET or HEAD. Every answer carries `Cache-Control: no-store`.
 *
 * @param options - See {@link PreviewOptions}.
 * @throws TypeError for an invalid cookie name, cookie path or max age.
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
  const { cookie, path } = cookieSettings(options.cookieName, options.path);
  const seconds = options.maxAgeSeconds ?? 600;
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) {
    throw new TypeError('maxAgeSeconds is a finite number of seconds');
  }
  const maxAge = Math.max(1, Math.floor(seconds));
  return async (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return noStore('GET only', 405, { Allow: 'GET, HEAD' });
    }
    const url = new URL(request.url);
    const token = url.searchParams.get('token');
    if (!token || !TOKEN.test(token)) {
      return noStore('a preview token is needed', 400);
    }
    try {
      const data = await options.client.request<{ preview: { id: number } | null }>(
        'query ExponentialPreviewCheck($token: String!) { preview(token: $token) { id } }',
        { token },
      );
      if (!data.preview) {
        return noStore('the preview token is not valid', 401);
      }
    } catch (error) {
      // the site refused the token (a GraphQL error), or could not be asked (network, 5xx, rate limit, timeout)
      return error instanceof ExponentialGraphQLError
        ? noStore('the preview token is not valid or has expired', 401)
        : noStore('the site could not check the preview token, try again', 503);
    }
    const secure = (options.secure ?? url.protocol === 'https:') ? '; Secure' : '';
    // the answer first: a header that cannot be sent must not leave draft mode on
    const response = new Response(null, {
      status: 307,
      headers: {
        Location: safeRedirectPath(url.searchParams.get('to')),
        'Set-Cookie': `${cookie}=${token}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`,
        'Cache-Control': 'no-store',
      },
    });
    (await options.draftMode()).enable();
    return response;
  };
}

/**
 * The GET route handler that ends a draft preview (`/api/preview/exit?to=/path`): drops the preview cookie
 * (`Max-Age=0`), switches Next.js draft mode off when `draftMode` is given, and redirects (307) to `to` (only a path
 * of this site). `405` for a method other than GET or HEAD. Every answer carries `Cache-Control: no-store`.
 *
 * @param options - See {@link PreviewExitOptions}.
 * @throws TypeError for an invalid cookie name or cookie path.
 *
 * @example
 * ```ts
 * // app/api/preview/exit/route.ts
 * import { draftMode } from 'next/headers';
 * import { createPreviewExitHandler } from '@exponentialcms/next';
 *
 * export const GET = createPreviewExitHandler({ draftMode });
 * ```
 */
export function createPreviewExitHandler(options: PreviewExitOptions = {}): (request: Request) => Promise<Response> {
  const { cookie, path } = cookieSettings(options.cookieName, options.path);
  return async (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return noStore('GET only', 405, { Allow: 'GET, HEAD' });
    }
    const response = new Response(null, {
      status: 307,
      headers: {
        Location: safeRedirectPath(new URL(request.url).searchParams.get('to')),
        'Set-Cookie': `${cookie}=; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=0`,
        'Cache-Control': 'no-store',
      },
    });
    if (options.draftMode) {
      (await options.draftMode()).disable();
    }
    return response;
  };
}

/**
 * The preview token of a request's cookies (`cookies()` of `next/headers`, or anything with `get(name)`), or
 * `null`. Only a well-formed token (letters, digits, `_`, `.`, `-`, at most 4096 characters) is returned; the site
 * still checks it.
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
  return value && TOKEN.test(value) ? value : null;
}
