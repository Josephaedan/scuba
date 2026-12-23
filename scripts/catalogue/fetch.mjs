// The live step: makes every request the build needs and keeps it in the cache. `npm run catalogue:fetch`.
// Cached requests are not made again; --retry-failed asks again for those a server refused.
import { makeGet } from "./cache.mjs";
import { collect, options } from "./collect.mjs";
import { SITES } from "./sites.mjs";

const { only, cache, retryFailed } = options();
const get = makeGet({ dir: cache, live: true, retryFailed });
// Sites side by side: each host still gets one request at a time, at its own pace.
await Promise.all(
  SITES.filter((s) => !only || only.includes(s.id)).map(async (site) => {
    const { facts, missing } = await collect(site, get);
    console.log(
      [
        `${site.id}: ${facts.length} facts`,
        ...missing.map((m) => `  ${m.source}: ${m.reason}`),
      ].join("\n"),
    );
  }),
);
