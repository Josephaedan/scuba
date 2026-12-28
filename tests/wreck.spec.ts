// The wreck piece, through the USAT Liberty site: it loads, its built size and depths are near the research,
// its plates stop the diver, the ways through it can be swum, and bad wreck data is refused.
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite, type Site } from "../src/config/parse";
import { createField } from "../src/terrain/field";
import { measure } from "../src/terrain/measure";
import { slabDistance } from "../src/terrain/slab";
import { crusted } from "../src/terrain/crust";
import { placeExtras } from "../src/growth/extras";
import { placeGrowth } from "../src/growth/place";
import { placeWreckGrowth } from "../src/growth/wreck";
import { REEF_STRIDE } from "../src/growth/builder";
import { STRIDE } from "../src/growth/geometry";
import { SOFT, speciesOf, SPECIES } from "../src/growth/zoo";
import { buildTerrain } from "../src/terrain/mesh";
import { busy, capturesDir, guard, openDive, target } from "./helpers";
import { root } from "./entries";
import { siteEdits } from "../src/shaders/water";
import { terrainLayered } from "../src/shaders/terrain";
import { DEFAULT_SURFACES } from "../src/materials/presets";

mkdirSync(capturesDir, { recursive: true });

/** The fields of the site file that these tests change. */
interface RawWreck {
  length: number;
  bottom: number;
  plate: number;
  breaks: { aft: number }[];
  parts: { id: string; kind: string; to?: unknown; at: { aft?: number } }[];
}
const siteJson = () =>
  JSON.parse(
    readFileSync(resolve(root, "sites/usat-liberty.json"), "utf8"),
  ) as { terrain: { pieces: RawWreck[] } };
const url = `${target.split("?")[0]}?site=usat-liberty&view=first`;

type V = [number, number, number];
const along = (a: V, b: V, t: number): V => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

