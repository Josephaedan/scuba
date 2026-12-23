// The seabed beyond the sampled block, in tiles made around the diver as they swim: finer near, coarser far, and
// freed once far behind. A tile is made from the floor height alone, so it is the same every time it is made.
// Its growth comes from a random stream of its own, seeded by where the tile is.
//
// The work is done on the main thread in small slices: a tile takes a fraction of a millisecond.
import type { Field } from "./field";
import { moundHeight } from "./mounds";
import { filled } from "./reef-chunks";
import { REACH, SEA_WITHIN } from "../shaders/detail";
import { ANEMONE, HARD, SUNCORAL, TURF, type Growth } from "../growth/place";
import { SOFT } from "../growth/zoo";
import { namedStream } from "../maths/random";
import { hex } from "../maths/colour";
import { norm } from "../maths/vec";

/** Side of a tile, m. */
export const TILE = 8;
/** Cells along a side, finest first. A vertex has taken the next grid's shape by `SEA_MORPH` of each. */
const LEVELS = [16, 8, 4];
/**
 * A tile is made finer once it is nearer than the end of that level's morph by this much, and made coarser only
 * when it is twice this much further. One step of the eye's tile moves a distance by less than this, so a tile is
 * refined while all of it still has the coarse shape, and stepping back and forth rebuilds nothing.
 */
const PAD = 12;
/** The widest cell, m. */
const FAR = TILE / LEVELS[LEVELS.length - 1];
/** Milliseconds of each frame given to making tiles. */
const BUDGET = 2;

interface Tile {
  ix: number;
  iz: number;
  lo: number[];
  hi: number[];
  level: number;
  b?: GPUBuffer;
  bind?: GPUBindGroup;
  growth: Growth[];
  /** Its baked light, on a wreck or slope site. */
  light?: number[][];
  distance: number;
}

export type Seabed = ReturnType<typeof createSeabed>;

