// Terrain pieces (src/terrain/pieces.ts): schema, blending, floating-rock check, bounds limits,
// cave/channel swim-throughs (first & third person with eye clearance), growth placement, and disclaimer.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { publishedSchema } from "../src/config/schema";
import { createField } from "../src/terrain/field";
import { buildTerrain } from "../src/terrain/mesh";
import { MAX_PIECE_HALF, PIECE_COMPILERS } from "../src/terrain/pieces";
import { placeGrowth } from "../src/growth/place";
import { capturesDir, guard, openDive, target } from "./helpers";

const loadGarden = () =>
  parseSite(
    JSON.parse(
      readFileSync(
        new URL("../sites/piece-garden.json", import.meta.url),
        "utf8",
      ),
    ),
  );

/** Flood-fills cells < 0 (6-neighbour connectivity) and returns loose component volumes in m3 besides the largest. */
function looseRockVolumes(field: ReturnType<typeof createField>): number[] {
  const { values: D, size: N, cell } = field.block;
  const NX = N[0],
    NY = N[1],
    NZ = N[2],
    NXY = NX * NY;
  const seen = new Uint8Array(D.length);
  const volCell = cell * cell * cell;
  const comps: number[] = [];
  const stack: number[] = [];

  for (let i = 0; i < D.length; i++) {
    if (seen[i] || D[i] >= 0) continue;
    let count = 0;
    seen[i] = 1;
    stack.push(i);
    while (stack.length) {
      const cur = stack.pop()!;
      count++;
      const z = Math.floor(cur / NXY);
      const rem = cur - z * NXY;
      const y = Math.floor(rem / NX);
      const x = rem - y * NX;
      if (x > 0 && !seen[cur - 1] && D[cur - 1] < 0) {
        seen[cur - 1] = 1;
        stack.push(cur - 1);
      }
      if (x + 1 < NX && !seen[cur + 1] && D[cur + 1] < 0) {
        seen[cur + 1] = 1;
        stack.push(cur + 1);
      }
      if (y > 0 && !seen[cur - NX] && D[cur - NX] < 0) {
        seen[cur - NX] = 1;
        stack.push(cur - NX);
      }
      if (y + 1 < NY && !seen[cur + NX] && D[cur + NX] < 0) {
        seen[cur + NX] = 1;
        stack.push(cur + NX);
      }
      if (z > 0 && !seen[cur - NXY] && D[cur - NXY] < 0) {
        seen[cur - NXY] = 1;
        stack.push(cur - NXY);
      }
      if (z + 1 < NZ && !seen[cur + NXY] && D[cur + NXY] < 0) {
        seen[cur + NXY] = 1;
        stack.push(cur + NXY);
      }
    }
    comps.push(count * volCell);
  }
  comps.sort((a, b) => b - a);
  return comps.slice(1);
}

test("published schema documents every piece type with position, size, depth and orientation", () => {
  const schema = publishedSchema() as unknown as {
    properties: {
      terrain: {
        properties: {
          pieces: { items: { oneOf: Record<string, unknown>[] } };
        };
      };
    };
  };
  const items = schema.properties.terrain.properties.pieces.items.oneOf;
  const types = items.map(
    (s) =>
      (s as { properties: { type: { const: string } } }).properties.type.const,
  );
  for (const kind of [
    "pinnacle",
    "bay",
    "slope",
    "wreck",
    "wall",
    "flat",
    "channel",
    "cave",
    "overhang",
    "sand",
  ]) {
    expect(types, `schema has ${kind}`).toContain(kind);
  }
  const byType = new Map(
    items.map((s) => [
      (s as { properties: { type: { const: string } } }).properties.type.const,
      s as { properties: Record<string, { description?: string }> },
    ]),
  );
  for (const kind of ["wall", "flat", "channel", "cave", "overhang", "sand"]) {
    const props = byType.get(kind)!.properties;
    expect(props.position?.description, `${kind}.position`).toBeTruthy();
    expect(props.bearing?.description, `${kind}.bearing`).toBeTruthy();
  }
});

