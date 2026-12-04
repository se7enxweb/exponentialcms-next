/**
 * The route that receives Exponential's webhooks and revalidates the Next.js cache by the cache tags of the event.
 *
 *   // app/api/revalidate/route.ts
 *   import { revalidateTag } from 'next/cache';
 *   import { createRevalidateHandler } from '@exponentialcms/next';
 *   export const POST = createRevalidateHandler({ secret: process.env.EXPONENTIAL_WEBHOOK_SECRET!, revalidateTag });
 */

import { BodyTooLargeError, readBodyLimited, sdkEventName, tagsForEvent, verifyWebhook, type ContentEvent, type WebhookPayload } from '@exponentialcms/client';

/**
 * Options of {@link createRevalidateHandler} and {@link createRevalidator}.
 *
 * @example
 * ```ts
 * import { revalidateTag } from 'next/cache';
 * import type { RevalidateOptions } from '@exponentialcms/next';
 *
 * const options: RevalidateOptions = {
 *   secret: process.env['EXPONENTIAL_WEBHOOK_SECRET'] ?? 'set-me',
 *   revalidateTag,
 *   tagPrefix: '',
 *   toleranceSeconds: 300,
 *   rememberDeliveries: 1000,
 *   maxBodyBytes: 1_048_576,
 *   onEvent: (event, info) => console.log(info.name, event.objectId, info.tags),
 * };
 * ```
 */
export interface RevalidateOptions {
  /** The end point's signing secret (exp:graphql:webhooks --add shows it once). */
  secret: string;
  /** next/cache revalidateTag (or any function that drops a tag of your cache). */
  revalidateTag: (tag: string) => void | Promise<void>;
  /** Prefixes every tag (the same prefix the cached functions use; see tagsOf()). */
  tagPrefix?: string;
  /** Called for every verified event, after the tags were revalidated (logging, other caches). */
  onEvent?: (event: ContentEvent, info: { name: string; tags: string[]; delivery: string | null }) => void | Promise<void>;
  /** Seconds a timestamp may be away from now (default 300). */
  toleranceSeconds?: number;
  /** Deliveries remembered to drop a repeated one (default 1000; 0: none). Delivery is at least once. */
  rememberDeliveries?: number;
  /**
   * The largest body read, in bytes (default 1 048 576): a larger declared or streamed body answers `413` before it is
   * verified. A positive integer, else a TypeError when the handler is created.
   */
  maxBodyBytes?: number;
}

/**
 * What the revalidate route decided: `204` (revalidated, with the tags and the SDK event name), `200` (a delivery
 * already handled), or `400`, `401`, `405`, `413` with a reason. {@link createRevalidator} returns it.
 *
 * @example
 * ```ts
 * import type { RevalidateOutcome } from '@exponentialcms/next';
 *
 * function log(outcome: RevalidateOutcome): void {
 *   if (outcome.status === 204) console.log('revalidated', outcome.name, outcome.tags);
 *   else if (outcome.status === 200) console.log('duplicate delivery');
 *   else console.warn(outcome.status, outcome.reason);
 * }
 * ```
 */
export type RevalidateOutcome =
  | { status: 204; tags: string[]; name: string }
  | { status: 200; duplicate: true }
  | { status: 400 | 401 | 405 | 413; reason: string };

/**
 * The route handler that receives Exponential's webhooks and revalidates the Next.js cache: export it as `POST` of
 * an App Router route. It answers `204` once the tags are revalidated, `200 duplicate` for a delivery it has
 * handled, `401` with the reason for a bad signature or an old timestamp, `400` for a body that is not an event (or
 * not UTF-8), `413` for a body larger than `maxBodyBytes`, and `405` for anything but `POST`. The signature is
 * verified over the bytes exactly as received, never over decoded text. A failure of `revalidateTag` or `onEvent` is thrown (Next.js answers 500) and
 * Exponential retries the delivery.
 *
 * @param options - See {@link RevalidateOptions}.
 * @throws TypeError when the secret is empty or `maxBodyBytes` is not a positive integer.
 *
 * @example
 * ```ts
 * // app/api/revalidate/route.ts
 * import { revalidateTag } from 'next/cache';
 * import { createRevalidateHandler } from '@exponentialcms/next';
 *
 * export const POST = createRevalidateHandler({
 *   secret: process.env['EXPONENTIAL_WEBHOOK_SECRET'] ?? 'set-me',
 *   revalidateTag,
 * });
 * ```
 */
