import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ExponentialGraphQLError, ExponentialNetworkError, signWebhook } from '@exponentialcms/client';
import { createPreviewExitHandler, createPreviewHandler, createRevalidateHandler, createRevalidator, nextFetch, previewToken, safeRedirectPath, tagsOf } from '../src/index.js';

const secret = 'whsec';

async function webhookRequest(event: Record<string, unknown>, options: { delivery?: string; secret?: string; timestamp?: number } = {}): Promise<Request> {
  const body = JSON.stringify({ data: { contentEvent: { id: 'e1', time: '2026-12-03T10:00:00Z', ...event } }, extensions: { schema: 'exp-graphql-webhook/1', webhook: 'front', delivery: 'd1', attempt: 1 } });
  const timestamp = String(options.timestamp ?? Math.floor(Date.now() / 1000));
  return new Request('https://front.example.com/api/revalidate', {
    method: 'POST',
    body,
    headers: {
      'Content-Type': 'application/json',
      'X-Exponential-Timestamp': timestamp,
      'X-Exponential-Signature': await signWebhook(options.secret ?? secret, timestamp, body),
      'X-Exponential-Delivery': options.delivery ?? 'd1',
      'X-Exponential-Event': String(event['event']),
    },
  });
}

test('a signed event revalidates the tags of its object, nodes and parents', async () => {
  const revalidated: string[] = [];
  const events: string[] = [];
  const handler = createRevalidateHandler({
    secret,
    revalidateTag: (tag) => {
      revalidated.push(tag);
    },
    tagPrefix: 'site:',
    onEvent: (_event, info) => {
      events.push(info.name);
    },
  });
  const response = await handler(await webhookRequest({ event: 'update', objectId: 312, nodeIds: [868], parentNodeIds: [556] }));
  assert.equal(response.status, 204);
  // the tags of the client's tagsForEvent: the object, its nodes, its parents (list and subtree tags) and searches
  assert.deepEqual(revalidated.sort(), ['site:c312', 'site:dq', 'site:l556', 'site:l868', 'site:p556', 'site:pl556']);
  assert.deepEqual(events, ['content.published']);
});

test('a cache clear revalidates ez-all, a ping nothing', async () => {
  const revalidated: string[] = [];
  const run = createRevalidator({ secret, revalidateTag: (tag) => void revalidated.push(tag) });
  assert.deepEqual(await run(await webhookRequest({ event: 'clear', data: { scope: 'content' } }, { delivery: 'a' })), { status: 204, tags: ['ez-all'], name: 'cache.cleared' });
  assert.deepEqual(await run(await webhookRequest({ event: 'ping' }, { delivery: 'b' })), { status: 204, tags: [], name: 'webhook.ping' });
  assert.deepEqual(revalidated, ['ez-all']);
});

test('a wrong signature, an old timestamp, another method and a repeated delivery', async () => {
  const run = createRevalidator({ secret, revalidateTag: () => undefined });
  assert.deepEqual(await run(await webhookRequest({ event: 'publish', objectId: 1 }, { secret: 'other' })), { status: 401, reason: 'bad_signature' });
  assert.deepEqual(await run(await webhookRequest({ event: 'publish', objectId: 1 }, { timestamp: 1000 })), { status: 401, reason: 'stale_timestamp' });
  assert.deepEqual(await run(new Request('https://front.example.com/api/revalidate')), { status: 405, reason: 'POST only' });
  assert.equal((await run(await webhookRequest({ event: 'publish', objectId: 1 }, { delivery: 'x' }))).status, 204);
  assert.deepEqual(await run(await webhookRequest({ event: 'publish', objectId: 1 }, { delivery: 'x' })), { status: 200, duplicate: true });
  assert.throws(() => createRevalidateHandler({ secret: '', revalidateTag: () => undefined }), TypeError);
});