test("invalid piece dimensions are rejected clearly", () => {
  const badCave = loadGarden();
  const cave = badCave.terrain.pieces.find((p) => p.type === "cave")!;
  if (cave.type === "cave") cave.shellThickness = 1;
  expect(() => parseSite(badCave)).toThrow(/shellThickness/);

  const badWall = loadGarden();
  const wall = badWall.terrain.pieces.find((p) => p.type === "wall")!;
  if (wall.type === "wall") wall.crest.depth = 30;
  expect(() => parseSite(badWall)).toThrow(/crest\.depth/);

  const badChannel = loadGarden();
  const ch = badChannel.terrain.pieces.find((p) => p.type === "channel")!;
  if (ch.type === "channel") ch.width = 1.5;
  expect(() => parseSite(badChannel)).toThrow(/width/);

  const badOverhang = loadGarden();
  const ov = badOverhang.terrain.pieces.find((p) => p.type === "overhang")!;
  if (ov.type === "overhang") ov.reach = 1;
  expect(() => parseSite(badOverhang)).toThrow(/reach/);

  const badOverhangClear = loadGarden();
  const ov2 = badOverhangClear.terrain.pieces.find(
    (p) => p.type === "overhang",
  )!;
  if (ov2.type === "overhang") {
    ov2.crest.depth = 19;
    ov2.floorDepth = 22;
    ov2.lipThickness = 2;
  }
  expect(() => parseSite(badOverhangClear)).toThrow(/clearance/);
});

test("solid pieces extending past the ±72 m drawn limit are rejected (including rotated and off-centre)", () => {
  const base = (piece: Record<string, unknown>) => ({
    schemaVersion: 1,
    id: "bounds-test",
    name: "Bounds Test",
    terrain: { sand: { depth: 28 }, pieces: [piece] },
    start: { x: 0, z: 10, depth: 15, yaw: 0, pitch: 0 },
    boundary: { radius: 120 },
  });
  const limitRe = new RegExp(`±${MAX_PIECE_HALF} m drawn limit`);

  // Too long, centred.
  expect(() =>
    parseSite(
      base({
        type: "wall",
        position: { x: 0, z: -20 },
        length: 180,
        thickness: 12,
        crest: { depth: 8 },
        bearing: 180,
      }),
    ),
  ).toThrow(limitRe);

  // Short enough axis-aligned, but rotated 45° so corners cross ±72 m.
  expect(() =>
    parseSite(
      base({
        type: "flat",
        position: { x: 0, z: 0 },
        width: 100,
        length: 100,
        depth: 8,
        bearing: 45,
      }),
    ),
  ).toThrow(limitRe);

  // Small cave placed far off-centre.
  expect(() =>
    parseSite(
      base({
        type: "cave",
        position: { x: 64, z: 0 },
        length: 16,
        width: 8,
        height: 6,
        floorDepth: 20,
        bearing: 0,
      }),
    ),
  ).toThrow(limitRe);

  // A wall just inside the limit is accepted and has no invisible rock outside the block.
  const ok = parseSite(
    base({
      type: "wall",
      position: { x: 0, z: -20 },
      length: 120,
      thickness: 10,
      crest: { depth: 8 },
      bearing: 180,
    }),
  );
  const field = createField(ok);
  const { origin, size, cell } = field.block;
  expect(origin[0]).toBeLessThanOrEqual(-63);
  expect(origin[0] + (size[0] - 1) * cell).toBeGreaterThanOrEqual(63);
});

test("no loose floating rock piece over 0.2 m3 on piece-garden", () => {
  const field = createField(loadGarden());
  const loose = looseRockVolumes(field);
  const big = loose.filter((v) => v > 0.2);
  console.log(
    `loose rock components: ${loose.length}, largest: ${(loose[0] ?? 0).toFixed(3)} m3, over 0.2 m3: ${big.length}`,
  );
  expect(big, `loose rock pieces > 0.2 m3 (m3): ${big.join(", ")}`).toEqual([]);
});

