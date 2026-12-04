# 04: Outcomes, prefixes and every kind of event

**Shows:** `createRevalidator()`, `RevalidateOutcome`, the options `tagPrefix`, `onEvent` and `rememberDeliveries`, and
what each event kind revalidates.

```bash
npm run build && npm run examples -- 04
```

| Event | Revalidated tags (before the prefix) | `name` |
|---|---|---|
| `publish`, `update`, `hide`, `reveal`, `trash`, `delete` | `c<object>`, `l<node>`, `pl<parent>`, `l<parent>` | `content.published`, `node.hidden` ... |
| `move` | as above, with the old and the new parent | `node.moved` |
| `clear` | `ez-all` | `cache.cleared` |
| a package event without ids (`shop.order.paid`) | `ez-all` | the kind itself |
| `ping` | none | `webhook.ping` |

A `revalidateTag` (or `onEvent`) that throws makes the route throw, so Next.js answers 500 and Exponential retries.
The failed delivery is not remembered, so the retry is processed.