test('tagsOf prefixes and bounds the tags of a result', () => {
  assert.deepEqual(tagsOf({ cacheTags: ['ez-all', 'c1', 'l2'] }, { prefix: 'a:' }), ['a:ez-all', 'a:c1', 'a:l2']);
  assert.deepEqual(tagsOf({ cacheTags: [] }), ['ez-all'], 'an answer without tags (an older site) is tagged ez-all');
  assert.deepEqual(tagsOf({ cacheTags: ['c1', 'c2', 'c3'] }, { max: 2 }), ['ez-all']);
});

test('nextFetch puts the tags and the revalidate time into the fetch of Next.js', async () => {
  let seen: RequestInit | undefined;
  const fetch = nextFetch({ tags: ['ez-all'], revalidate: 60, fetch: async (_url, init) => ((seen = init), new Response('{}')) });
  await fetch('https://example.com/api/graphql', { method: 'POST' });
  assert.deepEqual((seen as RequestInit & { next?: unknown }).next, { tags: ['ez-all'], revalidate: 60 });
  assert.equal(seen?.method, 'POST');
});

test('the preview route checks the token, switches draft mode on and redirects on this site only', async () => {
  let enabled = 0;
  const handler = createPreviewHandler({
    client: { request: async <T>(_q: unknown, variables?: Record<string, unknown>) => ({ preview: variables?.['token'] === 'exp1.ok.sig' ? { id: 5 } : null }) as T },
    draftMode: () => ({ enable: () => void enabled++ }),
  });
  const ok = await handler(new Request('https://front.example.com/api/preview?token=exp1.ok.sig&to=/news/item'));
  assert.equal(ok.status, 307);
  assert.equal(ok.headers.get('Location'), '/news/item');
  assert.match(ok.headers.get('Set-Cookie') ?? '', /^exp_preview=exp1\.ok\.sig; Path=\/; HttpOnly; SameSite=Lax; Max-Age=600; Secure$/);
  assert.equal(enabled, 1);
  assert.equal((await handler(new Request('https://front.example.com/api/preview?token=exp1.no.sig'))).status, 401);
  assert.equal((await handler(new Request('https://front.example.com/api/preview'))).status, 400);
  assert.equal(enabled, 1);
  assert.equal(safeRedirectPath('//evil.example.com'), '/');
  assert.equal(safeRedirectPath('https://evil.example.com'), '/');
  assert.equal(safeRedirectPath('/\\evil'), '/');
  assert.equal(previewToken({ get: () => ({ value: 'exp1.a.b' }) }), 'exp1.a.b');
  assert.equal(previewToken({ get: () => ({ value: 'x;y' }) }), null);
});

test('review fixes: no redirect to another host, draft mode only with a sendable answer, retries after a failure', async () => {
  assert.equal(safeRedirectPath('/\t/evil.example.com'), '/');
  assert.equal(safeRedirectPath('/\t\\evil.example.com'), '/');
  assert.equal(safeRedirectPath('/news/€?a=b#c'), '/news/%E2%82%AC?a=b#c');
  for (const to of ['/..//evil.com', '/.//evil.com', '/a/..//evil.com', '/%2e%2e//evil.com']) {
    assert.equal(safeRedirectPath(to), '/', `dot segments: ${to}`);
  }
  let enabled = 0;
  const handler = createPreviewHandler({
    client: { request: async <T>() => ({ preview: { id: 1 } }) as T },
    draftMode: () => ({ enable: () => void enabled++ }),
    secure: true,
  });
  const response = await handler(new Request('http://front.example.com/api/preview?token=exp1.a.b&to=/%E2%82%AC'));
  assert.equal(response.headers.get('Location'), '/%E2%82%AC');
  assert.match(response.headers.get('Set-Cookie') ?? '', /; Secure$/, 'secure: true behind a proxy that ends TLS');
  assert.equal(enabled, 1);

  let fail = true;
  const revalidated: string[] = [];
  const run = createRevalidator({
    secret,
    revalidateTag: (tag) => {
      if (fail) throw new Error('cache down');
      revalidated.push(tag);
    },
  });
  await assert.rejects(run(await webhookRequest({ event: 'publish', objectId: 9 }, { delivery: 'r1' })), /cache down/);
  fail = false;
  assert.equal((await run(await webhookRequest({ event: 'publish', objectId: 9 }, { delivery: 'r1' }))).status, 204, 'the retry is not a duplicate');
  assert.deepEqual(revalidated, ['c9', 'dq']);
  const none = await run(await webhookRequest({ event: 'shop.order.paid' }, { delivery: 'r2' }));
  assert.deepEqual(none, { status: 204, tags: ['ez-all'], name: 'shop.order.paid' }, 'an event without ids revalidates everything');
});

