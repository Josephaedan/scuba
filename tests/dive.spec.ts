import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  busy,
  capturesDir,
  expectNoExtraRequests,
  guard,
  openDive,
  readDive,
} from "./helpers";

mkdirSync(capturesDir, { recursive: true });

test("builds the reef with the expected statistics, then swims with real key presses", async ({
  page,
}) => {
  // Record the order of pointer lock and full screen on the first click.
  await page.addInitScript(() => {
    const w = window;
    w.__order = [];
    const lock = HTMLCanvasElement.prototype.requestPointerLock;
    HTMLCanvasElement.prototype.requestPointerLock = function (
      ...a: Parameters<HTMLCanvasElement["requestPointerLock"]>
    ) {
      window.__order!.push("lock");
      return lock.apply(this, a);
    };
    const fs = Element.prototype.requestFullscreen;
    Element.prototype.requestFullscreen = function (
      ...a: Parameters<Element["requestFullscreen"]>
    ) {
      window.__order!.push("fullscreen");
      return fs.apply(this, a).catch(() => undefined);
    };
  });
  const g = guard(page);
  await openDive(page);

  // Build statistics printed by the demo.
  const built = g.logs.find((l) => l.startsWith("built in")) ?? "";
  expect(built).toMatch(/286678 reef triangles/);
  expect(built).toMatch(/35955 corals \(9000,230,75,420,230,26000\)/);
  expect(built).toMatch(/111 fish/);
  expect(built).toMatch(/3920 schooling/);
  expect(g.logs.some((l) => /^diver \d+ tris/.test(l))).toBe(true);
  await expect(page.locator("#msg")).toHaveClass(/off/);

  // Let the first frames settle. The clock starts after the reef is built, and the first frame's step is clamped to zero.
  await busy(page, 4000);

  // Start: the default third-person view, 21 m down.
  const start = await readDive(page);
  expect(start.depth).toBeGreaterThan(19);
  expect(start.depth).toBeLessThan(23);
  await expect(page.locator("#bv")).toHaveText("Third person");

  // W: kick forward, position must change.
  const p0 = (await readDive(page)).position;
  await page.keyboard.down("KeyW");
  await busy(page, 3000);
  await page.keyboard.up("KeyW");
  const p1 = (await readDive(page)).position;
  const moved = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
  expect(moved, "metres moved after holding W").toBeGreaterThan(0.5);

  // D: pivot right, heading must change.
  const h0 = await page.evaluate(() => window.__cam.yaw);
  await page.keyboard.down("KeyD");
  await busy(page, 900);
  await page.keyboard.up("KeyD");
  await busy(page, 400);
  const h1 = await page.evaluate(() => window.__cam.yaw);
  expect(Math.abs(h1 - h0), "radians turned after holding D").toBeGreaterThan(
    0.1,
  );

  // Stop the diver, so a rise can only come from Space and not from the W kick still carrying them up.
  await page.evaluate(() => {
    window.__cam.v = [0, 0, 0];
    window.__s.v = [0, 0, 0];
    window.__s.pit = 0;
  });

  // Space: add air and rise, so depth must fall. The HUD readout must follow.
  const d0 = (await readDive(page)).depth;
  await page.keyboard.down("Space");
  await busy(page, 2000);
  await page.keyboard.up("Space");
  await busy(page, 300);
  const d1 = (await readDive(page)).depth;
  expect(d0 - d1, "metres risen after holding Space").toBeGreaterThan(0.2);
  // The HUD refreshes about every 0.12 s of frame time, so poll for it.
  // Compare with the live depth at the same moment, since the diver keeps drifting after the key is released.
  let hudDepth = NaN,
    liveDepth = NaN;
  await expect
    .poll(
      async () => {
        hudDepth = Number(
          (await page.locator("#dep").textContent())?.replace(" m", ""),
        );
        liveDepth = (await readDive(page)).depth;
        return Math.abs(hudDepth - liveDepth);
      },
      { message: "HUD depth follows the diver" },
    )
    .toBeLessThan(0.5);

  // V: switch to first person, and the button text follows.
  await page.keyboard.press("KeyV");
  await expect(page.locator("#bv")).toHaveText("First person");

  // Look at a fish: place the diver two metres from a reef fish, facing it.
  const target2 = await page.evaluate(() => {
    const fish = window.__t.indiv.find((f) => f.o > 0 && f.b === "near")!;
    const p = fish.p as number[];
    const dirs = [
      [0.6, 0.1, 0.8],
      [-0.6, 0.1, 0.8],
      [0.8, 0.1, -0.6],
      [-0.8, 0.1, -0.6],
      [0, 0.1, 1],
      [1, 0.1, 0],
      [-1, 0.1, 0],
    ];
    for (const d0 of dirs) {
      const L0 = Math.hypot(d0[0], d0[1], d0[2]);
      const d = d0.map((x) => x / L0);
      const body = [p[0] - d[0] * 2.2, p[1] - d[1] * 2.2, p[2] - d[2] * 2.2];
      if (window.__t.smp(body) > 1.2) {
        const dx = p[0] - body[0],
          dy = p[1] - body[1],
          dz = p[2] - body[2];
        const yaw = Math.atan2(dx, -dz),
          pit = Math.asin(dy / Math.hypot(dx, dy, dz));
        window.__cam.p = body;
        window.__cam.v = [0, 0, 0];
        window.__s.v = [0, 0, 0];
        window.__cam.yaw = yaw;
        window.__cam.pit = pit;
        window.__s.yaw = yaw;
        return { name: fish.n as string };
      }
    }
    throw new Error("no clear spot to look from");
  });
  await busy(page, 2000);
  const seen = await readDive(page);
  expect(seen.speciesSeen, "species seen after looking at a fish").toContain(
    target2.name,
  );

  // Frame rate.
  const fps = await readDive(page);
  expect(fps.fps).toBeGreaterThan(0);

  // Captures for comparison.
  const shot = (name: string) =>
    page.screenshot({ path: join(capturesDir, name) });
  await shot("dive-first-person.png");
  await page.keyboard.press("KeyV");
  await busy(page, 500);
  await shot("dive-third-person.png");

  // First click: pointer lock is requested before full screen.
  await page.mouse.click(720, 405);
  await busy(page, 300);
  const order = await page.evaluate(() => window.__order as string[]);
  expect(order.slice(0, 2)).toEqual(["lock", "fullscreen"]);

  expect(g.problems, "page or GPU errors").toEqual([]);
  expectNoExtraRequests(g.requests);
});
