/**
 * The route that receives Exponential's webhooks and revalidates the Next.js cache by the cache tags of the event.
 *
 *   // app/api/revalidate/route.ts
 *   import { revalidateTag } from 'next/cache';
 *   import { createRevalidateHandler } from '@exponentialcms/next';
 *   export const POST = createRevalidateHandler({ secret: process.env.EXPONENTIAL_WEBHOOK_SECRET!, revalidateTag });
 */

import { sdkEventName, tagsForEvent, verifyWebhook, type ContentEvent, type WebhookPayload } from '@exponentialcms/client';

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
}

/** What the route answered, for tests and logs. */
export type RevalidateOutcome =
  | { status: 204; tags: string[]; name: string }
  | { status: 200; duplicate: true }
  | { status: 400 | 401 | 405; reason: string };

/** A Request handler for a route (App Router: export const POST = ...). */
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

/** The same as createRevalidateHandler(), returning what it did instead of a Response. */
export function createRevalidator(options: RevalidateOptions): (request: Request) => Promise<RevalidateOutcome> {
  if (!options.secret) {
    throw new TypeError('createRevalidateHandler needs the signing secret of the end point');
  }
  const remember = Math.max(0, options.rememberDeliveries ?? 1000);
  const seen = new Set<string>();
  const prefix = options.tagPrefix ?? '';
  return async (request) => {
    if (request.method !== 'POST') {
      return { status: 405, reason: 'POST only' };
    }
    const body = await request.text();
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
      payload = JSON.parse(body) as WebhookPayload;
    } catch {
      return { status: 400, reason: 'not JSON' };
    }
    const event = payload?.data?.contentEvent;
    if (!event || typeof event.event !== 'string') {
      return { status: 400, reason: 'no event (Payload=event is needed)' };
    }
    const delivery = request.headers.get('X-Exponential-Delivery');
    if (delivery && remember > 0) {
      if (seen.has(delivery)) {
        return { status: 200, duplicate: true };
      }
      seen.add(delivery);
      if (seen.size > remember) {
        const oldest = seen.values().next().value;
        if (oldest !== undefined) {
          seen.delete(oldest);
        }
      }
    }
    const name = sdkEventName(event.event);
    const tags = event.event === 'ping' ? [] : tagsForEvent(event).map((tag) => prefix + tag);
    for (const tag of tags) {
      await options.revalidateTag(tag);
    }
    await options.onEvent?.(event, { name, tags, delivery });
    return { status: 204, tags, name };
  };
}