test("adding a new piece kind works through PIECE_COMPILERS alone", () => {
  const customType = "test-arch-dummy";
  PIECE_COMPILERS[customType] = () => ({
    type: customType,
    solid: true,
    bounds: { lo: [-5, -20, -5], hi: [5, -8, 5] },
    rock: (x, y, z) => Math.hypot(x, y + 14, z) - 4,
    wgsl: { rock: "(length(p-vec3f(0.,-14.,0.))-4.)" },
  });
  try {
    const site = loadGarden();
    (site.terrain.pieces as { type: string }[]).push({ type: customType });
    const field = createField(site);
    expect(field.distance([0, -14, 0])).toBeLessThan(0);
  } finally {
    delete PIECE_COMPILERS[customType];
  }
});

test("piece-garden cave and channel have clear bores and solid rock walls", () => {
  const site = loadGarden();
  const field = createField(site);
  let minCaveClear = Infinity;
  for (let z = -2; z <= 22; z += 0.5) {
    minCaveClear = Math.min(minCaveClear, field.distance([14, -18.5, z]));
  }
  expect(minCaveClear, "cave centerline clearance, m").toBeGreaterThan(2.0);
  expect(field.distance([7.2, -18.5, 10]), "cave west wall").toBeLessThan(-1);
  expect(field.distance([20.8, -18.5, 10]), "cave east wall").toBeLessThan(-1);
  expect(field.distance([14, -12.5, 10]), "cave ceiling rock").toBeLessThan(-1);

  let minChannelClear = Infinity;
  for (let z = -4; z <= 28; z += 0.5) {
    minChannelClear = Math.min(
      minChannelClear,
      field.distance([-12, -19.5, z]),
    );
  }
  expect(minChannelClear, "channel centerline clearance, m").toBeGreaterThan(
    2.5,
  );
  expect(field.distance([-18.2, -19.5, 12]), "channel west spur").toBeLessThan(
    -0.5,
  );
  expect(field.distance([-5.8, -19.5, 12]), "channel east spur").toBeLessThan(
    -0.5,
  );

  // Overhang at (34, 6), bearing 270 (opens west), crest 11, lip 3.5, reach 6.5, floor 25.
  expect(
    field.distance([31, -18.5, 6]),
    "open recess under overhang shelf",
  ).toBeGreaterThan(1.5);
  expect(
    field.distance([31, -12.8, 6]),
    "solid overhanging lip shelf",
  ).toBeLessThan(-0.5);
  expect(
    field.distance([38, -18.5, 6]),
    "solid overhang backing wall",
  ).toBeLessThan(-1);
});

test("growth settles on walls, reef flat, pinnacles, channel sides and cave ceilings", () => {
  const site = loadGarden();
  const T = buildTerrain(site);
  const { inst } = placeGrowth(T, site);

  const inBox = (
    p: number[],
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
  ) =>
    p[0] >= x0 &&
    p[0] <= x1 &&
    p[1] >= y0 &&
    p[1] <= y1 &&
    p[2] >= z0 &&
    p[2] <= z1;

  const onWall = inst.filter((g) => inBox(g.p, -22, 22, -25, -7, -25, -18));
  const onFlat = inst.filter((g) => inBox(g.p, -32, -12, -10, -5, -34, -20));
  const onPinnacle = inst.filter((g) => inBox(g.p, -35, -17, -24, -6, -15, 3));
  const onChannelSides = inst.filter(
    (g) => inBox(g.p, -17, -7, -23, -15, 2, 22) && Math.abs(g.u[1]) < 0.65,
  );
  const onCaveCeiling = inst.filter(
    (g) => inBox(g.p, 9.5, 18.5, -17.5, -14, 3, 17) && g.u[1] < -0.25,
  );
  const onOverhang = inst.filter((g) => inBox(g.p, 26, 43, -26, -10, -2, 14));

  expect(onWall.length, "growth on wall").toBeGreaterThan(20);
  expect(onFlat.length, "growth on reef flat").toBeGreaterThan(10);
  expect(onPinnacle.length, "growth on west pinnacle").toBeGreaterThan(15);
  expect(onChannelSides.length, "growth on channel sides").toBeGreaterThan(5);
  expect(onCaveCeiling.length, "growth on cave ceiling").toBeGreaterThan(0);
  expect(onOverhang.length, "growth on overhang").toBeGreaterThan(15);
});

