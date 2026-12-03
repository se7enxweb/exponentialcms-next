# How revalidation works

1. A query answer carries `X-Exponential-Cache-Tags` (`ez-all c312 ct16 s1 l868 pl556 p2 p556 p868`);
   `client.execute()` returns them as `cacheTags`.
2. A cached function tags its entry with them (`cacheTag(...tagsOf(result))`).
3. An editor publishes. Exponential writes the event to its journal; the cronjob part `graphqlwebhooks` (or an
   expqueue worker, with `Delivery=queue`) POSTs it to the route, signed.
4. The route verifies it and revalidates `c312`, `l868`, `pl556` and `l556`: every entry that showed the object, the
   location, or a list below its parent.
5. A whole cache clear on the site sends `clear`; the route revalidates `ez-all`, which every entry carries.
