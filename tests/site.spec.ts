// Loading a site: the configuration drives the page, the reef and the swim.
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import {
  busy,
  capturesDir,
  expectNoExtraRequests,
  guard,
  openDive,
  openFast,
  pass,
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
  await openFast(page);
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
  await page.locator("#menu-btn").click();
  await page.locator('#bars button[data-m="5"]').click();
  await expect(page.locator("#note")).toHaveText(
    "June: 0 iNaturalist records. Monsoon season, when the park normally closes.",
  );
  expect(await generated(page)).toMatchObject({
    id: "richelieu-rock",
    start: { x: -1, depth: 21, z: 3, yaw: -0.35, pitch: 0.24 },
    boundary: { radius: 66 },
  });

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
  // It lists no species, so it has none.
  expect(await page.evaluate(() => window.__zoo.length)).toBe(0);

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

  // Past the boundary the diver is asked to turn back, and is not stopped.
  await expect(page.locator("#turn")).toHaveClass(/\boff\b/);
  await page.evaluate(() => {
    window.__cam.p = [500, -10, 0];
  });
  await busy(page, 600);
  await expect(page.locator("#turn")).not.toHaveClass(/\boff\b/);
  expect((await readDive(page)).position[0]).toBeGreaterThan(499);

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
    'Could not start: Unknown site "atlantis". Sites in this build: darwin-arch, donator, fujikawa-maru, james-eagan-layne, minimal, piece-garden, richelieu-rock, ss-president-coolidge, ss-thistlegorm, ss-yongala, um-el-faroud, usat-liberty, uss-spiegel-grove, whalers-cove, zenobia.',
  );
});

/**
 * The built page with configuration values changed, the way an edited site file would build.
 * The bundled sites are object literals in its script.
 */
async function edited(
  page: Page,
  ...changes: [RegExp, string][]
): Promise<string> {
  // The page's first script loads the dive, and the sites with it, from a script of its own.
  const src = readdirSync(resolve("dist/assets")).find((f) =>
    /^page-.*\.js$/.test(f),
  );
  if (!src) throw new Error("No script with the sites found in dist/assets");
  let script = readFileSync(resolve("dist/assets", src), "utf8");
  for (const [from, to] of changes) {
    expect(
      script.match(new RegExp(from, "g")),
      `${from} in the build`,
    ).toHaveLength(1);
    script = script.replace(from, () => to);
  }
  // Served in place of the real one: a page opened from disk may not load module scripts.
  await page.route(`**/${basename(src)}`, (r) =>
    r.fulfill({ contentType: "application/javascript", body: script }),
  );
  return base;
}

test("an unsupported version is explained on the page", async ({ page }) => {
  const url = await edited(page, [
    /schemaVersion: 1,(\s+)id: "minimal"/,
    'schemaVersion: 7, id: "minimal"',
  ]);
  await page.goto(`${url}?site=minimal`);
  await expect(page.locator("#msg")).toHaveText(
    "Could not start: Unsupported site configuration version 7. This build reads version 1.",
  );
});

test("an edited configuration changes the reef", async ({ page }) => {
  const g = guard(page);
  await openFast(page, `${base}?site=minimal`);
  const before = built(g.logs);
  g.logs.length = 0;
  // Crest at 30 m: too deep for any anemone.
  const deep = await edited(
    page,
    [/"sand": \{ "depth": 18 \}/, '"sand": { "depth": 34 }'],
    [/"crest": \{ "depth": 7 \}/, '"crest": { "depth": 30 }'],
  );
  await openFast(page, `${deep}?site=minimal`);
  expect(built(g.logs)).not.toBe(before);
  expect(built(g.logs)).toMatch(/corals \(\d+,\d+,0,/);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("soft corals and sea fans grow only where the site lists them", async ({
  page,
}) => {
  const g = guard(page);
  await openFast(page, `${base}?site=minimal`);
  expect(built(g.logs)).toMatch(/corals \(0,0,[1-9]/);
  g.logs.length = 0;
  const soft = await edited(page, [
    /name: "Minimal reef",/,
    'name: "Minimal reef", corals: [{ id: "dendronephthya", kind: "soft-coral", name: "Pink Broccoli", scientificName: "Dendronephthya sp.", records: 3, source: "test" }],',
  ]);
  await openFast(page, `${soft}?site=minimal`);
  expect(built(g.logs)).toMatch(/corals \([1-9]\d*,0,[1-9]/);
  // Its label and count come from that list, not from the species data.
  await openFast(page, `${soft}?site=minimal&coral=broccoli`);
  await pass(page, 1500);
  await expect(page.locator("#label b")).toHaveText("Pink Broccoli");
  await expect(page.locator("#label small")).toHaveText(
    "3 iNaturalist records here",
  );
  await expect(page.locator("#log b")).toHaveText("1 of 1 species found");
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("species labels and the log count use the site's own lists", async ({
  page,
}) => {
  // ?fish= puts one species in the crosshair.
  await openFast(page, `${base}?fish=ocellaris`);
  await pass(page, 1500);
  await expect(page.locator("#label b")).toHaveText("Ocellaris Anemonefish");
  await expect(page.locator("#label small")).toHaveText(
    "12 iNaturalist records here",
  );
  await expect(page.locator("#log b")).toHaveText("1 of 196 species found");
});
