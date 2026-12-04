# Troubleshooting

**What this is.** Symptoms, causes and fixes for revalidation and previews with `@exponentialcms/next`. **When to use
it.** A page stays stale, a webhook is refused, or a preview does not show the draft.

Quick example, the first check: ask the site what happened to its deliveries.

```bash
./console exp:graphql:webhooks                     # end points, waiting and failed deliveries
./console exp:graphql:webhooks --log --limit=20    # each attempt with its status code
./console exp:graphql:webhooks --test=front --apply
```

## A page stays stale after a publish

| Check | How | Fix |
|---|---|---|
| did the site send a webhook? | `--log` on the site lists the delivery | the end point's `--events` must include the kind (`clear` must be named); filters (`--classes`, `--siteaccess`) may exclude it |
| is the cronjob running? | waiting deliveries in `exp:graphql:webhooks` | the site's `graphqlwebhooks` cronjob part must run |
| did the route answer 204? | status in `--log` | see the table below for 401/400/405 |
| did the tags match? | log `info.tags` in `onEvent` and the tags you pass to `cacheTag` | same `prefix`/`tagPrefix`; the function must tag with `tagsOf(result)` of **every** query it runs |
| is the page cached somewhere else? | a CDN in front of Next.js | purge the CDN too (in `onEvent`), or do not cache HTML at the CDN |
| does the page show content through a search or relation? | the event names the changed object, not the page's search | tag with `dq` and revalidate `dq` in `onEvent`, or add a lifetime |
| was it a translation? | | tags are per object, so it is revalidated; check the locale's cached function is keyed by locale |

## The route refuses deliveries

| Answer in the site's log | Cause | Fix |
|---|---|---|
| `401` `bad_signature` | the secret differs, or a proxy changes the body | compare secrets; disable body rewriting for the route |
| `401` `stale_timestamp` | clock skew over 300 s | NTP on both sides |
| `401` `missing` | a proxy strips `X-Exponential-*` headers | let them through |
| `400` `no event` | the end point uses `Payload=query` | `Payload=event` |
| `413` | a body over `maxBodyBytes` reached the route | it is not a webhook of the site, or `maxBodyBytes` is set too low |
| `405` | the handler is exported as `GET`, or a redirect turned `POST` into `GET` | export `POST`; use the final URL (redirects are not followed by the site anyway) |
| `404` | wrong path, or the route is not deployed | the URL must be the route's |
| `500` | `revalidateTag` or `onEvent` threw | your logs; the site retries |
| timeout | the app is asleep (serverless cold start) or slow | the site retries; keep `onEvent` fast |

## Previews

| Symptom | Cause | Fix |
|---|---|---|
| `400 a preview token is needed` | the token in the link is not URL-encoded, or missing | `encodeURIComponent(token)` when building the link |
| `401` | expired (default `ttl` 3600 s), or the site's secret key rotated | a new token |
| `503 the site could not check the preview token` | the app cannot reach the site (network, 5xx, rate limit, timeout) | check `EXPONENTIAL_URL` from the server; try again |
| `405 GET only` | the link is opened with another method (a form, a prefetch with `POST`) | open the link with `GET` |
| `TypeError` at start-up | an invalid `cookieName`, `path` or `maxAgeSeconds` | letters, digits, `_` and `-` for the name; an absolute path; a finite number |
| redirected to `/` instead of the page | `to` is not an absolute path of this site | `to=/the/page` |
| the published version shows | the page does not read `preview(token:)`, or draft mode is off | read the token only when `(await draftMode()).isEnabled` |
| the cookie is not kept | the app runs behind a TLS proxy and the cookie has no `Secure`, or a browser refuses a `__Host-` cookie without `Secure` | `secure: true` |
| the draft shows to everybody | a CDN cached a draft-mode page | draft mode pages are dynamic; do not let a CDN cache them (check `Cache-Control`) |

## Tags

| Symptom | Cause | Fix |
|---|---|---|
| every publish rebuilds everything | the entry has `ez-all` only: more than 128 tags, or no tags in the answer, or `nextFetch({ tags: ['ez-all'] })` | split the function; check the site sends tags (`CacheTags=enabled`); browsers need CORS `ExposedHeaders[]`, servers do not |
| `cacheTag` is not a function | your Next.js has no `"use cache"` | see [caching.md](caching.md#without-use-cache) |
