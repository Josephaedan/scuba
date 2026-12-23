// The report of what each site has, what it lacks and where the sources disagree.
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The disagreements found by comparing with guide pages by hand, from the table that records them. */
const BY_HAND = readFileSync(
  join(import.meta.dirname, "..", "..", "docs", "catalogue-handcheck.md"),
  "utf8",
)
  .split("\n")
  .map((line) => line.split("|").map((cell) => cell.trim()))
  .filter((cells) => cells[4] === "**disagrees**");
const mean = (row) => {
  const v = row.filter((x) => x !== null);
  return v.reduce((a, b) => a + b, 0) / v.length;
};
const months = (row) => {
  const n = row.filter((x) => x !== null).length;
  // Mostly one figure from a guide, repeated: a mean would make it look like a monthly record.
  if (n === 12 && row.every((x) => x === row[0]))
    return `the same every month, ${row[0].toFixed(1)}`;
  return `${n}/12 months, mean ${mean(row).toFixed(1)}`;
};

/** What a site should have, and how to show it. */
const WANTED = [
  [
    "position",
    (r) => r.location.find((l) => l.latitude !== undefined && !l.of),
    (l) =>
      `${l.latitude.toFixed(4)}, ${l.longitude.toFixed(4)}${l.note?.startsWith("approximate") ? " (approximate)" : ""}`,
  ],
  [
    "maximum depth",
    (r) => r.depth.find((d) => d.kind === "max" && !d.of),
    (d) => `${d.metres} m`,
  ],
  [
    "charted seabed depth (approximate)",
    (r) => r.depth.find((d) => d.kind === "charted-seabed" && !d.of),
    (d) => `${d.metres} m`,
  ],
  [
    "description",
    (r) => r.text.find((t) => t.kind === "description"),
    () => "yes",
  ],
  ["hazards", (r) => r.text.find((t) => t.kind === "hazards"), () => "yes"],
  [
    "temperature by month",
    (r) => r.temperature[0],
    (t) => `${months(t.celsius)} °C`,
  ],
  [
    "visibility by month",
    (r) => r.visibility[0],
    (v) =>
      `${months(v.metres)} m${v.licence === "ESA-CCI-free-and-open" ? " (satellite estimate)" : ""}`,
  ],
  ["season notes", (r) => r.season[0], () => "yes"],
  [
    "values of separate wrecks",
    (r) => {
      const found = [...r.depth, ...r.location].filter((f) => f.of);
      return found.length && found;
    },
    (found) => [...new Set(found.map((f) => f.of))].sort().join(", "),
  ],
  [
    "sightings by month",
    (r) => r.records[0],
    (c) => `${c.counts.reduce((a, b) => a + b)} observations`,
  ],
  ["species", (r) => r.species.length && r.species, (s) => `${s.length}`],
  [
    "plants (kelp)",
    (r) => r.vegetation.length && r.vegetation,
    (s) => `${s.length}`,
  ],
  [
    "animal sizes and depth ranges",
    (r) => r.traits.length && r.traits,
    (s) => `${s.length} species`,
  ],
  ["waves by month", (r) => r.waves[0], (w) => `${months(w.heightM)} m`],
  [
    "wind by month",
    (r) => r.wind[0],
    (w) => `${months(w.metresPerSecond)} m/s`,
  ],
  [
    "tropical storms by month",
    (r) => r.storms[0],
    (s) => `${s.daysPerYear.reduce((a, b) => a + b).toFixed(1)} days a year`,
  ],
];

/** The region files read together: corrections first, so that a hand-made row is the one shown. */
const REGION_ORDER = ["corrections", "cc-by", "open", "cc-by-nc"];
const REGION_WANTED = [
  ["where it is", "area", (a) => a.summary],
  ["temperature by month", "temperature", (t) => `${months(t.celsius)} °C`],
  ["visibility by month", "visibility", (v) => `${months(v.metres)} m`],
  ["waves by month", "waves", (w) => `${months(w.heightM)} m`],
  [
    "tropical storms by month",
    "storms",
    (s) => `${s.daysPerYear.reduce((a, b) => a + b).toFixed(1)} days a year`,
  ],
  ["season notes", "season", () => "yes"],
];

/** How a value was come by. */
const origin = (f) =>
  f.guess
    ? "guess"
    : f.licence === "facts"
      ? "by hand"
      : new URL(f.source).host;

