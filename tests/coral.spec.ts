import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { SPECIES } from "../src/growth/zoo";
import {
  busy,
  capturesDir,
  expectNoExtraRequests,
  guard,
  openDive,
  target,
} from "./helpers";
import { compare, freeze, holdableClock } from "./pictures";

mkdirSync(capturesDir, { recursive: true });
const base = target.split("?")[0];
// The torch is off so the far background does not flicker, and the panel hidden so only the scene is compared.
const shot = (page: Page) => page.screenshot();

test.beforeEach(({ page }) => holdableClock(page));

/** Sets the specimen's controls, waits for frames to be drawn with them, and returns the levels drawn. */
async function set(
  page: Page,
  change: {
    angle?: number;
    lodDistance?: number | null;
    still?: boolean;
    variant?: number;
  },
) {
  await page.evaluate((c) => Object.assign(window.__coral!, c), change);
  await busy(page, 400);
  return page.evaluate(() => window.__coral!.drawn);
}

for (const [alias, name, sci, seen] of [
  ["carnation", "Carnation Coral", "Dendronephthya sp.", 12],
  ["sea fan", "Giant Sea Fan", "Annella mollis", 5],
] as const) {
  test(`?coral=${alias} shows ${name} alone, labelled and logged`, async ({
    page,
  }) => {
    const g = guard(page);
    await openDive(page, `${base}?coral=${alias}&torch=0`);
    await expect(page.locator("#bv")).toHaveText("First person");
    await set(page, { angle: 0, still: true });
    await expect(page.locator("#label b")).toHaveText(name);
    await expect(page.locator("#label em")).toHaveText(sci);
    await expect(page.locator("#label small")).toHaveText(
      `${seen} iNaturalist records here`,
    );
    await expect(page.locator("#log")).toContainText(name);
    await page.screenshot({
      path: join(capturesDir, `coral-${alias.replace(" ", "-")}.png`),
    });

    // Without the panel, and with the clock held, the specimen is compared with the same view without it.
    await openDive(page, `${base}?coral=${alias}&torch=0&hud=0`);
    await freeze(page, true);
    await set(page, { angle: 0, still: true });
    const whole = await shot(page);
    const size = await page.evaluate(() => {
      const o = window.__coral!.o,
        s = o.s;
      o.s = 0; // shrunk to nothing
      return s;
    });
    await busy(page, 400);
    const empty = await shot(page);
    await page.evaluate((s) => (window.__coral!.o.s = s), size);
    const change = await compare(page, empty, whole);
    expect(change.share, "share of the view the coral covers").toBeGreaterThan(
      0.12,
    );
    if (alias === "sea fan") {
      expect(change.share, "a net has holes to see through").toBeLessThan(0.8);
      expect(change.flips, "strand edges crossed per row").toBeGreaterThan(20);
    }

    // Another individual has another shape.
    await set(page, { variant: 1 });
    const other = await shot(page);
    expect((await compare(page, whole, other)).share).toBeGreaterThan(0.06);

    expect(g.problems, "page or GPU errors").toEqual([]);
    expectNoExtraRequests(g.requests);
  });

  test(`${name} changes detail by distance through a dithered crossfade`, async ({
    page,
  }) => {
    const g = guard(page);
    await openDive(page, `${base}?coral=${alias}&torch=0&hud=0`);
    await freeze(page, true);
    const at = async (lodDistance: number) => {
      const drawn = await set(page, { angle: 0, still: true, lodDistance });
      return { drawn, image: await shot(page) };
    };
    const [[a, b], [c, d]] = await page.evaluate(
      (k) =>
        k === 0
          ? [
              [2.85, 3.15],
              [7.5, 8],
            ]
          : [
              [2.85, 3.15],
              [9.7, 10.3],
            ],
      alias === "sea fan" ? 1 : 0,
    );
    const near = await at(a - 0.5),
      again = await at(a - 0.5),
      justIn = await at(a + 0.02),
      early = await at(a + (b - a) / 4),
      half = await at((a + b) / 2),
      late = await at(b - (b - a) / 4),
      middle = await at((b + c) / 2),
      far = await at(d + 1);
    expect(near.drawn).toEqual([{ level: 0, fade: 1 }]);
    // The new level dithers in over the whole old one, then the old one dithers out.
    const shares = [early, half, late].map((x) =>
      x.drawn.map((l) => [l.level, +l.fade.toFixed(5)]),
    );
    expect(shares).toEqual([
      [
        [0, 1],
        [1, 0.5],
      ],
      [
        [0, 1],
        [1, 1],
      ],
      [
        [0, -0.5],
        [1, 1],
      ],
    ]);
    expect(middle.drawn).toEqual([{ level: 1, fade: 1 }]);
    expect(far.drawn).toEqual([{ level: 2, fade: 1 }]);

    // No pop: stepping into the band changes hardly more than the picture's own flicker, far less than
    // swapping one level for the other does.
    const noise = (await compare(page, near.image, again.image)).share,
      step = (await compare(page, near.image, justIn.image)).share,
      halfway = (await compare(page, near.image, half.image)).share,
      swap = (await compare(page, near.image, middle.image)).share;
    expect(swap, "the two levels do differ").toBeGreaterThan(noise + 0.02);
    expect(step).toBeLessThan(noise + (swap - noise) * 0.2);
    expect(halfway).toBeLessThan(swap);
    expect(g.problems, "page or GPU errors").toEqual([]);
  });
}

