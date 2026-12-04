// Declarations of the Next.js modules the documentation's code blocks import. Next.js is not a dependency of this
// package (it is the application's), so the doc check compiles the blocks against these signatures, which follow the
// Next.js 15 API reference. They are for type-checking the documentation only and are never shipped.
declare module 'next/cache' {
  export function revalidateTag(tag: string): void;
  export function revalidatePath(path: string, type?: 'page' | 'layout'): void;
  export function cacheTag(...tags: string[]): void;
  export function cacheLife(profile: string | { stale?: number; revalidate?: number; expire?: number }): void;
  export function unstable_cache<T extends (...args: never[]) => Promise<unknown>>(
    fn: T,
    keyParts?: string[],
    options?: { tags?: string[]; revalidate?: number | false },
  ): T;
}

declare module 'next/headers' {
  interface DraftMode {
    readonly isEnabled: boolean;
    enable(): void;
    disable(): void;
  }
  interface RequestCookie {
    name: string;
    value: string;
  }
  interface ReadonlyRequestCookies {
    get(name: string): RequestCookie | undefined;
    has(name: string): boolean;
  }
  export function draftMode(): Promise<DraftMode>;
  export function cookies(): Promise<ReadonlyRequestCookies>;
  export function headers(): Promise<Headers>;
}

declare module 'next/navigation' {
  export function notFound(): never;
  export function redirect(url: string): never;
}

// The usual alias of a Next.js app for its own client module (tsconfig "paths": { "@/*": ["./*"] }).
declare module '@/lib/exponential' {
  import type { ExponentialClient } from '@exponentialcms/client';
  export const client: ExponentialClient;
}