export function createSeabed(
  dev: GPUDevice,
  field: Field,
  o: {
    /** Which kinds of growth this dive has meshes for. */
    grows: boolean[];
    /** The site's ground is told apart by the length of its normals: 1 is rock and 2 sand. */
    layered: boolean;
    /** Told of growth that has been removed. */
    removed: (g: Growth) => void;
    /** The bind group of the ground, for the points of one tile. */
    group: (points: GPUBuffer) => GPUBindGroup;
  },
) {
  const { floorHeight } = field;
  // how far under the floor a tile lies, so that the reef mesh covers it where they overlap. A wreck site's mesh
  // was made to meet sand this far under.
  const sunk = o.layered ? 0.05 : 0.08;
  const { origin, size, cell } = field.block;
  // Where the reef mesh already has the floor: its block, with room for the mesh to end unevenly.
  const block = [0, 2].map((i) => [
    origin[i] + 1,
    origin[i] + (size[i] - 1) * cell - 1,
  ]);
  /** True where (x, z) is further than `margin` inside the block. */
  const inside = (x: number, z: number, margin: number) =>
    x > block[0][0] + margin &&
    x < block[0][1] - margin &&
    z > block[1][0] + margin &&
    z < block[1][1] - margin;
  // As an instance, tells the ground's vertex shader that the points are a tile's. See detail.ts.
  const sea = filled(dev, new Uint32Array([0xffffffff]), GPUBufferUsage.VERTEX);
  const patterns = LEVELS.map((M) => {
    const I: number[] = [];
    for (let k = 0; k < M; k++)
      for (let a = 0; a < M; a++) {
        const i = a + k * (M + 1);
        I.push(i, i + M + 1, i + 1, i + 1, i + M + 1, i + M + 2);
      }
    return {
      b: filled(dev, new Uint32Array(I), GPUBufferUsage.INDEX),
      n: I.length,
    };
  });

  /** Numbers to a point. */
  const STRIDE = o.layered ? 10 : 8;
  /**
   * The points of one tile at one level: position, normal, then its height on the two coarser grids. On a wreck or
   * slope site, whose ground is drawn with the light baked at each point, the ambient and sun light follow.
   */
  function mesh(t: Tile, level: number): Float32Array {
    const M = LEVELS[level],
      step = TILE / M,
      ys = new Float32Array((M + 1) * (M + 1)),
      out = new Float32Array((M + 1) * (M + 1) * STRIDE),
      light = o.layered ? bake(t) : undefined;
    for (let k = 0, i = 0; k <= M; k++)
      for (let a = 0; a <= M; a++, i++) {
        const x = t.ix * TILE + a * step,
          z = t.iz * TILE + k * step;
        // Well inside the block it lies far under the reef mesh. A whole cell of it must still be at the floor
        // where the reef mesh ends, or a slot would show between the two. Every level sinks a point by the same
        // amount, so that levels meet where they join.
        ys[i] = floorHeight(x, z) - (inside(x, z, FAR) ? 1.5 : sunk);
      }
    /** The height at vertex (a, k) of the surface through every n-th vertex, split along the same diagonals. */
    const onGrid = (a: number, k: number, n: number): number => {
      const a0 = Math.min(a - (a % n), M - n),
        k0 = Math.min(k - (k % n), M - n),
        i = a0 + k0 * (M + 1),
        u = (a - a0) / n,
        v = (k - k0) / n,
        y10 = ys[i + n],
        y01 = ys[i + n * (M + 1)];
      if (u + v <= 1) return ys[i] + u * (y10 - ys[i]) + v * (y01 - ys[i]);
      const y11 = ys[i + n * (M + 2)];
      return y11 + (1 - u) * (y01 - y11) + (1 - v) * (y10 - y11);
    };
    // how many of this level's cells make one of each coarser level's
    const next = Math.max(1, M / LEVELS[1]),
      last = M / LEVELS[2];
    for (let k = 0, i = 0; k <= M; k++)
      for (let a = 0; a <= M; a++, i++) {
        const x = t.ix * TILE + a * step,
          z = t.iz * TILE + k * step,
          e = 0.25;
        const n = norm([
          floorHeight(x - e, z) - floorHeight(x + e, z),
          2 * e,
          floorHeight(x, z - e) - floorHeight(x, z + e),
        ]);
        const made = !o.layered
          ? 1
          : moundHeight(x, z, field.moundsFrom) > 0.25
            ? 1
            : 2;
        out.set(
          [
            x,
            ys[i],
            z,
            n[0] * made,
            n[1] * made,
            n[2] * made,
            onGrid(a, k, next),
            onGrid(a, k, last),
          ],
          i * STRIDE,
        );
        if (light) out.set(light(a / M, k / M), i * STRIDE + 8);
      }
    return out;
  }

  /** A tile's light, baked every other metre as the reef mesh's was, and mixed between: it changes slowly. */
  function bake(t: Tile): (u: number, v: number) => number[] {
    const N = TILE / 2;
    const at = (t.light ??= Array.from(
      { length: (N + 1) * (N + 1) },
      (_, i) => {
        const x = t.ix * TILE + (i % (N + 1)) * 2,
          z = t.iz * TILE + Math.floor(i / (N + 1)) * 2;
        const y = floorHeight(x, z),
          e = 0.45;
        const n = norm([
          floorHeight(x - e, z) - floorHeight(x + e, z),
          2 * e,
          floorHeight(x, z - e) - floorHeight(x, z + e),
        ]);
        return field.bakeLight([x, y, z], n);
      },
    ));
    return (u, v) => {
      const a = Math.min(Math.floor(u * N), N - 1),
        k = Math.min(Math.floor(v * N), N - 1),
        fu = u * N - a,
        fv = v * N - k,
        i = a + k * (N + 1);
      return [0, 1].map(
        (c) =>
          (at[i][c] * (1 - fu) + at[i + 1][c] * fu) * (1 - fv) +
          (at[i + N + 1][c] * (1 - fu) + at[i + N + 2][c] * fu) * fv,
      );
    };
  }

  const soft = SOFT[0].data,
    fan = SOFT[1].data,
    colours = [
      soft.morphs.map((m) => hex(m.polyp)),
      fan.morphs.map((m) => hex(m.polyp)),
      ANEMONE,
      HARD,
      SUNCORAL,
      TURF,
    ];
  /** Each kind's size range, flex, and how far it turns from the rock's normal towards straight up. */
  const kinds = [
    { size: soft.size, flex: soft.sway, up: 0.35 },
    { size: fan.size, flex: fan.sway, up: 0.75 },
    { size: [0.7, 1.5], flex: 0.22, up: 1 },
    { size: [0.35, 1.0], flex: 0, up: 0.6 },
    { size: [0.6, 1.3], flex: 0.03, up: 0.3 },
    { size: [0.2, 0.55], flex: 0.1, up: 0.3 },
  ];
  /** Growth on a tile: thick on its outcrops, a little turf on the sand. */
  function grow(ix: number, iz: number): Growth[] {
    const r = namedStream(`seabed ${ix} ${iz}`),
      out: Growth[] = [];
    for (let t = 0; t < 90; t++) {
      const x = (ix + r()) * TILE,
        z = (iz + r()) * TILE,
        pick = r(),
        grown = r(),
        colour = r(),
        turn = r();
      if (Math.hypot(x, z) < field.moundsFrom) continue;
      const rocky = moundHeight(x, z, field.moundsFrom) > 0.25;
      if (!rocky && pick > 0.04) continue;
      const k = !rocky
        ? 5
        : pick < 0.45
          ? 5
          : pick < 0.66
            ? 3
            : pick < 0.78
              ? 0
              : pick < 0.86
                ? 4
                : pick < 0.93
                  ? 1
                  : 2;
      if (!o.grows[k]) continue;
      const kind = kinds[k],
        e = 0.3,
        n = norm([
          floorHeight(x - e, z) - floorHeight(x + e, z),
          2 * e,
          floorHeight(x, z - e) - floorHeight(x, z + e),
        ]),
        s = kind.size[0] + (kind.size[1] - kind.size[0]) * grown,
        p = [x, floorHeight(x, z) - 0.03, z];
      out.push({
        k,
        p,
        r: s * 0.3,
        s,
        u: norm([n[0], n[1] + kind.up, n[2]]),
        y: turn * 6.28,
        c: colours[k][(colour * colours[k].length) | 0],
        l: [1, 1],
        f: kind.flex,
      });
    }
    return out;
  }

  const tiles = new Map<string, Tile>();
  // The tiles held, for drawing, and those still to be made or remade, nearest first.
  let held: Tile[] = [],
    queue: { t: Tile; level: number; key: string }[] = [],
    next = 0,
    atX = NaN,
    atZ = NaN,
    seen = NaN,
    seenMinLevel = 0,
    seenReach = REACH;
  let growth: Growth[] = [],
    made = 0,
    built = 0,
    freed = 0;

  /** A tile's box, from a few floor heights. Null if the reef mesh covers all of it. */
  function survey(ix: number, iz: number): Tile | null {
    // Left out if even the coarsest cells would be wholly under the reef mesh.
    if (
      inside(ix * TILE, iz * TILE, FAR) &&
      inside((ix + 1) * TILE, (iz + 1) * TILE, FAR)
    )
      return null;
    let low = Infinity,
      high = -Infinity;
    for (let k = 0; k <= 4; k++)
      for (let a = 0; a <= 4; a++) {
        const y = floorHeight((ix + a / 4) * TILE, (iz + k / 4) * TILE);
        low = Math.min(low, y);
        high = Math.max(high, y);
      }
    return {
      ix,
      iz,
      lo: [ix * TILE, low, iz * TILE],
      hi: [(ix + 1) * TILE, high, (iz + 1) * TILE],
      level: -1,
      growth: [],
      distance: 0,
    };
  }
  function drop(key: string, t: Tile): void {
    t.b?.destroy();
    for (const g of t.growth) o.removed(g);
    tiles.delete(key);
    freed++;
  }

  /** Frees what is too far from the tile the eye is over, and lists what is to be made. */
  function choose(x: number, z: number, reach: number, minLevel = 0): boolean {
    let changed = false;
    // from the whole of the eye's tile, so that nothing here depends on where in it the eye is
    const distance = (ix: number, iz: number) =>
      Math.hypot(
        Math.max(Math.abs(ix * TILE - x) - TILE, 0),
        Math.max(Math.abs(iz * TILE - z) - TILE, 0),
      );
    for (const [key, t] of tiles) {
      t.distance = distance(t.ix, t.iz);
      if (t.distance > reach + 16) {
        drop(key, t);
        changed = true;
      }
    }
    queue = [];
    next = 0;
    const n = Math.ceil(reach / TILE) + 1;
    for (let ix = x / TILE - n; ix <= x / TILE + n; ix++)
      for (let iz = z / TILE - n; iz <= z / TILE + n; iz++) {
        // Tested first, so that the floor is only asked about where it may be needed.
        const d = distance(ix, iz),
          key = `${ix},${iz}`;
        let t = tiles.get(key);
        if (!t) {
          if (d > reach) continue;
          const found = survey(ix, iz);
          if (!found) continue;
          t = found;
        }
        t.distance = d;
        let level = SEA_WITHIN.findIndex((within) => d < within + PAD);
        if (level < 0) level = SEA_WITHIN.length;
        if (level < minLevel) level = Math.min(minLevel, LEVELS.length - 1);
        // a tile finer than it need be is left, until it is well past (unless minLevel forces coarser)
        if (
          t.level >= 0 &&
          t.level >= minLevel &&
          level > t.level &&
          d < SEA_WITHIN[t.level] + 2 * PAD
        )
          continue;
        if (level !== t.level) queue.push({ t, level, key });
      }
    queue.sort((a, b) => a.t.distance - b.t.distance);
    return changed;
  }

  return {
    /** The growth on the tiles held now. */
    growth: () => growth,
    /**
     * Makes, refines and frees tiles for a diver at `eye` who can see `visibility` metres. It stops after
     * `budget` milliseconds, having done at least one, and carries on next time. While the eye stays over one
     * tile and nothing is waiting, it does nothing.
     */
    update(
      eye: number[],
      visibility: number,
      budget = BUDGET,
      opts?: { minLevel?: number; reach?: number },
    ): void {
      const x = Math.floor(eye[0] / TILE) * TILE,
        z = Math.floor(eye[2] / TILE) * TILE,
        minLevel = opts?.minLevel ?? 0,
        maxReach = opts?.reach ?? REACH;
      let changed = false;
      if (
        x !== atX ||
        z !== atZ ||
        visibility !== seen ||
        minLevel !== seenMinLevel ||
        maxReach !== seenReach
      ) {
        atX = x;
        atZ = z;
        seen = visibility;
        seenMinLevel = minLevel;
        seenReach = maxReach;
        changed = choose(x, z, Math.min(visibility * 1.25 + 8, maxReach), minLevel);
      } else if (next >= queue.length) return;
      const start = performance.now();
      while (next < queue.length) {
        const { t, level, key } = queue[next++];
        const fresh = !tiles.has(key);
        t.b?.destroy();
        t.b = filled(dev, mesh(t, level), GPUBufferUsage.STORAGE);
        t.bind = o.group(t.b);
        t.level = level;
        built++;
        if (fresh) {
          t.growth = grow(t.ix, t.iz);
          tiles.set(key, t);
          made++;
          changed = true;
        }
        if (performance.now() - start > budget) break;
      }
      if (changed) {
        held = [...tiles.values()];
        growth = held.flatMap((t) => t.growth);
      }
    },
    /** Draws the tiles. The ground's pipeline is set. */
    draw(p: GPURenderPassEncoder): void {
      p.setVertexBuffer(0, sea);
      for (const t of held) {
        const pattern = patterns[t.level];
        p.setBindGroup(0, t.bind!);
        p.setIndexBuffer(pattern.b, "uint32");
        p.drawIndexed(pattern.n);
      }
    },
    /** For the tests: the tiles held, how many were ever made and freed, and their points. */
    stats: () => ({
      held: tiles.size,
      made,
      built,
      waiting: queue.length - next,
      freed,
      tiles: [...tiles.values()].map((t) => ({
        ix: t.ix,
        iz: t.iz,
        level: t.level,
        growth: t.growth.length,
      })),
    }),
    mesh: (ix: number, iz: number, level: number) => {
      const t = survey(ix, iz);
      return t && Array.from(mesh(t, level));
    },
    grow,
    /** Whether there is ground for the tile at (ix, iz). */
    has: (ix: number, iz: number) => tiles.has(`${ix},${iz}`),
  };
}