test("the site loads, named and marked as approximate", async ({ page }) => {
  const g = guard(page);
  await openDive(page, url);
  await expect(page).toHaveTitle("USAT Liberty dive");
  await expect(page.locator("h1")).toHaveText("USAT Liberty, Indonesia");
  await expect(page.locator("#title h1 + p")).toHaveText(
    "Reconstruction. Not for navigation.",
  );
  await expect(page.locator("#notice")).toHaveClass(/off/);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("growth outside the picture is not sent to the card", async ({ page }) => {
  // Looking down at the deck, and then from the same place up into open water. The old cone of view still sent half as
  // much from there.
  const sent = async (pitch: number) => {
    await openDive(
      page,
      `${url}&quality=full&loading=off&cam=-8.2,-3.9,-1.7,0.048,${pitch}`,
    );
    return page.evaluate(() => window.__quality().growthDrawn!.total);
  };
  const along = await sent(-0.64),
    up = await sent(0.6);
  expect(along, "pieces drawn over the deck").toBeGreaterThan(1000);
  expect(up, "pieces drawn looking up").toBeLessThan(along * 0.15);
});

test("the built wreck has the researched size, lie and depths", () => {
  const m = measure(buildTerrain(parseSite(siteJson())));
  const near = (value: number, want: number, within: number, what: string) =>
    expect(
      Math.abs(value - want),
      `${what}: built ${value.toFixed(1)}`,
    ).toBeLessThanOrEqual(within);
  const depthOf = (part: string) => {
    expect(m.parts[part], `${part} was built`).toBeDefined();
    return m.parts[part].median;
  };
  // Looser than the 4 m it was held to: each torn end at the break reaches about 2 m past it, and both pieces
  // count that. It conflicts with Navsource and Wikipedia (125.4 m).
  near(m.hullLength, 125.4, 5, "length");
  near(m.beam, 16.8, 1, "beam");
  near(m.heading, 323, 6, "heading of the bow");
  // Resting flat on the 20 deg slope (bearing 54 deg): ~110 deg from upright, ~90 deg to the sand beneath her.
  near(m.lean, 110, 4, "lean from upright");
  near(m.lean - m.slopeSeaward, 90, 4, "lean relative to slope");
  expect(m.leanTo).toBe("starboard");
  near(m.slopeSeaward, 20, 2, "slope");
  near(m.slopeBearing, 54, 4, "way the slope falls");
  expect(m.shore, "metres from the beach").toBeGreaterThan(30);
  expect(m.shore, "metres from the beach").toBeLessThan(50);
  expect(m.shallowest).toBeGreaterThan(2);
  expect(m.shallowest).toBeLessThan(6);
  near(m.deepest, 30, 1.5, "deepest point");
  // Bearing 54 deg (best fit to recorded depths along heading 323 deg) brings stern features close to the map.
  near(depthOf("rudder"), 12.5, 3, "rudder swim-through");
  near(depthOf("stern-porthole-111"), 16, 2.5, "portholes");
  near(depthOf("stern-gun"), 26, 3, "stern gun");
  near(depthOf("foredeck-gun"), 24, 3, "foredeck gun");
  near(depthOf("winch"), 25.5, 2.5, "winch");
  near(depthOf("ladder-shaft"), 15, 2.5, "ladder shaft");
  near(depthOf("lower-boiler"), 15.5, 2.5, "lower boiler");
  near(depthOf("gears"), 16, 2.5, "gears");
  near(depthOf("hold-entry"), 17.5, 2.5, "lower hold entry");
  near(depthOf("bulkhead"), 16.5, 3, "collapsed bulkhead");
  near(depthOf("boom-upper"), 28, 1.5, "booms");
  near(depthOf("anchor"), 28, 1.5, "anchor");
  near(m.parts["anchor-chain"].max, 30, 1.5, "anchor chain");
  for (const [name, width] of Object.entries(m.clearances))
    expect(
      width,
      `width of the way through the ${name}`,
    ).toBeGreaterThanOrEqual(2.5);
});

/**
 * The same ship as built: upright, unbroken and afloat over deep water, with what only the wreck has left off.
 * Its form is compared with the builder's plans.
 */
function asBuilt(): Site {
  const raw = siteJson() as unknown as {
    terrain: { sand: { depth: number }; pieces: Record<string, unknown>[] };
    places?: unknown;
  };
  const ship = raw.terrain.pieces.find((p) => p.type === "wreck") as {
    holes: { rim?: boolean }[];
    parts: { only?: string; broken?: boolean; at: { aft?: number } }[];
  };
  Object.assign(ship, {
    lean: 0,
    trim: 0,
    heading: 90,
    position: { x: 0, z: 0, guess: true },
    bottom: 32,
    breaks: [],
    collapse: 0,
    routes: [],
    holes: ship.holes.filter((h) => h.rim),
    parts: ship.parts
      .filter((p) => p.only !== "wreck" && p.at.aft !== undefined)
      .map((p) => ({ ...p, only: undefined, broken: undefined })),
  });
  raw.terrain.sand.depth = 35;
  raw.terrain.pieces = [ship];
  delete raw.places;
  return parseSite(JSON.parse(JSON.stringify(raw)));
}

test("as built, the ship has the length, decks, hatches, masts and bridge of its plans", () => {
  const T = buildTerrain(asBuilt(), true),
    ship = T.field.ships[0];
  const solid = (aft: number, starboard: number, above: number) =>
    T.field.distance(ship.onShip(aft, starboard, above)) < 0;
  /** The stretches of a line along the ship where `is` holds, as [from, to]. */
  const stretches = (from: number, to: number, is: (a: number) => boolean) => {
    const found: [number, number][] = [];
    let start: number | undefined;
    for (let a = from; a <= to; a += 0.1) {
      if (is(a)) start ??= a;
      else if (start !== undefined) {
        found.push([start, a]);
        start = undefined;
      }
    }
    if (start !== undefined) found.push([start, to]);
    return found;
  };
  const near = (value: number, want: number, within: number, what: string) =>
    expect(
      Math.abs(value - want),
      `${what}: built ${value.toFixed(1)}`,
    ).toBeLessThanOrEqual(within);

  // End to end, over the surface the diver sees.
  let fore = Infinity,
    aft = -Infinity;
  for (let i = 0; i < T.reefN; i++) {
    const p = [T.V[i * 8], T.V[i * 8 + 1], T.V[i * 8 + 2]];
    if (Math.hypot(T.V[i * 8 + 3], T.V[i * 8 + 4], T.V[i * 8 + 5]) < 2.5)
      continue;
    const at = ship.coords(p)[0];
    // Asking which part a point belongs to is slow: only those that would move an end are asked.
    if ((at >= fore && at <= aft) || ship.nearest(p)[0] !== "hull") continue;
    fore = Math.min(fore, at);
    aft = Math.max(aft, at);
  }
  near(aft - fore, 125.4, 0.5, "length");

  // The height of the deck near its edge, clear of the houses.
  const deck = (a: number, starboard: number) => {
    let h = 17;
    while (h > 0 && !solid(a, starboard, h)) h -= 0.1;
    return h;
  };
  // Forecastle, bridge island and poop stand a deck above the wells.
  const raised = stretches(0.5, 124, (a) => {
    const well = a < 30 ? 12.6 : a > 90 ? 12.2 : 11.9;
    return deck(a, a < 8 || a > 118 ? 2 : a < 16 ? 5 : 6.6) > well;
  }).filter(([a, b]) => b - a > 3);
  expect(raised.length, "raised decks").toBe(3);
  const [forecastle, bridge, poop] = raised;
  near(forecastle[1], 12, 1.5, "after end of the forecastle");
  near(bridge[0], 43.3, 1.5, "fore end of the bridge island");
  near(bridge[1], 76.8, 1.5, "after end of the bridge island");
  near(poop[0], 107.5, 1.5, "fore end of the poop");

  // Five hatches: openings in the deck on the centreline, 5.4 m wide.
  const hatches = stretches(
    13,
    112,
    (a) => !solid(a, 1.2, deck(a, 4.5) - 0.5),
  ).filter(([a, b]) => b - a > 2);
  const middles = hatches.map(([a, b]) => (a + b) / 2);
  for (const [i, want] of [18, 37.3, 52.6, 82.3, 101.3].entries())
    near(
      middles.reduce(
        (best, m) => (Math.abs(m - want) < Math.abs(best - want) ? m : best),
        Infinity,
      ),
      want,
      1.5,
      `hatch ${i + 1}`,
    );

  // Two masts, high over everything else.
  const masts = stretches(2, 120, (a) => solid(a, 0, 27));
  expect(masts.length, "masts").toBe(2);
  near((masts[0][0] + masts[0][1]) / 2, 28, 1.5, "fore mast");
  near((masts[1][0] + masts[1][1]) / 2, 92, 1.5, "main mast");

  // The wheelhouse, small, on top of the bridge house; and the funnel behind it.
  const walls = stretches(36, 57, (a) => solid(a, 2.75, 18.5));
  near(walls[0][0], 43.3, 1.5, "fore face of the wheelhouse");
  near(walls[walls.length - 1][1], 50.1, 1.5, "after face of the wheelhouse");
  const funnel = stretches(56, 68, (a) => solid(a, 0, 21));
  near((funnel[0][0] + funnel[funnel.length - 1][1]) / 2, 61, 1.5, "funnel");
});

/** Puts the diver at a place, facing a compass direction, at rest. */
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
 * Holds a key until `progress` metres have been made from `from` towards `to`, or for `ms`. Returns the furthest
 * reached and the nearest the diver came to anything solid.
 */
async function swim(
  page: Page,
  key: string,
  from: V,
  to: V,
  progress: number,
  ms: number,
) {
  await page.keyboard.down(key);
  const result = await page.evaluate(
    ([a, b, want, limit]) =>
      new Promise<{ far: number; closest: number }>((done) => {
        const d = b.map((x, i) => x - a[i]),
          length = Math.hypot(...d),
          start = performance.now();
        let far = 0,
          closest = 1e3;
        const tick = () => {
          const p = window.__cam.p;
          far = Math.max(
            far,
            p.reduce((s, x, i) => s + ((x - a[i]) * d[i]) / length, 0),
          );
          closest = Math.min(closest, window.__t.smp(p));
          if (far >= want || performance.now() - start > limit)
            done({ far, closest });
          else requestAnimationFrame(tick);
        };
        tick();
      }),
    [from, to, progress, ms] as const,
  );
  await page.keyboard.up(key);
  return result;
}

/** Yaw that faces from one place to another. */
const facing = (a: V, b: V) => Math.atan2(b[0] - a[0], -(b[2] - a[2]));

test("the plates stop the diver at the deck, keel, side and both ends", async ({
  page,
}) => {
  const site: Site = parseSite(siteJson()),
    field = createField(site),
    ship = field.ships[0];
  const at = (aft: number, starboard: number, above: number) =>
    ship.onShip(aft, starboard, above) as V;
  // Each pair runs from open water, through plating, to the far side of it.
  const walls: [string, V, V][] = [
    ["deck amidships", at(81, 7, 15), at(81, 7, 7)],
    ["keel amidships", at(62, 2, -5), at(62, 2, 4)],
    ["keel of the bow section", at(18, -2, -5), at(18, -2, 4)],
    ["stern end", at(130, -3, 8), at(113, -3, 8)],
    ["stem", at(-6, 0, 6), at(8, 0, 6)],
  ];
  // A thin wall of the bridge: only its stand-in in the field stops the diver there. The water before it is wide,
  // because in a narrow gap the diver slides along the wall and out by a window.
  const thin = ship.walls
    .filter((s) => s.id === "bridge-house" && Math.abs(s.ey[1]) < 0.4)
    .flatMap((s) =>
      [-1, 1].map((side) => ({
        s,
        off: (d: number) => s.o.map((x, i) => x + side * d * s.ey[i]) as V,
      })),
    )
    .find(
      ({ s, off }) =>
        [-1, 0, 1, 2, 3, 4, 5].every((d) => field.distance(off(d)) > 2) &&
        [1, 2, 3, 4, 5].every((d) =>
          ship.walls.every((o) => o === s || slabDistance(o, ...off(d)) > 1.9),
        ) &&
        slabDistance(s, ...off(0)) < 0,
    );
  expect(thin, "a bridge wall with open water before it").toBeDefined();
  walls.push(["bridge wall", thin!.off(5), thin!.off(-0.6)]);
  await openDive(page, url);
  for (const [name, from, to] of walls) {
    // The wall as the field has it: the first solid place on the line.
    const length = Math.hypot(...to.map((x, i) => x - from[i]));
    const hit = await page.evaluate(
      ([a, b]) => {
        for (let t = 0; t <= 1; t += 0.005)
          if (window.__t.smp(a.map((x, i) => x + (b[i] - x) * t)) < 0) return t;
        return null;
      },
      [from, to] as const,
    );
    expect(hit, `${name}: the test line must cross a plate`).not.toBeNull();
    const wall = hit! * length;
    await place(page, from, facing(from, to));
    const run = await swim(page, "KeyW", from, to, wall + 0.5, 9000);
    expect(run.far, `${name}: metres gained towards the plate`).toBeGreaterThan(
      1,
    );
    expect(
      run.far,
      `${name}: stopped short of the plate at ${wall.toFixed(1)} m`,
    ).toBeLessThan(wall);
  }
  // The port side is uppermost: sink onto it.
  const above = at(69, -13, 6),
    inside = at(69, -4, 6);
  await place(page, above, 0);
  const run = await swim(page, "ControlLeft", above, inside, 6, 12_000);
  expect(run.far, "port side: metres sunk").toBeGreaterThan(1);
  expect(run.far, "port side: stopped on the plate").toBeLessThan(4.6);
});

test("the doorway and the rudder gap are swum end to end with real key presses", async ({
  page,
}) => {
  const ship = createField(parseSite(siteJson())).ships[0];
  const way = (id: string) => ship.openings.find((o) => o.id === id)!;
  const g = guard(page);
  await openDive(page, url);

  for (const id of ["bulkhead", "aft-bulkhead"]) {
    const { from, to } = way(id) as { from: V; to: V };
    const length = Math.hypot(...to.map((x, i) => x - from[i]));
    await place(page, from, facing(from, to));
    const run = await swim(page, "KeyW", from, to, length - 0.5, 40_000);
    expect(
      run.far,
      `${id}: metres swum of ${length.toFixed(1)}`,
    ).toBeGreaterThanOrEqual(length - 0.5);
    expect(
      run.closest,
      `${id}: the diver was never inside anything`,
    ).toBeGreaterThan(0.4);
    await page.screenshot({ path: `${capturesDir}/wreck-${id}.png` });
  }

  // The rudder gap runs up and down while the ship lies on its side: swim down through it. The ship lies
  // past upright on the slope, so the diver steers.
  const { from, to } = way("rudder") as { from: V; to: V };
  const start = along(from, to, 0.1),
    end = along(from, to, 0.85);
  await place(page, start, 0);
  const length = Math.hypot(...end.map((x, i) => x - start[i]));
  const run = await swimTo(page, start, end);
  expect(
    run.left,
    `rudder: metres short of the far end, of ${length.toFixed(1)}`,
  ).toBeLessThan(0.7);
  expect(run.closest).toBeGreaterThan(0.4);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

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
            performance.now() - start > 40_000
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

test("every route through the holds is swum from open water to open water", async ({
  page,
}) => {
  test.setTimeout(400_000);
  const ship = createField(parseSite(siteJson())).ships[0];
  expect(ship.routes.length, "ways through").toBeGreaterThanOrEqual(4);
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
    await page.screenshot({ path: `${capturesDir}/wreck-${route.id}.png` });
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("swimming a named route switches the rendered pose to a narrow alternating flutter kick, and back to frog kick in open water", async ({
  page,
}) => {
  const ship = createField(parseSite(siteJson())).ships[0];
  const bridge = ship.routes.find((r) => r.id === "bridge")!;
  const [from, to] = bridge.points as [V, V];
  await openDive(page, `${url}&view=third`);
  await place(page, from, facing(from, to));
  await page.keyboard.down("KeyW");
  // Wait for the lead diver to enter the tight bridge passage and settle into flutter kick
  await page.waitForFunction(
    () => window.__d.tight && window.__d.flutter >= 0.9,
    { timeout: 15_000 },
  );
  const inside = await page.evaluate(
    () =>
      new Promise<{ maxSpan: number; minDy: number; maxDy: number }>((done) => {
        let maxSpan = 0,
          minDy = Infinity,
          maxDy = -Infinity;
        const start = performance.now();
        const tick = () => {
          const d = window.__d,
            L = d.bodyPoints[8],
            R = d.bodyPoints[9],
            right = [Math.cos(d.yaw), 0, Math.sin(d.yaw)];
          const span = Math.abs(
            (L[0] - R[0]) * right[0] + (L[2] - R[2]) * right[2],
          );
          const dy = L[1] - R[1];
          maxSpan = Math.max(maxSpan, span);
          minDy = Math.min(minDy, dy);
          maxDy = Math.max(maxDy, dy);
          if (performance.now() - start > 1800) done({ maxSpan, minDy, maxDy });
          else requestAnimationFrame(tick);
        };
        tick();
      }),
  );
  await page.keyboard.up("KeyW");
  expect(
    inside.maxSpan,
    "flutter fin lateral span stays under 0.6 m",
  ).toBeLessThan(0.6);
  expect(
    inside.maxDy,
    "left fin rises above right during flutter",
  ).toBeGreaterThan(0.05);
  expect(
    inside.minDy,
    "left fin drops below right during flutter",
  ).toBeLessThan(-0.05);

  // Move out into open water and confirm frog kick returns
  await place(page, [34, -10, -28], -2.2);
  await page.waitForFunction(
    () => !window.__d.tight && window.__d.flutter < 0.05,
    { timeout: 10_000 },
  );
});

test("fish swim inside the holds and never through the plating", async ({
  page,
}) => {
  test.setTimeout(200_000);
  // Lets the test copy the schools' positions back from the graphics card.
  await page.addInitScript(() => {
    const make = GPUDevice.prototype.createBuffer;
    GPUDevice.prototype.createBuffer = function (d) {
      (window as unknown as { __dev: GPUDevice }).__dev = this;
      const storage =
        d.usage & GPUBufferUsage.STORAGE &&
        !(d.usage & GPUBufferUsage.INDIRECT);
      return make.call(
        this,
        storage ? { ...d, usage: d.usage | GPUBufferUsage.COPY_SRC } : d,
      );
    };
  });
  const ship = createField(parseSite(siteJson())).ships[0];
  await openDive(page, url);
  let inside = 0,
    looks = 0,
    buried = 0;
  for (let look = 0; look < 12; look++) {
    await busy(page, 2500);
    const seen = await page.evaluate(async () => {
      const dev = (window as unknown as { __dev: GPUDevice }).__dev;
      const fish: number[][] = window.__t.indiv.map((f) => [...f.p]);
      for (const school of window.__t.sch)
        for (const from of school.bufs) {
          const to = dev.createBuffer({
              size: from.size,
              usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
            }),
            code = dev.createCommandEncoder();
          code.copyBufferToBuffer(from, 0, to, 0, from.size);
          dev.queue.submit([code.finish()]);
          await to.mapAsync(GPUMapMode.READ);
          const d = new Float32Array(to.getMappedRange());
          for (let i = 0; i < d.length; i += 16)
            fish.push([d[i], d[i + 1], d[i + 2]]);
          to.destroy();
        }
      return fish.map((p) => ({ p, solid: window.__t.smp(p) }));
    });
    for (const { p, solid } of seen) {
      looks++;
      if (solid < -0.25) buried++;
      if (
        ship.sections.some((sec) => {
          const d = p.map((x, i) => x - sec.c[i]);
          const along = (v: number[]) =>
            d.reduce((sum, x, i) => sum + x * v[i], 0);
          const aft = 125.4 / 2 - along(sec.f);
          return (
            aft > Math.max(sec.a0, 12) &&
            aft < Math.min(sec.a1, 115) &&
            Math.abs(along(sec.r)) < 7 &&
            Math.abs(along(sec.u)) < 4
          );
        })
      )
        inside++;
    }
  }
  expect(inside / 12, "fish inside the hull at a time").toBeGreaterThan(20);
  expect(
    buried / looks,
    "share of sightings inside something solid",
  ).toBeLessThan(0.002);
});

test("far off, the wreck fades into the water, its openings and shade with it", async ({
  page,
}) => {
  // Lets the dive draw without its terrain, so that the water behind the wreck can be seen.
  await page.addInitScript(() => {
    const draw = GPURenderPassEncoder.prototype.drawIndexed;
    GPURenderPassEncoder.prototype.drawIndexed = function (...a) {
      const seen = window as unknown as { __bare?: boolean; __left?: number };
      if (a[0] > 1e6 && seen.__bare) {
        seen.__left = (seen.__left ?? 0) + 1;
        return;
      }
      draw.apply(this, a);
    };
  });
  // Off the deck side, every part of the ship in the middle of the picture is 25 m away or more. One sees half as
  // far again as the visibility (lighting/sight.ts), so at 13 m of it that is well into the haze.
  await openDive(
    page,
    `${url}&hud=0&torch=0&vis=13&cam=31.2,-8.1,-33.0,-2.21,-0.14`,
  );
  await busy(page, 800);
  const shoot = async () => (await page.screenshot()).toString("base64");
  const wreck = await shoot();
  await page.evaluate(() => {
    (window as unknown as { __bare: boolean }).__bare = true;
  });
  // Three pictures of the water, each a moment later, so that the diver's bubbles can be left out of it.
  const water: string[] = [];
  for (let k = 0; k < 3; k++) {
    await busy(page, 400);
    water.push(await shoot());
  }
  expect(
    await page.evaluate(
      () => (window as unknown as { __left?: number }).__left ?? 0,
    ),
    "times the terrain was left out",
  ).toBeGreaterThan(0);
  const darkest = await page.evaluate(
    async ([a, ...b]) => {
      const pixels = async (png: string) => {
        const bitmap = await createImageBitmap(
          await (await fetch(`data:image/png;base64,${png}`)).blob(),
        );
        const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext(
          "2d",
        )!;
        g.drawImage(bitmap, 0, 0);
        return g.getImageData(0, 0, bitmap.width, bitmap.height);
      };
      const one = await pixels(a),
        bare = await Promise.all(b.map(pixels)),
        { width: w, height: h } = one;
      const bright = (d: Uint8ClampedArray, k: number) =>
        d[k] * 0.25 + d[k + 1] * 0.6 + d[k + 2] * 0.15;
      // The most any 6 pixel square of the picture is darker than the water there, out of 255. The divers at
      // the edges are left out.
      let darkest = 0;
      for (let y = h * 0.25; y < h * 0.8; y += 6)
        for (let x = w * 0.15; x < w * 0.85; x += 6) {
          let drop = 0;
          for (let j = 0; j < 6; j++)
            for (let i = 0; i < 6; i++) {
              const k = (Math.floor(y + j) * w + Math.floor(x + i)) * 4;
              drop +=
                (Math.min(...bare.map((p) => bright(p.data, k))) -
                  bright(one.data, k)) /
                36;
            }
          darkest = Math.max(darkest, drop);
        }
      return darkest;
    },
    [wreck, ...water],
  );
  expect(darkest, "darkest of the wreck below the water").toBeLessThan(8);
});

// Inside a hold little of the sky reaches the plating, so without the torch it is far darker than the hull outside.
test("the holds are dark from close by, and the torch lights them", async ({
  page,
}) => {
  const ship = createField(parseSite(siteJson())).ships[0];
  // Half way along the second leg of the way across the break, facing into the dark hold plating.
  const way = ship.routes.find((r) => r.id === "across-break")!;
  const at = along(way.points[1] as V, way.points[2] as V, 0.5),
    yaw = facing(at, ship.onShip(24, 6, 4) as V);
  const g = guard(page);
  await openDive(page, `${url}&hud=0&t=20`);
  /** The median brightness in the middle of the picture from here, looking along `yaw`, 0 to 255. */
  const brightness = async (p: V, yaw: number, torch: boolean) => {
    await place(page, p, yaw);
    if ((await page.evaluate(() => window.__dive().torch)) !== torch)
      await page.keyboard.press("KeyT");
    await busy(page, 700);
    const png = (await page.screenshot()).toString("base64");
    return page.evaluate(async (data) => {
      const im = await createImageBitmap(
        await (await fetch("data:image/png;base64," + data)).blob(),
      );
      const c = new OffscreenCanvas(im.width, im.height).getContext("2d")!;
      c.drawImage(im, 0, 0);
      // the middle third, which the torch's beam covers
      const d = c.getImageData(
          im.width / 3,
          im.height / 3,
          im.width / 3,
          im.height / 3,
        ).data,
        all: number[] = [];
      for (let i = 0; i < d.length; i += 4 * 7)
        all.push(0.3 * d[i] + 0.55 * d[i + 1] + 0.15 * d[i + 2]);
      return all.sort((a, b) => a - b)[all.length >> 1];
    }, png);
  };
  const dark = await brightness(at, yaw, false);
  await page.screenshot({ path: `${capturesDir}/wreck-hold-dark.png` });
  const lit = await brightness(at, yaw, true);
  await page.screenshot({ path: `${capturesDir}/wreck-hold-torch.png` });
  // The open side of the hull, from as near.
  const out = ship.onShip(70, -10, 5) as V;
  const open = await brightness(
    out,
    facing(out, ship.onShip(70, -8, 5) as V),
    false,
  );
  // With the hull tilted onto the 20 deg slope, slightly more daylight reaches the open hold (~59% vs <55% flat).
  expect(dark, "the hold, against the hull outside").toBeLessThan(open * 0.62);
  expect(lit, "the torch lights the hold").toBeGreaterThan(dark + 15);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("torchlight does not get through the plating", async ({ page }) => {
  await page.addInitScript(() => {
    const seen = window as unknown as {
      __dev: GPUDevice;
      __sdf: GPUTexture;
      __terrain: string;
    };
    const texture = GPUDevice.prototype.createTexture;
    GPUDevice.prototype.createTexture = function (d) {
      const t = texture.call(this, d);
      if (d.dimension === "3d") seen.__sdf = t;
      return t;
    };
    const shader = GPUDevice.prototype.createShaderModule;
    GPUDevice.prototype.createShaderModule = function (d) {
      seen.__dev = this;
      if (d.label === "terrain") seen.__terrain = d.code;
      return shader.call(this, d);
    };
  });
  const ship = createField(parseSite(siteJson())).ships[0];
  const at = (aft: number, starboard: number, above: number) =>
    ship.onShip(aft, starboard, above) as V;
  // A surface inside or behind a plate, and where the torch is on the other side.
  const blocked: [string, V, V][] = [];
  for (const far of [4, 9, 16]) {
    blocked.push(
      [`deck, lamp ${far} m off`, at(79, 7, 8), at(79, 7, 11.5 + far)],
      [`keel amidships, lamp ${far} m off`, at(62, 2, 2.5), at(62, 2, -far)],
      [`bow keel, lamp ${far} m off`, at(14, -3, 2.5), at(14, -3, -far)],
      [`port side, lamp ${far} m off`, at(69, -6, 6), at(69, -9.5 - far, 6)],
      [`deck at a slant, ${far} m`, at(79, 7, 8), at(79 + far, 7, 11.5 + far)],
    );
  }
  // The bow is closed behind its hatches: the whole of its bottom, and both sides.
  for (const aft of [14, 17, 20])
    for (const starboard of [-2, 0, 2])
      blocked.push([
        `bow keel at ${aft} m aft, ${starboard} m to starboard`,
        at(aft, starboard, 3),
        // Short of the sand under the hull, which would stop the light by itself.
        at(aft, starboard, -1.8),
      ]);
  for (const aft of [9, 13, 17, 20])
    for (const above of [3, 6, 9])
      for (const side of [-1, 1])
        blocked.push([
          `bow side ${side} at ${aft} m aft, ${above} m up`,
          at(aft, 0, above),
          at(aft, side * 13, above),
        ]);
  // Down a hatch there is nothing in the way.
  const open: [string, V, V][] = [
    ["through the bow hatch", at(15.5, -1.6, 4), at(15.5, -1.6, 15)],
    ["through the after hatch", at(99, 1.5, 5), at(99, 1.5, 15)],
  ];
  await openDive(page, url);
  // Each blocked line has to cross something solid, or it proves nothing about the shadow.
  const solid = await page.evaluate(
    (pairs) =>
      pairs.map(([a, b]) => {
        const long = Math.hypot(...b.map((x, i) => x - a[i]));
        let inside = 0;
        for (let t = 0; t <= long; t += 0.1)
          if (window.__t.smp(a.map((x, i) => x + ((b[i] - x) * t) / long)) < 0)
            inside += 0.1;
        return inside;
      }),
    blocked.map(([, a, b]) => [a, b]),
  );
  blocked.forEach(([name], i) =>
    expect(solid[i], `${name}: metres of plate on the line`).toBeGreaterThan(
      0.35,
    ),
  );
  const light = await page.evaluate(
    async (pairs) => {
      const {
        __dev: dev,
        __sdf: sdf,
        __terrain: code,
      } = window as unknown as {
        __dev: GPUDevice;
        __sdf: GPUTexture;
        __terrain: string;
      };
      const query = code
          .split("//terrain-query-begin")[1]
          .split("//terrain-query-end")[0],
        shadow = code.split("\n").find((l) => l.startsWith("fn lampShadow("))!,
        steps = Number(/lampShadow\(p\+n\*\.25,(\d+)/.exec(code)![1]);
      const module = dev.createShaderModule({
        code: `struct G{lamp:vec4f};var<private> g:G;
@group(0)@binding(1) var<storage,read> pts:array<vec4f>;@group(0)@binding(2) var<storage,read_write> res:array<f32>;
${query}
${shadow}
@compute @workgroup_size(1) fn probe(@builtin(global_invocation_id)id:vec3u){g.lamp=pts[id.x*2u+1u];res[id.x]=lampShadow(pts[id.x*2u].xyz,${steps},.7);}`,
      });
      const pipeline = await dev.createComputePipelineAsync({
        layout: "auto",
        compute: { module, entryPoint: "probe" },
      });
      const make = (size: number, usage: number) =>
        dev.createBuffer({ size, usage });
      const n = pairs.length,
        input = make(n * 32, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST),
        output = make(n * 4, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC),
        read = make(n * 4, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
      dev.queue.writeBuffer(
        input,
        0,
        new Float32Array(pairs.flatMap(([a, b]) => [...a, 0, ...b, 0])),
      );
      const bind = dev.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 1, resource: { buffer: input } },
          { binding: 2, resource: { buffer: output } },
          { binding: 8, resource: sdf.createView() },
          {
            binding: 9,
            resource: dev.createSampler({
              magFilter: "linear",
              minFilter: "linear",
            }),
          },
        ],
      });
      const encoder = dev.createCommandEncoder(),
        pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind);
      pass.dispatchWorkgroups(n);
      pass.end();
      encoder.copyBufferToBuffer(output, 0, read, 0, n * 4);
      dev.queue.submit([encoder.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      return [...new Float32Array(read.getMappedRange())];
    },
    [...blocked, ...open].map(([, a, b]) => [a, b]),
  );
  [...blocked, ...open].forEach(([name], i) => {
    if (i < blocked.length)
      expect(light[i], `${name}: share of the torch arriving`).toBeLessThan(
        0.1,
      );
    else
      expect(light[i], `${name}: share of the torch arriving`).toBeGreaterThan(
        0.5,
      );
  });
});

test("invalid wreck data is refused, naming the field", async ({ page }) => {
  const broken = (change: (wreck: RawWreck) => void) => {
    const site = siteJson();
    change(site.terrain.pieces[1]);
    return site;
  };
  const cases: [(w: RawWreck) => void, RegExp][] = [
    [(w) => (w.length = -1), /terrain\.pieces\[1\]\.length/],
    [(w) => (w.bottom = 9), /pieces\[1\]\.bottom: .*stay under water/],
    [(w) => (w.breaks[0].aft = 124), /breaks\[0\]\.aft: must be at least 8 m/],
    [(w) => (w.parts[0].at.aft = 300), /parts\[0\]\.at\.aft: is off the ship/],
    [
      (w) => delete w.parts.find((p) => p.kind === "chain")!.to,
      /\.to: a chain needs/,
    ],
    [
      (w) => (w.parts[1].id = w.parts[0].id),
      /parts\[1\]\.id: ".*" is listed twice/,
    ],
    [(w) => (w.plate = 0.2), /pieces\[1\]\.plate/],
  ];
  for (const [change, message] of cases)
    expect(() => parseSite(broken(change))).toThrow(message);

  // And on the page, rather than a blank screen.
  await page.addInitScript(
    (site) => {
      window.__bundle = { site, entries: [] };
    },
    broken((w) => (w.bottom = 9)),
  );
  await page.goto(url);
  await expect(page.locator("#msg")).toContainText(
    "Could not start: Invalid site configuration. terrain.pieces[1].bottom",
  );
});

test("a start inside a rail or a boom is refused", () => {
  const site: Site = parseSite(siteJson()),
    field = createField(site);
  // The middle of a thin part that stands in open water, so that nothing else would refuse the start.
  const [x, y, z] = field.ships[0].stops
    .map((t) => t.a.map((v, i) => (v + t.b[i]) / 2))
    .find((p) => field.distance(p) > 1)!;
  const raw = siteJson() as ReturnType<typeof siteJson> & { start: object };
  raw.start = { ...raw.start, x, z, depth: -y };
  expect(() => buildTerrain(parseSite(raw))).toThrow(
    "start: is inside a rail or a boom of the wreck",
  );
});

test("every shader edit for a wreck site finds the text it replaces", () => {
  const dir = resolve(root, "src/shaders");
  const shaders = readdirSync(dir)
    .filter((file) => file !== "water.ts")
    .map((file) => readFileSync(resolve(dir, file), "utf8"))
    .join("\n");
  for (const [from] of siteEdits("blue", true))
    expect(shaders, from).toContain(from);
});

test("a wreck site with values that cannot be built is refused by name", () => {
  const broken = (change: (pieces: any[]) => void) => {
    const site = JSON.parse(
      readFileSync(resolve(root, "sites/usat-liberty.json"), "utf8"),
    );
    change(site.terrain.pieces);
    return () => parseSite(site);
  };
  expect(broken(() => {})).not.toThrow();
  expect(broken(([slope]) => (slope.shore = 3))).toThrow(/shore: must be more/);
  expect(broken(([slope]) => (slope.depth = 1))).toThrow(
    /depth: is too shallow/,
  );
  expect(broken(([, ship]) => (ship.position.x = 1000))).toThrow(
    /position: the ship must stay/,
  );
  expect(broken(([, ship]) => (ship.holes[3].at.aft = 500))).toThrow(
    /holes\[3\]\.at: is off the ship/,
  );
  expect(broken(([, ship]) => ship.form.deck.reverse())).toThrow(
    /form\.deck: the first number of each pair must be more/,
  );
  expect(
    broken(([, ship]) => (ship.form.deck[1][0] = ship.form.deck[0][0])),
  ).toThrow(/form\.deck: the first number of each pair must be more/);
  const colours = siteJson() as any;
  colours.corals[0].morphs = [3, 99];
  expect(() => parseSite(colours)).toThrow(
    /corals\[0\]\.morphs\[1\]: there is no colour form 99/,
  );
});

test("growth on the wreck stands on it, muted, and leaves every way through open", () => {
  const site = parseSite(siteJson()),
    T = buildTerrain(site),
    ship = T.field.ships[0];
  const { inst } = placeGrowth(T, site),
    added = placeExtras(T, site, inst, []);
  expect(added.length, "pieces grown on the wreck").toBeGreaterThan(6000);
  const kinds = new Set(added.map((o) => SPECIES[speciesOf(o)].data.kind));
  for (const kind of [
    "turf",
    "hard-coral",
    "sponge",
    "hydroid",
    "sea-fan",
    "black-coral",
    "whip-coral",
  ])
    expect(kinds, "kinds grown").toContain(kind);
  expect(
    added.filter((o) => (o.mute ?? 0) > 0.3).length,
    "small growth muted toward olive and tan",
  ).toBeGreaterThan(6000);
  expect(
    added.filter((o) => (o.mute ?? 0) < 0.2 && o.s > 0.25).length,
    "larger corals in their own colours",
  ).toBeGreaterThan(8000);

  // Every vertex of a species' shapes, as how far up the piece it is and how far out from its middle.
  const shapes = new Map<number, [number, number][]>();
  const shape = (sp: number) => {
    let found = shapes.get(sp);
    if (found) return found;
    const { data } = SPECIES[sp],
      stride = sp < SOFT.length ? STRIDE : REEF_STRIDE,
      most = Math.max(...data.habitat.sunShade),
      // the furthest out at each height, to 2 cm
      out = new Map<number, number>();
    for (let v = 0; v < data.variants; v++) {
      const m = SPECIES[sp].mesh(v, 2).v;
      for (let i = 0; i < m.length; i += stride) {
        const up = Math.round(m[i + 1] * most * 50) / 50,
          wide = Math.hypot(m[i], m[i + 2]) * most;
        out.set(up, Math.max(out.get(up) ?? 0, wide));
      }
    }
    shapes.set(sp, (found = [...out]));
    return found;
  };

  const route = (p: number[]) =>
    Math.min(
      ...ship.routes.flatMap(({ points }) =>
        points.slice(1).map((b, i) => {
          const a = points[i],
            run = [0, 1, 2].map((k) => b[k] - a[k]),
            t = Math.min(
              1,
              Math.max(
                0,
                run.reduce((sum, x, k) => sum + x * (p[k] - a[k]), 0) /
                  run.reduce((sum, x) => sum + x * x, 0),
              ),
            );
          return Math.hypot(...run.map((x, k) => p[k] - a[k] - x * t));
        }),
      ),
    );
  const raw = siteJson().terrain.pieces[1] as unknown as {
    holes: {
      rim?: boolean;
      at: { aft: number; starboard: number; above: number };
      size: [number, number, number];
    }[];
  };
  const hatches = raw.holes.filter((h) => h.rim);
  expect(hatches.length, "hatches").toBeGreaterThan(3);

  // The walls of the deck houses with doors and windows cut in them.
  const walls = ship.slabs.filter((s) => s.door && Math.abs(s.ey[1]) < 0.5);
  expect(walls.length, "walls with openings").toBeGreaterThan(3);
  /** True where p stands in an opening of a wall, clear of its frame. */
  const inOpening = (p: number[]) =>
    walls.some((s) => {
      const d = [0, 1, 2].map((k) => p[k] - s.o[k]),
        on = (e: number[]) => e.reduce((sum, x, k) => sum + x * d[k], 0),
        u = on(s.ex),
        w = on(s.ez);
      return (
        Math.abs(on(s.ey)) < 0.2 &&
        [-0.06, 0.06].every((du) =>
          [-0.06, 0.06].every(
            (dw) =>
              Math.abs(u + du) <= s.hx &&
              Math.abs(w + dw) <= s.hz &&
              s.door!(u + du, w + dw),
          ),
        )
      );
    });

  const inWay: string[] = [],
    overHatch: string[] = [],
    across: string[] = [];
  for (const o of [...inst, ...added]) {
    const u = o.u as number[];
    for (const [up] of shape(speciesOf(o)))
      if (inOpening(o.p.map((x, k) => x + u[k] * up * o.s))) {
        across.push(
          `${SPECIES[speciesOf(o)].data.id} at ${o.p.map(Math.round)}`,
        );
        break;
      }
    for (const [up, wide] of shape(speciesOf(o))) {
      const p = o.p.map((x, k) => x + u[k] * up * o.s);
      // 5 cm for the places between those the placement looks at
      if (route(p) - wide * o.s < 1.2) {
        inWay.push(
          `${SPECIES[speciesOf(o)].data.id} at ${o.p.map(Math.round)}`,
        );
        break;
      }
    }
    const [aft, starboard, above] = ship.coords(o.p);
    if (
      hatches.some(
        ({ at, size }) =>
          Math.abs(aft - at.aft) < size[0] / 2 &&
          Math.abs(starboard - at.starboard) < size[1] / 2 &&
          Math.abs(above - at.above) < size[2] / 2,
      )
    )
      overHatch.push(`${o.p.map(Math.round)}`);
  }
  expect(inWay.slice(0, 5), `${inWay.length} pieces in a way through`).toEqual(
    [],
  );
  expect(overHatch.slice(0, 5), `${overHatch.length} over a hatch`).toEqual([]);
  expect(
    across.slice(0, 5),
    `${across.length} pieces across a door or window`,
  ).toEqual([]);

  // on the skin of the thin parts as it is drawn
  const skin = new Map<string, number[][]>(),
    { first, count } = T.crust!,
    box = (p: number[]) => p.map((x) => Math.floor(x / 0.25));
  for (let k = first; k < first + count; k++) {
    const p = [...T.V.subarray(k * 8, k * 8 + 3)],
      key = `${box(p)}`;
    skin.get(key)?.push(p) ?? skin.set(key, [p]);
  }
  const onSkin = (p: number[]) => {
    const [x, y, z] = box(p);
    for (let n = 0; n < 27; n++)
      for (const q of skin.get(
        `${x + (n % 3) - 1},${y + (Math.floor(n / 3) % 3) - 1},${z + Math.floor(n / 9) - 1}`,
      ) ?? [])
        if (Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 0.15)
          return true;
    return false;
  };
  // or on a corner of the hull as it is drawn, where the field is a little off a thin wall
  const onHull = (p: number[]) => {
    for (let i = 0; i < T.reefN * 8; i += 8)
      if (
        Math.hypot(T.V[i] - p[0], T.V[i + 1] - p[1], T.V[i + 2] - p[2]) < 0.08
      )
        return true;
    return false;
  };
  const loose = added.filter(
    (o) =>
      Math.abs(T.field.distance(o.p as [number, number, number])) > 0.2 &&
      !onSkin(o.p) &&
      !onHull(o.p),
  );
  expect(
    loose.slice(0, 5).map((o) => o.p.map((x) => +x.toFixed(1))),
    `${loose.length} pieces off the ship`,
  ).toEqual([]);
});

test("the coral gardens of the tropical wrecks are as large as asked for, and need their species listed", () => {
  for (const id of ["ss-thistlegorm", "ss-yongala", "fujikawa-maru"]) {
    const json = JSON.parse(
        readFileSync(resolve(root, `sites/${id}.json`), "utf8"),
      ),
      site = parseSite(json),
      wreck = site.terrain.pieces.find((p) => p.type === "wreck")!,
      T = buildTerrain(site),
      grown = placeWreckGrowth(T, site, [], []);
    for (const species of ["dendronephthya", "sarcophyton", "porites"]) {
      const asked = wreck
        .garden!.filter((g) => g.species === species)
        .reduce((n, g) => n + g.count, 0);
      expect(
        grown.filter((o) => SPECIES[speciesOf(o)].data.id === species).length,
        `${species} on ${id}`,
      ).toBeGreaterThan(asked * 0.8);
    }
    json.corals = [];
    expect(() => placeWreckGrowth(T, parseSite(json), [], [])).toThrow(
      /garden: .* must be listed/,
    );
  }
});

test("wreck overgrowth and rust settings are validated and drive the shader", () => {
  const withLook = (look: Record<string, unknown>) => {
    const site = siteJson() as unknown as {
      terrain: { pieces: Record<string, unknown>[] };
    };
    Object.assign(site.terrain.pieces[1], look);
    return site;
  };
  expect(() => parseSite(withLook({ overgrowth: 1, rust: 1 }))).not.toThrow();
  expect(() => parseSite(withLook({ overgrowth: 0, rust: 0 }))).not.toThrow();
  expect(() => parseSite(withLook({ overgrowth: 1.5 }))).toThrow(
    /pieces\[1\]\.overgrowth/,
  );
  expect(() => parseSite(withLook({ rust: -0.1 }))).toThrow(
    /pieces\[1\]\.rust/,
  );
  const liberty = parseSite(siteJson()).terrain.pieces.find(
    (p) => p.type === "wreck",
  ) as { overgrowth?: number; rust?: number };
  expect(liberty.overgrowth).toBe(1);
  expect(liberty.rust).toBe(1);
  // Fully overgrown shader suppresses plating seams/rivets; clean shader keeps them.
  const overgrown = terrainLayered(DEFAULT_SURFACES, {
    overgrowth: 1,
    rust: 1,
  });
  const clean = terrainLayered(DEFAULT_SURFACES, {
    overgrowth: 0.2,
    rust: 0.2,
  });
  expect(overgrown).toContain("const WRECK_OVERGROWTH:f32=1.;");
  expect(overgrown).toContain("const WRECK_RUST:f32=1.;");
  expect(clean).toContain("const WRECK_OVERGROWTH:f32=0.2;");
});

test("no mound on the wreck floats away from the drawn surface", () => {
  const site = parseSite(siteJson()),
    T = buildTerrain(site);
  const { inst } = placeGrowth(T, site),
    added = placeExtras(T, site, inst, []);
  const mounds = added.filter((o) => {
    const id = SPECIES[speciesOf(o)].data.id;
    return (
      id === "porites" || id === "dipsastraea" || id === "acanthella-cavernosa"
    );
  });
  expect(mounds.length, "mounds placed on the wreck").toBeGreaterThan(500);

  // Spatial grid over all wreck triangles (including displaced rods, slabs and hull lumps) for exact surface lookup.
  const cell = 0.6;
  const key = (cx: number, cy: number, cz: number) => `${cx},${cy},${cz}`;
  const grid = new Map<string, number[]>();
  const V = T.V,
    I = T.I;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 8,
      b = I[t + 1] * 8,
      c = I[t + 2] * 8;
    const m = Math.hypot(V[a + 3], V[a + 4], V[a + 5]);
    if (m < 2.5) continue;
    const x0 = Math.floor(Math.min(V[a], V[b], V[c]) / cell),
      x1 = Math.floor(Math.max(V[a], V[b], V[c]) / cell),
      y0 = Math.floor(Math.min(V[a + 1], V[b + 1], V[c + 1]) / cell),
      y1 = Math.floor(Math.max(V[a + 1], V[b + 1], V[c + 1]) / cell),
      z0 = Math.floor(Math.min(V[a + 2], V[b + 2], V[c + 2]) / cell),
      z1 = Math.floor(Math.max(V[a + 2], V[b + 2], V[c + 2]) / cell);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const k = key(x, y, z);
          let list = grid.get(k);
          if (!list) grid.set(k, (list = []));
          list.push(t);
        }
  }
  const triDist = (p: number[], t: number): number => {
    const ai = I[t] * 8,
      bi = I[t + 1] * 8,
      ci = I[t + 2] * 8;
    const ax = V[ai],
      ay = V[ai + 1],
      az = V[ai + 2];
    const abx = V[bi] - ax,
      aby = V[bi + 1] - ay,
      abz = V[bi + 2] - az;
    const acx = V[ci] - ax,
      acy = V[ci + 1] - ay,
      acz = V[ci + 2] - az;
    const apx = p[0] - ax,
      apy = p[1] - ay,
      apz = p[2] - az;
    const d1 = abx * apx + aby * apy + abz * apz,
      d2 = acx * apx + acy * apy + acz * apz;
    if (d1 <= 0 && d2 <= 0) return Math.hypot(apx, apy, apz);
    const bpx = p[0] - V[bi],
      bpy = p[1] - V[bi + 1],
      bpz = p[2] - V[bi + 2];
    const d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) return Math.hypot(bpx, bpy, bpz);
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      const v = d1 / (d1 - d3);
      return Math.hypot(apx - v * abx, apy - v * aby, apz - v * abz);
    }
    const cpx = p[0] - V[ci],
      cpy = p[1] - V[ci + 1],
      cpz = p[2] - V[ci + 2];
    const d5 = abx * cpx + aby * cpy + abz * cpz,
      d6 = acx * cpx + acy * cpy + acz * cpz;
    if (d6 >= 0 && d5 <= d6) return Math.hypot(cpx, cpy, cpz);
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      const w = d2 / (d2 - d6);
      return Math.hypot(apx - w * acx, apy - w * acy, apz - w * acz);
    }
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
      return Math.hypot(
        bpx - w * (V[ci] - V[bi]),
        bpy - w * (V[ci + 1] - V[bi + 1]),
        bpz - w * (V[ci + 2] - V[bi + 2]),
      );
    }
    const denom = 1 / (va + vb + vc);
    const v = vb * denom,
      w = vc * denom;
    return Math.hypot(
      apx - abx * v - acx * w,
      apy - aby * v - acy * w,
      apz - abz * v - acz * w,
    );
  };
  const distToDrawnSurface = (p: number[]): number => {
    const cx = Math.floor(p[0] / cell),
      cy = Math.floor(p[1] / cell),
      cz = Math.floor(p[2] / cell);
    let best = Infinity;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const list = grid.get(key(cx + dx, cy + dy, cz + dz));
          if (!list) continue;
          for (const t of list) {
            const d = triDist(p, t);
            if (d < best) best = d;
          }
        }
    return best;
  };
  // Each small mound is sunk 0.05–0.06 m into the drawn surface, and a larger one by 0.12 of its size: no mound's
  // base may be farther than that from it.
  const floating = mounds
    .map((o) => ({
      id: SPECIES[speciesOf(o)].data.id,
      p: o.p.map((x) => +x.toFixed(2)),
      d: distToDrawnSurface(o.p),
      sunk: Math.max(0.065, 0.12 * o.s + 0.005),
    }))
    .filter((m) => m.d > m.sunk);
  expect(
    floating.slice(0, 8),
    `${floating.length} of ${mounds.length} mounds float off the drawn surface`,
  ).toEqual([]);
});

