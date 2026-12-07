/**
 * Rich text and images in Next.js. `RichText`, `ExpImage` and `safeImageUrl` are the components of
 * `@exponentialcms/react`, taken from its server entry, so they render in server components (the App Router's
 * default) as well as in client components. `expImageLoader` lets `next/image` request Exponential's own image
 * aliases instead of running them through the Next.js image optimizer.
 */

import { safeImageUrl, type ImageValue } from '@exponentialcms/react/server';

export { ExpImage, RichText, safeImageUrl } from '@exponentialcms/react/server';
export type { ExpImageProps, ImageValue, RichTextComponents, RichTextProps } from '@exponentialcms/react/server';

/**
 * What `next/image` passes to a `loader`: the `src` of the `<Image>`, the width it wants for one entry of its
 * `srcset`, and the quality. The type is structural, so Next.js is not a dependency: it fits `ImageLoaderProps` of
 * `next/image` as it is.
 *
 * @example
 * ```ts
 * import type { ImageLoaderPropsLike } from '@exponentialcms/next';
 *
 * const request: ImageLoaderPropsLike = { src: '/var/site/storage/images/a.jpg', width: 640, quality: 75 };
 * ```
 */
export interface ImageLoaderPropsLike {
  src: string;
  width: number;
  quality?: number;
}

/** A variation the loader can use: a safe address and a positive integer width. */
interface Usable {
  url: string;
  width: number;
}

/**
 * A `loader` for `next/image` that answers every width `next/image` asks for with one of the image's aliases: the
 * narrowest alias at least that wide, or the widest one when none is. The Next.js image optimizer is not involved
 * (Exponential already scaled the aliases), and `images.remotePatterns` need not list the site.
 *
 * Only variations with a safe address (`http(s):` or a path of the site, see `safeImageUrl`) and a positive integer
 * width count. `null` when no variation counts; render `ExpImage` (or nothing) then.
 *
 * A function cannot be passed from a server component to a client component, and `next/image` is one: use the
 * loader in a component marked `'use client'`, or render `ExpImage` (a plain `<img>` with a `srcset` of the aliases)
 * in server components.
 *
 * @param image - The `Image` value of the query (`alt`, `variations { alias url width height }`), or nothing.
 * @param aliases - The aliases the loader may choose from (default: every variation of the image).
 * @returns The loader, or `null`.
 *
 * @example
 * ```tsx
 * 'use client';
 * // NextImage stands for the default export of next/image: import NextImage from 'next/image';
 * import { expImageLoader, type ImageValue } from '@exponentialcms/next';
 *
 * export function Hero({ image }: { image: ImageValue }) {
 *   const loader = expImageLoader(image, ['i480', 'i1200']);
 *   const main = image.variations?.find((v) => v.alias === 'i1200');
 *   if (!loader || !main?.url || !main.width || !main.height) return null;
 *   return <NextImage loader={loader} src={main.url} width={main.width} height={main.height} alt={image.alt ?? ''} sizes="100vw" />;
 * }
 * ```
 */
export function expImageLoader(image: ImageValue | null | undefined, aliases?: readonly string[]): ((props: ImageLoaderPropsLike) => string) | null {
  const variations = image?.variations ?? [];
  const chosen = aliases === undefined ? variations : aliases.map((alias) => variations.find((v) => v.alias === alias));
  const usable: Usable[] = [];
  for (const v of chosen) {
    const url = v?.url?.trim();
    if (!url || !v || typeof v.width !== 'number' || !Number.isInteger(v.width) || v.width <= 0) continue;
    if (safeImageUrl(url) === null) continue;
    usable.push({ url, width: v.width });
  }
  if (usable.length === 0) {
    return null;
  }
  usable.sort((a, b) => a.width - b.width);
  const widest = usable[usable.length - 1] as Usable;
  return ({ width }) => (usable.find((v) => v.width >= width) ?? widest).url;
}

