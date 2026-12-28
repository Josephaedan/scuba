// The report of the final check: reads what the checks left in the output folder and writes report.md and
// report.json. It opens no browser, so it can be run again at any time.
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

export const FPS_TARGET = 60;
export const LOAD_TARGET_S = 5;
/** The diver is kept this far from rock at least; closer counts as in it. */
export const CLOSEST_OK = 0.35;

/** The published sites: every file in sites/ but the smallest example and the gallery of pieces. */
export const publishedSites = (root) =>
  readdirSync(join(root, "sites"))
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -5))
    .filter((id) => id !== "minimal" && id !== "piece-garden")
    .sort();

/** What existing tests prove, so that the check does not measure it again. */
const PROVEN = [
  [
    "Every route through the Liberty, Zenobia and Donator is swum with real key presses",
    'wreck.spec "every route through the holds…", zenobia.spec "every route through MS Zenobia…", donator.spec "every route through the Donator…"',
  ],
  [
    "The routes through other wrecks are clear of the hull (sampled along each leg, no keys)",
    "james-eagan-layne.spec, fujikawa-maru.spec",
  ],
  [
    "The plates stop the diver; torchlight and fish stay on their side",
    'wreck.spec "the plates stop the diver…", "torchlight does not get through…", "fish swim inside the holds…"',
  ],
  [
    "The seabed and its growth are the same on coming back and after a reload (Richelieu Rock)",
    'streaming.spec "the seabed and its growth are the same on two loads…"',
  ],
  [
    "A second load makes the same uploads (Richelieu Rock)",
    'embed.spec "a second load gives the same reef as the first"',
  ],
  [
    "Loading and closing ten times frees everything",
    'embed.spec "ten loads and closes leave memory steady"',
  ],
  [
    "Loading again into a live dive keeps nothing of the site before",
    'embed.spec "loading one site after another into a dive keeps nothing of the old ones"',
  ],
  [
    "Memory on a long swim is steady",
    'streaming.spec "memory stays steady on a long swim…"',
  ],
];

