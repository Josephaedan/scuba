// The final check of one published site: it loads in every time slot, is swum, loads the same twice, and is
// timed. Faults are recorded, not asserted: the report (scripts/final-check-report.mjs) judges them.
import { test, type Browser, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLOSEST_OK } from "../../scripts/final-check-report.mjs";
import { countFrames } from "../../scripts/frame-rate.mjs";
import { parseSite } from "../../src/config/parse";
import { MATERIAL, buildTerrain } from "../../src/terrain/mesh";
import { SHORE_WATER } from "../../src/swim/shore";
import { createField } from "../../src/terrain/field";
import type { Vec3 } from "../../src/maths/types";
import { root } from "../entries";
import { guard, openDive, target } from "../helpers";
import views from "./slow-views.json" with { type: "json" };

const OUT = process.env.FINAL_CHECK_OUT!;
const WIDE = { width: 2560, height: 1440 };

interface Leg {
  name: string;
  to: Vec3;
  /** Put the diver here before the leg, as at the start of a route. */
  from?: Vec3;
  speed: number;
  /** May rise over what is in the way: a leg in open water, not a route through a wreck. */
  climb: boolean;
}

/**
 * Where to swim, the most telling first: along each route through a wreck, out past the boundary to north,
 * south, east and west, a lap round each wreck, and round the site.
 */
function course(
  field: ReturnType<typeof createField>,
  site: ReturnType<typeof parseSite>,
): Leg[] {
  const r = site.boundary.radius;
  /** Raised until there is open water round it. */
  const open = (
    x: number,
    z: number,
    y = field.floorHeight(x, z) + 3,
  ): Vec3 => {
    while (field.distance([x, y, z]) < 2 && y < -2) y += 0.5;
    return [x, Math.min(y, -2), z];
  };
  const mark = (name: string, to: Vec3, speed: number): Leg => ({
    name,
    to,
    speed,
    climb: true,
  });
  const legs: Leg[] = [];
  for (const ship of field.ships)
    for (const route of ship.routes)
      for (let i = 1; i < route.points.length; i++)
        legs.push({
          name: `route ${route.id}, leg ${i}`,
          from: i === 1 ? (route.points[0] as Vec3) : undefined,
          to: route.points[i] as Vec3,
          speed: 2,
          climb: false,
        });
  const radius = Math.min(r * 0.45, 30);
  // out past the boundary, over ground made as the diver goes, and back. Round a wreck these start at the
  // start point and keep above its masts: the autopilot cannot find its way out from inside a ship.
  const above = field.ships.length
    ? Math.min(-2, Math.max(...field.ships.map((s) => s.bounds.hi[1])) + 3)
    : undefined;
  const start: Vec3 = [site.start.x, -site.start.depth, site.start.z];
  for (const [way, x, z] of [
    ["south", 0, 1],
    ["north", 0, -1],
    ["east", 1, 0],
    ["west", -1, 0],
  ] as const) {
    if (above !== undefined)
      legs.push({
        ...mark(
          `up from the start, ${way}`,
          open(start[0], start[2], above),
          8,
        ),
        from: start,
      });
    legs.push(
      mark(
        `${way} past the boundary`,
        open(x * (r + 28), z * (r + 28), above),
        14,
      ),
    );
    legs.push(
      mark(`back from the ${way}`, open(x * radius, z * radius, above), 14),
    );
  }
  const boxes = field.ships.map((s) => s.bounds);
  for (const [n, { lo, hi }] of boxes.entries()) {
    const mid = lo.map((x, i) => (x + hi[i]) / 2);
    const half = [(hi[0] - lo[0]) / 2 + 3, (hi[2] - lo[2]) / 2 + 3];
    // over the decks, which crosses masts and funnels
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      legs.push(
        mark(
          `round wreck ${n + 1}, ${i}`,
          open(
            mid[0] + Math.sin(a) * half[0],
            mid[2] + Math.cos(a) * half[1],
            Math.min(hi[1] + 1, -3),
          ),
          9,
        ),
      );
    }
  }
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    let x = Math.sin(a) * radius,
      z = Math.cos(a) * radius;
    // a mark under or in a wreck cannot be swum to: moved out past it
    while (
      boxes.some(
        ({ lo, hi }) =>
          x > lo[0] - 2 && x < hi[0] + 2 && z > lo[2] - 2 && z < hi[2] + 2,
      )
    ) {
      x *= 1.15;
      z *= 1.15;
    }
    // round a wreck site above the masts too: a straight way between two marks can cross the ship
    legs.push(mark(`round the site ${i}`, open(x, z, above), 8));
  }
  return legs;
}

