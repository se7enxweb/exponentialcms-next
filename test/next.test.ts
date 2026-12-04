import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signWebhook } from '@exponentialcms/client';
import { createPreviewHandler, createRevalidateHandler, createRevalidator, nextFetch, previewToken, safeRedirectPath, tagsOf } from '../src/index.js';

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
  assert.deepEqual(revalidated.sort(), ['site:c312', 'site:l556', 'site:l868', 'site:pl556']);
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
  assert.deepEqual(revalidated, ['c9']);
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