const json = (file) => JSON.parse(readFileSync(file, "utf8"));
const read = (file) => (existsSync(file) ? json(file) : null);
const seconds = (ms) => (ms / 1000).toFixed(1) + " s";
const median = (values) => {
  const v = [...values].sort((a, b) => a - b),
    m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

/** How big the site files are: as stored, without their spaces, and compressed. */
function configSizes(root) {
  const each = publishedSites(root).map((id) => {
    const file = join(root, "sites", `${id}.json`),
      plain = JSON.stringify(json(file));
    return {
      site: id,
      bytes: statSync(file).size,
      plain: Buffer.byteLength(plain),
      gzip: gzipSync(plain).length,
    };
  });
  const mean = (key) =>
    Math.round(each.reduce((a, s) => a + s[key], 0) / each.length);
  return {
    sites: each.length,
    meanBytes: mean("bytes"),
    meanPlainBytes: mean("plain"),
    meanGzipBytes: mean("gzip"),
    each,
  };
}

/** One site's faults. The lower `rank`, the more serious. */
function faultsOf(r) {
  const faults = [];
  const fault = (rank, text, pictures = []) =>
    faults.push({ site: r.site, rank, text, pictures });
  if (r.crashed) fault(0, `the check did not finish: ${r.crashed}`);
  if (r.problems?.length)
    fault(
      1,
      `${r.problems.length} script or GPU error(s): ${[...new Set(r.problems)].slice(0, 4).join(" | ")}`,
    );
  const s = r.swim;
  if (s && s.closest < CLOSEST_OK)
    fault(
      2,
      `the swim came ${s.closest.toFixed(2)} m from rock (${CLOSEST_OK} m allowed) at ${s.closestAt?.join(", ")}`,
      s.closestPicture ? [s.closestPicture] : [],
    );
  if (s?.belowFloor)
    fault(
      2,
      `the diver was under the floor for ${s.belowFloor} frame(s), first at ${s.belowAt?.join(", ")}`,
    );
  if (s?.uncovered)
    fault(2, `ground was missing in view for ${s.uncovered} frame(s)`);
  // Where the floor comes up to the surface, the game must stop the diver before they are in it: the check
  // swims there and notes the least they came above the seabed.
  if (r.shallows && !(r.shallows.under >= CLOSEST_OK))
    fault(
      2,
      `from ${r.shallows.radius} m out (boundary ${r.shallows.boundary} m), as at ${r.shallows.at.join(", ")}, ` +
        `the seabed leaves no room under the surface, and ` +
        (r.shallows.under === undefined
          ? "it was not swum"
          : `a diver swimming there came ${r.shallows.under.toFixed(2)} m above the seabed (${CLOSEST_OK} m needed)`),
    );
  if (r.determinism?.differs.length)
    fault(3, `two loads gave different ${r.determinism.differs.join(" and ")}`);
  for (const k of s?.stuck ?? [])
    fault(
      4,
      `the swim got stuck on ${k.leg}, at ${k.at.join(", ")}, ${k.left.toFixed(1)} m short of ${k.to.join(", ")}` +
        (k.at[1] > -1 ? " (at the surface: the way on is rock or beach)" : ""),
      k.picture ? [k.picture] : [],
    );
  const slow = (r.views ?? []).filter((v) => v.fps < FPS_TARGET);
  if (slow.length) {
    const worst = slow.reduce((a, b) => (b.fps < a.fps ? b : a));
    fault(
      5,
      `under ${FPS_TARGET} fps in ${slow.length} of ${r.views.length} measurements: ` +
        slow
          .map((v) => `${v.name} ${v.slot} ${v.fps.toFixed(1)} fps`)
          .join(", "),
      worst.picture ? [worst.picture] : [],
    );
    faults.at(-1).worst = worst.fps;
  }
  if (r.loads?.length) {
    const ms = median(r.loads.map((l) => l.ms));
    if (ms > LOAD_TARGET_S * 1000) {
      fault(6, `loads in ${seconds(ms)} (median), over ${LOAD_TARGET_S} s`);
      faults.at(-1).worst = -ms;
    }
  }
  return faults;
}

export function writeReport(root, out, head) {
  const dir = join(out, "sites");
  const sites = publishedSites(root)
    .map((id) => read(join(dir, `${id}.json`)))
    .filter(Boolean);
  const missing = publishedSites(root).filter(
    (id) => !sites.some((s) => s.site === id),
  );
  const once = read(join(out, "once.json"));
  const faults = sites.flatMap(faultsOf);
  for (const text of once?.memory?.faults ?? [])
    faults.push({ site: "(switching)", rank: 2, text, pictures: [] });
  if (once?.equivalence && !once.equivalence.passed)
    faults.push({
      site: "richelieu-rock",
      rank: 1,
      text: "npm run equivalence failed",
      pictures: [],
    });
  faults.sort(
    (a, b) =>
      a.rank - b.rank ||
      (a.worst ?? 0) - (b.worst ?? 0) ||
      a.site.localeCompare(b.site),
  );
  const config = configSizes(root);
  const report = { commit: head, sites, missing, once, faults, config };
  writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 1));

  const kb = (n) => (n / 1000).toFixed(1) + " kB";
  const lines = [
    `# Final check, commit ${head}`,
    "",
    `${sites.length} of ${sites.length + missing.length} sites checked. Targets: ${FPS_TARGET} fps at 2560 wide, ${LOAD_TARGET_S} s to load.`,
    "Frame rates and load times count only if the check had the graphics card to itself (`gpu.sh 2`).",
  ];
  if (missing.length) lines.push("", `Not checked: ${missing.join(", ")}.`);
  const stale = sites.filter((s) => s.commit !== head);
  if (stale.length)
    lines.push(
      "",
      `Results of another commit: ${stale.map((s) => `${s.site} (${s.commit})`).join(", ")}.`,
    );
  lines.push(
    "",
    "## Sites",
    "",
    "| Site | Errors | Nearest rock | Stuck | Same twice | Lowest fps (start / slow views) | Load, median (first) |",
    "| --- | --- | --- | --- | --- | --- | --- |",
  );
  for (const r of sites) {
    const low = (start) => {
      const v = (r.views ?? []).filter((v) => (v.name === "start") === start);
      return v.length ? Math.min(...v.map((v) => v.fps)).toFixed(0) : "–";
    };
    lines.push(
      `| ${[
        r.site,
        r.problems?.length ?? "–",
        r.swim ? r.swim.closest.toFixed(2) + " m" : "–",
        r.swim ? r.swim.stuck.length : "–",
        r.determinism ? (r.determinism.differs.length ? "no" : "yes") : "–",
        `${low(true)} / ${low(false)}`,
        r.loads?.length
          ? `${seconds(median(r.loads.map((l) => l.ms)))} (${seconds(r.loads[0].ms)})`
          : "–",
      ].join(" | ")} |`,
    );
  }
  const swum = sites.filter((r) => r.swim);
  if (swum.length)
    lines.push(
      "",
      "Swum (autopilot, by the diver's speed, stopped by the game's own walls and floor): " +
        swum
          .map(
            (r) =>
              `${r.site} ${r.swim.metres?.toFixed(0)} m, ${r.swim.legs} of ${r.swim.planned} legs` +
              (r.swim.routeLegs
                ? ` (${r.swim.routeLegs} along wreck routes)`
                : "") +
              (r.swim.shore?.length
                ? `, ${r.swim.shore.length} leg(s) stopped at the shore and swum out again`
                : ""),
          )
          .join("; ") +
        ".",
    );
  lines.push("", "## Faults, most serious first", "");
  if (!faults.length) lines.push("None.");
  faults.forEach((f, i) =>
    lines.push(
      `${i + 1}. **${f.site}**: ${f.text}` +
        (f.pictures.length ? ` (${f.pictures.join(", ")})` : ""),
    ),
  );
  lines.push("", "## Once for all sites", "");
  if (once?.memory) {
    const m = once.memory;
    lines.push(
      `- Switching ${m.sites} sites ${m.rounds} times in one dive: held memory per site ` +
        `${m.faults.length ? "CHANGED" : "the same every round"}; JavaScript heap after each round ` +
        `${m.heapMB.map((x) => x.toFixed(0)).join(", ")} MB; after closing, ${m.closed}.`,
    );
  } else lines.push("- Switching between sites: not run.");
  lines.push(
    once?.equivalence
      ? `- \`npm run equivalence\`: ${once.equivalence.passed ? "passed" : "FAILED"}.`
      : "- `npm run equivalence`: not run.",
    `- Site configuration, mean of ${config.sites}: ${kb(config.meanBytes)} as stored, ` +
      `${kb(config.meanPlainBytes)} without spaces, ${kb(config.meanGzipBytes)} compressed ` +
      "(site file only; species entries are shared).",
    "",
    "## Proven by existing tests, not measured again",
    "",
    ...PROVEN.map(([what, where]) => `- ${what}: ${where}.`),
    "",
    "## Pictures",
    "",
    ...sites.map((r) => `- ${r.site}: ${(r.pictures ?? []).join(", ")}`),
    "",
  );
  writeFileSync(join(out, "report.md"), lines.join("\n"));
  return report;
}
