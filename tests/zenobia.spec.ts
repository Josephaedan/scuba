// MS Zenobia wreck site: 172 m port-lying ro-ro ferry, algae overgrowth, twin propellers, spilled lorries, open routes.
import { expect, test, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import type { Vec3 } from "../src/maths/types";
import { siteEdits } from "../src/shaders/water";
import { createField } from "../src/terrain/field";
import { measure } from "../src/terrain/measure";
import { buildTerrain } from "../src/terrain/mesh";
import { root } from "./entries";
import { guard, openDive, target } from "./helpers";

const zenobiaJson = () =>
  JSON.parse(readFileSync(resolve(root, "sites/ms-zenobia.json"), "utf8"));
const url = `${target.split("?")[0]}?site=ms-zenobia&view=first`;

test("zenobia schema accepts 42 m sand, algae growthKind, propellers, lorries and current", () => {
  const site = parseSite(zenobiaJson());
  const wreck = site.terrain.pieces.find((p) => p.type === "wreck")!;
  expect(site.terrain.sand.depth).toBe(42);
  expect(site.conditions?.current).toBeDefined();
  expect(wreck.growthKind).toBe("algae");
  expect(wreck.lean).toBe(-90);
  expect(wreck.length).toBeCloseTo(172.2, 1);
  expect(wreck.beam).toBe(28);
  const kinds = new Set(wreck.parts?.map((p) => p.kind));
  for (const k of [
    "propeller",
    "house",
    "funnel",
    "boat",
    "davit",
    "lorry",
    "railing",
  ])
    expect(kinds.has(k as never), `has part kind ${k}`).toBe(true);
});

test("propellers and spilled lorries generate solid geometry", () => {
  const site = parseSite(zenobiaJson());
  const field = createField(site);
  const ship = field.ships[0];
  for (const id of [
    "propeller-starboard",
    "propeller-port",
    "truck-sand-1",
    "truck-sand-2",
    "truck-hanging-1",
    "lifeboat-starboard",
  ]) {
    const part = site.terrain.pieces
      .find((p) => p.type === "wreck")!
      .parts!.find((p) => p.id === id)!;
    const p = ship.place(part.at);
    const [nearest, dist] = ship.nearest(p);
    expect(nearest, `${id} nearest part`).toBe(id);
    expect(dist, `${id} is solid near its placement point`).toBeLessThan(2.5);
  }
});

test("the built MS Zenobia matches real depth range and has clear swim-through routes", () => {
  const m = measure(buildTerrain(parseSite(zenobiaJson())));
  expect(m.deepest).toBeGreaterThanOrEqual(41);
  expect(m.deepest).toBeLessThanOrEqual(44);
  expect(m.parts["propeller-starboard"]).toBeDefined();
  expect(m.parts["propeller-port"]).toBeDefined();
  expect(m.parts["forward-superstructure"]).toBeDefined();
  expect(m.parts["lifeboat-starboard"]).toBeDefined();
  expect(m.parts["truck-sand-1"]).toBeDefined();
  for (const [name, width] of Object.entries(m.clearances))
    expect(width, `clearance of ${name}`).toBeGreaterThanOrEqual(2.5);
});

test("the MS Zenobia site loads with disclaimer and no errors", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page, url);
  await expect(page).toHaveTitle("MS Zenobia dive");
  await expect(page.locator("h1")).toHaveText("MS Zenobia, Cyprus");
  await expect(page.locator("#title h1 + p")).toHaveText(
    "Reconstruction. Not for navigation.",
  );
  await expect(page.locator("#notice")).toHaveClass(/off/);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("every shader edit for the site's water finds the text it replaces", () => {
  const dir = resolve(root, "src/shaders");
  const shaders = readdirSync(dir)
    .filter((file) => file !== "water.ts")
    .map((file) => readFileSync(resolve(dir, file), "utf8"))
    .join("\n");
  for (const [from] of siteEdits("turquoise", true))
    expect(shaders, from).toContain(from);
});

test("every route through MS Zenobia is swum both ways with real key presses", async ({
  page,
}) => {
  test.setTimeout(900_000);
  const ship = createField(parseSite(zenobiaJson())).ships[0];
  const g = guard(page);
  await openDive(page, url);
  expect(ship.routes.length, "ways through").toBeGreaterThanOrEqual(2);
  for (const route of ship.routes)
    for (const [dir, path] of [
      ["forward", route.points],
      ["reverse", [...route.points].reverse()],
    ] as const) {
      await place(page, path[0], path[1]);
      for (let i = 1; i < path.length; i++) {
        const leg = await swim(page, path[i - 1], path[i]);
        const where = `${route.id} (${dir}), leg ${i} of ${path.length - 1}`;
        expect(leg.left, `${where}: metres short of the mark`).toBeLessThan(
          0.7,
        );
        expect(leg.closest, `${where}: never inside anything`).toBeGreaterThan(
          0.4,
        );
      }
    }
  expect(g.problems, "page or GPU errors").toEqual([]);
});

/** Puts the diver at a place, still, facing the next. */
async function place(page: Page, at: Vec3, to: Vec3) {
  await page.evaluate(
    ([p, yaw]) => {
      window.__cam.p = [...p];
      window.__cam.v = [0, 0, 0];
      window.__s.v = [0, 0, 0];
      window.__cam.yaw = window.__s.yaw = yaw;
      window.__cam.pit = window.__s.pit = 0;
    },
    [at, Math.atan2(to[0] - at[0], -(to[2] - at[2]))] as const,
  );
}

/** Swims a leg: rising or sinking first where it is steeper than it is long, then kicking to the mark. */
async function swim(page: Page, from: Vec3, to: Vec3) {
  const flat = Math.hypot(to[0] - from[0], to[2] - from[2]),
    rise = to[1] - from[1];
  if (Math.abs(rise) < flat) return steer(page, "KeyW", to, 1e9);
  const first = await steer(
    page,
    rise > 0 ? "Space" : "ControlLeft",
    to,
    flat + 0.6,
  );
  if (first.left < 0.7) return first;
  const second = await steer(page, "KeyW", to, 1e9);
  return {
    left: second.left,
    closest: Math.min(first.closest, second.closest),
  };
}

/** Holds one key while looking at the mark, until there, out of time, or `stray` metres off to the side. */
async function steer(page: Page, key: string, to: Vec3, stray: number) {
  await page.keyboard.down(key);
  const result = await page.evaluate(
    ([b, stray]) =>
      new Promise<{ left: number; closest: number }>((done) => {
        const start = performance.now();
        let closest = 1e3;
        const tick = () => {
          const p = window.__cam.p,
            d = b.map((x, i) => x - p[i]),
            left = Math.hypot(...d);
          closest = Math.min(closest, window.__t.smp(p));
          if (Math.hypot(d[0], d[2]) > 0.5) {
            window.__cam.yaw = window.__s.yaw = Math.atan2(d[0], -d[2]);
            window.__cam.pit = window.__s.pit = Math.asin(d[1] / left);
          }
          if (
            left < 0.7 ||
            Math.hypot(d[0], d[2]) > stray ||
            performance.now() - start > 60_000
          )
            done({ left, closest });
          else requestAnimationFrame(tick);
        };
        tick();
      }),
    [to, stray] as const,
  );
  await page.keyboard.up(key);
  return result;
}
