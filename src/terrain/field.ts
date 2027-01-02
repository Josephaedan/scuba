// The one terrain query: how far a point is from rock or floor, which way is out, and how high the floor is.
// It works at any position. Inside a sampled block around the centre the answer is interpolated from the
// block; beyond it, it is worked out from the site's own shapes. Callers cannot tell which.
import { hypot2, hypot3 } from "../maths/hypot";
import { slabDistance, slabHeight } from "./slab";
import type { Vec } from "../maths/types";
import { PT_SEED, vn } from "../maths/noise";
import { clamp, ss } from "../maths/util";
import { add, dot, norm, sub } from "../maths/vec";
import { pinnacles, slopeOf, wrecks, type Site } from "../config/parse";
import { createSlope } from "./slope";
import { createWreck, type WreckShape } from "./wreck";
import {
  CARVE_BLEND,
  MAX_PIECE_HALF,
  PIECE_BLEND,
  compilePieces,
  type CompiledPiece,
} from "./pieces";
import { terrainWgsl } from "./wgsl";
import { moundHeight } from "./mounds";

/* The sampled block. A site of pinnacles has the prototype's, which src/config keeps its rock inside. A site
   with a wreck, a slope, or registered pieces gets one fitted to it (capped horizontally so memory stays bounded;
   past the edge, distance queries fall back to the exact analytical pieces). Nothing outside this file knows these numbers. */
const CELL = 0.45,
  REEF_BLOCK = { origin: [-58, -37, -58], size: [258, 78, 258] },
  // Least distance from the middle of a wreck to a side of its block, and open water beyond its ends.
  HALF = 45,
  MARGIN = 10,
  // Metres over which the block's answer turns into the exact one beyond its edge, so there is no jump.
  FADE = 2,
  // How rounded the joint between rock and floor is.
  BLEND = 0.8;

/** The most grid points a piece may have and still count as a scrap: about 90 cubic metres. */
const SCRAP = 1000;

/**
 * Takes away what hangs in open water: the torn holes of a wreck cut scraps right out of its plating. Everything
 * that does not join the floor becomes water, in the block that is drawn, bumped into and grown on alike.
 */
function dropLoose(
  D: Float32Array,
  N: number[],
  stands: (cell: number) => boolean,
): void {
  const NX = N[0],
    NXY = N[0] * N[1],
    /** 1 for what stands on the floor, 2 for a scrap. */
    seen = new Uint8Array(D.length);
  const around = (c: number, visit: (e: number) => void) => {
    const a = c % NX,
      j = ((c % NXY) / NX) | 0,
      k = (c / NXY) | 0;
    if (a > 0) visit(c - 1);
    if (a < NX - 1) visit(c + 1);
    if (j > 0) visit(c - NX);
    if (j < N[1] - 1) visit(c + NX);
    if (k > 0) visit(c - NXY);
    if (k < N[2] - 1) visit(c + NXY);
  };
  const NY = N[1],
    NXY_TOP = (NY - 1) * NX,
    NX_LAST = NX - 1,
    last = D.length - NXY,
    /** What has been reached, in turn. */
    queue = new Int32Array(D.length);
  let to = 0;
  /** Marks all that joins what is in the queue already. */
  const flood = (mark: number) => {
    for (let h = 0; h < to; h++) {
      const c = queue[h],
        row = c % NXY,
        a = row % NX;
      if (a > 0) {
        const e = c - 1;
        if (D[e] < 0 && !seen[e]) {
          seen[e] = mark;
          queue[to++] = e;
        }
      }
      if (a < NX_LAST) {
        const e = c + 1;
        if (D[e] < 0 && !seen[e]) {
          seen[e] = mark;
          queue[to++] = e;
        }
      }
      if (row >= NX) {
        const e = c - NX;
        if (D[e] < 0 && !seen[e]) {
          seen[e] = mark;
          queue[to++] = e;
        }
      }
      if (row < NXY_TOP) {
        const e = c + NX;
        if (D[e] < 0 && !seen[e]) {
          seen[e] = mark;
          queue[to++] = e;
        }
      }
      if (c >= NXY) {
        const e = c - NXY;
        if (D[e] < 0 && !seen[e]) {
          seen[e] = mark;
          queue[to++] = e;
        }
      }
      if (c < last) {
        const e = c + NXY;
        if (D[e] < 0 && !seen[e]) {
          seen[e] = mark;
          queue[to++] = e;
        }
      }
    }
  };
  for (let k = 0; k < N[2]; k++) {
    const base = k * NXY;
    for (let a = 0; a < NX; a++) {
      const e = base + a;
      if (D[e] < 0 && !seen[e]) {
        seen[e] = 1;
        queue[to++] = e;
      }
    }
  }
  flood(1);
  for (let i = 0, len = D.length; i < len; i++) {
    if (D[i] >= 0 || seen[i]) continue;
    to = 0;
    seen[i] = 2;
    queue[to++] = i;
    flood(2);
    // A ship that stands clear of the floor is no scrap.
    let keep = to > SCRAP;
    if (!keep)
      for (let q = 0; q < to; q++)
        if (stands(queue[q])) {
          keep = true;
          break;
        }
    if (keep) {
      for (let q = 0; q < to; q++) seen[queue[q]] = 1;
      continue;
    }
    // The water round a scrap was close to it, and is not any more, unless it is close to the ship too.
    const ring = new Set<number>();
    for (let q = 0; q < to; q++) ring.add(queue[q]);
    for (let grow = 0; grow < 2; grow++)
      for (const c of [...ring])
        around(c, (e) => {
          if (D[e] < 0) return;
          let joined = false;
          around(e, (f) => (joined ||= seen[f] === 1));
          if (!joined) ring.add(e);
        });
    for (const c of ring) D[c] = Math.max(D[c], 0.6);
  }
}

