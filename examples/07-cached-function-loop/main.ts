// The whole loop: a cached function tags its entry with tagsOf(), the webhook route revalidates exactly those tags.
import assert from 'node:assert/strict';
import { createClient, gql } from '@exponentialcms/client';
import { createRevalidateHandler, tagsOf } from '@exponentialcms/next';
import { webhookRequest } from '../_mock/next.js';
import { mockSite, show } from '../_mock/site.js';

// A stand-in for the Next.js cache: entries by key, each with its tags; revalidateTag drops the entries carrying a tag.
const entries = new Map<string, { value: unknown; tags: string[] }>();
const revalidateTag = (tag: string): void => {
  for (const [key, entry] of entries) if (entry.tags.includes(tag)) entries.delete(key);
};
async function cached<T>(key: string, compute: () => Promise<{ value: T; tags: string[] }>): Promise<T> {
  const hit = entries.get(key);
  if (hit) return hit.value as T;
  const { value, tags } = await compute();
  entries.set(key, { value, tags });
  return value;
}

let title = 'Ten minutes of mobility';
const site = mockSite({
  operations: {
    Article: () => ({ data: { node: { name: title } }, cacheTags: ['ez-all', 'c312', 'l868', 'pl556', 'p2', 'p556', 'p868'] }),
    About: () => ({ data: { node: { name: 'About us' } }, cacheTags: ['ez-all', 'c58', 'l60', 'pl2'] }),
  },
});
const client = createClient({ url: 'https://cms.example.com', fetch: site.fetch });
const Article = gql<{ node: { name: string } }>`query Article { node(id: 868) { name } }`;
const About = gql<{ node: { name: string } }>`query About { node(id: 60) { name } }`;

// "use cache" functions: execute, then cacheTag(...tagsOf(result))
const article = () => cached('article', async () => { const r = await client.execute(Article); return { value: r.data, tags: tagsOf(r) }; });
const about = () => cached('about', async () => { const r = await client.execute(About); return { value: r.data, tags: tagsOf(r) }; });

await article();
await about();
await article();
assert.equal(site.requests.length, 2, 'the second article() came from the cache');

// an editor publishes the article; Exponential calls the route
title = 'Twelve minutes of mobility';
const POST = createRevalidateHandler({ secret: 's3cret', revalidateTag });
const answer = await POST(await webhookRequest('s3cret', { id: 'e9', event: 'update', time: '2026-10-30T10:00:00Z', objectId: 312, nodeIds: [868], parentNodeIds: [556] }, 'd9'));
assert.equal(answer.status, 204);

const fresh = await article();
await about();
show(fresh.node.name, 'requests:', site.requests.length);
assert.equal(fresh.node.name, 'Twelve minutes of mobility');
assert.equal(site.requests.length, 3, 'only the article was fetched again');
