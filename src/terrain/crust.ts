// The thin parts of a wreck that has been under water for generations: plates, frames, beams and rails grown
// together under one skin. Every part is added to a single distance field, swollen and roughened, and the skin of
// that field is drawn. So parts that touch are welded, broken edges are round, and nothing is flat or sharp.
import { vn } from "../maths/noise";
import { len, norm, sub } from "../maths/vec";
import type { Vec3 } from "../maths/types";
import type { Slab } from "./slab";
import type { Tube } from "./wreck";

/** Size of the cells the skin is drawn in, m. */
const CELL = 0.17;
/** Cells along a side of one block of the field. Only blocks that something reaches are kept. */
const B = 16;
/** How far the growth stands off the steel, m. */
const THICK = 0.1;
/** Parts closer than this run into each other, m. */
const WELD = 0.14;
/** How far from the steel the field is worked out: past the thickest lump, and two cells more. */
const REACH = THICK + 0.16 + 2 * CELL;
/** Pieces of skin with fewer corners than this are crumbs left between two holes. */
const CRUMB = 80;
/** A piece belongs to the ship when this many of its corners lie inside the hull or the floor. */
const JOINED = 8;

export interface Crust {
  /** Position, unit normal and edge (0 on a face, 1 on a rim) of every corner, seven numbers each. */
  v: number[];
  i: number[];
  /** Where pieces were left out because nothing held them up. */
  fell: Vec3[];
}

/** True where a rod is thick enough to be grown into the skin. Wires, open mouths and fine vehicle/gun fittings are drawn as they are. */
export const crusted = (t: Tube): boolean =>
  !t.flare && !t.crisp && (t.grown || t.radius >= 0.03);

/** Distance to the nearest `on` cell of a w by h grid, in cells (Felzenszwalb and Huttenlocher). */
function distances(on: Uint8Array, w: number, h: number): Float32Array {
  const f = new Float32Array(w * h).map((_, k) => (on[k] ? 0 : 1e6));
  const pass = (n: number, at: number, step: number) => {
    const g = new Float32Array(n),
      v = new Int32Array(n),
      z = new Float32Array(n + 1);
    for (let q = 0; q < n; q++) g[q] = f[at + q * step];
    let k = 0;
    z[0] = -1e9;
    z[1] = 1e9;
    for (let q = 1; q < n; q++) {
      let s: number;
      do {
        const r = v[k];
        s = (g[q] + q * q - g[r] - r * r) / (2 * (q - r));
      } while (s <= z[k] && --k > -1);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = 1e9;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      f[at + q * step] = (q - v[k]) ** 2 + g[v[k]];
    }
  };
  for (let x = 0; x < w; x++) pass(h, x, w);
  for (let y = 0; y < h; y++) pass(w, y * w, 1);
  return f.map(Math.sqrt);
}

/** Distance from the outline of a plate's own holes, m: above 0 in a hole. Undefined where it has none. */
function holeField(s: Slab): ((u: number, w: number) => number) | undefined {
  if (!s.hole) return;
  const H = 0.1,
    nu = Math.ceil((2 * s.hx) / H) + 1,
    nw = Math.ceil((2 * s.hz) / H) + 1,
    du = (2 * s.hx) / (nu - 1),
    dw = (2 * s.hz) / (nw - 1),
    open = new Uint8Array(nu * nw);
  let any = 0;
  for (let j = 0; j < nw; j++)
    for (let i = 0; i < nu; i++)
      if (s.hole(-s.hx + i * du, -s.hz + j * dw)) any += open[i + j * nu] = 1;
  if (!any) return;
  if (any === open.length) return () => 1e3;
  const toPlate = distances(
      open.map((x) => 1 - x),
      nu,
      nw,
    ),
    toHole = distances(open, nu, nw);
  let d = toPlate.map((x, k) => (x - toHole[k]) * H);
  // Evened out, so that the steps of the grid and the teeth of a tear go.
  for (let pass = 0; pass < 2; pass++) {
    const from = d;
    d = from.map((_, k) => {
      const i = k % nu,
        j = (k - i) / nu;
      let sum = 0,
        n = 0;
      for (let y = Math.max(0, j - 1); y <= Math.min(nw - 1, j + 1); y++)
        for (let x = Math.max(0, i - 1); x <= Math.min(nu - 1, i + 1); x++) {
          sum += from[x + y * nu];
          n++;
        }
      return sum / n;
    });
  }
  return (u, w) => {
    const x = Math.min(nu - 1.001, Math.max(0, (u + s.hx) / du)),
      y = Math.min(nw - 1.001, Math.max(0, (w + s.hz) / dw)),
      i = Math.floor(x),
      j = Math.floor(y),
      a = x - i,
      b = y - j,
      k = i + j * nu;
    return (
      (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) +
      (d[k + nu] * (1 - a) + d[k + nu + 1] * a) * b
    );
  };
}

