// createRevalidator(): the same route as an outcome, with prefixes, events of every kind, and failures.
import assert from 'node:assert/strict';
import { createRevalidator, type RevalidateOutcome } from '@exponentialcms/next';
import { fakeRevalidateTag, webhookRequest } from '../_mock/next.js';
import { show } from '../_mock/site.js';

const secret = 's3cret';
const { revalidateTag, revalidated } = fakeRevalidateTag();
const names: string[] = [];
const revalidate = createRevalidator({ secret, revalidateTag, tagPrefix: 'blog:', onEvent: (_event, info) => void names.push(info.name) });
const outcomes: RevalidateOutcome[] = [];
const send = async (event: Parameters<typeof webhookRequest>[1], delivery: string) => {
  const outcome = await revalidate(await webhookRequest(secret, event, delivery));
  outcomes.push(outcome);
  return outcome;
};

// a move revalidates the old and the new parent
const moved = await send({ id: 'e1', event: 'move', time: '2026-10-30T10:00:00Z', objectId: 312, nodeIds: [868], oldParentNodeId: 556, newParentNodeId: 557 }, 'd1');
assert.deepEqual(moved, { status: 204, name: 'node.moved', tags: ['blog:c312', 'blog:l868', 'blog:pl556', 'blog:l556', 'blog:p556', 'blog:pl557', 'blog:l557', 'blog:p557', 'blog:dq'] });

// a whole cache clear revalidates ez-all
assert.deepEqual((await send({ id: 'e2', event: 'clear', time: '2026-10-30T10:01:00Z' }, 'd2')), { status: 204, name: 'cache.cleared', tags: ['blog:ez-all'] });

// a package event without content may concern anything: ez-all
assert.deepEqual((await send({ id: 'e3', event: 'shop.order.paid', time: '2026-10-30T10:02:00Z', data: { orderId: 812 } }, 'd3')), { status: 204, name: 'shop.order.paid', tags: ['blog:ez-all'] });

// a ping (exp:graphql:webhooks --test) revalidates nothing
assert.deepEqual((await send({ id: 'e4', event: 'ping', time: '2026-10-30T10:03:00Z' }, 'd4')), { status: 204, name: 'webhook.ping', tags: [] });
show(names, revalidated.length);
assert.deepEqual(names, ['node.moved', 'cache.cleared', 'shop.order.paid', 'webhook.ping']);

// a failing revalidateTag is thrown, and the delivery is not remembered: Exponential's retry is processed
let failOnce = true;
const flaky = createRevalidator({ secret, revalidateTag: () => { if (failOnce) { failOnce = false; throw new Error('cache backend down'); } } });
const event = { id: 'e5', event: 'update', time: '2026-10-30T10:04:00Z', objectId: 5 };
await assert.rejects(flaky(await webhookRequest(secret, event, 'd5')), /cache backend down/);
assert.equal((await flaky(await webhookRequest(secret, event, 'd5'))).status, 204);

// a body without an event
const plain = createRevalidator({ secret, revalidateTag });
const body = '{"data":{}}';
const ts = String(Math.floor(Date.now() / 1000));
const { signWebhook } = await import('@exponentialcms/client');
const noEvent = await plain(new Request('https://x.test/', { method: 'POST', body, headers: { 'X-Exponential-Timestamp': ts, 'X-Exponential-Signature': await signWebhook(secret, ts, body) } }));
assert.deepEqual(noEvent, { status: 400, reason: 'no event (Payload=event is needed)' });

// rememberDeliveries: 0 processes every delivery, repeats included
const forgetful = createRevalidator({ secret, revalidateTag, rememberDeliveries: 0 });
assert.equal((await forgetful(await webhookRequest(secret, event, 'd6'))).status, 204);
assert.equal((await forgetful(await webhookRequest(secret, event, 'd6'))).status, 204);
assert.equal(outcomes.length, 4);