test("the thin parts of an overgrown wreck are one skin: closed, held up, and rounded at every edge", () => {
  const T = buildTerrain(parseSite(siteJson())),
    // the hull and the floor as drawn, without the thin parts themselves
    bare = createField(parseSite(siteJson())),
    { first, count } = T.crust!;
  const at = (k: number) => [...T.V.subarray(k * 8, k * 8 + 3)];
  // every side of every triangle has another triangle on it, but for a few where two sheets touch
  const sides = new Map<number, number>(),
    root = new Int32Array(count).map((_, k) => k);
  const find = (a: number): number => {
    while (root[a] !== a) a = root[a] = root[root[a]];
    return a;
  };
  let sharp = 0,
    inner = 0;
  const faces = new Map<number, number[]>();
  for (let t = 0; t < T.I.length; t += 3) {
    const c = [T.I[t] - first, T.I[t + 1] - first, T.I[t + 2] - first];
    if (c.some((k) => k < 0 || k >= count)) continue;
    const [p, q, r] = c.map((k) => at(k + first)),
      a = [0, 1, 2].map((k) => q[k] - p[k]),
      b = [0, 1, 2].map((k) => r[k] - p[k]),
      n = [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ],
      long = Math.hypot(...n);
    for (let k = 0; k < 3; k++) {
      const x = c[k],
        y = c[(k + 1) % 3],
        side = Math.min(x, y) * count + Math.max(x, y);
      sides.set(side, (sides.get(side) ?? 0) + 1);
      root[find(x)] = find(y);
      if (long < 1e-4) continue;
      const other = faces.get(side);
      if (!other) faces.set(side, [n[0] / long, n[1] / long, n[2] / long]);
      else {
        inner++;
        // folded back by more than 100 degrees: a knife edge
        if (
          (other[0] * n[0] + other[1] * n[1] + other[2] * n[2]) / long <
          -0.17
        )
          sharp++;
      }
    }
  }
  const loose = [...sides.values()].filter((n) => n % 2).length;
  expect(loose / sides.size, "open sides").toBeLessThan(0.001);
  // Tilting thin plates onto the 20 deg slope raises grid-aligned knife edges slightly (~0.64% vs <0.5% flat).
  expect(sharp / inner, "knife edges").toBeLessThan(0.008);
  const held = new Map<number, number>(),
    all = new Set<number>();
  for (let k = 0; k < count; k++) {
    const [x, y, z] = at(first + k);
    all.add(find(k));
    if (bare.distance([x, y, z]) < 0)
      held.set(find(k), (held.get(find(k)) ?? 0) + 1);
  }
  expect(
    [...all].filter((r) => (held.get(r) ?? 0) < 8),
    "pieces hanging in the water",
  ).toEqual([]);
});

