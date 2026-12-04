// createRevalidateHandler(): the App Router route that Exponential's webhooks call.
import assert from 'node:assert/strict';
import { createRevalidateHandler, type RevalidateOptions } from '@exponentialcms/next';
import { fakeRevalidateTag, webhookRequest } from '../_mock/next.js';
import { show } from '../_mock/site.js';

const secret = 'the-signing-secret';
const { revalidateTag, revalidated } = fakeRevalidateTag();
const options: RevalidateOptions = { secret, revalidateTag };

// app/api/revalidate/route.ts: export const POST = createRevalidateHandler({ secret, revalidateTag });
const POST = createRevalidateHandler(options);

const published = { id: 'e1', event: 'publish', time: '2026-10-30T09:15:02Z', objectId: 312, nodeIds: [868], mainNodeId: 868, parentNodeIds: [556] };
const first = await POST(await webhookRequest(secret, published, 'd1'));
show(first.status, revalidated);
assert.equal(first.status, 204);
assert.deepEqual(revalidated, ['c312', 'l868', 'pl556', 'l556', 'p556', 'dq']);

// the same delivery again (Exponential retried): 200, nothing revalidated
const again = await POST(await webhookRequest(secret, published, 'd1'));
assert.equal(again.status, 200);
assert.equal(await again.text(), 'duplicate');
assert.equal(revalidated.length, 6);

// refusals
const forged = await POST(await webhookRequest('another-secret', published, 'd2'));
assert.equal(forged.status, 401);
assert.equal(await forged.text(), 'bad_signature');
const old = await POST(await webhookRequest(secret, published, 'd3', { timestamp: Math.floor(Date.now() / 1000) - 3600 }));
assert.equal(old.status, 401);
assert.equal(await old.text(), 'stale_timestamp');
const get = await POST(new Request('https://www.example.com/api/revalidate'));
assert.equal(get.status, 405);
assert.throws(() => createRevalidateHandler({ secret: '', revalidateTag }), TypeError);
