// The final check made once for all sites: one dive switches between every published site, three times over,
// and what it holds at each site must be the same every time.
import { test } from "@playwright/test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { publishedSites } from "../../scripts/final-check-report.mjs";
import type { DiveBundle } from "../../src/species/bundle";
import { entryJson, root } from "../entries";
import { guard, openDive } from "../helpers";
import { held, installProbes, NOTHING } from "../probes";

const OUT = process.env.FINAL_CHECK_OUT!;
const ROUNDS = 3;
/** Heap growth from the second round to the last that is put down to noise, MB. */
const HEAP_SLACK = 5;

const bundles = publishedSites(root).map((id): [string, DiveBundle] => {
  const site = JSON.parse(
    readFileSync(join(root, "sites", `${id}.json`), "utf8"),
  ) as { species?: { id: string }[] };
  return [
    id,
    {
      site,
      entries: (site.species ?? []).flatMap(({ id }) =>
        existsSync(join(root, "species", `${id}.json`)) ? [entryJson(id)] : [],
      ),
    },
  ];
});

test("switching between sites leaves memory steady", async ({ page }) => {
  test.setTimeout(900_000);
  const g = guard(page);
  await installProbes(page);
  await openDive(page);
  await page.evaluate(() => {
    window.__demo!.dive!.close();
    window.__dives = [
      window.__demo!.createDive(document.getElementById("dive")!),
    ];
  });
  const cdp = await page.context().newCDPSession(page);
  /** JavaScript heap in MB, typed arrays included, after a thorough collection (as tests/embed.spec.ts does). */
  const heap = async () => {
    await page.evaluate(() => {
      window.__probe.devices.length = 0;
      window.__probe.destroyedDevices = 0;
    });
    await cdp.send("HeapProfiler.takeHeapSnapshot");
    await cdp.send("HeapProfiler.collectGarbage");
    const h = (await cdp.send("Runtime.getHeapUsage")) as {
      usedSize: number;
      backingStorageSize?: number;
    };
    return (h.usedSize + (h.backingStorageSize ?? 0)) / 1e6;
  };

  const first: Record<string, Awaited<ReturnType<typeof held>>> = {};
  const faults: string[] = [],
    heapMB: number[] = [];
  for (let round = 1; round <= ROUNDS; round++) {
    for (const [id, bundle] of bundles) {
      await page.evaluate(async (b) => {
        await window.__dives[0].load(b);
        window.__dives[0].start();
        await new Promise((r) => setTimeout(r, 800));
      }, bundle);
      // the device count is of those not destroyed since the last heap reading, so it is left out
      const now = { ...(await held(page)), devices: 0 };
      first[id] ??= now;
      for (const [what, value] of Object.entries(now)) {
        const was = first[id][what as keyof typeof now];
        if (value !== was)
          faults.push(
            `${id}, round ${round}: ${what} ${value}, ${was} the first time`,
          );
      }
    }
    heapMB.push(await heap());
    console.log(
      `round ${round}: heap ${heapMB.at(-1)!.toFixed(1)} MB, ${faults.length} differences`,
    );
  }
  if (heapMB.at(-1)! - heapMB[1] > HEAP_SLACK)
    faults.push(
      `the JavaScript heap grew from ${heapMB[1].toFixed(0)} MB after round 2 to ${heapMB.at(-1)!.toFixed(0)} MB after round ${ROUNDS}`,
    );
  await page.evaluate(() => window.__dives[0].close());
  await page.waitForTimeout(500);
  const left = { ...(await held(page)), devices: 0 };
  const closed =
    JSON.stringify(left) === JSON.stringify({ ...NOTHING, devices: 0 })
      ? "nothing held"
      : `still held: ${JSON.stringify(left)}`;
  if (closed !== "nothing held") faults.push(`after closing, ${closed}`);
  faults.push(...g.problems.map((p) => `while switching: ${p}`));

  const file = join(OUT, "once.json");
  const kept = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  writeFileSync(
    file,
    JSON.stringify({
      ...kept,
      memory: {
        sites: bundles.length,
        rounds: ROUNDS,
        heapMB,
        closed,
        faults,
        commit: process.env.FINAL_CHECK_COMMIT,
      },
    }),
  );
});
