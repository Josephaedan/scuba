// SS President Coolidge (Espiritu Santo, Vanuatu): a liner on her port side down a slope, and the ways through her.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { createField } from "../src/terrain/field";
import { measure } from "../src/terrain/measure";
import { buildTerrain } from "../src/terrain/mesh";
import { root } from "./entries";
import { guard, openDive, target } from "./helpers";

const siteJson = () =>
  JSON.parse(
    readFileSync(resolve(root, "sites/ss-president-coolidge.json"), "utf8"),
  );
const url = `${target.split("?")[0]}?site=ss-president-coolidge&view=first`;
type V = [number, number, number];

test("the built President Coolidge lies on her port side, bow shallow and stern deep", () => {
  const terrain = buildTerrain(parseSite(siteJson()));
  const m = measure(terrain);
  expect(m.overallLength).toBeGreaterThanOrEqual(193);
  expect(m.overallLength).toBeLessThanOrEqual(201);
  expect(m.beam).toBeGreaterThanOrEqual(23);
  expect(m.beam).toBeLessThanOrEqual(26);
  expect(m.leanTo).toBe("port");
  expect(m.lean).toBeGreaterThanOrEqual(85);
  expect(m.lean).toBeLessThanOrEqual(95);
  expect(m.shallowest).toBeGreaterThanOrEqual(14);
  expect(m.shallowest).toBeLessThanOrEqual(21);
  expect(m.deepest).toBeGreaterThanOrEqual(70);
  expect(m.deepest).toBeLessThanOrEqual(74);
  expect(m.parts["the-lady"].median).toBeGreaterThanOrEqual(38);
  expect(m.parts["the-lady"].median).toBeLessThanOrEqual(42);
  for (const id of ["bow-gun-starboard", "stern-gun", "rudder", "jeep-0"])
    expect(m.parts[id], `part ${id}`).toBeDefined();
  // The gap behind the rudder blade, which every rudder has, is not a way offered here.
  for (const [name, width] of Object.entries(m.clearances))
    if (name !== "rudder")
      expect(width, `clearance of ${name}`).toBeGreaterThanOrEqual(2.5);
});

test("no sightline passes between the hull and the sand", () => {
  const { V: mesh, I, field } = buildTerrain(parseSite(siteJson()));
  // triangles of the hull's width, by the metre of its length (she lies along z)
  const slices = new Map<number, number[][][]>();
  for (let i = 0; i < I.length; i += 3) {
    const t = [I[i], I[i + 1], I[i + 2]].map((k) => [
      ...mesh.subarray(k * 8, k * 8 + 3),
    ]);
    if (t.every((p) => Math.abs(p[0]) > 16)) continue;
    const zs = t.map((p) => p[2]);
    for (let z = Math.floor(Math.min(...zs)); z <= Math.max(...zs); z++)
      (slices.get(z) ?? slices.set(z, []).get(z)!).push(t);
  }
  /** Does a level line across the ship at height y meet the mesh? */
  const blocked = (z: number, y: number) =>
    (slices.get(Math.floor(z)) ?? []).some(([a, b, c]) => {
      const d = (b[2] - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (b[1] - a[1]);
      if (Math.abs(d) < 1e-9) return false;
      const u = ((z - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (y - a[1])) / d,
        v = ((b[2] - a[2]) * (y - a[1]) - (z - a[2]) * (b[1] - a[1])) / d;
      if (u < 0 || v < 0 || u + v > 1) return false;
      const x = a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0]);
      return Math.abs(x) < 14;
    });
  for (let z = -90; z <= 88; z += 2.3) {
    const floor = field.floorHeight(11, z);
    for (let above = 0.05; above < 2.5; above += 0.15)
      expect(
        blocked(z, floor + above),
        `open ${above.toFixed(1)} m over the sand at z ${z.toFixed(0)}`,
      ).toBe(true);
  }
});

test("the President Coolidge site loads, marked as approximate, with no errors", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page, url);
  await expect(page).toHaveTitle("SS President Coolidge dive");
  await expect(page.locator("#title h1 + p")).toHaveText(
    "Reconstruction. Not for navigation.",
  );
  await expect(page.locator("#notice")).toHaveClass(/off/);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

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
            performance.now() - start > 40_000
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

async function swimTo(page: Page, from: V, to: V) {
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

test("every route through the President Coolidge is swum both ways", async ({
  page,
}) => {
  test.setTimeout(900_000);
  const ship = createField(parseSite(siteJson())).ships[0];
  expect(ship.routes.length, "ways through").toBeGreaterThanOrEqual(5);
  const g = guard(page);
  await openDive(page, url);
  for (const route of ship.routes) {
    const points = route.points as V[];
    for (const [dir, path] of [
      ["forward", points],
      ["reverse", [...points].reverse()],
    ] as const) {
      await page.evaluate(
        ([at, turn]) => {
          const s = window.__s;
          window.__cam.p = [...at];
          window.__cam.yaw = s.yaw = turn;
          window.__cam.pit = 0;
          window.__cam.v = [0, 0, 0];
          s.v = [0, 0, 0];
          s.w = s.pit = s.b = s.z = 0;
        },
        [
          path[0],
          Math.atan2(path[1][0] - path[0][0], -(path[1][2] - path[0][2])),
        ] as const,
      );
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
