// Writes the accuracy sheet of a wreck site: `npm run accuracy` (or `-- <site id>`).
// The researched values and their sources are read from docs/accuracy/<site>.research.json. Every built value is
// measured from the mesh and distance field the dive would draw and collide with, by src/terrain/measure.ts.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const id = process.argv[2] ?? "usat-liberty";
const at = (...p) => resolve(root, ...p);
const read = (file) => JSON.parse(readFileSync(at(file), "utf8"));
const load = async (file) => (await runnerImport(file)).module;

const { parseSite } = await load("/src/config/parse.ts");
const { buildTerrain } = await load("/src/terrain/mesh.ts");
const { measure } = await load("/src/terrain/measure.ts");

const research = read(`docs/accuracy/${id}.research.json`);
const built = measure(buildTerrain(parseSite(read(`sites/${id}.json`))));

const num = (x) => x.toFixed(1);
/** The built value, its difference from the research and the text for the table. */
function compare(row) {
  const unit = row.unit === "°" ? "°" : row.unit ? ` ${row.unit}` : "";
  let value, shown;
  if (row.measure.startsWith("part:")) {
    const part = built.parts[row.measure.slice(5)];
    if (!part) return ["**not found**", "–"];
    value = part[row.at ?? "median"];
    shown = `${num(value)}${unit} (${num(part.min)} to ${num(part.max)})`;
  } else {
    value = built[row.measure];
    shown = typeof value === "number" ? `${num(value)}${unit}` : value;
  }
  const want = row.value;
  if (want === undefined) return [shown, "–"];
  if (typeof want === "string")
    return [shown, want === value ? "none" : "**differs**"];
  if (Array.isArray(want)) {
    const off =
      value < want[0] ? value - want[0] : Math.max(value - want[1], 0);
    return [
      shown,
      off ? `${off > 0 ? "+" : ""}${num(off)}${unit}` : "within range",
    ];
  }
  let off = value - want;
  if (row.measure === "heading" || row.measure === "slopeBearing")
    off = ((off + 540) % 360) - 180;
  return [shown, `${off >= 0.05 ? "+" : ""}${num(off)}${unit}`];
}

const list = (items) => items.map((s) => `- ${s}`).join("\n");
const table = research.rows.map((row) => {
  const [shown, difference] = compare(row);
  return `| ${row.label} | ${row.researched} | ${shown} | ${difference} | ${row.sources} |`;
});
const clear = Object.entries(built.clearances)
  .map(([name, width]) => `| ${name} | ${num(width)} m |`)
  .join("\n");

const file = read(`sites/${id}.json`);
const ship = file.terrain.pieces.find((p) => p.type === "wreck");
const size = ([a, b, c]) => `${a} × ${b} × ${c} m`;
// Rows of guessed portholes would bury the openings that matter, so many small ones are counted in one row.
const small = (h) => h.guess && Math.min(...h.size) < 1;
const rows = (ship.holes ?? []).filter(small).length > 20;
const listed = (ship.holes ?? []).filter((h) => !rows || !small(h));
const openings = [
  "Size is along the ship × across it (keel side to deck side is up) × up from the keel. A source says that the",
  "opening is there, and at most its depth. Every size and exact place is a guess, as is all of a row marked guess.",
  "",
  "| Opening | Size | Where, m aft of the bow | Basis |",
  "|---|---|---|---|",
  ...listed.map(
    (h, i) =>
      `| ${h.id ?? `opening ${i + 1}`} | ${size(h.size)} | ${h.at.aft} | ${h.guess ? "guess" : h.source.includes("measured by eye, about") ? h.source : `${h.source} (size and place guessed)`} |`,
  ),
  ...(listed.length < (ship.holes?.length ?? 0)
    ? [
        `| ${ship.holes.length - listed.length} portholes | in rows | – | guess |`,
      ]
    : []),
  ...(ship.breaks?.length
    ? [
        `| break | ${ship.breaks[0].gap} m gap, both torn ends open | ${ship.breaks[0].aft} | broke in two (sourced); where is a guess |`,
      ]
    : []),
].join("\n");

const sheet = `# Accuracy sheet: ${research.title}

Written by \`npm run accuracy\` from [\`${id}.research.json\`](${id}.research.json) and the built site. Do not edit by hand.

This is an approximate reconstruction from plans, photos and written descriptions, not an exact replica. "Built" values are measured
from the generated surface and distance field, not copied from the site file. For a part, the depth is the middle
one of its surface, with its shallowest and deepest in brackets. A difference of "within range" means the built
value lies inside what the sources give.

${research.basis ? `${list(research.basis)}\n\n` : ""}| What | Researched | Built | Difference | Source |
|---|---|---|---|---|
${table.join("\n")}

The researched facts were gathered ${research.gathered ?? "for issue #6, retrieved 2026-12-22"}.

## Openings

${openings}

## Ways through, narrowest width

| Opening | Width |
|---|---|
${clear}

## Where the sources disagree

${list(research.disagreements)}

## Open questions

${list(research.open)}

## What is guessed

${list(research.guesses)}

## Where the reconstruction is weak

${list(research.weak)}

## Credits

${list(research.credits)}
`;
writeFileSync(at(`docs/accuracy/${id}.md`), sheet);
console.log(sheet.split("## Ways")[0]);
