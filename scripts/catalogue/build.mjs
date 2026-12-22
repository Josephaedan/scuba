// The offline step: writes catalogue/<site>/<group>.json and the report from the cache alone, so the same cache
// gives the same files. `npm run catalogue:build`. corrections.json is made by hand and never written here.
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { runnerImport } from "vite";
import { makeGet } from "./cache.mjs";
import { collect, options, ROOT } from "./collect.mjs";
import { report } from "./report.mjs";
import { SITES } from "./sites.mjs";

const { module: format } = await runnerImport("/catalogue/schema.ts", {
  root: ROOT,
  logLevel: "error",
});
const { only, cache, out } = options();
const get = makeGet({ dir: cache, live: false });

/** JSON with each row of numbers on one line. */
const write = (path, value) =>
  writeFileSync(
    path,
    JSON.stringify(value, null, 2).replace(
      /\[\s+(?:(?:-?[\d.]+|null),?\s+)+\]/g,
      (row) => `[${row.slice(1, -1).trim().replace(/\s+/g, " ")}]`,
    ) + "\n",
  );

for (const site of SITES) {
  if (only && !only.includes(site.id)) continue;
  const { facts, missing } = await collect(site, get);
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
writeFileSync(join(out, "REPORT.md"), report(built));