/**
 * Where the seabed comes so near the surface that a diver, held 0.8 m under it, cannot keep clear of the
 * bottom: the nearest such place to the middle of the site, out to 30 m past its boundary.
 */
function shallows(
  field: ReturnType<typeof createField>,
  site: ReturnType<typeof parseSite>,
) {
  const far = site.boundary.radius + 30;
  let radius = Infinity,
    at: number[] = [],
    highest = -Infinity;
  for (let x = -far; x <= far; x += 1)
    for (let z = -far; z <= far; z += 1) {
      const out = Math.hypot(x, z),
        floor = field.floorHeight(x, z);
      if (out > far) continue;
      highest = Math.max(highest, floor);
      if (floor > -0.8 - CLOSEST_OK && out < radius)
        [radius, at] = [out, [x, z]];
    }
  return radius === Infinity
    ? undefined
    : {
        radius: +radius.toFixed(0),
        at,
        floorDepth: +(-highest).toFixed(2),
        boundary: site.boundary.radius,
        /** The least the diver came above the seabed when swum there. */
        under: undefined as number | undefined,
      };
}

/**
 * True where a leg ended because of the beach: at the surface, with water too shallow to swim just ahead; or, for
 * a leg out of time while still gaining, with such water anywhere on the way left, along which the game slows a
 * diver.
 */
function atShore(
  field: ReturnType<typeof createField>,
  at: number[],
  to: Vec3,
  gaining: boolean,
): boolean {
  const far = Math.hypot(to[0] - at[0], to[2] - at[2]) || 1;
  if (at[1] < -1.2) return false;
  for (let s = 0.25; s <= (gaining ? far : 2.5); s += 0.25) {
    const x = at[0] + ((to[0] - at[0]) / far) * s,
      z = at[2] + ((to[2] - at[2]) / far) * s;
    if (field.floorHeight(x, z) > -SHORE_WATER) return true;
  }
  return false;
}

