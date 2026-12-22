// The offline step: writes catalogue/<site>/<group>.json and the report from the cache alone, so the same cache
// gives the same files. `npm run catalogue:build`. corrections.json is made by hand and never written here.
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { runnerImport } from "vite";
import { makeGet, NotFetched, writeAtomic } from "./cache.mjs";
import { collect, options, ROOT } from "./collect.mjs";
import { report } from "./report.mjs";
import { SITES } from "./sites.mjs";

const { module: format } = await runnerImport("/catalogue/schema.ts", {
  root: ROOT,
  logLevel: "error",
});
const { only, cache, out } = options();
const cached = makeGet({ dir: cache, live: false });
const absent = new Set();
const get = async (url) => {
  try {
    return await cached(url);
  } catch (error) {
    if (error instanceof NotFetched) absent.add(url);
    throw error;
  }
};

/** JSON with each row of numbers on one line. */
const write = (path, value) =>
  writeAtomic(
    path,
    JSON.stringify(value, null, 2).replace(
      /\[\s+(?:(?:-?[\d.]+|null),?\s+)+\]/g,
      (row) => `[${row.slice(1, -1).trim().replace(/\s+/g, " ")}]`,
    ) + "\n",
  );

// Everything is read before anything is written: a cache that lacks a request must not delete what an earlier
// import found.
const collected = [];
for (const site of SITES) {
  if (only && !only.includes(site.id)) continue;
  collected.push({ site, ...(await collect(site, get)) });
}
if (absent.size) {
  console.error(
    `Nothing written: the cache ${cache} lacks ${absent.size} needed request(s). Run npm run catalogue:fetch.`,
  );
  for (const url of absent) console.error(`  ${url}`);
  process.exit(1);
}
for (const { site, facts, missing } of collected) {
  const folder = join(out, site.id);
  mkdirSync(folder, { recursive: true });
  for (const group of format.GROUP_NAMES) {
    if (group === "corrections") continue;
    const path = join(folder, `${group}.json`);
    const mine = facts.filter((f) => f.group === group);
    if (!mine.length) {
      rmSync(path, { force: true });
      continue;
    }
    const file = {
      $schema: "../../schema/catalogue.v1.schema.json",
      schemaVersion: format.VERSION,
      id: site.id,
      name: site.name,
      group,
    };
    for (const section of format.SECTIONS) {
      const list = mine.filter((f) => f.section === section).map((f) => f.fact);
      if (list.length) file[section] = list;
    }
    write(path, format.FileSchema.parse(file));
  }
  write(join(folder, "missing.json"), missing);
}

/** Every built site, its files read and resolved. A file that does not match the format stops the build. */
const built = SITES.filter((s) => existsSync(join(out, s.id))).map((site) => {
  const folder = join(out, site.id);
  const read = (name) => JSON.parse(readFileSync(join(folder, name), "utf8"));
  const files = readdirSync(folder)
    .filter((f) => f !== "missing.json")
    .map((f) => {
      const file = format.FileSchema.safeParse(read(f));
      if (!file.success)
        throw new Error(`${site.id}/${f}: ${file.error.message}`);
      return file.data;
    });
  return {
    site,
    files,
    resolved: files.length ? format.resolve(files) : undefined,
    missing: read("missing.json"),
  };
});
writeAtomic(join(out, "REPORT.md"), report(built));