test('nextFetch keeps the caller\'s next options and adds nothing without options', async () => {
  let seen: (RequestInit & { next?: unknown }) | undefined;
  const base = async (_url: string, init: RequestInit): Promise<Response> => ((seen = init), new Response('{}'));
  assert.equal(nextFetch({ fetch: base }), base);
  await nextFetch({ tags: ['ez-all'], fetch: base })('https://x', { next: { revalidate: 5 } } as RequestInit);
  assert.deepEqual(seen?.next, { tags: ['ez-all'], revalidate: 5 });
});

const okClient = { request: async <T>() => ({ preview: { id: 1 } }) as T };
const noDraft = () => ({ enable: () => undefined });

test('the preview route answers 503 when the site cannot be asked, 401 only when it refuses the token', async () => {
  const unreachable = createPreviewHandler({
    client: { request: async () => { throw new ExponentialNetworkError(new Error('connect ECONNREFUSED')); } },
    draftMode: noDraft,
  });
  const down = await unreachable(new Request('https://front.example.com/api/preview?token=exp1.a.b'));
  assert.equal(down.status, 503);
  assert.equal(down.headers.get('Cache-Control'), 'no-store');
  const refusing = createPreviewHandler({
    client: { request: async () => { throw new ExponentialGraphQLError([{ message: 'expired', extensions: { code: 'FORBIDDEN' } }], null); } },
    draftMode: noDraft,
  });
  assert.equal((await refusing(new Request('https://front.example.com/api/preview?token=exp1.a.b'))).status, 401);
});

test('the preview route takes GET and HEAD only', async () => {
  let enabled = 0;
  const handler = createPreviewHandler({ client: okClient, draftMode: () => ({ enable: () => void enabled++ }) });
  const post = await handler(new Request('https://front.example.com/api/preview?token=exp1.a.b', { method: 'POST' }));
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('Allow'), 'GET, HEAD');
  assert.equal(enabled, 0, 'a refused method never switches draft mode on');
  assert.equal((await handler(new Request('https://front.example.com/api/preview?token=exp1.a.b', { method: 'HEAD' }))).status, 307);
});

test('the preview route validates maxAgeSeconds, the cookie name, the cookie path and the token length', async () => {
  assert.throws(() => createPreviewHandler({ client: okClient, draftMode: noDraft, maxAgeSeconds: Number.NaN }), TypeError);
  assert.throws(() => createPreviewHandler({ client: okClient, draftMode: noDraft, maxAgeSeconds: Infinity }), TypeError);
  assert.throws(() => createPreviewHandler({ client: okClient, draftMode: noDraft, cookieName: 'a;b=c' }), TypeError);
  assert.throws(() => createPreviewHandler({ client: okClient, draftMode: noDraft, path: 'relative' }), TypeError);
  const handler = createPreviewHandler({ client: okClient, draftMode: noDraft, maxAgeSeconds: 90.7, cookieName: '__Host-exp_preview', path: '/docs' });
  const ok = await handler(new Request('https://front.example.com/api/preview?token=exp1.a.b'));
  assert.equal(ok.headers.get('Set-Cookie'), '__Host-exp_preview=exp1.a.b; Path=/docs; HttpOnly; SameSite=Lax; Max-Age=90; Secure');
  const long = 'x'.repeat(4097);
  assert.equal((await handler(new Request(`https://front.example.com/api/preview?token=${long}`))).status, 400);
  assert.equal(previewToken({ get: () => ({ value: long }) }), null);
});

