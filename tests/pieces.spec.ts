// Terrain pieces (src/terrain/pieces.ts): schema, blending, large-piece bounds,
// cave/channel swim-throughs (first & third person), growth placement, and disclaimer.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { publishedSchema } from "../src/config/schema";
import { createField } from "../src/terrain/field";
import { buildTerrain } from "../src/terrain/mesh";
import { PIECE_COMPILERS } from "../src/terrain/pieces";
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
  for (const kind of ["wall", "flat", "channel", "cave", "sand"]) {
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
    // Inject the dummy piece at runtime to verify field.ts consumes it with no other changes.
    (site.terrain.pieces as { type: string }[]).push({ type: customType });
    const field = createField(site);
    expect(field.distance([0, -14, 0])).toBeLessThan(0);
  } finally {
    delete PIECE_COMPILERS[customType];
  }
});

test("a long wall extending beyond the default reef block blends seamlessly across the block edge", () => {
  const raw = {
    schemaVersion: 1,
    id: "long-wall-test",
    name: "Long Wall Test",
    terrain: {
      sand: { depth: 28 },
      pieces: [
        {
          type: "wall",
          position: { x: 0, z: -20 },
          length: 180,
          thickness: 12,
          crest: { depth: 8 },
          bottom: { depth: 28 },
          bearing: 180,
          guess: true,
        },
      ],
    },
    start: { x: 0, z: 10, depth: 15, yaw: 0, pitch: 0 },
    boundary: { radius: 120 },
  };
  const field = createField(parseSite(raw));
  const { origin, size, cell } = field.block;
  const maxX = origin[0] + (size[0] - 1) * cell;
  // Block is capped horizontally to bound 3D texture memory.
  expect(maxX).toBeLessThan(90);
  // Across the east edge of the block, the query must have no jump.
  let worst = 0;
  for (let y = -26; y <= -8; y += 2) {
    for (let z = -34; z <= -18; z += 2) {
      const inside = field.distance([maxX - 1e-6, y, z]);
      const outside = field.distance([maxX + 1e-6, y, z]);
      worst = Math.max(worst, Math.abs(outside - inside));
    }
  }
  expect(worst, "largest jump across capped block face").toBeLessThan(1e-4);
  // Well outside the block, the long wall is still solid rock.
  expect(field.distance([82, -18, -25])).toBeLessThan(0);
  expect(field.distance([82, -18, 5])).toBeGreaterThan(5);
});

test("piece-garden cave and channel have clear bores and solid rock walls", () => {
  const site = loadGarden();
  const field = createField(site);
  // Cave runs north-south at x = 14, z = 2..18, floorDepth 22, height 7 (mid y = -18.5).
  let minCaveClear = Infinity;
  for (let z = -2; z <= 22; z += 0.5) {
    minCaveClear = Math.min(minCaveClear, field.distance([14, -18.5, z]));
  }
  expect(minCaveClear, "cave centerline clearance, m").toBeGreaterThan(2.0);
  // Cave rock shell is solid on left, right, and roof at z = 10.
  expect(field.distance([7.2, -18.5, 10]), "cave west wall").toBeLessThan(-1);
  expect(field.distance([20.8, -18.5, 10]), "cave east wall").toBeLessThan(-1);
  expect(field.distance([14, -12.5, 10]), "cave ceiling rock").toBeLessThan(-1);

  // Channel runs north-south at x = -12, z = 0..24, floorDepth 23.5 (mid y = -19.5).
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
  // Flanking spurs are solid rock on both sides of the channel.
  expect(field.distance([-18.2, -19.5, 12]), "channel west spur").toBeLessThan(
    -0.5,
  );
  expect(field.distance([-5.8, -19.5, 12]), "channel east spur").toBeLessThan(
    -0.5,
  );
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
    (g) => inBox(g.p, 9.5, 18.5, -17, -14, 3, 17) && g.u[1] < -0.25,
  );

  expect(onWall.length, "growth on wall").toBeGreaterThan(20);
  expect(onFlat.length, "growth on reef flat").toBeGreaterThan(10);
  expect(onPinnacle.length, "growth on west pinnacle").toBeGreaterThan(15);
  expect(onChannelSides.length, "growth on channel sides").toBeGreaterThan(5);
  expect(onCaveCeiling.length, "growth on cave ceiling").toBeGreaterThan(0);
});

