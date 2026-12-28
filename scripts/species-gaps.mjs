// Lists species that have no detailed entry in species/, ranked by how many dive-ready sites record them, then by record count.
// Dive-ready = a sites/<id>.json file with a built public/atlas-data/sites/<id>.json (run `npm run atlas:data` first).
// Species are matched on scientific name (case-insensitive), so an entry kept under a common-name id is not counted as missing.
// Usage: node scripts/species-gaps.mjs [--top N] [--per-group N] [--group <group>] [--markdown]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const top = Number(opt("top", 60));
const onlyGroup = opt("group", null);
const markdown = args.includes("--markdown");

const norm = (s) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

const have = new Set();
for (const f of fs.readdirSync(path.join(root, "species"))) {
  if (!f.endsWith(".json")) continue;
  const e = JSON.parse(fs.readFileSync(path.join(root, "species", f), "utf8"));
  if (e.scientificName) have.add(norm(e.scientificName));
}

const atlasDir = path.join(root, "public/atlas-data/sites");
const sites = fs
  .readdirSync(path.join(root, "sites"))
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.replace(/\.json$/, ""))
  .filter((id) => fs.existsSync(path.join(atlasDir, `${id}.json`)));

const gaps = new Map();
for (const site of sites) {
  const data = JSON.parse(
    fs.readFileSync(path.join(atlasDir, `${site}.json`), "utf8"),
  );
  for (const s of data.species ?? []) {
    const key = norm(s.scientificName);
    if (!key || have.has(key)) continue;
    let g = gaps.get(key);
    if (!g) {
      g = {
        scientificName: s.scientificName,
        name: s.name,
        group: s.group,
        ids: new Set(),
        sites: [],
        records: 0,
      };
      gaps.set(key, g);
    }
    g.ids.add(s.id);
    g.sites.push({ site, records: s.records ?? null });
    g.records += s.records ?? 0;
  }
}

const rows = [...gaps.values()]
  .filter((g) => !onlyGroup || g.group === onlyGroup)
  .sort(
    (a, b) =>
      b.sites.length - a.sites.length ||
      b.records - a.records ||
      a.scientificName.localeCompare(b.scientificName),
  );

const ids = (r) => [...r.ids].join(", ");
const line = (r, i, withGroup) =>
  markdown
    ? `| ${i + 1} | ${withGroup ? `${r.group} | ` : ""}${r.sites.length} | ${r.records} | *${r.scientificName}* | ${r.name} | ${ids(r)} |`
    : `${i + 1}. ${withGroup ? `[${r.group}] ` : ""}${r.sites.length} sites, ${r.records} records: ${r.scientificName} (${r.name}) [${ids(r)}]`;
const head = (withGroup) =>
  markdown
    ? [
        `| # | ${withGroup ? "Group | " : ""}Sites | Records | Species | Common name (atlas) | Atlas id |`,
        `| ---: | ${withGroup ? "--- | " : ""}---: | ---: | --- | --- | --- |`,
      ]
    : [];

const out = [];
out.push(
  `${sites.length} dive-ready sites, ${have.size} scientific names with an entry in species/, ${gaps.size} recorded species without one.`,
);
out.push("", `Overall top ${top}:`, ...head(true));
rows.slice(0, top).forEach((r, i) => out.push(line(r, i, true)));

const perGroup = Number(opt("per-group", 0));
if (perGroup > 0) {
  const byGroup = new Map();
  for (const r of rows) {
    if (!byGroup.has(r.group)) byGroup.set(r.group, []);
    byGroup.get(r.group).push(r);
  }
  for (const [group, list] of byGroup) {
    out.push(
      "",
      `${group}: ${list.length} without an entry, top ${Math.min(perGroup, list.length)}:`,
      ...head(false),
    );
    list.slice(0, perGroup).forEach((r, i) => out.push(line(r, i, false)));
  }
}
console.log(out.join("\n"));
