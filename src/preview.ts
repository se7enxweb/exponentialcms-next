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

export const PREVIEW_COOKIE = 'exp_preview';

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
 * A path on this site to go to, percent-encoded: absolute paths only, never another host. Control characters and
 * backslashes are refused (browsers drop the one and read the other as a slash, which turns /\t/evil.com into
 * another host).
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

/** The preview token of a request's cookies (next/headers cookies(), or any get(name)). */
export function previewToken(cookies: { get(name: string): { value: string } | undefined }, cookieName = PREVIEW_COOKIE): string | null {
  const value = cookies.get(cookieName)?.value;
  return value && /^[\w.-]+$/.test(value) ? value : null;
}