async function swimThrough(
  page: Page,
  opts: {
    start: [number, number, number];
    endZ: number;
    third: boolean;
    yaw?: number;
    /** When true, swims using normal kicking (KeyW only) without forcing velocity. */
    normalKick?: boolean;
  },
) {
  const { start, endZ, third, yaw = 0, normalKick = false } = opts;
  await page.evaluate(
    ({ start, third, yaw, normalKick }) => {
      window.__cam.p = [...start];
      window.__cam.v = [0, 0, 0];
      window.__cam.yaw = window.__s.yaw = yaw;
      window.__cam.pit = 0;
      if (normalKick) {
        window.__K.KeyW = 1;
        window.__s.rest = 9;
      }
      const root = document.querySelector("scuba-dive")!.shadowRoot!;
      const btn = root.querySelector("#bv") as HTMLButtonElement;
      if (btn) {
        const isThird = /third/i.test(btn.textContent ?? "");
        if (isThird !== third) btn.click();
      }
    },
    { start, third, yaw, normalKick },
  );
  await page.keyboard.down("KeyW");
  const result = await page.evaluate(
    ({ endZ, yaw, normalKick }) =>
      new Promise<{
        minDiverDist: number;
        minEyeDist: number;
        endZ: number;
        frames: number;
        stuck: boolean;
      }>((done) => {
        let minDiverDist = Infinity,
          minEyeDist = Infinity,
          frames = 0,
          lastZ = window.__cam.p[2],
          stallFrames = 0;
        const step = () => {
          const c = window.__cam;
          if (!normalKick) {
            c.yaw = window.__s.yaw = yaw;
            c.pit = 0;
            c.v = [Math.sin(yaw) * 4.5, 0, -Math.cos(yaw) * 4.5];
          }
          const dDiver = window.__stream.distance(c.p);
          const eye = window.__stream.eye?.() ?? c.p;
          const dEye = window.__stream.distance(eye);
          minDiverDist = Math.min(minDiverDist, dDiver);
          minEyeDist = Math.min(minEyeDist, dEye);
          if (Math.abs(c.p[2] - lastZ) < 0.004) stallFrames++;
          else stallFrames = 0;
          lastZ = c.p[2];
          frames++;
          const limit = normalKick ? 5000 : 1200;
          const stallLimit = normalKick ? 600 : 180;
          if (c.p[2] > endZ && frames < limit && stallFrames < stallLimit) {
            requestAnimationFrame(step);
          } else {
            window.__K.KeyW = 0;
            done({
              minDiverDist,
              minEyeDist,
              endZ: c.p[2],
              frames,
              stuck: stallFrames >= stallLimit,
            });
          }
        };
        requestAnimationFrame(step);
      }),
    { endZ, yaw, normalKick },
  );
  await page.keyboard.up("KeyW");
  return result;
}

