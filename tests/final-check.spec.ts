// The report of the final check (`npm run final-check`), made from results that are already on disk.
import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./entries";

const result = (site: string, over: Record<string, unknown> = {}) => ({
  site,
  commit: "0000000",
  loads: [{ slot: "afternoon", ms: 3000 }],
  views: [{ slot: "afternoon", name: "start", fps: 90 }],
  problems: [],
  swim: {
    seconds: 40,
    metres: 100,
    closest: 0.6,
    belowFloor: 0,
    uncovered: 0,
    stuck: [],
    routes: [],
  },
  determinism: { differs: [] },
  pictures: [],
  ...over,
});

test("the report names the sites checked and missing, and lists faults worst first", ({}, info) => {
  const out = info.outputPath("check");
  mkdirSync(join(out, "sites"), { recursive: true });
  const write = (r: ReturnType<typeof result>) =>
    writeFileSync(join(out, "sites", `${r.site}.json`), JSON.stringify(r));
  write(
    result("usat-liberty", {
      views: [{ slot: "night", name: "bridge", fps: 41.2 }],
      loads: [{ slot: "afternoon", ms: 9000 }],
    }),
  );
  write(
    result("darwin-arch", {
      problems: ["night: console.error: GPU: bad bind group"],
    }),
  );
  execFileSync("node", ["scripts/final-check.mjs", "--report", "--out", out], {
    cwd: root,
  });

  const report = JSON.parse(readFileSync(join(out, "report.json"), "utf8"));
  expect(report.sites.map((s: { site: string }) => s.site)).toEqual([
    "darwin-arch",
    "usat-liberty",
  ]);
  expect(report.missing).toContain("zenobia");
  expect(report.missing).not.toContain("minimal");
  expect(report.missing).not.toContain("piece-garden");
  expect(report.missing).toHaveLength(9);
  expect(report.faults.map((f: { site: string }) => f.site)).toEqual([
    "darwin-arch",
    "usat-liberty",
    "usat-liberty",
  ]);
  expect(report.faults[1].text).toContain("41.2 fps");
  expect(report.faults[2].text).toContain("9.0 s");
  expect(report.config.sites).toBe(11);
  expect(report.config.meanBytes).toBeGreaterThan(1000);

  const md = readFileSync(join(out, "report.md"), "utf8");
  expect(md.indexOf("bad bind group")).toBeLessThan(md.indexOf("41.2 fps"));
  // results of another commit are marked as such
  expect(md).toContain("0000000");
});