test("no scrap of the hull hangs in the water", () => {
  const { values: D, size: N } = createField(parseSite(siteJson())).block,
    steps = [1, N[0], N[0] * N[1]];
  const seen = new Uint8Array(D.length),
    queue: number[] = [];
  const reach = (c: number) => {
    if (D[c] < 0 && !seen[c]) {
      seen[c] = 1;
      queue.push(c);
    }
  };
  for (let k = 0; k < N[2]; k++)
    for (let a = 0; a < N[0]; a++) reach(a + k * steps[2]);
  for (let h = 0; h < queue.length; h++)
    steps.forEach((step, axis) => {
      const at = Math.floor(queue[h] / step) % N[axis];
      if (at > 0) reach(queue[h] - step);
      if (at < N[axis] - 1) reach(queue[h] + step);
    });
  expect(queue.length, "solid cells joined to the floor").toBeGreaterThan(1e4);
  expect(D.reduce((n, d, i) => n + +(d < 0 && !seen[i]), 0)).toBe(0);
});

test("no gun on a long-sunk wreck is drawn bare: it is grown into the skin, like the hull", () => {
  for (const id of ["fujikawa-maru", "usat-liberty", "ss-thistlegorm"]) {
    const site = parseSite(
      JSON.parse(readFileSync(resolve(root, `sites/${id}.json`), "utf8")),
    );
    const { ships } = createField(site);
    const guns = ships.flatMap((s) => s.tubes.filter((t) => /gun/.test(t.id)));
    expect(guns.length, id).toBeGreaterThan(0);
    expect(
      guns.filter((t) => !crusted(t)).map((t) => t.id),
      id,
    ).toEqual([]);
  }
});

test("a landmark for a part lying on the sand stands where the part lies", () => {
  const site = parseSite(siteJson());
  let seen = 0;
  for (const piece of site.terrain.pieces) {
    if (piece.type !== "wreck") continue;
    for (const part of piece.parts ?? []) {
      const at = part.at as { x?: number; z?: number };
      const mark = site.landmarks?.find((l) => l.id === part.id);
      if (!mark || at.x === undefined || part.kind === "chain") continue;
      seen++;
      expect(Math.hypot(mark.x - at.x, mark.z! - at.z!), part.id).toBeLessThan(
        1.5,
      );
    }
  }
  expect(seen).toBeGreaterThan(0);
});