export function createRevalidateHandler(options: RevalidateOptions): (request: Request) => Promise<Response> {
  const handle = createRevalidator(options);
  return async (request) => {
    const outcome = await handle(request);
    if (outcome.status === 204) {
      return new Response(null, { status: 204 });
    }
    if (outcome.status === 200) {
      return new Response('duplicate', { status: 200 });
    }
    return new Response(outcome.reason, { status: outcome.status, headers: { 'Content-Type': 'text/plain' } });
  };
}

/**
 * The same as {@link createRevalidateHandler}, returning a {@link RevalidateOutcome} instead of a Response: for tests,
 * logging, or a route that answers in its own way.
 *
 * @param options - See {@link RevalidateOptions}.
 * @throws TypeError when the secret is empty or `maxBodyBytes` is not a positive integer.
 *
 * @example
 * ```ts
 * import { revalidateTag } from 'next/cache';
 * import { createRevalidator } from '@exponentialcms/next';
 *
 * const revalidate = createRevalidator({ secret: process.env['EXPONENTIAL_WEBHOOK_SECRET'] ?? 'set-me', revalidateTag });
 *
 * export async function POST(request: Request): Promise<Response> {
 *   const outcome = await revalidate(request);
 *   console.log('revalidate', outcome.status);
 *   return outcome.status === 204 ? new Response(null, { status: 204 }) : Response.json(outcome, { status: outcome.status });
 * }
 * ```
 */
export function createRevalidator(options: RevalidateOptions): (request: Request) => Promise<RevalidateOutcome> {
  if (!options.secret) {
    throw new TypeError('createRevalidateHandler needs the signing secret of the end point');
  }
  const remember = Math.max(0, options.rememberDeliveries ?? 1000);
  const maxBody = options.maxBodyBytes ?? 1_048_576;
  if (!Number.isInteger(maxBody) || maxBody < 1) {
    throw new TypeError('maxBodyBytes is a positive integer');
  }
  const seen = new Set<string>();
  const prefix = options.tagPrefix ?? '';
  return async (request) => {
    if (request.method !== 'POST') {
      return { status: 405, reason: 'POST only' };
    }
    // the signature covers the bytes as sent: verify over them, not over decoded text (a BOM or an invalid byte
    // would change it), and never read more than maxBodyBytes of a body a stranger sends
    let body: Uint8Array;
    try {
      body = await readBodyLimited(request, maxBody);
    } catch (error) {
      if (error instanceof BodyTooLargeError) {
        return { status: 413, reason: error.message };
      }
      throw error;
    }
    const check = await verifyWebhook({
      secret: options.secret,
      timestamp: request.headers.get('X-Exponential-Timestamp'),
      signature: request.headers.get('X-Exponential-Signature'),
      body,
      ...(options.toleranceSeconds === undefined ? {} : { toleranceSeconds: options.toleranceSeconds }),
    });
    if (!check.ok) {
      return { status: 401, reason: check.reason };
    }
    let payload: WebhookPayload;
    try {
      payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)) as WebhookPayload;
    } catch {
      return { status: 400, reason: 'not JSON' };
    }
    const event = payload?.data?.contentEvent;
    if (!event || typeof event.event !== 'string') {
      return { status: 400, reason: 'no event (Payload=event is needed)' };
    }
    const delivery = request.headers.get('X-Exponential-Delivery');
    if (delivery && remember > 0 && seen.has(delivery)) {
      return { status: 200, duplicate: true };
    }
    const name = sdkEventName(event.event);
    let ids = event.event === 'ping' ? [] : tagsForEvent(event);
    // an event that names nothing (a package event without content) may concern anything
    if (event.event !== 'ping' && ids.length === 0) {
      ids = ['ez-all'];
    }
    const tags = ids.map((tag) => prefix + tag);
    for (const tag of tags) {
      await options.revalidateTag(tag);
    }
    await options.onEvent?.(event, { name, tags, delivery });
    // remembered only once it was handled: a retry after a failure revalidates again
    if (delivery && remember > 0) {
      seen.add(delivery);
      if (seen.size > remember) {
        const oldest = seen.values().next().value;
        if (oldest !== undefined) {
          seen.delete(oldest);
        }
      }
    }
    return { status: 204, tags, name };
  };
}
