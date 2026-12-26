// USS Spiegel Grove (Key Largo, Florida): an upright dock landing ship with an open well deck, its cranes, gun
// mounts and flag, and the ways a diver can swim.
import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { createField } from "../src/terrain/field";
import { measure } from "../src/terrain/measure";
import { buildTerrain } from "../src/terrain/mesh";
import { root } from "./entries";
import { guard, openDive, target } from "./helpers";
import { compare } from "./pictures";

const siteJson = () =>
  JSON.parse(
    readFileSync(resolve(root, "sites/uss-spiegel-grove.json"), "utf8"),
  );
const url = `${target.split("?")[0]}?site=uss-spiegel-grove&view=first`;

type V = [number, number, number];
const facing = (a: V, b: V) => Math.atan2(b[0] - a[0], -(b[2] - a[2]));

async function place(page: Page, p: V, yaw: number): Promise<void> {
  await page.evaluate(
    ([at, turn]) => {
      const s = window.__s;
      window.__cam.p = [...at];
      window.__cam.yaw = turn;
      window.__cam.pit = 0;
      window.__cam.v = [0, 0, 0];
      s.yaw = turn;
      s.v = [0, 0, 0];
      s.w = s.pit = s.b = s.z = 0;
    },
    [p, yaw] as const,
  );
}

/**
 * Swims to a place with real key presses, steering all the way there as a diver does with the mouse. Returns the
 * distance left and the nearest the diver came to anything solid. Rising or sinking in open water, the current
 * carries the diver sideways: once it has, the diver kicks back to the mark.
 */
async function swimTo(page: Page, from: V, to: V) {
  const flat = Math.hypot(to[0] - from[0], to[2] - from[2]),
    rise = to[1] - from[1];
  const key =
    Math.abs(rise) < flat ? "KeyW" : rise > 0 ? "Space" : "ControlLeft";
  if (key === "KeyW") return steer(page, key, to, Infinity);
  const first = await steer(page, key, to, flat + 0.6);
  if (first.left < 0.7) return first;
  const second = await steer(page, "KeyW", to, Infinity);
  return {
    left: second.left,
    closest: Math.min(first.closest, second.closest),
  };
}

/** Holds one key while looking at the mark, until there, out of time, or `stray` metres off to the side. */
async function steer(page: Page, key: string, to: V, stray: number) {
  await page.keyboard.down(key);
  const result = await page.evaluate(
    ([b, stray]) =>
      new Promise<{ left: number; closest: number }>((done) => {
        const start = performance.now();
        let closest = 1e3;
        const tick = () => {
          const p = window.__cam.p,
            d = b.map((x, i) => x - p[i]),
            left = Math.hypot(...d),
            yaw = Math.atan2(d[0], -d[2]);
          closest = Math.min(closest, window.__t.smp(p));
          if (Math.hypot(d[0], d[2]) > 0.5) {
            window.__cam.yaw = window.__s.yaw = yaw;
            window.__cam.pit = window.__s.pit = Math.asin(d[1] / left);
          }
          if (
            left < 0.7 ||
            Math.hypot(d[0], d[2]) > stray ||
            performance.now() - start > 100_000
          )
            done({ left, closest });
          else requestAnimationFrame(tick);
        };
        tick();
      }),
    [to, stray === Infinity ? 1e9 : stray] as const,
  );
  await page.keyboard.up(key);
  return result;
}

test("USS Spiegel Grove is upright, with a well deck and no break", () => {
  const site = parseSite(siteJson());
  const wreck = site.terrain.pieces.find((p) => p.type === "wreck")!;
  expect(wreck.lean).toBe(0);
  expect(wreck.length).toBe(155);
  expect(wreck.well).toBeDefined();
  expect(wreck.breaks).toBeUndefined();
  expect(site.conditions?.current?.speed).toBeGreaterThan(0);
});

