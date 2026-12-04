/**
 * Cache tags for the Next.js cache. Exponential names the purge tags of every answer (X-Exponential-Cache-Tags);
 * the revalidate route drops the same tags when content changes.
 *
 *   // a cached function (Next.js "use cache" with cacheTag)
 *   async function article(id: number) {
 *     'use cache';
 *     const result = await client.execute(ArticleQuery, { id });
 *     cacheTag(...tagsOf(result));
 *     return result.data;
 *   }
 */

import type { FetchLike } from '@exponentialcms/client';

/**
 * The most tags {@link tagsOf} returns by default, and the most {@link nextFetch} attaches: 128, the number of
 * tags Next.js accepts per cache entry.
 *
 * @example
 * ```ts
 * import { MAX_TAGS, tagsOf } from '@exponentialcms/next';
 *
 * const tags = tagsOf({ cacheTags: ['ez-all', 'c58', 'l60'] }, { max: MAX_TAGS });
 * ```
 */
export const MAX_TAGS = 128;

/**
 * Options of {@link tagsOf}.
 *
 * @example
 * ```ts
 * import { tagsOf, type TagOptions } from '@exponentialcms/next';
 *
 * const options: TagOptions = { prefix: 'blog:', max: 64 };
 * tagsOf({ cacheTags: ['c58', 'l60'] }, options); // ['blog:c58', 'blog:l60']
 * ```
 */
export interface TagOptions {
  /** Prefixes every tag (several sites in one Next.js app: the same prefix in the revalidate route). */
  prefix?: string;
  /** At most this many tags; more become the one tag ez-all (default MAX_TAGS). */
  max?: number;
}

/**
 * The tags of a result of `client.execute()`, ready for `cacheTag()` (a `"use cache"` function) or for
 * `unstable_cache` and `fetch`'s `next.tags`. Each gets the `prefix`. An answer without tags gives `['ez-all']`, so the
 * entry still follows a whole cache clear; more than `max` tags (default 128) give the single tag `ez-all`, which every
 * change revalidates, rather than a cut list that would miss purges.
 *
 * @param result - Anything with `cacheTags` (a `ClientResult`).
 * @param options - `prefix` and `max`.
 *
 * @example
 * ```ts
 * import { cacheTag } from 'next/cache';
 * import { tagsOf } from '@exponentialcms/next';
 *
 * export async function article(urlAlias: string) {
 *   'use cache';
 *   const result = await client.execute(ArticleQuery, { urlAlias });
 *   cacheTag(...tagsOf(result));
 *   return result.data;
 * }
 * ```
 */
export function tagsOf(result: { cacheTags: string[] }, options: TagOptions = {}): string[] {
  const prefix = options.prefix ?? '';
  const max = Math.max(1, options.max ?? MAX_TAGS);
  const tags = result.cacheTags.length > 0 ? result.cacheTags : ['ez-all'];
  return (tags.length > max ? ['ez-all'] : tags).map((tag) => prefix + tag);
}

/**
 * Options of {@link nextFetch}.
 *
 * @example
 * ```ts
 * import { nextFetch, type NextFetchOptions } from '@exponentialcms/next';
 *
 * const options: NextFetchOptions = { tags: ['ez-all'], revalidate: 3600 };
 * const fetchForClient = nextFetch(options);
 * ```
 */
export interface NextFetchOptions {
  /** Tags known before the request (the answer's own tags are known only after it: use tagsOf() with cacheTag()). */
  tags?: string[];
  /** Seconds the Next.js data cache keeps the answer; false: until a tag is revalidated. */
  revalidate?: number | false;
  /** The fetch to wrap (default: globalThis.fetch, which Next.js extends). */
  fetch?: FetchLike;
}

/**
 * A fetch for `createClient()` that asks the Next.js data cache to keep the answers, with tags known before the
 * request and a lifetime (`next: { tags, revalidate }` on every request; `next` options a request already has win).
 * At most 128 tags are attached. Without `tags` and `revalidate` it returns the base fetch unchanged.
 *
 * The answer's own tags are known only after the request, so this can only tag coarsely (`ez-all`). Queries are
 * `POST` requests, which Next.js caches only inside cached functions; for exact tags use {@link tagsOf} with
 * `cacheTag()` in a `"use cache"` function.
 *
 * @param options - `tags`, `revalidate`, `fetch`.
 *
 * @example
 * ```ts
 * import { createClient } from '@exponentialcms/client';
 * import { nextFetch } from '@exponentialcms/next';
 *
 * export const cachedClient = createClient({
 *   url: process.env['EXPONENTIAL_URL'] ?? 'https://www.example.com',
 *   siteaccess: 'site',
 *   fetch: nextFetch({ tags: ['ez-all'], revalidate: 3600 }),
 * });
 * ```
 */
export function nextFetch(options: NextFetchOptions = {}): FetchLike {
  const base = options.fetch ?? (globalThis.fetch as FetchLike);
  const extra: { tags?: string[]; revalidate?: number | false } = {};
  if (options.tags) {
    extra.tags = options.tags.slice(0, MAX_TAGS);
  }
  if (options.revalidate !== undefined) {
    extra.revalidate = options.revalidate;
  }
  if (Object.keys(extra).length === 0) {
    return base;
  }
  return (input, init) => {
    const given = (init as RequestInit & { next?: Record<string, unknown> }).next ?? {};
    return base(input, { ...init, next: { ...extra, ...given } } as RequestInit);
  };
}
