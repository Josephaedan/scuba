// The beach: where the water is too shallow to swim, the diver is stopped short of the sand, and can swim out.
import { expect, test, type Page } from "@playwright/test";
import type { Vec3 } from "../src/maths/types";
import { busy, capturesDir, guard, openDive, target } from "./helpers";

const url = (view: string) =>
  `${target.split("?")[0]}?site=usat-liberty&view=${view}`;

/** The diver is held this far down at the surface, and keeps this much water under them in the shallows. */
const HELD = -0.8,
  UNDER = 0.4;

/**
 * Holds W from `from` towards `to` for `ms`. Returns the least height above the floor, where the diver ended, how
 * far they got over the last three seconds and whether they were told the water is too shallow.
 */
async function kickTowards(page: Page, from: Vec3, to: Vec3, ms: number) {
  await page.evaluate(
    ([p, yaw]) => {
      window.__cam.p = [...p];
      window.__cam.v = window.__s.v = [0, 0, 0];
      window.__cam.yaw = window.__s.yaw = yaw;
      window.__cam.pit = window.__s.pit = 0;
    },
    [from, Math.atan2(to[0] - from[0], -(to[2] - from[2]))] as const,
  );
  await page.keyboard.down("KeyW");
  const out = await page.evaluate(
    (ms) =>
      new Promise<{
        least: number;
        at: number[];
        lately: number;
        told: boolean;
      }>((done) => {
        const root = document.querySelector("scuba-dive")!.shadowRoot!,
          message = root.querySelector("#turn")!,
          start = performance.now(),
          trail: [number, number[]][] = [];
        let least = 1e3,
          told = false;
        const tick = () => {
          const p = window.__cam.p,
            now = performance.now();
          least = Math.min(
            least,
            p[1] - window.__stream.floorHeight(p[0], p[2]),
          );
          told ||=
            !message.classList.contains("off") &&
            /too shallow/.test(message.textContent!);
          trail.push([now, [...p]]);
          if (now - start < ms) requestAnimationFrame(tick);
          else {
            const [, then] = trail.find(([at]) => at > now - 3000)!;
            done({
              least,
              at: [...p],
              lately: Math.hypot(p[0] - then[0], p[2] - then[2]),
              told,
            });
          }
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
  await page.keyboard.up("KeyW");
  return out;
}

for (const view of ["first", "third"])
  test(`the diver is stopped short of the beach and can swim out again, ${view} person`, async ({
    page,
  }) => {
    test.setTimeout(400_000);
    const g = guard(page);
    await openDive(page, url(view));
    // The shoal south-west of the wreck, inside the boundary, and an outcrop that breaks the surface in the west.
    for (const [name, from, to] of [
      ["shoal", [-33, HELD, 15], [-80, HELD, 36]],
      ["outcrop", [-70, HELD, 0], [-110, HELD, 0]],
    ] as [string, Vec3, Vec3][]) {
      const inward = await kickTowards(page, from, to, 45_000);
      expect(
        inward.least,
        `${name}: least water under the diver`,
      ).toBeGreaterThan(UNDER);
      expect(inward.told, `${name}: told that it is too shallow`).toBe(true);
      await page.screenshot({
        path: `${capturesDir}/shore-${view}-${name}.png`,
      });

      // turn round
      const back: Vec3 = [from[0], HELD, from[2]];
      const out = await kickTowards(page, inward.at as Vec3, back, 25_000);
      expect(out.least, `${name}: water under them coming out`).toBeGreaterThan(
        UNDER,
      );
      expect(
        Math.hypot(out.at[0] - inward.at[0], out.at[2] - inward.at[2]),
        `${name}: metres swum back out`,
      ).toBeGreaterThan(10);
      await busy(page, 400);
      await expect(page.locator("#turn"), name).toHaveClass(/\boff\b/);
    }
    expect(g.problems, "page or GPU errors").toEqual([]);
  });
