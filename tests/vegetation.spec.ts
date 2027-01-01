// Vegetation and the Whalers Cove kelp forest site.
import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { PLANTS } from "../src/growth/plant-species";
import {
  busy,
  capturesDir,
  expectNoExtraRequests,
  guard,
  openDive,
  openFast,
  readDive,
  target,
} from "./helpers";
import { compare, freeze, holdableClock } from "./pictures";

mkdirSync(capturesDir, { recursive: true });
const base = target.split("?")[0];

test.beforeEach(({ page }) => holdableClock(page));

test("Richelieu Rock has no vegetation", async ({ page }) => {
  const g = guard(page);
  await openFast(page);
  const veg = await page.evaluate(() => ({
    count: window.__vegetation?.count ?? 0,
    hasCanopy: window.__vegetation?.hasCanopy ?? false,
    species: window.__vegetation?.species() ?? [],
  }));
  expect(veg).toEqual({ count: 0, hasCanopy: false, species: [] });
  expect(g.problems, "page or GPU errors").toEqual([]);
  expectNoExtraRequests(g.requests);
});

test("Whalers Cove loads with cold water, kelp vegetation, canopy, and swimmable channel", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const g = guard(page);
  await openDive(page, `${base}?site=whalers-cove&view=first&hud=0`);
  await expect(page).toHaveTitle("Whalers Cove dive");
  // Opens in clearest month (October): cold California water (~13 C).
  await expect(page.locator("#tmp")).toHaveText("13.0°C");

  const veg = await page.evaluate(() => ({
    count: window.__vegetation?.count ?? 0,
    hasCanopy: window.__vegetation?.hasCanopy ?? false,
    species: window.__vegetation?.species() ?? [],
  }));
  expect(veg.count).toBeGreaterThan(200);
  expect(veg.hasCanopy).toBe(true);
  for (const p of PLANTS) {
    expect(veg.species, `missing ${p.id}`).toContain(p.id);
  }

  await busy(page, 1800);
  // Capture 1: start view looking north up the Sand Channel.
  await page.screenshot({
    path: join(capturesDir, "whalers-cove-start.png"),
  });

  // Capture 2: looking up toward the overlapping floating canopy mat & bright teal gaps.
  await page.evaluate(() => {
    window.__cam.p = [0.0, -7.8, 6.0];
    window.__cam.yaw = 0.2;
    window.__s.yaw = 0.2;
    window.__cam.pit = 0.85;
  });
  await busy(page, 1200);
  await page.screenshot({
    path: join(capturesDir, "whalers-cove-canopy.png"),
  });

  // Capture 3: open lane view looking diagonally into the dense west kelp forest wall.
  await page.evaluate(() => {
    window.__cam.p = [0.6, -8.8, 3.0];
    window.__cam.yaw = -0.45;
    window.__s.yaw = -0.45;
    window.__cam.pit = 0.16;
  });
  await busy(page, 1200);
  await page.screenshot({
    path: join(capturesDir, "whalers-cove-forest.png"),
  });

  // Diver swims forward freely through the kelp forest without being blocked.
  const before = await readDive(page);
  await page.keyboard.down("KeyW");
  await busy(page, 2500);
  await page.keyboard.up("KeyW");
  const after = await readDive(page);
  expect(
    Math.hypot(...after.position.map((x, i) => x - before.position[i])),
    "diver should move freely through kelp",
  ).toBeGreaterThan(1.0);

  // Capture 4: shallow reef shelf with surfgrass and understory kelp.
  await page.evaluate(() => {
    window.__cam.p = [0, -5.2, -17.5];
    window.__cam.yaw = 0;
    window.__s.yaw = 0;
    window.__cam.pit = -0.25;
  });
  await busy(page, 1200);
  await page.screenshot({
    path: join(capturesDir, "whalers-cove-shelf.png"),
  });

  // Capture 5: open-lane view of giant kelp holdfasts & twisted stipes rising from rock.
  await page.evaluate(() => {
    window.__cam.p = [0.4, -10.8, 7.5];
    window.__cam.yaw = -0.9;
    window.__s.yaw = -0.9;
    window.__cam.pit = -0.12;
  });
  await busy(page, 900);
  await page.screenshot({
    path: join(capturesDir, "whalers-cove-holdfast.png"),
  });

  // Capture 6: open-lane backlit view of stipes, gas bladders and ruffled blades against canopy light.
  await page.evaluate(() => {
    window.__cam.p = [-0.8, -6.5, 5.2];
    window.__cam.yaw = 0.85;
    window.__s.yaw = 0.85;
    window.__cam.pit = 0.22;
  });
  await busy(page, 900);
  await page.screenshot({
    path: join(capturesDir, "whalers-cove-stipe-closeup.png"),
  });

  // Capture 7: looking straight down a swimming lane framed by dense mature kelp columns.
  await page.evaluate(() => {
    window.__cam.p = [0.2, -9.2, 12.5];
    window.__cam.yaw = 0.02;
    window.__s.yaw = 0.02;
    window.__cam.pit = 0.08;
  });
  await busy(page, 900);
  await page.screenshot({
    path: join(capturesDir, "whalers-cove-lane.png"),
  });

  expect(g.problems, "page or GPU errors").toEqual([]);
  expectNoExtraRequests(g.requests);
});

test("kelp moves with the swell", async ({ page }) => {
  const g = guard(page);
  await openDive(
    page,
    `${base}?site=whalers-cove&plant=macrocystis-pyrifera&torch=0&hud=0&t=1`,
  );
  await busy(page, 1200);
  await freeze(page, true);
  await page.evaluate(() => {
    window.__plant!.angle = 0;
    window.__plant!.still = true;
  });
  await busy(page, 400);
  const rigid = await page.screenshot();
  await page.evaluate(() => {
    window.__plant!.still = false;
  });
  await busy(page, 400);
  const moving = await page.screenshot();
  expect((await compare(page, rigid, moving)).share).toBeGreaterThan(0.01);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("?plant= shows a plant species alone, labelled and logged", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const g = guard(page);
  for (const p of [PLANTS[0], PLANTS.at(-1)!]) {
    await openDive(page, `${base}?site=whalers-cove&plant=${p.id}&torch=0`);
    await page.evaluate(() => {
      window.__plant!.angle = 0;
      window.__plant!.still = true;
    });
    await busy(page, 1000);
    await expect(page.locator("#label b"), p.id).toHaveText(p.name);
    await expect(page.locator("#label em"), p.id).toHaveText(p.scientificName);
    await expect(page.locator("#log"), p.id).toContainText(p.name);
    await page.screenshot({
      path: join(capturesDir, `plant-alone-${p.id}.png`),
    });
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});