test("piece-garden loads from JSON with disclaimer, passes strict cave/channel swims, and captures clean views", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const g = guard(page);
  await openDive(page, `${target.split("?")[0]}?site=piece-garden`);

  // Disclaimer must be visible on screen.
  const disclaimer = await page.evaluate(() => {
    const root = document.querySelector("scuba-dive")!.shadowRoot!;
    return root.querySelector("#disclaimer")?.textContent ?? "";
  });
  expect(disclaimer).toMatch(/Made-up test site/i);

  // Near plane is 0.1 m in frame.ts: actual rendered eye must stay strictly outside rock on every frame.
  const NEAR_PLANE = 0.1;

  const swims: {
    label: string;
    start: [number, number, number];
    endZ: number;
    third: boolean;
    yaw?: number;
    normalKick?: boolean;
  }[] = [
    // Cave: centre, 1.5 m left/right, close to roof, 20° entry, and normal kick.
    { label: "cave 1p centre", start: [14, -18.5, 22], endZ: -1, third: false },
    { label: "cave 3p centre", start: [14, -18.5, 22], endZ: -1, third: true },
    {
      label: "cave 3p left -1.5m",
      start: [12.5, -18.5, 22],
      endZ: -1,
      third: true,
    },
    {
      label: "cave 3p right +1.5m",
      start: [15.5, -18.5, 22],
      endZ: -1,
      third: true,
    },
    {
      label: "cave 3p near roof",
      start: [14, -16.8, 22],
      endZ: -1,
      third: true,
    },
    {
      label: "cave 3p 20deg angle",
      start: [17, -18.5, 22],
      endZ: -1,
      third: true,
      yaw: (20 * Math.PI) / 180,
    },
    {
      label: "cave 3p normal kick",
      start: [14, -18.5, 20],
      endZ: 0,
      third: true,
      normalKick: true,
    },
    // Channel: centre, 1.5 m left/right, 20° entry, and normal kick.
    {
      label: "channel 1p centre",
      start: [-12, -19.5, 27],
      endZ: -3,
      third: false,
    },
    {
      label: "channel 3p centre",
      start: [-12, -19.5, 27],
      endZ: -3,
      third: true,
    },
    {
      label: "channel 3p left -1.5m",
      start: [-13.5, -19.5, 27],
      endZ: -3,
      third: true,
    },
    {
      label: "channel 3p right +1.5m",
      start: [-10.5, -19.5, 27],
      endZ: -3,
      third: true,
    },
    {
      label: "channel 3p 20deg angle",
      start: [-9, -19.5, 27],
      endZ: -3,
      third: true,
      yaw: (20 * Math.PI) / 180,
    },
    {
      label: "channel 3p normal kick",
      start: [-12, -19.5, 25],
      endZ: -1,
      third: true,
      normalKick: true,
    },
  ];

  for (const s of swims) {
    const r = await swimThrough(page, s);
    console.log(
      `${s.label}: endZ=${r.endZ.toFixed(1)}, frames=${r.frames}, minDiver=${r.minDiverDist.toFixed(2)}, minEye=${r.minEyeDist.toFixed(2)}, stuck=${r.stuck}`,
    );
    expect(r.stuck, `${s.label} stuck`).toBe(false);
    expect(r.endZ, `${s.label} exit`).toBeLessThanOrEqual(s.endZ);
    expect(r.minDiverDist, `${s.label} diver clearance`).toBeGreaterThan(0.6);
    expect(
      r.minEyeDist,
      `${s.label} eye clearance > near plane`,
    ).toBeGreaterThan(NEAR_PLANE);
  }

  // Hide HUD panels for clean side-by-side comparison captures.
  await page.keyboard.press("KeyH");
  await page.waitForTimeout(150);

  const shots: [string, [number, number, number], number, number][] = [
    ["pieces-overview", [0, -13, 28], 0, -0.05],
    // ~4 m off the wall face, looking along it like the reference photo.
    ["pieces-wall", [-16, -14, -17.5], Math.PI / 2 - 0.16, -0.02],
    ["pieces-flat", [-22, -6, -14], 0, -0.18],
    ["pieces-channel-entry", [-12, -19, 28], 0, 0.04],
    ["pieces-channel-inside", [-12, -19.5, 13], 0, 0.04],
    ["pieces-cave-entry", [14, -18.5, 24], 0, 0.02],
    ["pieces-cave-inside", [14, -18.5, 11], 0, 0.02],
    // Aim straight at cave west wall, east wall, and ceiling to verify no rock holes.
    ["pieces-cave-wall-west", [14, -18.5, 10], -Math.PI / 2, 0],
    ["pieces-cave-ceiling", [14, -18.5, 10], 0, 0.85],
    ["pieces-overhang", [25.5, -18, 10], 1.15, 0.2],
    ["pieces-overhang-under", [29.5, -19.5, 6], Math.PI / 2, 0.45],
    ["pieces-pinnacle", [-12, -14, -2], -1.1, 0.08],
    ["pieces-sand-bay", [0, -21, 20], 0, -0.25],
  ];
  for (const [name, p, yaw, pit] of shots) {
    await page.evaluate(
      ({ p, yaw, pit }) => {
        window.__cam.p = [...p];
        window.__cam.v = [0, 0, 0];
        window.__cam.yaw = window.__s.yaw = yaw;
        window.__cam.pit = pit;
      },
      { p, yaw, pit },
    );
    await page.waitForTimeout(250);
    await page.screenshot({ path: resolve(capturesDir, `${name}.png`) });
  }

  expect(g.problems, "page or GPU errors").toEqual([]);
});
