// Ambient names the documentation's code blocks may use without setting them up first (scripts/check-doc-blocks.mjs
// type-checks every block with this file). Each stands for something your own application has.
import type { ExponentialClient, TypedDocument } from '@exponentialcms/client';

declare global {
  /** A client of your site, as `createClient({ url, siteaccess })` makes it (lib/exponential.ts). */
  const client: ExponentialClient;
  /** The address of your site, `https://www.example.com`. */
  const url: string;
  /** The URL alias of the page being rendered. */
  const alias: string;
  /** A query of your own for one article by its URL alias. */
  /** A cached function of your own that returns an article's data (see the README). */
  function article(urlAlias: string): Promise<{ node: { name: string } | null }>;
  const ArticleQuery: TypedDocument<{ node: { name: string } | null }, { urlAlias: string }>;
}

export {};