/** Distance from an outline, m: below 0 inside it. */
function outlineDistance(o: [number, number][], u: number, w: number): number {
  let best = 1e9,
    inside = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [ax, ay] = o[j],
      [bx, by] = o[i],
      ex = bx - ax,
      ey = by - ay,
      t = Math.min(
        1,
        Math.max(0, ((u - ax) * ex + (w - ay) * ey) / (ex * ex + ey * ey || 1)),
      );
    best = Math.min(best, Math.hypot(u - ax - ex * t, w - ay - ey * t));
    if (by > w !== ay > w && u < ((ax - bx) * (w - by)) / (ay - by) + bx)
      inside = !inside;
  }
  return inside ? -best : best;
}

interface Block {
  /** Its place among the blocks. */
  x: number;
  y: number;
  z: number;
  /** The field, and how much of a rim the nearest part is there. */
  d: Float32Array;
  edge: Float32Array;
  /** The corner of the skin in each cell, or -1. */
  id: Int32Array;
}

/** The skin over the plates and rods of a ship. `joined` is true inside the hull or the floor. */
export function crustMesh(
  slabs: Slab[],
  tubes: Tube[],
  joined: (p: Vec3) => boolean,
): Crust {
  const blocks = new Map<number, Block>();
  const keyOf = (x: number, y: number, z: number) =>
    ((x + 512) * 1024 + y + 512) * 1024 + z + 512;
  const blockAt = (x: number, y: number, z: number): Block => {
    const k = keyOf(x, y, z);
    let b = blocks.get(k);
    if (!b)
      blocks.set(
        k,
        (b = {
          x,
          y,
          z,
          d: new Float32Array(B ** 3).fill(1),
          edge: new Float32Array(B ** 3),
          id: new Int32Array(B ** 3).fill(-1),
        }),
      );
    return b;
  };

  /** Runs over the points of the grid in a box, and adds what `part` gives there: its distance and its edge. */
  const put = (
    lo: Vec3,
    hi: Vec3,
    part: (x: number, y: number, z: number) => number,
    edgeOf: () => number,
  ) => {
    const from = lo.map((v) => Math.floor((v - REACH) / CELL)),
      to = hi.map((v) => Math.ceil((v + REACH) / CELL));
    for (let bz = from[2] >> 4; bz <= to[2] >> 4; bz++)
      for (let by = from[1] >> 4; by <= to[1] >> 4; by++)
        for (let bx = from[0] >> 4; bx <= to[0] >> 4; bx++) {
          let b: Block | undefined;
          for (
            let k = Math.max(from[2], bz * B);
            k <= Math.min(to[2], bz * B + B - 1);
            k++
          )
            for (
              let j = Math.max(from[1], by * B);
              j <= Math.min(to[1], by * B + B - 1);
              j++
            )
              for (
                let i = Math.max(from[0], bx * B);
                i <= Math.min(to[0], bx * B + B - 1);
                i++
              ) {
                const d = part(i * CELL, j * CELL, k * CELL);
                if (d > REACH) continue;
                b ??= blockAt(bx, by, bz);
                const at = (i & 15) + (j & 15) * B + (k & 15) * B * B,
                  old = b.d[at],
                  h = Math.max(0, WELD - Math.abs(old - d)) / WELD;
                if (d < old) b.edge[at] = edgeOf();
                b.d[at] = Math.min(old, d) - h * h * WELD * 0.25;
              }
        }
  };

  for (const s of slabs) {
    const hole = holeField(s),
      ox = s.o[0],
      oy = s.o[1],
      oz = s.o[2],
      ex0 = s.ex[0],
      ex1 = s.ex[1],
      ex2 = s.ex[2],
      ey0 = s.ey[0],
      ey1 = s.ey[1],
      ey2 = s.ey[2],
      ez0 = s.ez[0],
      ez1 = s.ez[1],
      ez2 = s.ez[2],
      hx = s.hx,
      hy = s.hy,
      hz = s.hz,
      sx = Math.abs(ex0) * hx + Math.abs(ey0) * hy + Math.abs(ez0) * hz,
      sy = Math.abs(ex1) * hx + Math.abs(ey1) * hy + Math.abs(ez1) * hz,
      sz = Math.abs(ex2) * hx + Math.abs(ey2) * hy + Math.abs(ez2) * hz,
      fx = Math.floor((ox - sx - REACH) / CELL),
      fy = Math.floor((oy - sy - REACH) / CELL),
      fz = Math.floor((oz - sz - REACH) / CELL),
      tx = Math.ceil((ox + sx + REACH) / CELL),
      ty = Math.ceil((oy + sy + REACH) / CELL),
      tz = Math.ceil((oz + sz + REACH) / CELL),
      poly = s.poly,
      ragFn = typeof s.rag === "function" ? s.rag : undefined,
      ragNum = typeof s.rag === "number" ? s.rag : 0;
    for (let bz = fz >> 4; bz <= tz >> 4; bz++) {
      const k0 = Math.max(fz, bz * B),
        k1 = Math.min(tz, bz * B + B - 1);
      for (let by = fy >> 4; by <= ty >> 4; by++) {
        const j0 = Math.max(fy, by * B),
          j1 = Math.min(ty, by * B + B - 1);
        for (let bx = fx >> 4; bx <= tx >> 4; bx++) {
          const i0 = Math.max(fx, bx * B),
            i1 = Math.min(tx, bx * B + B - 1);
          let b: Block | undefined;
          for (let k = k0; k <= k1; k++) {
            const z = k * CELL,
              pz = z - oz;
            for (let j = j0; j <= j1; j++) {
              const y = j * CELL,
                py = y - oy,
                tBase = py * ey1 + pz * ey2,
                uBase = py * ex1 + pz * ex2,
                wBase = py * ez1 + pz * ez2,
                jk = (j & 15) * B + (k & 15) * B * B;
              for (let i = i0; i <= i1; i++) {
                const x = i * CELL,
                  px = x - ox,
                  t = Math.abs(px * ey0 + tBase) - hy;
                if (t > REACH) continue;
                const u = px * ex0 + uBase,
                  w = px * ez0 + wBase;
                let d: number;
                if (poly) d = outlineDistance(poly, u, w);
                else {
                  const qu = Math.abs(u) - hx,
                    qw = Math.abs(w) - hz;
                  d =
                    Math.hypot(Math.max(qu, 0), Math.max(qw, 0)) +
                    Math.min(Math.max(qu, qw), 0);
                }
                if (d > REACH) continue;
                if (hole) {
                  const hd = hole(u, w);
                  if (hd > d) d = hd;
                }
                const rag = ragFn ? ragFn(u, w) : ragNum;
                // Growth stands off a face by its full depth, but closes an opening by less than half of it.
                d +=
                  THICK * 0.6 + (rag ? rag * vn(x * 1.9, y * 1.9, z * 1.9) : 0);
                const val =
                  Math.hypot(Math.max(t, 0), Math.max(d, 0)) +
                  Math.min(Math.max(t, d), 0) -
                  THICK;
                if (val > REACH) continue;
                b ??= blockAt(bx, by, bz);
                const at = (i & 15) + jk,
                  old = b.d[at],
                  h = Math.max(0, WELD - Math.abs(old - val)) / WELD;
                if (val < old)
                  b.edge[at] = Math.min(
                    1,
                    Math.max(0, 1 + (d - THICK * 0.6) / 0.22),
                  );
                b.d[at] = Math.min(old, val) - h * h * WELD * 0.25;
              }
            }
          }
        }
      }
    }
  }

  for (const t of tubes) {
    const run = sub(t.b, t.a),
      long = len(run),
      along = norm(run),
      // a heavy beam sags and is thinner towards its end
      heavy = !t.fitting && t.radius > 0.2,
      sag = heavy ? 0.4 : 0,
      most = t.radius * 1.3 + sag,
      tax = t.a[0],
      tay = t.a[1],
      taz = t.a[2],
      ax = along[0],
      ay = along[1],
      az = along[2],
      invLong = 1 / (long || 1),
      noiseScale = t.fitting ? 0 : 0.35;
    const lo = t.a.map((v, k) => Math.min(v, t.b[k]) - most) as Vec3,
      hi = t.a.map((v, k) => Math.max(v, t.b[k]) + most) as Vec3;
    put(
      lo,
      hi,
      (x, y, z) => {
        const px = x - tax,
          py = y - tay,
          pz = z - taz,
          h = Math.min(long, Math.max(0, px * ax + py * ay + pz * az)),
          u = h * invLong;
        let cx = tax + ax * h,
          cy = tay + ay * h,
          cz = taz + az * h;
        const bend = sag ? sag * Math.sin(u * Math.PI) : 0;
        if (bend) {
          cx += bend * vn(h * 0.3, tax, 5);
          cy += bend * vn(h * 0.3, tay, 9);
          cz += bend * vn(h * 0.3, taz, 2);
        }
        const r =
          t.radius *
          (heavy ? 1.2 - 0.45 * u : 1) *
          (noiseScale ? 1 + noiseScale * vn(h * 1.3, tax * 3, taz * 3) : 1);
        return Math.hypot(x - cx, y - cy, z - cz) - r - THICK * 0.7;
      },
      () => 0.35,
    );
  }

  // Roughened: swellings of half a metre, and knobs of a hand's breadth on them.
  for (const b of blocks.values())
    for (let at = 0; at < b.d.length; at++) {
      if (b.d[at] > 0.3 || b.d[at] < -0.4) continue;
      const x = (b.x * B + (at & 15)) * CELL,
        y = (b.y * B + ((at >> 4) & 15)) * CELL,
        z = (b.z * B + (at >> 8)) * CELL;
      // Lumps stand out from the skin. They hardly cut into it, or it would wear through to a knife edge.
      b.d[at] -= Math.max(
        -0.02,
        0.13 * vn(x * 1.7 + 3, y * 1.7, z * 1.7) +
          0.09 * vn(x * 3.6, y * 3.6 + 7, z * 3.6),
      );
    }

  // The skin, one corner in each cell it passes through.
  const v: number[] = [],
    index: number[] = [],
    P = B + 1,
    pad = new Float32Array(P ** 3),
    corner = [0, 1, P, P + 1, P * P, P * P + 1, P * P + P, P * P + P + 1];
  const cellId = (x: number, y: number, z: number): number =>
    blocks.get(keyOf(x >> 4, y >> 4, z >> 4))?.id[
      (x & 15) + (y & 15) * B + (z & 15) * B * B
    ] ?? -1;
  // A cell reads the points past the end of its own block, so the blocks beside every one are needed too.
  for (const b of [...blocks.values()])
    for (let n = 1; n < 8; n++)
      blockAt(b.x - (n & 1), b.y - ((n >> 1) & 1), b.z - (n >> 2));
  const quads: [number, number, number, number, boolean][] = [];
  for (const b of blocks.values()) {
    let solid = false;
    for (let n = 0; n < 8; n++) {
      const [ox, oy, oz] = [n & 1, (n >> 1) & 1, n >> 2],
        from = blocks.get(keyOf(b.x + ox, b.y + oy, b.z + oz));
      for (let k = oz ? B : 0; k < (oz ? P : B); k++)
        for (let j = oy ? B : 0; j < (oy ? P : B); j++)
          for (let i = ox ? B : 0; i < (ox ? P : B); i++) {
            const d = from
              ? from.d[(i & 15) + (j & 15) * B + (k & 15) * B * B]
              : 1;
            pad[i + j * P + k * P * P] = d;
            if (d < 0) solid = true;
          }
    }
    if (!solid) continue;
    for (let k = 0; k < B; k++)
      for (let j = 0; j < B; j++)
        for (let i = 0; i < B; i++) {
          const at = i + j * P + k * P * P;
          let mask = 0;
          for (let c = 0; c < 8; c++)
            if (pad[at + corner[c]] < 0) mask |= 1 << c;
          if (mask === 0 || mask === 255) continue;
          let x = 0,
            y = 0,
            z = 0,
            n = 0,
            gx = 0,
            gy = 0,
            gz = 0;
          for (let axis = 0; axis < 3; axis++)
            for (let c = 0; c < 8; c++) {
              const bit = 1 << axis;
              if (c & bit) continue;
              const p = pad[at + corner[c]],
                q = pad[at + corner[c | bit]];
              const slope = q - p;
              if (axis === 0) gx += slope;
              else if (axis === 1) gy += slope;
              else gz += slope;
              if (p < 0 === q < 0) continue;
              const t = p / (p - q);
              x += (c & 1) + (axis === 0 ? t : 0);
              y += ((c >> 1) & 1) + (axis === 1 ? t : 0);
              z += (c >> 2) + (axis === 2 ? t : 0);
              n++;
            }
          const g = Math.hypot(gx, gy, gz) || 1,
            own = i + j * B + k * B * B,
            [X, Y, Z] = [b.x * B + i, b.y * B + j, b.z * B + k];
          b.id[own] = v.length / 7;
          v.push(
            (X + x / n) * CELL,
            (Y + y / n) * CELL,
            (Z + z / n) * CELL,
            gx / g,
            gy / g,
            gz / g,
            b.edge[own],
          );
          const inside = (mask & 1) === 1;
          if (inside !== ((mask >> 1) & 1) > 0)
            quads.push([X, Y, Z, 0, inside]);
          if (inside !== ((mask >> 2) & 1) > 0)
            quads.push([X, Y, Z, 1, inside]);
          if (inside !== ((mask >> 4) & 1) > 0)
            quads.push([X, Y, Z, 2, inside]);
        }
  }

  // Which piece of skin each corner is part of, so that the crumbs can be left out.
  const root = new Int32Array(v.length / 7).map((_, k) => k);
  const find = (a: number): number => {
    while (root[a] !== a) a = root[a] = root[root[a]];
    return a;
  };
  for (const [x, y, z, axis, inside] of quads) {
    const around =
      axis === 0
        ? [
            cellId(x, y, z),
            cellId(x, y - 1, z),
            cellId(x, y - 1, z - 1),
            cellId(x, y, z - 1),
          ]
        : axis === 1
          ? [
              cellId(x, y, z),
              cellId(x, y, z - 1),
              cellId(x - 1, y, z - 1),
              cellId(x - 1, y, z),
            ]
          : [
              cellId(x, y, z),
              cellId(x - 1, y, z),
              cellId(x - 1, y - 1, z),
              cellId(x, y - 1, z),
            ];
    if (around.some((a) => a < 0)) continue;
    const [a, c, d, e] = around;
    if (inside) index.push(a, c, d, a, d, e);
    else index.push(a, d, c, a, e, d);
    for (const o of [c, d, e]) root[find(o)] = find(a);
  }
  const size = new Int32Array(root.length);
  for (let k = 0; k < root.length; k++) size[find(k)]++;
  // A piece that nothing holds up would hang in the water, and one that only grazes the hull seems to.
  const rests = new Int32Array(root.length);
  for (let k = 0; k < root.length; k++) {
    const r = find(k);
    if (rests[r] < JOINED && joined([v[k * 7], v[k * 7 + 1], v[k * 7 + 2]]))
      rests[r]++;
  }
  const place = new Int32Array(root.length).fill(-1),
    kept: number[] = [],
    fell: Vec3[] = [];
  for (let k = 0; k < root.length; k++) {
    if (rests[find(k)] < JOINED) {
      fell.push([v[k * 7], v[k * 7 + 1], v[k * 7 + 2]]);
      continue;
    }
    if (size[find(k)] < CRUMB) continue;
    place[k] = kept.length / 7;
    for (let c = 0; c < 7; c++) kept.push(v[k * 7 + c]);
  }
  return {
    v: kept,
    fell,
    i: index.filter((k) => place[k] >= 0).map((k) => place[k]),
  };
}
