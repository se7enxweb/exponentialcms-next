// previewToken() reads the token on a page; safeRedirectPath() guards every redirect target.
import assert from 'node:assert/strict';
import { createClient, gql } from '@exponentialcms/client';
import { previewToken, safeRedirectPath } from '@exponentialcms/next';
import { cookieStore } from '../_mock/next.js';
import { mockSite, show } from '../_mock/site.js';

const site = mockSite({
  operations: {
    Draft: () => ({ data: { preview: { name: 'News and stories (draft)' } } }),
    Published: () => ({ data: { node: { name: 'News' } } }),
  },
});
const client = createClient({ url: 'https://cms.example.com', fetch: site.fetch });

// a page: the draft while draft mode is on and the cookie holds a token
async function page(draftModeOn: boolean, cookieHeader: string): Promise<string> {
  const token = draftModeOn ? previewToken(cookieStore(cookieHeader)) : null;
  if (token) {
    const { preview } = await client.request(gql<{ preview: { name: string } | null }, { token: string }>`query Draft($token: String!) { preview(token: $token) { name } }`, { token });
    return preview?.name ?? 'expired preview';
  }
  const { node } = await client.request(gql<{ node: { name: string } | null }>`query Published { node(urlAlias: "news") { name } }`);
  return node?.name ?? 'not found';
}
show(await page(true, 'theme=dark; exp_preview=exp1.valid'));
assert.equal(await page(true, 'theme=dark; exp_preview=exp1.valid'), 'News and stories (draft)');
assert.equal(await page(false, 'exp_preview=exp1.valid'), 'News');
assert.equal(await page(true, 'theme=dark'), 'News');

// malformed cookies give null; another cookie name
assert.equal(previewToken(cookieStore('exp_preview=<script>')), null);
assert.equal(previewToken(cookieStore('site_preview=exp1.abc'), 'site_preview'), 'exp1.abc');

// safeRedirectPath
assert.equal(safeRedirectPath('/news/item?page=2#top'), '/news/item?page=2#top');
assert.equal(safeRedirectPath('/a b'), '/a%20b');
assert.equal(safeRedirectPath('https://evil.example/'), '/');
assert.equal(safeRedirectPath('//evil.example'), '/');
assert.equal(safeRedirectPath('/\\evil.example'), '/');
assert.equal(safeRedirectPath('/..//evil.example'), '/');
assert.equal(safeRedirectPath('/\tevil'), '/');
assert.equal(safeRedirectPath('news'), '/');
assert.equal(safeRedirectPath(null), '/');