test("the built ship has its size, its parts and clear ways through", () => {
  const m = measure(buildTerrain(parseSite(siteJson())));
  expect(m.lean).toBeLessThanOrEqual(2);
  expect(m.hullLength).toBeGreaterThanOrEqual(154);
  expect(m.hullLength).toBeLessThanOrEqual(157);
  expect(m.beam).toBeGreaterThanOrEqual(25);
  expect(m.beam).toBeLessThanOrEqual(26.5);
  expect(m.deepest).toBeGreaterThanOrEqual(40);
  expect(m.deepest).toBeLessThanOrEqual(42.5);
  expect(m.shallowest).toBeGreaterThanOrEqual(12);
  expect(m.shallowest).toBeLessThanOrEqual(19);
  for (const part of [
    "superstructure",
    "crane-port",
    "crane-stbd",
    "gun-forward-port",
    "gun-aft-stbd",
    "flag",
    "foredeck-reel",
    "helo-deck-strip",
    "stern-gate",
    "propeller-port",
    "jackstaff",
    "bridge-console",
  ])
    expect(m.parts[part], `part ${part}`).toBeDefined();
  expect(Object.keys(m.clearances).length).toBeGreaterThanOrEqual(4);
  for (const [name, width] of Object.entries(m.clearances))
    expect(width, `clearance of ${name}`).toBeGreaterThanOrEqual(2.5);
});

test("the site loads with its disclaimer and no errors", async ({ page }) => {
  const g = guard(page);
  await openDive(page, url);
  await expect(page).toHaveTitle("USS Spiegel Grove dive");
  await expect(page.locator("h1")).toHaveText(/USS Spiegel Grove/);
  await expect(page.locator("#title h1 + p")).toHaveText(
    "Reconstruction. Not for navigation.",
  );
  await expect(page.locator("#notice")).toHaveClass(/off/);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("every way through is swum there and back", async ({ page }) => {
  test.setTimeout(900_000);
  const ship = createField(parseSite(siteJson())).ships[0];
  expect(ship.routes.length).toBeGreaterThanOrEqual(4);
  const g = guard(page);
  await openDive(page, url);
  for (const route of ship.routes) {
    const points = route.points as V[];
    for (const [dir, path] of [
      ["forward", points],
      ["reverse", [...points].reverse()],
    ] as const) {
      await place(page, path[0], facing(path[0], path[1]));
      for (let i = 1; i < path.length; i++) {
        const leg = await swimTo(page, path[i - 1], path[i]);
        const where = `${route.id} (${dir}), leg ${i} of ${path.length - 1}`;
        expect(leg.left, `${where}: metres short of the mark`).toBeLessThan(
          0.7,
        );
        expect(leg.closest, `${where}: never inside anything`).toBeGreaterThan(
          0.4,
        );
      }
    }
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("drawing the depth first changes no pixel", async ({ browser }) => {
  const entries = siteJson()
    .species.map((s: { id: string }) => resolve(root, `species/${s.id}.json`))
    .filter(existsSync)
    .map((file: string) => JSON.parse(readFileSync(file, "utf8")));
  // amidships from off the port side, and inside the bridge
  const views = [
    "66.42,-17.80,10.91,-1.24,-0.13",
    "28.19,-20.40,-14.84,-2.57,-0.19",
  ];
  const picture = async (depthFirst: boolean, cam: string) => {
    const site = siteJson();
    site.terrain.pieces[0].depthFirst = depthFirst;
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const g = guard(page);
    await page.addInitScript(
      (bundle) => {
        window.__bundle = bundle;
        // every frame at the same moment, so that nothing moves
        const raf = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = (frame) => raf(() => frame(5000));
      },
      { site, entries },
    );
    await openDive(page, `${url}&bg=1&hud=0&quality=full&cam=${cam}`);
    // long enough for the scene to settle: sooner, a few pixels still change from one load to the next
    await page.waitForTimeout(1500);
    const shot = await page.screenshot();
    expect(g.problems, "page or GPU errors").toEqual([]);
    return { page, shot };
  };
  for (const cam of views) {
    const without = await picture(false, cam),
      withIt = await picture(true, cam);
    const change = await compare(withIt.page, without.shot, withIt.shot);
    expect(change.share, `pixels changed at ${cam}`).toBe(0);
    await without.page.close();
    await withIt.page.close();
  }
});
