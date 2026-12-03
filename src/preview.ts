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
}

/** A path on this site to go to: absolute paths only, never another host. */
export function safeRedirectPath(to: string | null): string {
  if (!to || !to.startsWith('/') || to.startsWith('//') || to.startsWith('/\\') || /[\r\n]/.test(to)) {
    return '/';
  }
  return to;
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
    (await options.draftMode()).enable();
    const secure = url.protocol === 'https:' ? '; Secure' : '';
    return new Response(null, {
      status: 307,
      headers: {
        Location: safeRedirectPath(url.searchParams.get('to')),
        'Set-Cookie': `${cookie}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`,
        'Cache-Control': 'no-store',
      },
    });
  };
}

/** The preview token of a request's cookies (next/headers cookies(), or any get(name)). */
export function previewToken(cookies: { get(name: string): { value: string } | undefined }, cookieName = PREVIEW_COOKIE): string | null {
  const value = cookies.get(cookieName)?.value;
  return value && /^[\w.-]+$/.test(value) ? value : null;
}
