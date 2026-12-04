/**
 * Stand-ins for the parts of Next.js the examples need, so they run with Node alone: a revalidateTag that records
 * what it was asked, a draftMode with enable(), a cookie store, and signed webhook requests as Exponential sends them.
 * In an application these come from `next/cache`, `next/headers` and the site.
 */
import { signWebhook, type ContentEvent } from '@exponentialcms/client';

/** next/cache revalidateTag, recording every tag. */
export function fakeRevalidateTag(): { revalidateTag: (tag: string) => void; revalidated: string[] } {
  const revalidated: string[] = [];
  return { revalidateTag: (tag) => void revalidated.push(tag), revalidated };
}

/** next/headers draftMode. */
export function fakeDraftMode(): { draftMode: () => Promise<{ isEnabled: boolean; enable(): void; disable(): void }>; state: { isEnabled: boolean } } {
  const state = { isEnabled: false };
  return {
    draftMode: async () => ({
      get isEnabled() {
        return state.isEnabled;
      },
      enable: () => void (state.isEnabled = true),
      disable: () => void (state.isEnabled = false),
    }),
    state,
  };
}

/** next/headers cookies(), from a Cookie header. */
export function cookieStore(header: string): { get(name: string): { name: string; value: string } | undefined } {
  const map = new Map(header.split(';').map((part) => part.trim().split('=') as [string, string]).filter(([k]) => k));
  return { get: (name) => (map.has(name) ? { name, value: map.get(name) ?? '' } : undefined) };
}

/** A webhook request exactly as Exponential sends it, signed with the secret. */
export async function webhookRequest(secret: string, event: ContentEvent, delivery: string, options: { timestamp?: number; url?: string } = {}): Promise<Request> {
  const body = JSON.stringify({ data: { contentEvent: event }, extensions: { schema: 'exp-graphql-webhook/1', webhook: 'front', delivery, attempt: 1 } });
  const timestamp = String(options.timestamp ?? Math.floor(Date.now() / 1000));
  return new Request(options.url ?? 'https://www.example.com/api/revalidate', {
    method: 'POST',
    body,
    headers: {
      'Content-Type': 'application/json',
      'X-Exponential-Webhook': 'front',
      'X-Exponential-Event': event.event,
      'X-Exponential-Event-Id': event.id,
      'X-Exponential-Delivery': delivery,
      'X-Exponential-Timestamp': timestamp,
      'X-Exponential-Signature': await signWebhook(secret, timestamp, body),
    },
  });
}
