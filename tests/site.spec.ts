// Loading a site: the configuration drives the page, the reef and the swim.
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  busy,
  capturesDir,
  expectNoExtraRequests,
  guard,
  openDive,
  readDive,
  target,
} from "./helpers";

mkdirSync(capturesDir, { recursive: true });

const base = target.split("?")[0];
const built = (logs: string[]) =>
  (logs.find((l) => l.startsWith("built in")) ?? "").replace(/in \d+ ms/, "");
const generated = (page: Page) => page.evaluate(() => window.__site);

test("Richelieu Rock is the default and comes from its configuration", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page);
  await expect(page).toHaveTitle("Richelieu Rock dive");
  await expect(page.locator("h1")).toHaveText("Richelieu Rock, Thailand");
  await expect(page.locator("#c")).toHaveAttribute(
    "aria-label",
    "3D underwater view of Richelieu Rock",
  );
  await expect(page.locator("#tmp")).toHaveText("29.0°C");
  await expect(page.locator("#note")).toHaveText(
    "February: 282 iNaturalist records. Normal dive season.",
  );
  const bar = page.locator('#bars button[data-m="1"]');
  await expect(bar).toHaveAttribute("aria-label", "February, 282 sightings");
  await expect(bar.locator("i")).toHaveAttribute("style", "height:26px");
  await page.locator('#bars button[data-m="5"]').click();
  await expect(page.locator("#note")).toHaveText(
    "June: 0 iNaturalist records. Monsoon season, when the park normally closes.",
  );
  expect(await generated(page)).toMatchObject({
    id: "richelieu-rock",
    start: { x: -1, depth: 21, z: 3, yaw: -0.35, pitch: 0.24 },
    boundary: { radius: 66 },
  });

  // The site's species list agrees with the fish the demo spawns.
  const zoo = await page.evaluate(() =>
    window.__zoo.map((f) => ({
      id: f.name.toLowerCase().replace(/[^a-z]+/g, "-"),
      records: f.seen,
    })),
  );
  const listed = await page.evaluate(() =>
    window.__site.species!.map(({ id, records }) => ({ id, records })),
  );
  const byId = (a: { id: string }, b: { id: string }) =>
    a.id.localeCompare(b.id);
  expect(listed.sort(byId)).toEqual(zoo.sort(byId));
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("a minimal configuration loads with generated defaults and can be swum", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page, `${base}?site=minimal`);
  await expect(page).toHaveTitle("Minimal reef dive");
  await expect(page.locator("h1")).toHaveText("Minimal reef");
  await expect(page.locator("#tmp")).toHaveText("–");
  await expect(page.locator("#note")).toHaveText(
    "February: no sighting records.",
  );
  expect(built(g.logs)).toMatch(/\d+ reef triangles/);
  expect(built(g.logs)).not.toMatch(/286678/);
  const first = await generated(page);

  await busy(page, 2000);
  const start = await readDive(page);
  expect(start.depth).toBeCloseTo(first.start.depth, 0);
  expect(
    await page.evaluate(() => window.__t.smp(window.__cam.p)),
    "metres from rock at the start",
  ).toBeGreaterThan(0.75);
  await page.keyboard.down("KeyW");
  await busy(page, 3000);
  await page.keyboard.up("KeyW");
  const after = await readDive(page);
  expect(
    Math.hypot(...after.position.map((x, i) => x - start.position[i])),
    "metres moved after holding W",
  ).toBeGreaterThan(0.5);
  await page.screenshot({ path: join(capturesDir, "minimal.png") });

  // The boundary holds the diver in.
  await page.evaluate(() => {
    window.__cam.p = [500, -10, 0];
  });
  await busy(page, 600);
  const [x, , z] = (await readDive(page)).position;
  expect(Math.hypot(x, z)).toBeLessThanOrEqual(first.boundary.radius + 0.001);

  // The same site is generated on every visit.
  await page.reload();
  await page.waitForFunction(() => window.__ready === 1);
  expect(await generated(page)).toEqual(first);
  expect(g.problems, "page or GPU errors").toEqual([]);
  expectNoExtraRequests(g.requests);
});

test("an unknown ?site= says which sites exist", async ({ page }) => {
  await page.goto(`${base}?site=atlantis`);
  await expect(page.locator("#msg")).toHaveText(
    'Could not start: Unknown site "atlantis". Sites in this build: minimal, richelieu-rock.',
  );
});

/**
 * A copy of the built page with configuration values changed, the way an edited site file would build.
 * The bundled sites are object literals in the inline script.
 */
function edited(name: string, ...changes: [RegExp, string][]): string {
  let html = readFileSync(resolve("dist/index.html"), "utf8");
  for (const [from, to] of changes) {
    expect(
      html.match(new RegExp(from, "g")),
      `${from} in the build`,
    ).toHaveLength(1);
    html = html.replace(from, () => to);
  }
  const file = resolve(capturesDir, "..", name);
  writeFileSync(file, html);
  return pathToFileURL(file).href;
}

test("an unsupported version is explained on the page", async ({ page }) => {
  const url = edited("version.html", [
    /schemaVersion: 1,(\s+)id: "minimal"/,
    'schemaVersion: 7, id: "minimal"',
  ]);
  await page.goto(`${url}?site=minimal`);
  await expect(page.locator("#msg")).toHaveText(
    "Could not start: Unsupported site configuration version 7. This build reads version 1.",
  );
});

test("an edited configuration changes the reef, even one with no room for anemones", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page, `${base}?site=minimal`);
  const before = built(g.logs);
  g.logs.length = 0;
  // Crest at 30 m: too deep for any anemone, so there is nowhere for anemonefish to live.
  const deep = edited(
    "deep.html",
    [/"sand": \{ "depth": 18 \}/, '"sand": { "depth": 34 }'],
    [/"crest": \{ "depth": 7 \}/, '"crest": { "depth": 30 }'],
  );
  await openDive(page, `${deep}?site=minimal`);
  expect(built(g.logs)).not.toBe(before);
  expect(built(g.logs)).toMatch(/corals \(\d+,\d+,0,/);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("species labels and the log count use the site's own records", async ({
  page,
}) => {
  // ?fish= puts one species in the crosshair.
  const cases = [
    ["richelieu-rock", "14 iNaturalist records here", "1 of 27 species found"],
    ["minimal", "Not in the records for this site", "1 of 22 species found"],
  ];
  for (const [site, records, total] of cases) {
    await openDive(page, `${base}?site=${site}&fish=ocellaris`);
    await busy(page, 1500);
    await expect(page.locator("#label b")).toHaveText("Ocellaris Anemonefish");
    await expect(page.locator("#label small")).toHaveText(records);
    await expect(page.locator("#log b")).toHaveText(total);
  }
});