function blockFor(site: Site, ships: WreckShape[], extra: CompiledPiece[]) {
  if (!ships.length && !slopeOf(site) && !extra.length) return REEF_BLOCK;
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
  for (const p of extra) {
    for (const i of [0, 2])
      include(
        i,
        Math.max(-MAX_PIECE_HALF, p.bounds.lo[i] - 4),
        Math.min(MAX_PIECE_HALF, p.bounds.hi[i] + 4),
      );
    lo[1] = Math.min(lo[1], p.bounds.lo[1]);
  }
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

/** The site's own shapes, before the block is sampled from them. */
export type FieldPlan = ReturnType<typeof planField>;

/** Works out the shapes of a site's terrain. It is quick next to sampling them, and enough for the shaders. */
export function planField(site: Site, drawn = true) {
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
  const extraPieces = compilePieces(
    site.terrain.pieces,
    site.terrain.sand.depth,
  );
  const rockPieces = extraPieces.filter((p) => p.rock);
  const carvePieces = extraPieces.filter((p) => p.carve);
  const noisePieces = extraPieces.filter((p) => p.noiseScale);
  const floorPieces = extraPieces.filter((p) => p.floor);
  /** Outcrops begin here, beyond the boundary and outside the sampled block. */
  const moundsFrom = Math.ceil(Math.max(site.boundary.radius + 8, 90));
  /** The floor without the far outcrops. */
  const floorPlain = (x: number, z: number) => {
    const d = hypot2(x - bay.x, z - bay.z);
    let fl =
      (slope ? slope.height(x, z) : sand) +
      bay.rise * (1 - ss(0, bay.radius, d));
    for (const p of floorPieces) fl = p.floor!(x, z, fl);
    return (
      fl + 0.5 * vn(x * 0.07, 3, z * 0.07) + 0.15 * vn(x * 0.3, 9, z * 0.3)
    );
  };
  const floorHeight = (x: number, z: number) =>
    floorPlain(x, z) + moundHeight(x, z, moundsFrom);
  /** The floor within `moundsFrom` of the middle is nowhere higher, where that can be told. */
  const floorTop =
    slope || floorPieces.length
      ? Infinity
      : sand + Math.max(0, bay.rise) + 0.66;
  const ships = wrecks(site).map((w) => createWreck(w, floorHeight, drawn));
  /** True where the floor slopes, there is a wreck, or registered terrain pieces are present. */
  const layered = !!slope || ships.length > 0 || extraPieces.length > 0;
  const { origin: O, size: N } = blockFor(site, ships, extraPieces),
    NX = N[0],
    NXY = N[0] * N[1],
    // Last grid coordinates answered from the block. The y limit is the prototype's clamp.
    TOP = [N[0] - 1, N[1] - 1.01, N[2] - 1];
  function rockD(x: number, y: number, z: number) {
    let d = 1e3;
    for (const { px, pz, top, rt, rb } of peaks) {
      const f = clamp((top - y) / (top - sand), 0, 1),
        q = hypot2(x - px, z - pz) - (rt + (rb - rt) * Math.pow(f, 0.8)),
        v = y - top;
      const e =
        Math.min(Math.max(q, v), 0) +
        hypot2(Math.max(q + 1.5, 0), Math.max(v + 1.5, 0)) -
        (q > -1.5 || v > -1.5 ? 1.5 : 0);
      const h = clamp(0.5 + (0.5 * (d - e)) / 2.2, 0, 1);
      d = d + (e - d) * h - 2.2 * h * (1 - h);
    }
    for (const p of rockPieces) {
      const e = p.rock!(x, y, z);
      const h = clamp(0.5 + (0.5 * (d - e)) / PIECE_BLEND, 0, 1);
      d = d + (e - d) * h - PIECE_BLEND * h * (1 - h);
    }
    if (d < 7 && d > -7) {
      let ns = 1;
      for (const p of noisePieces) ns = Math.min(ns, p.noiseScale!(x, y, z));
      const n = vn(x * 0.11, y * 0.13, z * 0.11),
        m = vn(x * 0.27 + 9, y * 0.33, z * 0.27),
        s = vn(x * 0.7, y * 0.8 + 5, z * 0.7);
      const raw =
        ns *
        (2.6 * n +
          1.25 * m +
          0.45 * s +
          0.35 * Math.sin(y * 1.5 + n * 4) +
          ((1.9 * Math.max(0, 0.2 - Math.abs(m + 0.1 * s))) / 0.2) *
            ss(-0.2, 0.5, n));
      if (extraPieces.length) {
        // Bound ledge noise so it corrugates surfaces without detaching floating slabs of rock.
        const r = raw * 0.65;
        d += (r / (1 + Math.abs(r))) * 0.9;
      } else {
        d += raw;
      }
    } // ledges and crevices
    for (const p of carvePieces) {
      const c = -p.carve!(x, y, z);
      const h = clamp(0.5 + (0.5 * (c - d)) / CARVE_BLEND, 0, 1);
      d = d + (c - d) * h + CARVE_BLEND * h * (1 - h);
    }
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

  /**
   * The block's values, one layer of z after another. With `share`, only every `every`th layer from `first` on,
   * so that several workers can do it together.
   */
  function sampleLayers({ first, every } = { first: 0, every: 1 }) {
    const layers = Math.max(0, Math.ceil((N[2] - first) / every)),
      D = new Float32Array(NXY * layers);
    for (let n = 0, i = 0; n < layers; n++) {
      const z = O[2] + (first + n * every) * CELL;
      for (let j = 0; j < N[1]; j++) {
        const y = O[1] + j * CELL;
        for (let a = 0; a < NX; a++, i++) D[i] = rockD(O[0] + a * CELL, y, z);
      }
      for (let a = 0; a < NX; a++) {
        const f = floorHeight(O[0] + a * CELL, z);
        for (let j = 0; j < N[1]; j++) {
          const at = a + j * NX + n * NXY;
          D[at] = join(D[at], (O[1] + j * CELL - f) * floorSafe);
        }
      }
    }
    return D;
  }

  /* ---- the same query on the GPU ---- */

  // Half resolution: schools and torch shadows only need a reef's rough shape. A wreck's plates and openings
  // need every point.
  const step = layered ? 1 : 2,
    half = N.map((n) => n / step);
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
    pieces: extraPieces.length
      ? {
          rock: rockPieces.map((p) => p.wgsl!.rock!),
          carve: carvePieces.map((p) => p.wgsl!.carve!),
          noiseScale: noisePieces.map((p) => p.wgsl!.noiseScale!),
          floor: floorPieces.map((p) => p.wgsl!.floor!),
        }
      : undefined,
    pieceBlend: PIECE_BLEND,
    carveBlend: CARVE_BLEND,
  };

  return {
    sand,
    slope,
    floorSafe,
    floorHeight,
    floorPlain,
    floorTop,
    moundsFrom,
    layered,
    ships,
    origin: O,
    size: N,
    exact,
    sampleLayers,
    step,
    half,
    /** WGSL for `terrainDistance(p)`, to append to a shader. See wgsl.ts. */
    wgsl: (lookup: "load" | "sample") => terrainWgsl(shapes, lookup),
  };
}

/**
 * `values` is what plan.sampleLayers() gives, if it has been worked out already. It is changed here. `whole` says
 * that they come from another field of this site, so that nothing hangs loose in them any more.
 */
export function createField(
  site: Site,
  plan: FieldPlan = planField(site),
  values?: Float32Array,
  whole = false,
) {
  const {
      sand,
      slope,
      floorSafe,
      floorHeight,
      floorPlain,
      moundsFrom,
      layered,
      ships,
      origin: O,
      size: N,
      exact,
      step,
      half,
    } = plan,
    NX = N[0],
    NXY = N[0] * N[1],
    // Last grid coordinates answered from the block. The y limit is the prototype's clamp.
    TOP = [N[0] - 1, N[1] - 1.01, N[2] - 1],
    D = values ?? plan.sampleLayers();
  // A fitting stands on a deck that is a thin plate, which is not in the field yet: it is no scrap.
  const fittings = ships.flatMap((s) => s.fittings);
  if (ships.length && !whole)
    dropLoose(D, N, (c) => {
      if (!fittings.length) return false;
      const p = [c % NX, ((c % NXY) / NX) | 0, (c / NXY) | 0].map(
        (g, i) => O[i] + g * CELL,
      );
      return fittings.some(({ lo, hi }) =>
        p.every((x, i) => x >= lo[i] && x <= hi[i]),
      );
    });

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
    const w = 1 - (hypot3(x - cx, y - cy, z - cz) * CELL) / FADE;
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
  /** Metres from rock or floor at (px, py, pz), negative inside. Zero-allocation hot path. */
  function distanceXYZ(px: number, py: number, pz: number) {
    const x = (px - O[0]) / CELL,
      y = (py - O[1]) / CELL,
      z = (pz - O[2]) / CELL;
    const cx = clamp(x, 0, TOP[0]),
      cy = clamp(y, 0, TOP[1]),
      cz = clamp(z, 0, TOP[2]);
    let d: number;
    if (cx === x && cy === y && cz === z) d = sample(x, y, z);
    else {
      d = exact(px, py, pz);
      const w = 1 - (hypot3(x - cx, y - cy, z - cz) * CELL) / FADE;
      if (w > 0) {
        const edge = exact(
          O[0] + cx * CELL,
          O[1] + cy * CELL,
          O[2] + cz * CELL,
        );
        d += (sample(cx, cy, cz) - edge) * w;
      }
    }
    if (macroRock) {
      const b = macroRock.bounds;
      const inBox = b
        ? px >= b.lo[0] &&
          px <= b.hi[0] &&
          py >= b.lo[1] &&
          py <= b.hi[1] &&
          pz >= b.lo[2] &&
          pz <= b.hi[2]
        : hypot3(
            px - macroRock.centre[0],
            py - macroRock.centre[1],
            pz - macroRock.centre[2],
          ) <
          macroRock.radius + 1;
      if (inBox) return Math.min(d, macroRock.distance([px, py, pz]));
    }
    return d;
  }
  /** Metres from rock or floor at p, negative inside. Correct anywhere. */
  function distance(p: Vec) {
    return distanceXYZ(p[0], p[1], p[2]);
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
  function shadowAt(p: Vec, dir: Vec): number {
    let sh = 1,
      t = 0.8;
    while (t < 26) {
      const h = blockOnly(add(p, dir, t));
      sh = Math.min(sh, (3.5 * h) / t + 0.35);
      if (sh < 0.02) break;
      t += Math.max(0.5, h);
    }
    return clamp(sh, 0, 1);
  }
  function bakeLight(p: Vec, n: Vec) {
    let ao = 0;
    for (let i = 1; i <= 4; i++) {
      const h = i * 0.7;
      ao += Math.max(0, h - blockOnly(add(p, n, h))) / h;
    }
    ao = clamp(1 - ao * 0.3, 0.15, 1);
    return [ao, shadowAt(p, SUN)];
  }
  /** Normal and baked light (ambient, sun) of a point on the surface, for the reef mesh. */
  function shade(p: Vec) {
    const normal = slopeAt(blockOnly, p, 0.45);
    return { normal, light: bakeLight(p, normal) };
  }

  /**
   * Puts the thin parts of the wrecks into the field, so that they stop the diver. Call it after the surface has
   * been taken from the field: they are drawn as mesh of their own. `fell` is where such a part was left out of the
   * drawing, for nothing held it up: the diver swims through there.
   */
  function addStandIns(fell: Vec[] = []): void {
    const water = new Map<number, number>();
    for (const p of fell) {
      const [a, j, k] = p.map((x, i) =>
        clamp(Math.floor((x - O[i]) / CELL), 0, N[i] - 2),
      );
      for (let c = 0; c < 8; c++) {
        const i =
          a + (c & 1) + (j + ((c >> 1) & 1)) * NX + (k + (c >> 2)) * NXY;
        water.set(i, D[i]);
      }
    }
    for (const ship of ships) {
      // Thin walls and decks.
      for (const s of ship.walls) {
        const reach = hypot3(s.hx, s.hy, s.hz) + 1;
        const [from, to] = [-1, 1].map((side) =>
          O.map((o, i) =>
            clamp(Math.round((s.o[i] + side * reach - o) / CELL), 0, N[i] - 1),
          ),
        );
        for (let k = from[2]; k <= to[2]; k++)
          for (let j = from[1]; j <= to[1]; j++)
            for (let a = from[0]; a <= to[0]; a++) {
              const i = a + j * NX + k * NXY,
                x = O[0] + a * CELL,
                y = O[1] + j * CELL,
                z = O[2] + k * CELL;
              // Most of the box is farther from the plate's own plane than from what is there already.
              if (D[i] < slabHeight(s, x, y, z) - 1e-6) continue;
              D[i] = Math.min(D[i], slabDistance(s, x, y, z));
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
              const x = O[0] + a * CELL - t.a[0],
                y = O[1] + j * CELL - t.a[1],
                z = O[2] + k * CELL - t.a[2],
                along = clamp((x * ab[0] + y * ab[1] + z * ab[2]) / long, 0, 1),
                i = a + j * NX + k * NXY;
              D[i] = Math.min(
                D[i],
                hypot3(
                  x + ab[0] * -along,
                  y + ab[1] * -along,
                  z + ab[2] * -along,
                ) - t.solid!,
              );
            }
      }
    }
    for (const [i, d] of water) D[i] = d;
  }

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
  return {
    sand,
    distance,
    distanceXYZ,
    baseDistance,
    gradient,
    floorHeight,
    floorPlain,
    floorTop: plan.floorTop,
    moundsFrom,
    /** Unit normal of the sloping floor, where there is one. */
    floorNormal: slope?.normal,
    layered,
    ships,
    addStandIns,
    addMacroRock,
    shadowAt,
    bakeLight,
    shade,
    /** The sampled block, for the mesh builder: values in x, then y, then z order. Read only. */
    block: { values: D, size: N, origin: O, cell: CELL },
    createTexture,
    upload,
    /** WGSL for `terrainDistance(p)`, to append to a shader. See wgsl.ts. */
    wgsl: plan.wgsl,
    /** What the schooling uniform carries for the load lookup: the block's origin and the texel size. */
    texelFrame: [...O, CELL * step],
  };
}
