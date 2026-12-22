// The live step: makes every request the build needs and keeps it in the cache. `npm run catalogue:fetch`.
// Cached requests are not made again; --retry-failed asks again for those a server refused.
import { makeGet } from "./cache.mjs";
import { collect, options } from "./collect.mjs";
import { SITES } from "./sites.mjs";

const { only, cache, retryFailed } = options();
const get = makeGet({ dir: cache, live: true, retryFailed });
for (const site of SITES) {
  if (only && !only.includes(site.id)) continue;
  const { facts, missing } = await collect(site, get);
  console.log(`${site.id}: ${facts.length} facts`);
  for (const m of missing) console.log(`  ${m.source}: ${m.reason}`);
}
