// tagsOf(): the cache tags of an answer, ready for cacheTag() in a "use cache" function.
import assert from 'node:assert/strict';
import { createClient, gql } from '@exponentialcms/client';
import { MAX_TAGS, tagsOf, type TagOptions } from '@exponentialcms/next';
import { mockSite, show } from '../_mock/site.js';

const site = mockSite({
  operations: { Article: () => ({ data: { node: { name: 'Ten minutes of mobility' } }, cacheTags: ['ez-all', 'c312', 'ct16', 's1', 'l868', 'pl556', 'p2', 'p556', 'p868'] }) },
});
const client = createClient({ url: 'https://www.example.com', siteaccess: 'site', fetch: site.fetch });

// what an "article" cached function does: execute, then cacheTag(...tagsOf(result))
const result = await client.execute(gql<{ node: { name: string } | null }>`query Article { node(urlAlias: "fitness/ten-minutes-of-mobility") { name } }`);
const tags = tagsOf(result);
show('cacheTag(...)', tags);
assert.deepEqual(tags, ['ez-all', 'c312', 'ct16', 's1', 'l868', 'pl556', 'p2', 'p556', 'p868']);

// several sites in one app: the same prefix here and in the revalidate route
const options: TagOptions = { prefix: 'blog:' };
assert.deepEqual(tagsOf({ cacheTags: ['c1', 'l2'] }, options), ['blog:c1', 'blog:l2']);

// an answer without tags still follows a whole cache clear
assert.deepEqual(tagsOf({ cacheTags: [] }), ['ez-all']);

// too many tags: one tag that every change revalidates, never a cut list
assert.equal(MAX_TAGS, 128);
const many = { cacheTags: Array.from({ length: 200 }, (_, i) => `c${i}`) };
assert.deepEqual(tagsOf(many), ['ez-all']);
assert.deepEqual(tagsOf({ cacheTags: ['c1', 'c2', 'c3'] }, { max: 2, prefix: 'x-' }), ['x-ez-all']);
