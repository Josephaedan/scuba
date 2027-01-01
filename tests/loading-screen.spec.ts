// The loading screens: the boat that sails until the dive is ready and leads down to it, and the atlas's sea.
import { expect, test, type Page } from "@playwright/test";
import { atlasTarget, busy, guard, target } from "./helpers";
import { takeCard } from "./card";

const screen = (page: Page) => page.locator(".loading");

/** Where the diver starts and looks, from the test hooks. */
const start = (page: Page) =>
  page.evaluate(() => {
    const { p, yaw, pit } = (
      window as unknown as {
        __cam: { p: number[]; yaw: number; pit: number };
      }
    ).__cam;
    return [...p, yaw, pit];
  });

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__ready === 1, null, {
    timeout: 90_000,
  });
}

test("the boat leads down to the diver, and the dive starts where it always does", async ({
  page,
}) => {
  const g = guard(page);
  const url = `${target}?site=minimal&quality=full&current=off`;
  await takeCard();
  await page.goto(`${url}&loading=off`);
  await ready(page);
  const plain = await start(page);

  await takeCard();
  await page.goto(url);
  await expect(screen(page)).toContainText("Getting the dive ready");
  await ready(page);
  // The display waits for the end of the way down, and so does the diver.
  await expect(screen(page)).toHaveCount(1);
  await expect(page.locator(".box")).toHaveClass(/arriving/);
  await busy(page, 3000);
  const waiting = await start(page);
  waiting.forEach((v, i) => expect(v).toBeCloseTo(plain[i]!, 1));
  await expect
    .poll(
      async () => {
        await busy(page, 200);
        return screen(page).count();
      },
      { timeout: 20_000 },
    )
    .toBe(0);
  await expect(page.locator(".box")).not.toHaveClass(/arriving/);
  (await start(page)).forEach((v, i) => expect(v).toBeCloseTo(plain[i]!, 1));
  expect(g.problems).toEqual([]);
});

test("the way down to the diver takes about three seconds", async ({
  page,
}) => {
  // The words leave as the way down begins, and the screen starts to fade as it ends.
  await page.addInitScript(() => {
    const at = ((window as unknown as { __down: number[] }).__down = [0, 0]);
    new MutationObserver((changes) => {
      for (const { target } of changes) {
        const { classList } = target as Element;
        if (!classList.contains("out")) continue;
        const i = classList.contains("loading-words") ? 0 : 1;
        at[i] ||= performance.now();
      }
    }).observe(document, { subtree: true, attributeFilter: ["class"] });
  });
  await takeCard();
  await page.goto(`${target}?site=minimal&quality=full`);
  await ready(page);
  await expect
    .poll(
      async () => {
        await busy(page, 200);
        return screen(page).count();
      },
      { timeout: 20_000 },
    )
    .toBe(0);
  const [from, to] = await page.evaluate(
    () => (window as unknown as { __down: number[] }).__down,
  );
  const seconds = (to! - from!) / 1000;
  expect(seconds).toBeGreaterThan(2.5);
  // Slow frames stretch the way down, as none counts for more than a twentieth of a second: much, on GitHub's Macs.
  if (!process.env.CI) expect(seconds).toBeLessThan(5);
});

test("a key goes straight to the dive", async ({ page }) => {
  await takeCard();
  await page.goto(`${target}?site=minimal&quality=full`);
  await ready(page);
  await busy(page, 400);
  await page.keyboard.press("KeyW");
  await busy(page, 1000);
  await expect(screen(page)).toHaveCount(0);
  await expect(page.locator(".box")).not.toHaveClass(/arriving/);
});

test("with less motion asked for, the dive opens without the way down", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await takeCard();
  await page.goto(`${target}?site=minimal&quality=full`);
  await ready(page);
  await busy(page, 1000);
  await expect(screen(page)).toHaveCount(0);
});

test("a dive that cannot start shows why, not the boat", async ({ page }) => {
  await page.addInitScript(() => {
    GPU.prototype.requestAdapter = () => Promise.resolve(null);
  });
  await takeCard();
  await page.goto(`${target}?site=minimal`);
  await expect(page.locator("#msg")).toContainText("WebGPU");
  await expect(screen(page)).toHaveCount(0);
});

test("the atlas shows its chart before its data, and then gives way", async ({
  page,
}) => {
  const g = guard(page);
  let send = () => {};
  const held = new Promise<void>((r) => (send = r));
  await page.route("**/atlas-data/*.json", async (route) => {
    await held;
    await route.continue();
  });
  await takeCard();
  await page.goto(atlasTarget, { waitUntil: "commit" });
  const sea = page.locator(".sea-loading");
  await expect(sea).toBeVisible();
  await expect(sea.locator("#sl")).toHaveAttribute("d", /^M.{5000}/);
  send();
  await expect(page.locator(".world-stage")).toBeVisible();
  await expect(sea).toHaveCount(0);
  expect(g.problems).toEqual([]);
});