function regionReport(regions, fresh) {
  const out = [];
  for (const { files } of regions) {
    const ordered = REGION_ORDER.flatMap((g) =>
      files.filter((f) => f.group === g),
    );
    const first = (section) => ordered.find((f) => f[section])?.[section][0];
    const head = files.find((f) => f.sites);
    out.push(
      `## Region: ${files[0].name}`,
      "",
      `Listed sites: ${head.sites.join(", ")}.`,
      "",
      "| Value | Preferred | From |",
      "|---|---|---|",
    );
    const lacking = [];
    const wide = [];
    // Waves and storms have no meaning where every listed site is fresh water. Its own temperature does.
    const inland = head.sites.every((id) => fresh.has(id));
    const never = [];
    for (const [name, section, show] of REGION_WANTED) {
      const found = first(section);
      if (!found) {
        (inland && ["waves", "storms"].includes(section)
          ? never
          : lacking
        ).push(name);
        continue;
      }
      let value = show(found);
      // Rows of single sites mean there is no figure for the region: show how far apart they are.
      if (found.of) {
        const rows = ordered.find((f) => f[section])[section];
        const key = section === "waves" ? "heightM" : "celsius";
        const years = rows.map((r) => mean(r[key]));
        value = `by site, yearly means ${Math.min(...years).toFixed(1)} to ${Math.max(...years).toFixed(1)} ${section === "waves" ? "m" : "°C"}`;
        wide.push(`${name}: ${value}`);
      }
      out.push(`| ${name} | ${value} | ${origin(found)} |`);
    }
    const species = new Set(
      ordered.flatMap((f) => (f.species ?? []).map((s) => s.id)),
    );
    if (species.size)
      out.push(`| typical species | ${species.size} | listed sites |`);
    else lacking.push("typical species");
    out.push("", `**Missing:** ${lacking.join(", ") || "nothing"}.`, "");
    if (never.length)
      out.push(`**Does not apply (fresh water):** ${never.join(", ")}.`, "");
    out.push(
      `**Sites differ widely:** ${wide.length ? wide.join("; ") : "no"}.`,
      "",
    );
  }
  return out;
}

export function report(built, regions = []) {
  const out = [
    "# Catalogue import report",
    "",
    "Written by `npm run catalogue:build`; do not edit. Each value shown is the preferred one: a correction first, then an import.",
    "A missing value is left missing. Monthly sightings are sightings, not how common an animal is.",
    "",
  ];
  for (const { site, resolved: r, missing } of built) {
    out.push(
      `## ${site.name}`,
      "",
      "| Value | Preferred | From |",
      "|---|---|---|",
    );
    const lacking = [];
    const optional = ["values of separate wrecks"];
    for (const [name, pick, show] of WANTED) {
      const found = r && pick(r);
      if (!found) {
        if (!optional.includes(name)) lacking.push(name);
        continue;
      }
      const from = [
        ...new Set(
          [found]
            .flat()
            .map((f) =>
              f.measuredFrom
                ? `${new URL(f.measuredFrom).host}, gaps guessed`
                : f.guess
                  ? "guess"
                  : f.licence === "facts"
                    ? "correction"
                    : new URL(f.source).host,
            ),
        ),
      ].join(", ");
      out.push(`| ${name} | ${show(found)} | ${from} |`);
    }
    out.push("", `**Missing:** ${lacking.join(", ") || "nothing"}.`, "");
    out.push(
      `**Sources disagree:** ${r?.conflicts.length ? "" : "no conflict found by the automatic check."}`,
    );
    for (const c of r?.conflicts ?? []) out.push(`- ${c}`);
    const hand = BY_HAND.filter((cells) => site.name.startsWith(cells[1]));
    out.push(
      "",
      `**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): ${hand.length ? "" : "nothing recorded."}`,
    );
    for (const [, , value, guide] of hand)
      out.push(`- ${value}; guide says ${guide}`);
    out.push("", "**Sources with no data:**");
    for (const m of missing) out.push(`- ${m.source}: ${m.reason}`);
    out.push("");
  }
  const fresh = new Set(
    built.filter((b) => b.site.fresh).map((b) => b.site.id),
  );
  out.push(...regionReport(regions, fresh));
  return out.join("\n");
}
