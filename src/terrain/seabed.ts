// The seabed beyond the sampled block, in tiles made around the diver as they swim: finer near, coarser far, and
// freed once far behind. A tile is made from the floor height alone, so it is the same every time it is made.
// Its growth comes from a random stream of its own, seeded by where the tile is.
//
// The work is done on the main thread in small slices: a tile takes a fraction of a millisecond.
import type { Field } from "./field";
import { moundHeight } from "./mounds";
import { filled } from "./reef-chunks";
import { ANEMONE, HARD, SUNCORAL, TURF, type Growth } from "../growth/place";
import { CORALS } from "../growth/zoo";
import { namedStream } from "../maths/random";
import { hex } from "../maths/colour";
import { norm } from "../maths/vec";

/** Side of a tile, m. */
export const TILE = 8;
/** Cells along a side, finest first, and how near a tile must be for each. 0: the coarsest has no morph. */
const LEVELS = [
  { cells: 16, within: 18 },
  { cells: 8, within: 36 },
  { cells: 4, within: 0 },
];
/** The widest cell, m. */
const FAR = TILE / LEVELS[LEVELS.length - 1].cells;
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
  distance: number;
}

export type Seabed = ReturnType<typeof createSeabed>;

export function createSeabed(
  dev: GPUDevice,
  field: Field,
  o: {
    /** Which kinds of growth this dive has meshes for. */
    grows: boolean[];
    /** Told of growth that has been removed. */
    removed: (g: Growth) => void;
    /** The bind group of the ground, for the points of one tile. */
    group: (points: GPUBuffer) => GPUBindGroup;
  },
) {
  const { floorHeight } = field;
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
  const patterns = LEVELS.map(({ cells: M }) => {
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

  /** The points of one tile at one level: position, normal, then what the shader morphs with. */
  function mesh(t: Tile, level: number): Float32Array {
    const { cells: M, within } = LEVELS[level],
      step = TILE / M,
      ys = new Float32Array((M + 1) * (M + 1)),
      out = new Float32Array((M + 1) * (M + 1) * 8);
    for (let k = 0, i = 0; k <= M; k++)
      for (let a = 0; a <= M; a++, i++) {
        const x = t.ix * TILE + a * step,
          z = t.iz * TILE + k * step;
        // Well inside the block it lies far under the reef mesh. A whole cell of it must still be at the floor
        // where the reef mesh ends, or a slot would show between the two. Every level sinks a point by the same
        // amount, so that levels meet where they join.
        ys[i] = floorHeight(x, z) - (inside(x, z, FAR) ? 1.5 : 0.08);
      }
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
        // Its height on the grid with half as many cells, along the same diagonals.
        const da = a & 1,
          dk = k & 1,
          coarse =
            da && dk
              ? (ys[i - M] + ys[i + M]) / 2
              : da
                ? (ys[i - 1] + ys[i + 1]) / 2
                : dk
                  ? (ys[i - M - 1] + ys[i + M + 1]) / 2
                  : ys[i];
        out.set([x, ys[i], z, n[0], n[1], n[2], coarse, within], i * 8);
      }
    return out;
  }

  const soft = CORALS[0].data,
    fan = CORALS[1].data,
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
  let growth: Growth[] = [],
    made = 0,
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

  return {
    /** The growth on the tiles held now. */
    growth: () => growth,
    /**
     * Makes, refines and frees tiles for a diver at `eye` who can see `visibility` metres. It stops after
     * `budget` milliseconds, having done at least one, and carries on next time.
     */
    update(eye: number[], visibility: number, budget = BUDGET): void {
      const reach = Math.min(visibility * 1.25 + 8, 60);
      // Tiles are chosen by how far they are from the tile the eye is over, not from the eye itself, so that
      // the same ones are held wherever in it the eye is. This is never further than the eye really is.
      const under = [0, 2].map((i) => Math.floor(eye[i] / TILE) * TILE);
      const far = (lo: number[], hi: number[]) =>
        Math.hypot(
          Math.max(lo[0] - under[0] - TILE, 0, under[0] - hi[0]),
          Math.max(lo[2] - under[1] - TILE, 0, under[1] - hi[2]),
        );
      let changed = false;
      for (const [key, t] of tiles) {
        t.distance = far(t.lo, t.hi);
        if (t.distance > reach + 16) {
          drop(key, t);
          changed = true;
        }
      }
      const wanted: [Tile, number, string][] = [];
      const span = (c: number) => [
        Math.floor((c - reach) / TILE),
        Math.floor((c + reach) / TILE),
      ];
      const [x0, x1] = span(eye[0]),
        [z0, z1] = span(eye[2]);
      for (let ix = x0; ix <= x1; ix++)
        for (let iz = z0; iz <= z1; iz++) {
          // Tested first, so that the floor is only asked about where it may be needed.
          if (
            far(
              [ix * TILE, 0, iz * TILE],
              [(ix + 1) * TILE, 0, (iz + 1) * TILE],
            ) > reach
          )
            continue;
          const key = `${ix},${iz}`;
          let t = tiles.get(key);
          if (!t) {
            const found = survey(ix, iz);
            if (!found) continue;
            t = found;
            t.distance = far(t.lo, t.hi);
          }
          const level = LEVELS.findIndex(
            (l) => !l.within || t.distance < l.within,
          );
          if (level !== t.level) wanted.push([t, level, key]);
        }
      wanted.sort((a, b) => a[0].distance - b[0].distance);
      const start = performance.now();
      for (const [t, level, key] of wanted) {
        const fresh = !tiles.has(key);
        t.b?.destroy();
        t.b = filled(dev, mesh(t, level), GPUBufferUsage.STORAGE);
        t.bind = o.group(t.b);
        t.level = level;
        if (fresh) {
          t.growth = grow(t.ix, t.iz);
          tiles.set(key, t);
          made++;
          changed = true;
        }
        if (performance.now() - start > budget) break;
      }
      if (changed) growth = [...tiles.values()].flatMap((t) => t.growth);
    },
    /** Draws the tiles. The ground's pipeline is set. */
    draw(p: GPURenderPassEncoder): void {
      p.setVertexBuffer(0, sea);
      for (const t of tiles.values()) {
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
  };
}
