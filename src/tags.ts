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

/** At most this many tags per entry (Next.js accepts 128 per entry). */
export const MAX_TAGS = 128;

export interface TagOptions {
  /** Prefixes every tag (several sites in one Next.js app: the same prefix in the revalidate route). */
  prefix?: string;
  /** At most this many tags; more become the one tag ez-all (default MAX_TAGS). */
  max?: number;
}

/** The tags of a result of client.execute(), ready for cacheTag() or fetch's next.tags. */
export function tagsOf(result: { cacheTags: string[] }, options: TagOptions = {}): string[] {
  const prefix = options.prefix ?? '';
  const max = Math.max(1, options.max ?? MAX_TAGS);
  const tags = result.cacheTags.length > 0 ? result.cacheTags : ['ez-all'];
  return (tags.length > max ? ['ez-all'] : tags).map((tag) => prefix + tag);
}

export interface NextFetchOptions {
  /** Tags known before the request (the answer's own tags are known only after it: use tagsOf() with cacheTag()). */
  tags?: string[];
  /** Seconds the Next.js data cache keeps the answer; false: until a tag is revalidated. */
  revalidate?: number | false;
  /** The fetch to wrap (default: globalThis.fetch, which Next.js extends). */
  fetch?: FetchLike;
}

/**
 * A fetch for createClient() that puts the answers into the Next.js data cache with tags known in advance. Queries
 * are POST requests, which Next.js caches only inside cached functions; for page-wide caching tag with ez-all (every
 * change revalidates it) or use tagsOf() in a "use cache" function.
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