/** Swims one leg by setting the diver's speed, so that the game's own walls and floor stop them. */
function swimLeg(page: Page, leg: Leg) {
  return page.evaluate(
    ({ to, from, speed, climb }) =>
      new Promise<{
        left: number;
        at: number[];
        metres: number;
        closest: number;
        closestAt: number[];
        belowFloor: number;
        belowAt: number[];
        uncovered: number;
        /** The least the diver came above the seabed, straight down. */
        under: number;
        /** True if the leg's time ran out while the diver was still getting nearer. */
        gaining: boolean;
        seconds: number;
      }>((done) => {
        const c = window.__cam,
          t = window.__stream,
          s = window.__s;
        if (from) {
          c.p = [...from];
          c.v = s.v = [0, 0, 0];
        }
        const out = {
          left: 0,
          at: [] as number[],
          metres: 0,
          closest: 1e3,
          closestAt: [] as number[],
          belowFloor: 0,
          belowAt: [] as number[],
          uncovered: 0,
          under: 1e3,
          gaining: false,
          seconds: 0,
        };
        const start = performance.now();
        let best = Infinity,
          gained = start,
          last = [...c.p],
          n = 0;
        const step = () => {
          const now = performance.now(),
            p = c.p,
            d = to.map((x, i) => x - p[i]),
            // over an open water mark is there: what is under it need not be dived into
            left = climb && Math.hypot(d[0], d[2]) < 1.5 ? 0 : Math.hypot(...d);
          // the first frames after being put somewhere are the game pushing out of where it was put
          if (++n > 2) {
            out.metres += Math.hypot(...p.map((x, i) => x - last[i]));
            const near = t.distance(p);
            if (near < out.closest) {
              out.closest = near;
              out.closestAt = p.map((x) => +x.toFixed(1));
            }
            out.under = Math.min(out.under, p[1] - t.floorHeight(p[0], p[2]));
            if (
              p.some((x) => !Number.isFinite(x)) ||
              p[1] < t.floorHeight(p[0], p[2])
            ) {
              if (!out.belowFloor++) out.belowAt = p.map((x) => +x.toFixed(1));
            }
          }
          last = [...p];
          if (n % 20 === 0) {
            // every tile within sight has its ground, but for those wholly under the reef mesh
            const x0 = Math.floor(p[0] / 8),
              z0 = Math.floor(p[2] / 8);
            let bare = false;
            for (let ix = x0 - 3; ix <= x0 + 3; ix++)
              for (let iz = z0 - 3; iz <= z0 + 3; iz++) {
                const gap = Math.hypot(
                  Math.max(ix * 8 - p[0], p[0] - ix * 8 - 8, 0),
                  Math.max(iz * 8 - p[2], p[2] - iz * 8 - 8, 0),
                );
                if (
                  gap < 16 &&
                  !t.seabed.has(ix, iz) &&
                  t.seabed.mesh(ix, iz, 2)
                )
                  bare = true;
              }
            if (bare) out.uncovered++;
          }
          if (left < best - 0.5) {
            best = left;
            gained = now;
          }
          // no nearer for 5 s, or half a minute on one leg: stuck
          if (left < 0.8 || now - gained > 5000 || now - start > 30_000) {
            out.left = left < 0.8 ? 0 : left;
            out.gaining = now - gained <= 5000;
            out.at = p.map((x) => +x.toFixed(1));
            out.seconds = (now - start) / 1000;
            c.v = s.v = [0, 0, 0];
            done(out);
            return;
          }
          let way = d.map((x) => x / Math.hypot(...d));
          if (climb) {
            const flat = Math.hypot(way[0], way[2]) || 1,
              ahead = [
                p[0] + (way[0] / flat) * 1.8,
                p[1],
                p[2] + (way[2] / flat) * 1.8,
              ];
            // Something comes nearer ahead: over the top. At the surface there is no over, so the diver keeps
            // on into it, and the leg ends as stuck when 5 s bring it no nearer.
            const gap = t.distance(ahead);
            if (gap < 1.2 && gap < t.distance(p) && left > 2.5 && p[1] < -1.5) {
              way = [way[0] * 0.25, 1, way[2] * 0.25];
              const long = Math.hypot(...way);
              way = way.map((x) => x / long);
              // rising takes a while to bring the mark nearer
              gained = Math.max(gained, now - 2500);
            }
          }
          // Fast only where there is room: a frame's step (0.05 s at most) stays a fifth of the way to rock, so that
          // the autopilot cannot jump through a plate that no diver could.
          const pace = Math.min(speed, Math.max(1.5, t.distance(p) * 4));
          c.v = s.v = way.map((x) => x * pace);
          if (Math.hypot(d[0], d[2]) > 0.3)
            c.yaw = s.yaw = Math.atan2(d[0], -d[2]);
          c.pit = s.pit = Math.asin(Math.max(-0.9, Math.min(0.9, way[1])));
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    leg,
  );
}

/** What was built, as numbers that two loads must share. */
function fingerprint(page: Page) {
  return page.evaluate(() => {
    const hash = (values: ArrayLike<number>) => {
      const bytes = new Uint8Array(Float64Array.from(values).buffer);
      let h = 0x811c9dc5;
      for (let i = 0; i < bytes.length; i++)
        h = Math.imul(h ^ bytes[i], 16777619) >>> 0;
      return `${values.length}:${h}`;
    };
    const t = window.__stream,
      samples: number[] = [];
    for (let x = -96; x <= 96; x += 6)
      for (let z = -96; z <= 96; z += 6) {
        const y = t.floorHeight(x, z);
        samples.push(y, t.distance([x, y + 3, z]));
      }
    const piece = (g: { k: number; p: number[]; s: number; y: number }) => [
      g.k,
      ...g.p,
      g.s,
      g.y,
    ];
    const tiles = [
      [10, 10],
      [-11, 9],
      [12, -12],
    ];
    return {
      terrain: [hash(t.mesh.V), hash(t.mesh.I), hash(samples)].join(),
      growth: [
        hash([...window.__t.growth, ...window.__reef.added].flatMap(piece)),
        hash(tiles.flatMap(([x, z]) => t.seabed.grow(x, z).flatMap(piece))),
        window.__vegetation?.count ?? 0,
        window.__vegetation?.species().join() ?? "",
      ].join(),
      "small animals": hash(
        window.__macro.animals.flatMap((a) => a.home as number[]),
      ),
    };
  });
}

const near = (
  field: ReturnType<typeof createField>,
  from: Vec3,
  to: Vec3,
  gap: number,
): Vec3 => {
  const d = to.map((x, i) => x - from[i]),
    long = Math.hypot(...d);
  let p = from;
  for (let s = 0; s < long && field.distance(p) > gap; s += 0.25)
    p = from.map((x, i) => x + (d[i] / long) * s) as Vec3;
  return p;
};
const facing = (p: Vec3, at: Vec3) => {
  const d = at.map((x, i) => x - p[i]);
  return [...p, Math.atan2(d[0], -d[2]), Math.asin(d[1] / Math.hypot(...d))];
};

/** Where the two pictures of a site are taken from, worked out from its wreck or its rock. */
function pictureViews(
  site: ReturnType<typeof parseSite>,
  field: ReturnType<typeof createField>,
): Record<"overview" | "close", number[]> {
  const ship = field.ships[0];
  if (!ship) {
    const mid: Vec3 = [0, field.floorHeight(0, 0) + 8, 0];
    // from the south-east, which the sun lights
    return {
      overview: facing([21, -4, 21], mid),
      close: facing(near(field, [30, -3, 9], mid, 2.5), mid),
    };
  }
  // The wreck's box is padded and its distance is only a bound, so the pictures are placed from the corners the
  // mesh draws as wreck. Its long axis is the one they spread along, whatever the heading.
  const { V } = buildTerrain(site);
  const hull: Vec3[] = [];
  for (let i = 0; i < V.length; i += 8)
    if (Math.hypot(V[i + 3], V[i + 4], V[i + 5]) > MATERIAL.wreck - 0.5)
      hull.push([V[i], V[i + 1], V[i + 2]]);
  const mean = (k: number) => hull.reduce((a, p) => a + p[k], 0) / hull.length;
  const mid: Vec3 = [mean(0), mean(1), mean(2)];
  let xx = 0,
    zz = 0,
    xz = 0;
  for (const [x, , z] of hull) {
    xx += (x - mid[0]) ** 2;
    zz += (z - mid[2]) ** 2;
    xz += (x - mid[0]) * (z - mid[2]);
  }
  const turn = Math.atan2(2 * xz, xx - zz) / 2;
  const axis = [Math.cos(turn), Math.sin(turn)];
  // abeam, on the side the sun lights
  const abeam =
    axis[0] - axis[1] > 0 ? [-axis[1], axis[0]] : [axis[1], -axis[0]];
  const along = (p: Vec3) =>
    (p[0] - mid[0]) * axis[0] + (p[2] - mid[2]) * axis[1];
  const out = (p: Vec3) =>
    (p[0] - mid[0]) * abeam[0] + (p[2] - mid[2]) * abeam[1];
  const from = (p: Vec3, away: number, forward: number, up: number): Vec3 => [
    p[0] + abeam[0] * away + axis[0] * forward,
    Math.min(-1.5, p[1] + up),
    p[2] + abeam[1] * away + axis[1] * forward,
  ];
  // the outermost part of that side, a little off midships, or further along if that falls in a break
  let side: Vec3 | undefined;
  for (const s of [6, -14, 22, -30, 0]) {
    const band = hull.filter(
      (p) =>
        Math.abs(along(p) - s) < 3 && p[1] > field.floorHeight(p[0], p[2]) + 2,
    );
    if (band.length < 50) continue;
    side = band.reduce((a, b) => (out(b) > out(a) ? b : a));
    break;
  }
  side ??= hull[0];
  return {
    overview: facing(from(side, 24, 16, 16), [mid[0], side[1], mid[2]]),
    close: facing(from(side, 5, 1.5, 1.5), side),
  };
}

async function atSize(
  browser: Browser,
  size: { width: number; height: number },
) {
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  return { context, page, ...guard(page) };
}

const commit = process.env.FINAL_CHECK_COMMIT;
for (const id of (process.env.FINAL_CHECK_SITES ?? "")
  .split(",")
  .filter(Boolean))
  test(id, async ({ browser }) => {
    mkdirSync(join(OUT, "sites"), { recursive: true });
    mkdirSync(join(OUT, "pictures"), { recursive: true });
    const site = parseSite(
      JSON.parse(readFileSync(join(root, "sites", `${id}.json`), "utf8")),
    );
    const field = createField(site);
    const result = {
      site: id,
      commit,
      at: new Date().toISOString(),
      loads: [] as { slot: string; ms: number }[],
      views: [] as {
        slot: string;
        name: string;
        fps: number;
        width: number;
        picture?: string;
      }[],
      problems: [] as string[],
      swim: undefined as unknown,
      shallows: shallows(field, site),
      determinism: undefined as undefined | { differs: string[] },
      pictures: [] as string[],
      crashed: undefined as string | undefined,
    };
    const save = () =>
      writeFileSync(
        join(OUT, "sites", `${id}.json`),
        JSON.stringify(result, null, 1),
      );
    const shoot = async (page: Page, name: string) => {
      const file = `pictures/${id}-${name}.jpg`;
      await page.screenshot({
        path: join(OUT, file),
        type: "jpeg",
        quality: 85,
      });
      result.pictures.push(file);
      return file;
    };
    const slow = Object.entries(
      (views as Record<string, Record<string, string>>)[id] ?? {},
    );
    try {
      const prints: Awaited<ReturnType<typeof fingerprint>>[] = [];
      for (const [slot, again] of [
        ["afternoon", false],
        ["afternoon", true],
        ["earlyMorning", false],
        ["night", false],
      ] as const) {
        const { context, page, problems } = await atSize(browser, WIDE);
        try {
          await openDive(page, `${target}?site=${id}&slot=${slot}`);
          result.loads.push({
            slot,
            ms: Math.round(await page.evaluate(() => performance.now())),
          });
          if (slot === "afternoon") prints.push(await fingerprint(page));
          if (again) continue;
          for (const [name, cam] of [["start", undefined], ...slow] as const) {
            const view = cam?.split(",").map(Number);
            const { fps, width } = await countFrames(page, {
              warmup: 1000,
              total: 2500,
              view:
                view ??
                (await page.evaluate(() => [
                  ...window.__cam.p,
                  window.__cam.yaw,
                  window.__cam.pit,
                ])),
            });
            const picture =
              slot === "afternoon" || name === "start"
                ? await shoot(page, `${slot}-${name}`)
                : undefined;
            result.views.push({
              slot,
              name,
              fps: +fps.toFixed(1),
              width,
              picture,
            });
          }
          if (slot !== "afternoon") {
            // a short swim by the keys in the other time slots too
            const from = await page.evaluate(
              ({ p, yaw }) => {
                window.__cam.p = [...p];
                window.__cam.yaw = window.__s.yaw = yaw;
                window.__cam.pit = window.__s.pit = 0;
                return p;
              },
              {
                p: [site.start.x, -site.start.depth, site.start.z],
                yaw: site.start.yaw,
              },
            );
            await page.keyboard.down("KeyW");
            const moved = await page.evaluate(
              (from) =>
                new Promise<{ metres: number; closest: number }>((done) => {
                  const began = performance.now();
                  let closest = 1e3;
                  const tick = () => {
                    closest = Math.min(
                      closest,
                      window.__stream.distance(window.__cam.p),
                    );
                    if (performance.now() - began < 3000)
                      requestAnimationFrame(tick);
                    else
                      done({
                        metres: Math.hypot(
                          ...window.__cam.p.map((x, i) => x - from[i]),
                        ),
                        closest,
                      });
                  };
                  tick();
                }),
              from,
            );
            await page.keyboard.up("KeyW");
            if (moved.closest < CLOSEST_OK)
              problems.push(
                `the swim by keys came ${moved.closest.toFixed(2)} m from rock`,
              );
            if (moved.metres < 0.5)
              problems.push(
                `the diver did not move from the start by the W key`,
              );
          }
        } finally {
          result.problems.push(...problems.map((p) => `${slot}: ${p}`));
          await context.close();
          save();
        }
      }
      result.determinism = {
        differs: Object.keys(prints[0]).filter(
          (k) => prints[0][k as "terrain"] !== prints[1][k as "terrain"],
        ),
      };

      // the long swim
      const { context, page, problems } = await atSize(browser, {
        width: 1600,
        height: 900,
      });
      try {
        await openDive(page, `${target}?site=${id}`);
        const swim = {
          seconds: 0,
          metres: 0,
          closest: 1e3,
          closestAt: [] as number[],
          closestLeg: "",
          closestPicture: undefined as string | undefined,
          belowFloor: 0,
          belowAt: undefined as number[] | undefined,
          uncovered: 0,
          legs: 0,
          planned: 0,
          routeLegs: 0,
          /** Legs that the beach ended, with the way back open. */
          shore: [] as { leg: string; at: number[] }[],
          stuck: [] as {
            leg: string;
            at: number[];
            to: number[];
            left: number;
            picture: string;
          }[],
        };
        result.swim = swim;
        const legs = course(field, site);
        swim.planned = legs.length;
        for (const leg of legs) {
          // a swim that only goes wrong is not worth the rest of the two minutes
          if (swim.seconds > 260 || swim.stuck.length > 7) break;
          const began = await page.evaluate(() => [...window.__cam.p]);
          const r = await swimLeg(page, leg);
          swim.legs++;
          if (!leg.climb) swim.routeLegs++;
          swim.seconds += r.seconds;
          swim.metres += r.metres;
          swim.uncovered += r.uncovered;
          if (r.belowFloor) swim.belowAt ??= r.belowAt;
          swim.belowFloor += r.belowFloor;
          if (r.closest < swim.closest) {
            Object.assign(swim, {
              closest: r.closest,
              closestAt: r.closestAt,
              closestLeg: leg.name,
            });
            if (r.closest < CLOSEST_OK)
              swim.closestPicture = await shoot(page, "nearest-rock");
          }
          // Stopped by the shore is as it should be, if the diver can then swim back the way they came.
          if (r.left && leg.climb && atShore(field, r.at, leg.to, r.gaining)) {
            const back = await swimLeg(page, {
              ...leg,
              from: undefined,
              to: (leg.from ?? began) as Vec3,
              speed: 4,
            });
            // not counted against the swim's time: it is a check of the leg before
            swim.metres += back.metres;
            if (
              !back.left ||
              Math.hypot(back.at[0] - r.at[0], back.at[2] - r.at[2]) > 5
            ) {
              swim.shore.push({ leg: leg.name, at: r.at });
              continue;
            }
          }
          if (r.left) {
            const picture = await shoot(page, `stuck-${swim.stuck.length + 1}`);
            swim.stuck.push({
              leg: leg.name,
              at: r.at,
              to: leg.to.map((x) => +x.toFixed(1)),
              left: r.left,
              picture,
            });
            // carry on from the mark, so that one trap does not lose the rest of the course
            await page.evaluate((to) => (window.__cam.p = [...to]), leg.to);
          }
        }
        // into the shallows from the deeper water towards the middle of the site
        if (result.shallows) {
          const [x, z] = result.shallows.at,
            out = Math.hypot(x, z),
            along = (m: number): Vec3 => [
              (x / out) * (out + m),
              -0.8,
              (z / out) * (out + m),
            ];
          const r = await swimLeg(page, {
            name: "into the shallows",
            from: along(-12),
            to: along(8),
            speed: 4,
            climb: true,
          });
          result.shallows.under = +r.under.toFixed(2);
        }
      } finally {
        result.problems.push(...problems.map((p) => `swim: ${p}`));
        await context.close();
        save();
      }

      // the two pictures, as a diver with a very clear day would see them
      const shots = await atSize(browser, { width: 1600, height: 900 });
      try {
        for (const [name, v] of Object.entries(pictureViews(site, field))) {
          await openDive(
            shots.page,
            `${target}?site=${id}&hud=0&view=first&t=20&vis=${name === "overview" ? 70 : 24}&cam=${v.map((x) => x.toFixed(2)).join(",")}`,
          );
          await countFrames(shots.page, { warmup: 0, total: 1500, view: v });
          await shoot(shots.page, name);
        }
      } finally {
        result.problems.push(...shots.problems.map((p) => `pictures: ${p}`));
        await shots.context.close();
      }
    } catch (e) {
      result.crashed = String(e).split("\n")[0];
      throw e;
    } finally {
      save();
    }
  });
