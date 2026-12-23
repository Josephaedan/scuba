// The one terrain query: how far a point is from rock or floor, which way is out, and how high the floor is.
// It works at any position. Inside a sampled block around the centre the answer is interpolated from the
// block; beyond it, it is worked out from the site's own shapes. Callers cannot tell which.
import { slabDistance } from "./slab";
import type { Vec } from "../maths/types";
import { PT_SEED, vn } from "../maths/noise";
import { clamp, ss } from "../maths/util";
import { add, dot, len, norm, sub } from "../maths/vec";
import { pinnacles, slopeOf, wrecks, type Site } from "../config/parse";
import { createSlope } from "./slope";
import { createWreck, type WreckShape } from "./wreck";
import { terrainWgsl } from "./wgsl";
import { moundHeight } from "./mounds";

/* The sampled block. A site of pinnacles has the prototype's, which src/config keeps its rock inside. A site
   with a wreck or a slope gets one fitted to it. Nothing outside this file knows these numbers. */
const CELL = 0.45,
  REEF_BLOCK = { origin: [-58, -37, -58], size: [258, 78, 258] },
  // Least distance from the middle of a wreck to a side of its block, and open water beyond its ends.
  HALF = 45,
  MARGIN = 10,
  // Metres over which the block's answer turns into the exact one beyond its edge, so there is no jump.
  FADE = 2,
  // How rounded the joint between rock and floor is.
  BLEND = 0.8;

function blockFor(site: Site, ships: WreckShape[]) {
  if (!ships.length && !slopeOf(site)) return REEF_BLOCK;
  const lo = [Infinity, -(site.terrain.sand.depth + 2), Infinity],
    hi = [-Infinity, -0.55, -Infinity];
  const include = (i: number, from: number, to: number) => {
    lo[i] = Math.min(lo[i], from);
    hi[i] = Math.max(hi[i], to);
  };
  for (const ship of ships)
    for (const i of [0, 2])
      include(
        i,
        Math.min(ship.bounds.lo[i] - MARGIN, ship.centre[i] - HALF),
        Math.max(ship.bounds.hi[i] + MARGIN, ship.centre[i] + HALF),
      );
  if (pinnacles(site).length || !ships.length)
    for (const i of [0, 2]) include(i, -58, 57.65);
  const size = lo.map((from, i) => {
    const n = Math.ceil((hi[i] - from) / CELL) + 1;
    return n + (n % 2); // even, so that the half-resolution copy for the GPU covers it
  });
  // y is measured down from the top, which has to stay just under the surface.
  return { origin: [lo[0], hi[1] - (size[1] - 1) * CELL, lo[2]], size };
}
export const SUN = norm([0.35, 0.88, 0.32]);

/** The terrain of one site and the queries on it. */
export type Field = ReturnType<typeof createField>;

