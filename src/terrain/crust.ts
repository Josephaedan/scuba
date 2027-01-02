// The thin parts of a wreck that has been under water for generations: plates, frames, beams and rails grown
// together under one skin. Every part is added to a single distance field, swollen and roughened, and the skin of
// that field is drawn. So parts that touch are welded, broken edges are round, and nothing is flat or sharp.
import { hypot2, hypot3 } from "../maths/hypot";
import { vn } from "../maths/noise";
import { Numbers } from "../maths/numbers";
import { len, norm, sub } from "../maths/vec";
import type { Vec3 } from "../maths/types";
import type { Slab } from "./slab";
import type { Tube, WreckShape } from "./wreck";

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
  v: Float64Array;
  i: Uint32Array;
  /** Where pieces were left out because nothing held them up. */
  fell: Vec3[];
}

/** True where a rod is thick enough to be grown into the skin. Wires, open mouths and fine vehicle/gun fittings are drawn as they are. */
export const crusted = (t: Tube): boolean =>
  !t.flare && !t.crisp && (t.grown || t.radius >= 0.03);

/** Distance to the nearest `on` cell of a w by h grid, in cells (Felzenszwalb and Huttenlocher). */
function distances(on: Uint8Array, w: number, h: number): Float32Array {
  const f = new Float32Array(w * h),
    long = Math.max(w, h),
    g = new Float32Array(long),
    v = new Int32Array(long),
    z = new Float32Array(long + 1);
  for (let k = 0; k < f.length; k++) f[k] = on[k] ? 0 : 1e6;
  const pass = (n: number, at: number, step: number) => {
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
  for (let k = 0; k < f.length; k++) f[k] = Math.sqrt(f[k]);
  return f;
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
  let d = toPlate;
  for (let k = 0; k < d.length; k++) d[k] = (d[k] - toHole[k]) * H;
  // Evened out, so that the steps of the grid and the teeth of a tear go: each point is the mean of those round it.
  for (let pass = 0; pass < 2; pass++) {
    const from = d;
    // the two lists take turns
    d = pass ? toPlate : toHole;
    for (let j = 0; j < nw; j++)
      for (let i = 0; i < nu; i++) {
        const y0 = j ? j - 1 : 0,
          y1 = j < nw - 1 ? j + 1 : j,
          x0 = i ? i - 1 : 0,
          x1 = i < nu - 1 ? i + 1 : i;
        let sum = 0;
        for (let y = y0; y <= y1; y++)
          for (let k = x0 + y * nu; k <= x1 + y * nu; k++) sum += from[k];
        d[i + j * nu] = sum / ((y1 - y0 + 1) * (x1 - x0 + 1));
      }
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
    best = Math.min(best, hypot2(u - ax - ex * t, w - ay - ey * t));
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
  /** The part, by its place in the ship's lists, that first reached here. */
  by: number;
}

/** Some of the blocks round the thin parts of a ship. */
export type Growing = Block[];

/** The skin of the thin parts before what nothing holds up is taken from it, and which piece each corner is of. */
export interface Skin {
  v: Float64Array;
  i: Uint32Array;
  piece: Int32Array;
}

const keyOf = (x: number, y: number, z: number) =>
  ((x + 512) * 1024 + y + 512) * 1024 + z + 512;

/**
 * The field round the plates and rods of a ship, roughened. It asks nothing of the rest of the terrain. With
 * `share`, only the layers of blocks whose number leaves `first` over when divided by `every`, so that several
 * workers can share a ship: no block's field depends on another's.
 */
export function growField(
  ship: Pick<WreckShape, "slabs" | "tubes">,
  share = { first: 0, every: 1 },
): Growing {
  const slabs = ship.slabs.filter((s) => !s.crisp),
    tubes = ship.tubes.filter(crusted);
  const mine = (bz: number) => (bz + 1024) % share.every === share.first;
  let part = 0;
  const blocks = new Map<number, Block>();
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
          by: part,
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
    for (let bz = from[2] >> 4; bz <= to[2] >> 4; bz++) {
      if (!mine(bz)) continue;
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
    }
  };

  for (const s of slabs) {
    part++;
    /** Worked out when the first point of this share needs it: many plates have none here. */
    let hole: ReturnType<typeof holeField> | null = null;
    const ox = s.o[0],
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
      if (!mine(bz)) continue;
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
                    hypot2(Math.max(qu, 0), Math.max(qw, 0)) +
                    Math.min(Math.max(qu, qw), 0);
                }
                if (d > REACH) continue;
                if (hole === null) hole = holeField(s);
                if (hole) {
                  const hd = hole(u, w);
                  if (hd > d) d = hd;
                }
                const rag = ragFn ? ragFn(u, w) : ragNum;
                // Growth stands off a face by its full depth, but closes an opening by less than half of it.
                d +=
                  THICK * 0.6 + (rag ? rag * vn(x * 1.9, y * 1.9, z * 1.9) : 0);
                const val =
                  hypot2(Math.max(t, 0), Math.max(d, 0)) +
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
    part++;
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
        return hypot3(x - cx, y - cy, z - cz) - r - THICK * 0.7;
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

  return [...blocks.values()];
}

/** Draws the skin of the field of a whole ship, given in one or more shares. */
export function growSkin(shares: Growing[]): Skin {
  // In the order one worker would have come to them: by part, and for each part along z, y and x.
  const blocks = new Map(
    shares
      .flat()
      .sort((a, b) => a.by - b.by || a.z - b.z || a.y - b.y || a.x - b.x)
      .map((b) => [keyOf(b.x, b.y, b.z), b]),
  );
  /** The corner of the skin in each cell, or -1. */
  const ids = new Map<number, Int32Array>();
  // The skin, one corner in each cell it passes through.
  const v = new Numbers(),
    P = B + 1,
    PP = P * P,
    pad = new Float32Array(P ** 3),
    inside = new Uint8Array(P ** 3);
  const cellId = (x: number, y: number, z: number): number =>
    ids.get(keyOf(x >> 4, y >> 4, z >> 4))?.[
      (x & 15) + (y & 15) * B + (z & 15) * B * B
    ] ?? -1;
  // A cell reads the points past the end of its own block, so the blocks beside every one are needed too.
  const empty = new Float32Array(B ** 3).fill(1),
    noEdge = new Float32Array(B ** 3);
  for (const b of [...blocks.values()])
    for (let n = 1; n < 8; n++) {
      const [x, y, z] = [b.x - (n & 1), b.y - ((n >> 1) & 1), b.z - (n >> 2)],
        k = keyOf(x, y, z);
      if (!blocks.has(k))
        blocks.set(k, { x, y, z, d: empty, edge: noEdge, by: 0 });
    }
  /** The blocks with something solid in them. Most have nothing. */
  const solid = new Set<Growing[number]>();
  for (const b of blocks.values())
    for (let k = 0; k < b.d.length; k++)
      if (b.d[k] < 0) {
        solid.add(b);
        break;
      }
  /** Where an edge between two points goes through the skin: the cell, and twice the axis, plus 1 if solid first. */
  const crossed = new Numbers();
  for (const b of blocks.values()) {
    const near: (Growing[number] | undefined)[] = [];
    let any = false;
    for (let n = 0; n < 8; n++) {
      const from = blocks.get(
        keyOf(b.x + (n & 1), b.y + ((n >> 1) & 1), b.z + (n >> 2)),
      );
      near.push(from);
      any ||= !!from && solid.has(from);
    }
    if (!any) continue;
    any = false;
    for (let n = 0; n < 8; n++) {
      const [ox, oy, oz] = [n & 1, (n >> 1) & 1, n >> 2],
        d = near[n]?.d ?? empty,
        i0 = ox * B,
        i1 = ox ? P : B;
      for (let k = oz * B; k < (oz ? P : B); k++)
        for (let j = oy * B; j < (oy ? P : B); j++) {
          const from = (j & 15) * B + (k & 15) * B * B - i0,
            to = j * P + k * PP;
          for (let i = i0; i < i1; i++) {
            const x = d[from + i];
            pad[to + i] = x;
            if (x < 0) {
              inside[to + i] = 1;
              any = true;
            } else inside[to + i] = 0;
          }
        }
    }
    if (!any) continue;
    const id = new Int32Array(B ** 3).fill(-1);
    ids.set(keyOf(b.x, b.y, b.z), id);
    for (let k = 0; k < B; k++)
      for (let j = 0; j < B; j++) {
        const row = j * P + k * PP;
        // Which of a cell's corners are solid, a bit each. Its far side is the near side of the next.
        let side =
          inside[row] |
          (inside[row + P] << 2) |
          (inside[row + PP] << 4) |
          (inside[row + PP + P] << 6);
        for (let i = 0; i < B; i++) {
          const at = row + i,
            next =
              inside[at + 1] |
              (inside[at + P + 1] << 2) |
              (inside[at + PP + 1] << 4) |
              (inside[at + PP + P + 1] << 6),
            mask = side | (next << 1);
          side = next;
          if (mask === 0 || mask === 255) continue;
          const p0 = pad[at],
            p1 = pad[at + 1],
            p2 = pad[at + P],
            p3 = pad[at + P + 1],
            p4 = pad[at + PP],
            p5 = pad[at + PP + 1],
            p6 = pad[at + PP + P],
            p7 = pad[at + PP + P + 1],
            gx = p1 - p0 + (p3 - p2) + (p5 - p4) + (p7 - p6),
            gy = p2 - p0 + (p3 - p1) + (p6 - p4) + (p7 - p5),
            gz = p4 - p0 + (p5 - p1) + (p6 - p2) + (p7 - p3);
          let x = 0,
            y = 0,
            z = 0,
            n = 0;
          // 12 edges of the cube (4 per axis), unrolled to avoid 24 loop iterations + corner array reads.
          if (p0 < 0 !== p1 < 0) {
            x += p0 / (p0 - p1);
            n++;
          }
          if (p2 < 0 !== p3 < 0) {
            x += p2 / (p2 - p3);
            y += 1;
            n++;
          }
          if (p4 < 0 !== p5 < 0) {
            x += p4 / (p4 - p5);
            z += 1;
            n++;
          }
          if (p6 < 0 !== p7 < 0) {
            x += p6 / (p6 - p7);
            y += 1;
            z += 1;
            n++;
          }
          if (p0 < 0 !== p2 < 0) {
            y += p0 / (p0 - p2);
            n++;
          }
          if (p1 < 0 !== p3 < 0) {
            x += 1;
            y += p1 / (p1 - p3);
            n++;
          }
          if (p4 < 0 !== p6 < 0) {
            y += p4 / (p4 - p6);
            z += 1;
            n++;
          }
          if (p5 < 0 !== p7 < 0) {
            x += 1;
            y += p5 / (p5 - p7);
            z += 1;
            n++;
          }
          if (p0 < 0 !== p4 < 0) {
            z += p0 / (p0 - p4);
            n++;
          }
          if (p1 < 0 !== p5 < 0) {
            x += 1;
            z += p1 / (p1 - p5);
            n++;
          }
          if (p2 < 0 !== p6 < 0) {
            y += 1;
            z += p2 / (p2 - p6);
            n++;
          }
          if (p3 < 0 !== p7 < 0) {
            x += 1;
            y += 1;
            z += p3 / (p3 - p7);
            n++;
          }
          const g = hypot3(gx, gy, gz) || 1,
            own = i + j * B + k * B * B,
            X = b.x * B + i,
            Y = b.y * B + j,
            Z = b.z * B + k,
            o = v.room(7),
            to = v.a;
          id[own] = o / 7;
          to[o] = (X + x / n) * CELL;
          to[o + 1] = (Y + y / n) * CELL;
          to[o + 2] = (Z + z / n) * CELL;
          to[o + 3] = gx / g;
          to[o + 4] = gy / g;
          to[o + 5] = gz / g;
          to[o + 6] = b.edge[own];
          const first = mask & 1;
          for (let axis = 0; axis < 3; axis++)
            if (first !== ((mask >> (1 << axis)) & 1)) {
              const c = crossed.room(4);
              crossed.a[c] = X;
              crossed.a[c + 1] = Y;
              crossed.a[c + 2] = Z;
              crossed.a[c + 3] = axis * 2 + first;
            }
        }
      }
  }

  // Which piece of skin each corner is part of, so that the crumbs can be left out.
  const root = new Int32Array(v.length / 7).map((_, k) => k);
  const find = (a: number): number => {
    while (root[a] !== a) a = root[a] = root[root[a]];
    return a;
  };
  const index = new Uint32Array((crossed.length / 4) * 6);
  let last = 0;
  for (let q = 0; q < crossed.length; q += 4) {
    const x = crossed.a[q],
      y = crossed.a[q + 1],
      z = crossed.a[q + 2],
      way = crossed.a[q + 3],
      axis = way >> 1,
      // the two ways across the edge
      ax = axis === 2 ? 1 : 0,
      ay = axis === 0 ? 1 : 0,
      az = axis === 1 ? 1 : 0,
      bx = axis === 1 ? 1 : 0,
      by = axis === 2 ? 1 : 0,
      bz = axis === 0 ? 1 : 0;
    const a = cellId(x, y, z),
      c = cellId(x - ax, y - ay, z - az),
      d = cellId(x - ax - bx, y - ay - by, z - az - bz),
      e = cellId(x - bx, y - by, z - bz);
    if (a < 0 || c < 0 || d < 0 || e < 0) continue;
    index[last] = index[last + 3] = a;
    if (way & 1) {
      index[last + 1] = c;
      index[last + 2] = index[last + 4] = d;
      index[last + 5] = e;
    } else {
      index[last + 1] = index[last + 5] = d;
      index[last + 2] = c;
      index[last + 4] = e;
    }
    last += 6;
    root[find(c)] = find(a);
    root[find(d)] = find(a);
    root[find(e)] = find(a);
  }
  return {
    v: v.a.slice(0, v.length),
    i: index.slice(0, last),
    piece: root.map((_, k) => find(k)),
  };
}

/** Leaves out the crumbs, and the pieces that nothing holds. `joined` is true inside the hull or the floor. */
export function settleSkin(
  { v, i: index, piece }: Skin,
  joined: (p: Vec3) => boolean,
): Crust {
  const size = new Int32Array(piece.length);
  for (const r of piece) size[r]++;
  // A piece that nothing holds up would hang in the water, and one that only grazes the hull seems to.
  const rests = new Int32Array(piece.length);
  for (let k = 0; k < piece.length; k++) {
    const r = piece[k];
    if (rests[r] < JOINED && joined([v[k * 7], v[k * 7 + 1], v[k * 7 + 2]]))
      rests[r]++;
  }
  const place = new Int32Array(piece.length).fill(-1),
    kept = new Float64Array(v.length),
    fell: Vec3[] = [];
  let count = 0;
  for (let k = 0; k < piece.length; k++) {
    if (rests[piece[k]] < JOINED) {
      fell.push([v[k * 7], v[k * 7 + 1], v[k * 7 + 2]]);
      continue;
    }
    if (size[piece[k]] < CRUMB) continue;
    for (let c = 0; c < 7; c++) kept[count * 7 + c] = v[k * 7 + c];
    place[k] = count++;
  }
  const settled = new Uint32Array(index.length);
  let corners = 0;
  for (let k = 0; k < index.length; k++)
    if (place[index[k]] >= 0) settled[corners++] = place[index[k]];
  return {
    v: kept.slice(0, count * 7),
    fell,
    i: settled.slice(0, corners),
  };
}
