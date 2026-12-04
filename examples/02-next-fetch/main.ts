// nextFetch(): a fetch for createClient() that puts next: { tags, revalidate } on every request.
import assert from 'node:assert/strict';
import { createClient, gql, type FetchLike } from '@exponentialcms/client';
import { nextFetch, type NextFetchOptions } from '@exponentialcms/next';
import { mockSite, show } from '../_mock/site.js';

const site = mockSite({ operations: { Menu: () => ({ data: { siteaccess: { name: 'site' } } }) } });

// record what the Next.js-extended fetch would receive
const seen: unknown[] = [];
const recording: FetchLike = (input, init) => {
  seen.push((init as RequestInit & { next?: unknown }).next);
  return site.fetch(input, init);
};

const options: NextFetchOptions = { tags: ['ez-all'], revalidate: 3600, fetch: recording };
const client = createClient({ url: 'https://www.example.com', fetch: nextFetch(options) });
await client.request(gql`query Menu { siteaccess { name } }`);
show('next options of the request:', seen[0]);
assert.deepEqual(seen[0], { tags: ['ez-all'], revalidate: 3600 });

// revalidate: false keeps the answer until a tag is revalidated
seen.length = 0;
await createClient({ url: 'https://www.example.com', fetch: nextFetch({ tags: ['ez-all'], revalidate: false, fetch: recording }) }).request(gql`query Menu { siteaccess { name } }`);
assert.deepEqual(seen[0], { tags: ['ez-all'], revalidate: false });

// next options a request already carries win over the defaults
const wrapped = nextFetch({ tags: ['ez-all'], revalidate: 60, fetch: recording });
seen.length = 0;
await wrapped('https://www.example.com/api/graphql', { method: 'POST', body: JSON.stringify({ query: 'query Menu { a }' }), next: { revalidate: 5 } } as RequestInit);
assert.deepEqual(seen[0], { tags: ['ez-all'], revalidate: 5 });

// at most 128 tags are attached
seen.length = 0;
await nextFetch({ tags: Array.from({ length: 300 }, (_, i) => `t${i}`), fetch: recording })('https://www.example.com/api/graphql', { method: 'POST', body: '{"query":"query Menu { a }"}' });
assert.equal((seen[0] as { tags: string[] }).tags.length, 128);

// without tags and revalidate it is the base fetch itself
assert.equal(nextFetch({ fetch: recording }), recording);
