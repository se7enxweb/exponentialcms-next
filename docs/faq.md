# FAQ

**What this is.** Short answers about `@exponentialcms/next`. **When to use it.** Before opening an issue.

Quick example: *Do I need this package to use Exponential with Next.js?* No; the client works alone. This package
adds revalidation and previews:

```ts
import { createClient } from '@exponentialcms/client';

const plain = createClient({ url: 'https://www.example.com' });
console.log(await plain.request('{ siteaccess { name } }'));
```

**Does it support the Pages Router?** The route handlers need a Web `Request` (App Router). Add App Router routes
next to Pages Router pages; see [rendering-ssr-ssg-edge.md](rendering-ssr-ssg-edge.md#the-pages-router).

**Which Next.js versions?** The App Router of Next.js 14 and later. `"use cache"`/`cacheTag()` where your version has
them.

**Why does a publish of one article rebuild the article's parent page?** The event revalidates `pl<parent>`,
`l<parent>` and `p<parent>`: the parent page lists its children. It also revalidates `dq`, every search answer.

**Why does a cache clear on the site rebuild everything?** It sends `clear`, which revalidates `ez-all`; every entry
carries it.

**Can I revalidate paths instead of tags?** In `onEvent`, call `revalidatePath()` yourself, for example with the
event's URL alias read from the site. Tags are more precise.

**Is the webhook secret the same as an API key?** No. It only verifies webhooks; it cannot read or write content.

**How fast does a publish show?** The site's cronjob sends the webhook (its interval), then the entry rebuilds on the
next request.

**Can editors share a preview link?** Yes, until the token expires. Anyone with the link sees that draft.

**How do I leave a preview?** `export const GET = createPreviewExitHandler({ draftMode })` in
`app/api/preview/exit/route.ts`: [previews.md](previews.md#leaving-the-preview).

**Does it work on Vercel / Netlify / self-hosted?** Yes; nothing is platform-specific. The revalidate route must be
reachable from the CMS.

**Is it free?** MIT, GNU LGPL v2.1 or later, or GNU GPL v2.0 or later, at your choice (see [LICENSING.md](../LICENSING.md)).