async function swimThrough(
  page: Page,
  start: [number, number, number],
  endZ: number,
  third: boolean,
) {
  await page.evaluate(
    ({ start, third }) => {
      window.__cam.p = [...start];
      window.__cam.v = [0, 0, 0];
      window.__cam.yaw = window.__s.yaw = 0; // facing north (-z)
      window.__cam.pit = 0;
      const root = document.querySelector("scuba-dive")!.shadowRoot!;
      const btn = root.querySelector("#bv") as HTMLButtonElement;
      if (btn) {
        const isThird = /third/i.test(btn.textContent ?? "");
        if (isThird !== third) btn.click();
      }
    },
    { start, third },
  );
  await page.keyboard.down("KeyW");
  const result = await page.evaluate(
    (endZ) =>
      new Promise<{
        minDist: number;
        endZ: number;
        frames: number;
        stuck: boolean;
      }>((done) => {
        let minDist = Infinity,
          frames = 0,
          lastZ = window.__cam.p[2],
          stallFrames = 0;
        const step = () => {
          const c = window.__cam;
          c.yaw = window.__s.yaw = 0;
          c.pit = 0;
          c.v = [0, 0, -4.5];
          const d = window.__stream.distance(c.p);
          minDist = Math.min(minDist, d);
          if (Math.abs(c.p[2] - lastZ) < 0.01) stallFrames++;
          else stallFrames = 0;
          lastZ = c.p[2];
          frames++;
          if (c.p[2] > endZ && frames < 1200 && stallFrames < 60) {
            requestAnimationFrame(step);
          } else {
            done({
              minDist,
              endZ: c.p[2],
              frames,
              stuck: stallFrames >= 60,
            });
          }
        };
        requestAnimationFrame(step);
      }),
    endZ,
  );
  await page.keyboard.up("KeyW");
  return result;
}

test("piece-garden loads from JSON with disclaimer, passes cave and channel swims, and captures views", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const g = guard(page);
  await openDive(page, `${target.split("?")[0]}?site=piece-garden`);

  // Disclaimer must be visible on screen.
  const disclaimer = await page.evaluate(() => {
    const root = document.querySelector("scuba-dive")!.shadowRoot!;
    return root.querySelector("#disclaimer")?.textContent ?? "";
  });
  expect(disclaimer).toMatch(/Made-up test site/i);

  // Scripted swims through cave and channel in first and third person.
  for (const third of [false, true]) {
    const cave = await swimThrough(page, [14, -18.5, 22], -1, third);
    expect(cave.stuck, `cave stuck (third=${third})`).toBe(false);
    expect(cave.endZ, `cave exit (third=${third})`).toBeLessThanOrEqual(-1);
    expect(cave.minDist, `cave clearance (third=${third})`).toBeGreaterThan(
      0.7,
    );

    const chan = await swimThrough(page, [-12, -19.5, 27], -3, third);
    expect(chan.stuck, `channel stuck (third=${third})`).toBe(false);
    expect(chan.endZ, `channel exit (third=${third})`).toBeLessThanOrEqual(-3);
    expect(chan.minDist, `channel clearance (third=${third})`).toBeGreaterThan(
      0.7,
    );
  }

  // Capture screenshots of each terrain piece for side-by-side visual review.
  const shots: [string, [number, number, number], number, number][] = [
    ["pieces-overview", [0, -14, 24], 0, 0.02],
    ["pieces-wall", [0, -15, -3], 0, -0.05],
    ["pieces-flat", [-22, -6, -12], 0, -0.22],
    ["pieces-channel-entry", [-12, -19, 28], 0, 0.04],
    ["pieces-channel-inside", [-12, -19.5, 13], 0, 0.04],
    ["pieces-cave-entry", [14, -18.5, 24], 0, 0.02],
    ["pieces-cave-inside", [14, -18.5, 11], 0, 0.02],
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
