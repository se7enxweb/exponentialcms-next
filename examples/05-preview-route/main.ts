// createPreviewHandler() and createPreviewExitHandler(): /api/preview?token=...&to=/path switches draft mode on and
// keeps the token in a cookie; /api/preview/exit switches it off and drops the cookie.
import assert from 'node:assert/strict';
import { createClient, ExponentialNetworkError } from '@exponentialcms/client';
import { createPreviewExitHandler, createPreviewHandler, PREVIEW_COOKIE, type PreviewExitOptions, type PreviewOptions } from '@exponentialcms/next';
import { fakeDraftMode } from '../_mock/next.js';
import { mockSite, show } from '../_mock/site.js';

const site = mockSite({
  operations: {
    ExponentialPreviewCheck: (request) =>
      request.variables?.['token'] === 'exp1.valid'
        ? { data: { preview: { id: 59338 } } }
        : { data: { preview: null }, errors: [{ message: 'The preview token is not valid.', extensions: { code: 'FORBIDDEN' } }] },
  },
});
const client = createClient({ url: 'https://cms.example.com', fetch: site.fetch });
const { draftMode, state } = fakeDraftMode();

const options: PreviewOptions = { client, draftMode };
// app/api/preview/route.ts: export const GET = createPreviewHandler({ client, draftMode });
const GET = createPreviewHandler(options);

const entered = await GET(new Request('https://www.example.com/api/preview?token=exp1.valid&to=/news/item'));
show(entered.status, entered.headers.get('Location'), entered.headers.get('Set-Cookie'));
assert.equal(entered.status, 307);
assert.equal(entered.headers.get('Location'), '/news/item');
assert.equal(entered.headers.get('Set-Cookie'), `${PREVIEW_COOKIE}=exp1.valid; Path=/; HttpOnly; SameSite=Lax; Max-Age=600; Secure`);
assert.equal(entered.headers.get('Cache-Control'), 'no-store');
assert.equal(state.isEnabled, true);

// a refused token: 401, draft mode stays as it was
const { draftMode: dm2, state: s2 } = fakeDraftMode();
const strict = createPreviewHandler({ client, draftMode: dm2 });
assert.equal((await strict(new Request('https://www.example.com/api/preview?token=exp1.forged'))).status, 401);
assert.equal(s2.isEnabled, false);

// no token, or one with characters a token never has
assert.equal((await strict(new Request('https://www.example.com/api/preview'))).status, 400);
assert.equal((await strict(new Request('https://www.example.com/api/preview?token=a%20b'))).status, 400);

// another host as target: redirected to /
const offsite = await GET(new Request('https://www.example.com/api/preview?token=exp1.valid&to=https://evil.example/'));
assert.equal(offsite.headers.get('Location'), '/');

// options: cookie name, lifetime, Secure behind a proxy that ends TLS (the route sees http:)
const proxied = createPreviewHandler({ client, draftMode, cookieName: 'site_preview', maxAgeSeconds: 120, secure: true });
const behindProxy = await proxied(new Request('http://internal:3000/api/preview?token=exp1.valid&to=/'));
assert.equal(behindProxy.headers.get('Set-Cookie'), 'site_preview=exp1.valid; Path=/; HttpOnly; SameSite=Lax; Max-Age=120; Secure');
const plainHttp = await createPreviewHandler({ client, draftMode })(new Request('http://localhost:3000/api/preview?token=exp1.valid'));
assert.doesNotMatch(plainHttp.headers.get('Set-Cookie') ?? '', /Secure/);

// the site cannot be asked (network, 5xx, rate limit, timeout): 503, and the editor may try again
const unreachable = createPreviewHandler({ client: { request: async () => { throw new ExponentialNetworkError(new Error('ECONNREFUSED')); } }, draftMode });
assert.equal((await unreachable(new Request('https://www.example.com/api/preview?token=exp1.valid'))).status, 503);

// GET and HEAD only
const post = await GET(new Request('https://www.example.com/api/preview?token=exp1.valid', { method: 'POST' }));
assert.equal(post.status, 405);
assert.equal(post.headers.get('Allow'), 'GET, HEAD');

// options are checked when the handler is created, so a mistake fails at start-up
assert.throws(() => createPreviewHandler({ client, draftMode, maxAgeSeconds: Number.NaN }), TypeError);
assert.throws(() => createPreviewHandler({ client, draftMode, cookieName: 'a b' }), TypeError);
assert.throws(() => createPreviewHandler({ client, draftMode, path: 'docs' }), TypeError);
const scoped = createPreviewHandler({ client, draftMode, path: '/docs' });
assert.match((await scoped(new Request('https://www.example.com/api/preview?token=exp1.valid'))).headers.get('Set-Cookie') ?? '', /; Path=\/docs;/);

// leaving the preview: app/api/preview/exit/route.ts: export const GET = createPreviewExitHandler({ draftMode });
const exitOptions: PreviewExitOptions = { draftMode };
const EXIT = createPreviewExitHandler(exitOptions);
assert.equal(state.isEnabled, true);
const left = await EXIT(new Request('https://www.example.com/api/preview/exit?to=/news/item'));
show(left.status, left.headers.get('Location'), left.headers.get('Set-Cookie'));
assert.equal(left.status, 307);
assert.equal(left.headers.get('Location'), '/news/item');
assert.equal(left.headers.get('Set-Cookie'), `${PREVIEW_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
assert.equal(state.isEnabled, false);
