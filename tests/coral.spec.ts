import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  busy,
  capturesDir,
  expectNoExtraRequests,
  guard,
  openDive,
  target,
} from "./helpers";

mkdirSync(capturesDir, { recursive: true });
const base = target.split("?")[0];
// The torch is off so the far background does not flicker, and the panel hidden so only the scene is compared.
/** Holds or releases the dive's clock, so nothing but what the test changes differs between pictures. */
async function freeze(page: Page, on: boolean): Promise<void> {
  await page.evaluate((v) => (window.__freeze = v), on);
  await busy(page, 200);
}
const shot = (page: Page) => page.screenshot();

declare global {
  interface Window {
    /** Test only: set by the init script below to hold the frame timestamp. */
    __freeze?: boolean;
  }
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    let held: number | undefined;
    window.requestAnimationFrame = (frame) =>
      raf((t) =>
        frame(window.__freeze ? (held ??= t) : ((held = undefined), t)),
      );
  });
});

interface Change {
  /** Share of the middle of the picture that differs. */
  share: number;
  /** How often, on average, a row of the middle flips between changed and unchanged: high for a fine net. */
  flips: number;
}

/** Compares the middle of two screenshots, in the browser, so no image library is needed. */
async function compare(page: Page, a: Buffer, b: Buffer): Promise<Change> {
  return page.evaluate(
    async (urls) => {
      const [da, db] = await Promise.all(
        urls.map(async (u) => {
          const image = await createImageBitmap(await (await fetch(u)).blob());
          const c = new OffscreenCanvas(image.width, image.height).getContext(
            "2d",
          )!;
          c.drawImage(image, 0, 0);
          return c.getImageData(360, 140, 720, 500);
        }),
      );
      let changed = 0,
        flips = 0;
      for (let y = 0; y < da.height; y++) {
        let last = false;
        for (let x = 0; x < da.width; x++) {
          const i = (y * da.width + x) * 4;
          const is =
            Math.max(
              Math.abs(da.data[i] - db.data[i]),
              Math.abs(da.data[i + 1] - db.data[i + 1]),
              Math.abs(da.data[i + 2] - db.data[i + 2]),
            ) > 24;
          if (is) changed++;
          if (is !== last) flips++;
          last = is;
        }
      }
      return {
        share: changed / (da.width * da.height),
        flips: flips / da.height,
      };
    },
    [a, b].map((x) => "data:image/png;base64," + x.toString("base64")),
  );
}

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
    [0, 1].map((k) => {
      const all = window.__t.growth.filter((o) => o.k === k);
      return {
        colours: new Set(all.map((o) => o.c.join())).size,
        sizes: new Set(all.map((o) => o.s.toFixed(1))).size,
      };
    }),
  );
  expect(forms[0].colours).toBe(8);
  expect(forms[1].colours).toBe(4);
  for (const f of forms) expect(f.sizes).toBeGreaterThan(5);

  // Hover in front of a large sea fan, about a metre from it, and look straight at it.
  const eye = await page.evaluate(() => {
    for (const o of window.__t.growth) {
      if (o.k !== 1 || o.s < 1.6 || o.p[1] < -27) continue;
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