test('the exit route drops the cookie, switches draft mode off and redirects on this site only', async () => {
  let disabled = 0;
  const exit = createPreviewExitHandler({ draftMode: () => ({ disable: () => void disabled++ }), path: '/docs' });
  const response = await exit(new Request('https://front.example.com/api/preview/exit?to=/news'));
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('Location'), '/news');
  assert.equal(response.headers.get('Set-Cookie'), 'exp_preview=; Path=/docs; HttpOnly; SameSite=Lax; Max-Age=0');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(disabled, 1);
  assert.equal((await exit(new Request('https://front.example.com/api/preview/exit?to=//evil.example'))).headers.get('Location'), '/');
  assert.equal((await exit(new Request('https://front.example.com/api/preview/exit', { method: 'POST' }))).status, 405);
  assert.throws(() => createPreviewExitHandler({ cookieName: 'bad name' }), TypeError);
  assert.equal((await createPreviewExitHandler()(new Request('https://front.example.com/x'))).status, 307, 'draftMode is optional');
});

test('the revalidate route refuses a body over maxBodyBytes with 413, declared or streamed', async () => {
  const revalidated: string[] = [];
  const run = createRevalidator({ secret, revalidateTag: (tag) => void revalidated.push(tag), maxBodyBytes: 512 });
  const big = 'x'.repeat(2048);
  const declared = new Request('https://front.example.com/api/revalidate', { method: 'POST', body: big, headers: { 'Content-Length': String(big.length) } });
  assert.deepEqual(await run(declared), { status: 413, reason: 'the body is larger than 512 bytes' });
  const stream = new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(new Uint8Array(256)) });
  const streamed = new Request('https://front.example.com/api/revalidate', { method: 'POST', body: stream, duplex: 'half' } as RequestInit);
  assert.equal((await run(streamed)).status, 413);
  assert.equal((await createRevalidateHandler({ secret, revalidateTag: () => undefined, maxBodyBytes: 512 })(declared.clone())).status, 413);
  assert.throws(() => createRevalidator({ secret, revalidateTag: () => undefined, maxBodyBytes: 0 }), TypeError);
  assert.deepEqual(revalidated, []);
});

test('the revalidate route verifies the signature over the raw bytes, not over decoded text', async () => {
  const run = createRevalidator({ secret, revalidateTag: () => undefined });
  const json = JSON.stringify({ data: { contentEvent: { id: 'e1', event: 'publish', time: '2026-12-03T10:00:00Z', objectId: 7 } }, extensions: { schema: 'exp-graphql-webhook/1', webhook: 'front', delivery: 'd9', attempt: 1 } });
  // a byte-order mark: decoding as text drops it, so a signature over the decoded text would differ from the sender's
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(json)]);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signedRaw = await signWebhook(secret, timestamp, bytes);
  const signedText = await signWebhook(secret, timestamp, json);
  const request = (signature: string): Request =>
    new Request('https://front.example.com/api/revalidate', { method: 'POST', body: bytes, headers: { 'X-Exponential-Timestamp': timestamp, 'X-Exponential-Signature': signature } });
  assert.deepEqual(await run(request(signedText)), { status: 401, reason: 'bad_signature' }, 'a signature over other bytes is refused');
  // signed over the exact bytes it passes; the UTF-8 decoder then drops the byte-order mark and the event is handled
  assert.equal((await run(request(signedRaw))).status, 204);
  const invalidUtf8 = new Uint8Array([0x7b, 0xff, 0x7d]);
  const badSig = await signWebhook(secret, timestamp, invalidUtf8);
  const bad = new Request('https://front.example.com/api/revalidate', { method: 'POST', body: invalidUtf8, headers: { 'X-Exponential-Timestamp': timestamp, 'X-Exponential-Signature': badSig } });
  assert.deepEqual(await run(bad), { status: 400, reason: 'not JSON' }, 'bytes that are not UTF-8 are refused, never decoded with replacement characters');
});