// One species of every family: each can be shown alone, by its id, and is named and logged.
const families = [...new Map(SPECIES.map((s) => [s.family, s.data])).values()];

test("the corals have 27 families", () => {
  expect(families).toHaveLength(27);
});

// In parts, so that they can run side by side.
const PARTS = 4;
for (let part = 0; part < PARTS; part++)
  test(`?coral= shows every coral family alone, labelled and logged (${part + 1} of ${PARTS})`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const g = guard(page);
    for (const { id, name } of families.filter((_, i) => i % PARTS === part)) {
      await openDive(page, `${base}?coral=${id}&torch=0`);
      // The site may spell the name with other capitals.
      const said = new RegExp(name, "i");
      await expect(page.locator("#label b"), id).toHaveText(said);
      await expect(page.locator("#log"), id).toContainText(said);
      expect(
        await page.evaluate(() => window.__reef.species(window.__coral!.o)),
        id,
      ).toBe(id);
      await page.screenshot({
        path: join(capturesDir, `coral-alone-${id}.png`),
      });
    }
    expect(g.problems, "page or GPU errors").toEqual([]);
  });

test("soft corals sway in the surge", async ({ page }) => {
  const g = guard(page);
  await openDive(page, `${base}?coral=carnation&torch=0&hud=0&t=2`);
  // At two different moments: the same coral held rigid and left to the water differ.
  for (let i = 0; i < 2; i++) {
    await busy(page, 1500);
    await freeze(page, true);
    await set(page, { angle: 0, still: true });
    const rigid = await shot(page);
    await set(page, { angle: 0, still: false });
    const bent = await shot(page);
    expect((await compare(page, rigid, bent)).share).toBeGreaterThan(0.02);
    await freeze(page, false);
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("corals on the reef are labelled at arm's length, and individuals differ", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page, `${base}?view=first`);
  const forms = await page.evaluate(() =>
    ["dendronephthya", "annella-mollis"].map((id) => {
      const all = window.__reef.added.filter(
        (o) => window.__reef.species(o) === id,
      );
      return {
        colours: new Set(all.map((o) => o.own!.join())).size,
        sizes: new Set(all.map((o) => o.s.toFixed(1))).size,
      };
    }),
  );
  // each has a shade of its own
  for (const f of forms) expect(f.colours).toBeGreaterThan(20);
  for (const f of forms) expect(f.sizes).toBeGreaterThan(5);

  // Hover in front of a large sea fan, about a metre from it, and look straight at it.
  const eye = await page.evaluate(() => {
    for (const o of window.__reef.added) {
      if (
        window.__reef.species(o) !== "annella-mollis" ||
        o.s < 1.6 ||
        o.p[1] < -27
      )
        continue;
      const centre = o.p.map((x, i) => x + o.u[i] * o.s * 0.4),
        h = Math.hypot(o.u[0], o.u[2]);
      if (h < 0.3) continue;
      const out = [o.u[0] / h, 0, o.u[2] / h],
        e = centre.map((x, i) => x + out[i] * 1.3);
      if (window.__t.smp(e) < 0.9) continue;
      window.__cam.p = [...e];
      window.__cam.v = window.__s.v = [0, 0, 0];
      window.__cam.yaw = window.__s.yaw = Math.atan2(-out[0], out[2]);
      window.__cam.pit = 0;
      return e;
    }
    throw new Error("no sea fan with open water in front");
  });
  await busy(page, 1500);
  await expect(page.locator("#label b")).toHaveText(
    /Giant Sea Fan|Carnation Coral/,
  );
  expect(eye).toHaveLength(3);
  expect(g.problems, "page or GPU errors").toEqual([]);
});