export function createField(site: Site) {
  const sand = -site.terrain.sand.depth;
  const peaks = pinnacles(site).map((p) => ({
    px: p.position.x,
    pz: p.position.z,
    top: -p.crest.depth,
    rt: p.radius.top,
    rb: p.radius.base,
  }));
  const bay = site.terrain.pieces.find((p) => p.type === "bay") ?? {
    x: 0,
    z: 0,
    radius: 1,
    rise: 0,
  };
  const piece = slopeOf(site),
    slope = piece && createSlope(piece, site.terrain.sand.depth),
    // Turns a height above the floor into a distance that is never too large.
    floorSafe = slope ? slope.safe : 1;
  /** Outcrops begin here, beyond the boundary and outside the sampled block. */
  const moundsFrom = Math.ceil(Math.max(site.boundary.radius + 8, 90));
  /** The floor without the far outcrops. */
  const floorPlain = (x: number, z: number) => {
    const d = Math.hypot(x - bay.x, z - bay.z);
    return (
      (slope ? slope.height(x, z) : sand) +
      bay.rise * (1 - ss(0, bay.radius, d)) +
      0.5 * vn(x * 0.07, 3, z * 0.07) +
      0.15 * vn(x * 0.3, 9, z * 0.3)
    );
  };
  const floorHeight = (x: number, z: number) =>
    floorPlain(x, z) + moundHeight(x, z, moundsFrom);
  const ships = wrecks(site).map((w) => createWreck(w, floorHeight));
  /** True where the floor slopes or there is a wreck: then rock, sand and ship are told apart. */
  const layered = !!slope || ships.length > 0;
  const { origin: O, size: N } = blockFor(site, ships),
    NX = N[0],
    NXY = N[0] * N[1],
    // Last grid coordinates answered from the block. The y limit is the prototype's clamp.
    TOP = [N[0] - 1, N[1] - 1.01, N[2] - 1];
  function rockD(x: number, y: number, z: number) {
    let d = 1e3;
    for (const { px, pz, top, rt, rb } of peaks) {
      const f = clamp((top - y) / (top - sand), 0, 1),
        q = Math.hypot(x - px, z - pz) - (rt + (rb - rt) * Math.pow(f, 0.8)),
        v = y - top;
      const e =
        Math.min(Math.max(q, v), 0) +
        Math.hypot(Math.max(q + 1.5, 0), Math.max(v + 1.5, 0)) -
        (q > -1.5 || v > -1.5 ? 1.5 : 0);
      const h = clamp(0.5 + (0.5 * (d - e)) / 2.2, 0, 1);
      d = d + (e - d) * h - 2.2 * h * (1 - h);
    }
    if (d < 7 && d > -7) {
      const n = vn(x * 0.11, y * 0.13, z * 0.11),
        m = vn(x * 0.27 + 9, y * 0.33, z * 0.27),
        s = vn(x * 0.7, y * 0.8 + 5, z * 0.7);
      d += 2.6 * n + 1.25 * m + 0.45 * s + 0.35 * Math.sin(y * 1.5 + n * 4) - 0;
      d +=
        ((1.9 * Math.max(0, 0.2 - Math.abs(m + 0.1 * s))) / 0.2) *
        ss(-0.2, 0.5, n);
    } // ledges and crevices
    for (const ship of ships) d = Math.min(d, ship.distance(x, y, z));
    return d;
  }
  /** Rock and floor together at a point, from the site's shapes. `rock` is rockD there. */
  const join = (rock: number, above: number) => {
    const h = clamp(0.5 + (0.5 * (above - rock)) / BLEND, 0, 1);
    return above + (rock - above) * h - BLEND * h * (1 - h);
  };
  const exact = (x: number, y: number, z: number) =>
    join(rockD(x, y, z), (y - floorHeight(x, z)) * floorSafe);

  const D = new Float32Array(NXY * N[2]);
  for (let k = 0, i = 0; k < N[2]; k++) {
    const z = O[2] + k * CELL;
    for (let j = 0; j < N[1]; j++) {
      const y = O[1] + j * CELL;
      for (let a = 0; a < NX; a++, i++) D[i] = rockD(O[0] + a * CELL, y, z);
    }
  }
  for (let k = 0; k < N[2]; k++)
    for (let a = 0; a < NX; a++) {
      const f = floorHeight(O[0] + a * CELL, O[2] + k * CELL);
      for (let j = 0; j < N[1]; j++) {
        const i = a + j * NX + k * NXY;
        D[i] = join(D[i], (O[1] + j * CELL - f) * floorSafe);
      }
    }

  /** Trilinear sample of the block at grid coordinates inside it. */
  function sample(x: number, y: number, z: number) {
    const X = Math.min(x | 0, N[0] - 2),
      Y = y | 0,
      Z = Math.min(z | 0, N[2] - 2);
    x -= X;
    y -= Y;
    z -= Z;
    const i = X + Y * NX + Z * NXY;
    const l = (a: number, b: number, t: number) => a + (b - a) * t;
    return l(
      l(l(D[i], D[i + 1], x), l(D[i + NX], D[i + NX + 1], x), y),
      l(
        l(D[i + NXY], D[i + NXY + 1], x),
        l(D[i + NX + NXY], D[i + NX + NXY + 1], x),
        y,
      ),
      z,
    );
  }
  /** The distance without the macro rock, for letting the diver come closer to it than to other rock. */
  const baseDistance = (p: Vec) => {
    const x = (p[0] - O[0]) / CELL,
      y = (p[1] - O[1]) / CELL,
      z = (p[2] - O[2]) / CELL;
    const cx = clamp(x, 0, TOP[0]),
      cy = clamp(y, 0, TOP[1]),
      cz = clamp(z, 0, TOP[2]);
    if (cx === x && cy === y && cz === z) return sample(x, y, z);
    const d = exact(p[0], p[1], p[2]);
    const w = 1 - (Math.hypot(x - cx, y - cy, z - cz) * CELL) / FADE;
    if (w <= 0) return d;
    // Just outside, carry over the block's interpolation error at the nearest point of its edge.
    const edge = exact(O[0] + cx * CELL, O[1] + cy * CELL, O[2] + cz * CELL);
    return d + (sample(cx, cy, cz) - edge) * w;
  };
  let macroRock:
    | {
        centre: Vec;
        radius: number;
        bounds?: { lo: Vec; hi: Vec };
        distance: (p: Vec) => number;
      }
    | undefined;
  /** Metres from rock or floor at p, negative inside. Correct anywhere. */
  function distance(p: Vec) {
    const d = baseDistance(p);
    if (macroRock) {
      const b = macroRock.bounds;
      const inBox = b
        ? p[0] >= b.lo[0] &&
          p[0] <= b.hi[0] &&
          p[1] >= b.lo[1] &&
          p[1] <= b.hi[1] &&
          p[2] >= b.lo[2] &&
          p[2] <= b.hi[2]
        : Math.hypot(
            p[0] - macroRock.centre[0],
            p[1] - macroRock.centre[1],
            p[2] - macroRock.centre[2],
          ) <
          macroRock.radius + 1;
      if (inBox) return Math.min(d, macroRock.distance(p));
    }
    return d;
  }
  /** Registers the site's macro rock into the terrain query and the sampled block. */
  function addMacroRock(rock: {
    centre: Vec;
    radius: number;
    bounds?: { lo: Vec; hi: Vec };
    distance: (p: Vec) => number;
  }): void {
    macroRock = rock;
    const reach = rock.radius + 1;
    const [from, to] = [-1, 1].map((side) =>
      O.map((o, i) => {
        const edge = rock.bounds
          ? side < 0
            ? rock.bounds.lo[i]
            : rock.bounds.hi[i]
          : rock.centre[i] + side * reach;
        return clamp(Math.round((edge - o) / CELL), 0, N[i] - 1);
      }),
    );
    for (let k = from[2]; k <= to[2]; k++)
      for (let j = from[1]; j <= to[1]; j++)
        for (let a = from[0]; a <= to[0]; a++) {
          const i = a + j * NX + k * NXY;
          D[i] = Math.min(
            D[i],
            rock.distance([O[0] + a * CELL, O[1] + j * CELL, O[2] + k * CELL]),
          );
        }
  }
  const slopeAt = (at: (p: Vec) => number, p: Vec, e: number) =>
    norm([
      at([p[0] + e, p[1], p[2]]) - at([p[0] - e, p[1], p[2]]),
      at([p[0], p[1] + e, p[2]]) - at([p[0], p[1] - e, p[2]]),
      at([p[0], p[1], p[2] + e]) - at([p[0], p[1], p[2] - e]),
    ]);
  /** The direction away from the rock or floor at p, measured over e metres each way. */
  const gradient = (p: Vec, e = 0.45) => slopeAt(distance, p, e);

  /* The reef mesh is shaded from the block alone, taking everything past its sides as open water above flat
     sand and everything above or below it as its outermost layer. That is how the prototype baked it. */
  function blockOnly(p: Vec) {
    const x = (p[0] - O[0]) / CELL,
      y = (p[1] - O[1]) / CELL,
      z = (p[2] - O[2]) / CELL;
    if (x < 0 || z < 0 || x >= TOP[0] || z >= TOP[2])
      return slope ? (p[1] - floorHeight(p[0], p[2])) * floorSafe : p[1] - sand;
    return sample(x, clamp(y, 0, TOP[1]), z);
  }
  function bakeLight(p: Vec, n: Vec) {
    let ao = 0;
    for (let i = 1; i <= 4; i++) {
      const h = i * 0.7;
      ao += Math.max(0, h - blockOnly(add(p, n, h))) / h;
    }
    ao = clamp(1 - ao * 0.3, 0.15, 1);
    let sh = 1,
      t = 0.8;
    while (t < 26) {
      const h = blockOnly(add(p, SUN, t));
      sh = Math.min(sh, (3.5 * h) / t + 0.35);
      if (sh < 0.02) break;
      t += Math.max(0.5, h);
    }
    return [ao, clamp(sh, 0, 1)];
  }
  /** Normal and baked light (ambient, sun) of a point on the surface, for the reef mesh. */
  function shade(p: Vec) {
    const normal = slopeAt(blockOnly, p, 0.45);
    return { normal, light: bakeLight(p, normal) };
  }

  /**
   * Puts the thin parts of the wrecks into the field, so that they stop the diver. Call it after the surface has
   * been taken from the field: they are drawn as mesh of their own.
   */
  function addStandIns(): void {
    for (const ship of ships) {
      // Thin walls and decks.
      for (const s of ship.walls) {
        const reach = Math.hypot(s.hx, s.hy, s.hz) + 1;
        const [from, to] = [-1, 1].map((side) =>
          O.map((o, i) =>
            clamp(Math.round((s.o[i] + side * reach - o) / CELL), 0, N[i] - 1),
          ),
        );
        for (let k = from[2]; k <= to[2]; k++)
          for (let j = from[1]; j <= to[1]; j++)
            for (let a = from[0]; a <= to[0]; a++) {
              const i = a + j * NX + k * NXY;
              D[i] = Math.min(
                D[i],
                slabDistance(
                  s,
                  O[0] + a * CELL,
                  O[1] + j * CELL,
                  O[2] + k * CELL,
                ),
              );
            }
      }
      for (const t of ship.stops) {
        const reach = t.solid! + 1;
        const [from, to] = [-1, 1].map((side) =>
          O.map((o, i) =>
            clamp(
              Math.round(
                ((side < 0 ? Math.min : Math.max)(t.a[i], t.b[i]) +
                  side * reach -
                  o) /
                  CELL,
              ),
              0,
              N[i] - 1,
            ),
          ),
        );
        const ab = sub(t.b, t.a),
          long = dot(ab, ab) || 1;
        for (let k = from[2]; k <= to[2]; k++)
          for (let j = from[1]; j <= to[1]; j++)
            for (let a = from[0]; a <= to[0]; a++) {
              const q = sub(
                  [O[0] + a * CELL, O[1] + j * CELL, O[2] + k * CELL],
                  t.a,
                ),
                along = clamp(dot(q, ab) / long, 0, 1),
                i = a + j * NX + k * NXY;
              D[i] = Math.min(D[i], len(add(q, ab, -along)) - t.solid!);
            }
      }
    }
  }

  /* ---- the same query on the GPU ---- */

  // Half resolution: schools and torch shadows only need a reef's rough shape. A wreck's plates and openings
  // need every point.
  const step = layered ? 1 : 2,
    half = N.map((n) => n / step);
  function createTexture(dev: GPUDevice): GPUTexture {
    return dev.createTexture({
      size: half,
      dimension: "3d",
      format: "r16float",
      usage: 6, // COPY_DST | TEXTURE_BINDING
    });
  }
  function upload(dev: GPUDevice, texture: GPUTexture): void {
    const h = half,
      t = new Float32Array(h[0] * h[1] * h[2]);
    for (let z = 0, i = 0; z < h[2]; z++)
      for (let y = 0; y < h[1]; y++)
        for (let x = 0; x < h[0]; x++, i++)
          t[i] = D[(x + y * NX + z * NXY) * step];
    dev.queue.writeTexture(
      { texture },
      new Float16Array(t),
      { bytesPerRow: h[0] * 2, rowsPerImage: h[1] },
      h,
    );
  }
  const shapes = {
    sand,
    peaks,
    bay,
    noiseSeed: PT_SEED,
    moundsFrom,
    blend: BLEND,
    fade: FADE,
    origin: O,
    cell: CELL * step,
    low: O,
    high: O.map((o, i) => o + TOP[i] * CELL),
    slope: slope && { floor: slope.wgsl, safe: floorSafe },
    ships: ships.map((s) => s.bounds),
  };

  return {
    sand,
    distance,
    baseDistance,
    gradient,
    floorHeight,
    floorPlain,
    moundsFrom,
    /** Unit normal of the sloping floor, where there is one. */
    floorNormal: slope?.normal,
    layered,
    ships,
    addStandIns,
    addMacroRock,
    bakeLight,
    shade,
    /** The sampled block, for the mesh builder: values in x, then y, then z order. Read only. */
    block: { values: D, size: N, origin: O, cell: CELL },
    createTexture,
    upload,
    /** WGSL for `terrainDistance(p)`, to append to a shader. See wgsl.ts. */
    wgsl: (lookup: "load" | "sample") => terrainWgsl(shapes, lookup),
    /** What the schooling uniform carries for the load lookup: the block's origin and the texel size. */
    texelFrame: [...O, CELL * step],
  };
}
