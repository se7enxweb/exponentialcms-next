// createPreviewHandler(): /api/preview?token=...&to=/path switches draft mode on and keeps the token in a cookie.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import { createPreviewHandler, PREVIEW_COOKIE, type PreviewOptions } from '@exponentialcms/next';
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
