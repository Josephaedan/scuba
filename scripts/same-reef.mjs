// Says whether this checkout builds the same reef as another one, to the last bit: the terrain, every piece of
// growth, where the fish and small animals are, and every small animal's mesh, near and far. Not part of `npm test`.
//
//   npm run build && node scripts/same-reef.mjs <other checkout, built> [--site <id>]...
//
// The other checkout is usually one of origin/main: `git worktree add ../main origin/main`, then `npm ci` and
// `npm run build` there.
import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { startDistServer } from "./serve-dist.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
if (!args[0]) throw new Error("Say which checkout to compare with.");
const other = resolve(args.shift());
const sites = [];
while (args.shift() === "--site") sites.push(args.shift());
if (!sites.length) sites.push("usat-liberty", "richelieu-rock", "whalers-cove");

/** Hashes of what a load of each site made. */
async function reefs(browser, tree) {
  const server = await startDistServer(join(tree, "dist"));
  const made = {};
  for (const site of sites) {
    const page = await browser.newPage();
    // the hull coordinates are only ever handed to the graphics card
    await page.addInitScript(() => {
      const write = GPUQueue.prototype.writeBuffer;
      window.__writes = [];
      GPUQueue.prototype.writeBuffer = function (to, at, data, ...rest) {
        if (data.byteLength > 1e6 && window.__ready !== 1)
          window.__writes.push(data);
        return write.call(this, to, at, data, ...rest);
      };
    });
    await page.goto(
      `${server.url}/dive.html?site=${site}&quality=full&loading=off`,
    );
    await page.waitForFunction(() => window.__ready === 1, null, {
      timeout: 120_000,
    });
    made[site] = await page.evaluate(async () => {
      const sha = async (data) => {
        const bytes = new Uint8Array(
          await crypto.subtle.digest("SHA-256", data),
        );
        return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
          "",
        );
      };
      // every number as its eight bytes, every field by name, in the order the pieces were placed
      const exact = async (things) => {
        const parts = [],
          number = new Float64Array(1),
          bytes = new Uint8Array(number.buffer);
        const put = (v) => {
          if (typeof v === "number") {
            number[0] = v;
            parts.push(bytes.join("."));
          } else if (ArrayBuffer.isView(v)) {
            parts.push("[");
            for (const x of v) put(x);
          } else if (v && typeof v === "object") {
            parts.push("{");
            for (const k of Object.keys(v).sort()) {
              if (v[k] === undefined) continue;
              parts.push(k);
              put(v[k]);
            }
            parts.push("}");
          } else parts.push(String(v));
        };
        for (const t of things) put(t);
        return `${things.length}:${await sha(new TextEncoder().encode(parts.join()))}`;
      };
      const { V, I } = window.__stream.mesh;
      const hull = window.__writes.find(
        (d) => d instanceof Float32Array && d.length === (V.length / 8) * 3,
      );
      return {
        terrain: `${V.length}:${await sha(V)}`,
        indices: `${I.length}:${await sha(I)}`,
        hull: hull ? await sha(hull) : "none",
        growth: await exact(window.__t.growth),
        added: await exact(window.__reef.added),
        fish: await exact(window.__t.indiv.map((f) => [f.n, f.z, f.h])),
        small: await exact(
          window.__macro.animals.map((a) => [
            a.n,
            a.z,
            a.home,
            a.perch.p,
            a.perch.up,
            a.rank,
          ]),
        ),
      };
    });
    await page.close();
  }
  server.close();
  return made;
}

/** Hashes of every small animal's mesh, near and far. */
async function meshes(tree) {
  const vite = await createServer({
    root: tree,
    configFile: false,
    logLevel: "error",
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  const { buildMacroMesh } = await vite.ssrLoadModule("/src/macro/macro.ts");
  const { speciesEntry, isMacroFamily } = await vite.ssrLoadModule(
    "/src/species/schema.ts",
  );
  const made = {};
  for (const file of readdirSync(join(tree, "species"))) {
    if (!file.endsWith(".json")) continue;
    const raw = JSON.parse(readFileSync(join(tree, "species", file), "utf8"));
    if (!isMacroFamily(raw.family)) continue;
    const entry = speciesEntry.parse(raw);
    for (const hi of [true, false]) {
      const m = buildMacroMesh(entry, hi),
        hash = createHash("sha256");
      for (const a of [new Float32Array(m.vertices), m.indices])
        hash.update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
      made[`${file.slice(0, -5)} ${hi ? "near" : "far"}`] = hash.digest("hex");
    }
  }
  await vite.close();
  return made;
}

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--enable-unsafe-webgpu", "--force-high-performance-gpu"],
});
const [a, b] = [await reefs(browser, other), await reefs(browser, root)];
await browser.close();
const [c, d] = [await meshes(other), await meshes(root)];

let differ = 0;
const compare = (what, was, is) => {
  for (const key of new Set([...Object.keys(was), ...Object.keys(is)]))
    if (was[key] !== is[key]) {
      differ++;
      console.log(`DIFFERENT ${what} ${key}: ${was[key]} -> ${is[key]}`);
    }
};
for (const site of sites) {
  compare(site, a[site], b[site]);
  console.log(
    site,
    JSON.stringify(b[site]).replace(/([0-9a-f]{12})[0-9a-f]{52}/g, "$1"),
  );
}
compare("mesh", c, d);
console.log(`${Object.keys(d).length} small-animal meshes compared`);
console.log(differ ? `${differ} difference(s)` : "The same.");
process.exit(differ ? 1 : 0);
