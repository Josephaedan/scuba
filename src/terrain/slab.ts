// Thin flat parts of a wreck: plates, flanges and frames, too thin for the distance block's 0.45 m cells. Each is
// drawn as triangles of its own and given a slightly thicker stand-in, which a diver bumps into.
import { vn } from "../maths/noise";
import { clamp } from "../maths/util";
import { add, dot, norm, sub } from "../maths/vec";
import type { Vec3 } from "../maths/types";

export interface Slab {
  id: string;
  o: Vec3;
  /** Unit axes: along the plate, through it and across it. */
  ex: Vec3;
  ey: Vec3;
  ez: Vec3;
  /** Half sizes along the three axes, m. */
  hx: number;
  hy: number;
  hz: number;
  /** How far a free edge wanders, m: 0 for a clean one. */
  rag?: number | ((u: number, w: number) => number);
  /** A plate of any outline, star-shaped about its middle, in metres along ex and ez, in place of the box's. */
  poly?: [number, number][];
  /** True where there is no plate, in metres from its middle along ex and ez. */
  hole?: (u: number, w: number) => boolean;
  /** Of those, the doorways and windows it was built with. */
  door?: (u: number, w: number) => boolean;
  /** Stops a diver and darkens what is behind it. */
  solid?: boolean;
  /** Size of the pieces it is drawn in, m. */
  cell?: number;
}

export const slabPoint = (s: Slab, u: number, t: number, w: number): Vec3 =>
  add(add(add(s.o, s.ex, u), s.ey, t), s.ez, w);

/** A diver's stand-in is never thinner than this either side of the middle: the field would miss it. */
const BODY = 0.3;

export function slabDistance(s: Slab, x: number, y: number, z: number): number {
  const d = sub([x, y, z], s.o),
    u = dot(d, s.ex),
    w = dot(d, s.ez);
  const qu = Math.abs(u) - s.hx,
    qt = Math.abs(dot(d, s.ey)) - Math.max(s.hy, BODY),
    qw = Math.abs(w) - s.hz;
  const q =
    Math.hypot(Math.max(qu, 0), Math.max(qt, 0), Math.max(qw, 0)) +
    Math.min(Math.max(qu, qt, qw), 0);
  // Far enough out that a way through an opening is not measured as running up to the plate that is not there.
  if (q < 2 && s.hole?.(clamp(u, -s.hx, s.hx), clamp(w, -s.hz, s.hz)))
    return 1e3;
  return q;
}

/** True where a ray from p along the unit vector v passes through the slab within `far` metres. */
export function slabBlocks(
  s: Slab,
  p: number[],
  v: number[],
  far: number,
): boolean {
  const d = sub(p, s.o),
    across = dot(v as Vec3, s.ey);
  if (Math.abs(across) < 1e-4) return false;
  const t = -dot(d, s.ey) / across;
  if (t < 0 || t > far) return false;
  const u = dot(d, s.ex) + t * dot(v as Vec3, s.ex),
    w = dot(d, s.ez) + t * dot(v as Vec3, s.ez);
  return Math.abs(u) < s.hx && Math.abs(w) < s.hz && !s.hole?.(u, w);
}

/** Shared multi-scale crust swell for slab faces and edges, used by both `slabMesh` and growth seating. */
export function slabCrustSwell(p: Vec3, edge: number, crust: number): number {
  if (crust <= 0) return 0;
  const b =
    0.58 * vn(p[0] * 2.8 + 1.3, p[1] * 2.8 + 4.7, p[2] * 2.8 + 9.2) +
    0.42 * vn(p[0] * 7.9 + 5.1, p[1] * 7.9 + 2.3, p[2] * 7.9 + 7.4);
  return crust * (0.28 + 0.62 * edge) + b * crust * (0.48 + 0.72 * edge);
}

/**
 * Position, unit normal and edge (0 to 1) for every corner of every triangle, seven numbers each. A free edge
 * carries the pale growth that edges do. When `crust` > 0 (metres), corners and edges swell and wobble with
 * deterministic world-space noise and free edges become rounded swollen pillows instead of sharp 90° boxes.
 */
export function slabMesh(s: Slab, out: number[], crust = 0): void {
  if (s.poly) return polyMesh(s, s.poly, out, crust);
  const rawCell = s.cell ?? 0.4,
    // Keep huge plates coarse so load time stays fast; refine narrow beams/rims/posts slightly.
    cell =
      crust > 0 && Math.min(s.hx, s.hz) <= 0.6
        ? Math.min(rawCell, 0.28)
        : rawCell,
    nx = Math.max(1, Math.ceil((2 * s.hx) / cell - 0.01)),
    nz = Math.max(1, Math.ceil((2 * s.hz) / cell - 0.01)),
    du = (2 * s.hx) / nx,
    dw = (2 * s.hz) / nz;
  const kept: boolean[] = [];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++)
      kept[i + j * nx] = !s.hole?.(
        -s.hx + (i + 0.5) * du,
        -s.hz + (j + 0.5) * dw,
      );
  const has = (i: number, j: number) =>
    i >= 0 && j >= 0 && i < nx && j < nz && kept[i + j * nx];
  const lumpOut = (p: Vec3, n: Vec3, edge: number): Vec3 =>
    crust <= 0 ? p : add(p, n, slabCrustSwell(p, edge, crust));
  /** A grid corner, smoothed along free edges so broken borders and holes show no saw-tooth grid steps. */
  const corner = (i: number, j: number) => {
    let u = -s.hx + i * du,
      w = -s.hz + j * dw;
    const free = !(
      has(i - 1, j - 1) &&
      has(i, j - 1) &&
      has(i - 1, j) &&
      has(i, j)
    );
    const rag = typeof s.rag === "function" ? s.rag(u, w) : s.rag;
    if (free && (rag || crust > 0)) {
      // Gently pull lone jagged boundary corners inward so broken edges read as smooth ragged curves.
      const fill =
        (has(i - 1, j - 1) ? 1 : 0) +
        (has(i, j - 1) ? 1 : 0) +
        (has(i - 1, j) ? 1 : 0) +
        (has(i, j) ? 1 : 0);
      if (crust > 0 && fill === 1) {
        const sx = (has(i, j - 1) || has(i, j) ? 1 : -1) * du * 0.28;
        const sz = (has(i - 1, j) || has(i, j) ? 1 : -1) * dw * 0.28;
        u += sx;
        w += sz;
      }
      const p = slabPoint(s, u, 0, w),
        amp = (rag ?? 0) * 1.4 + crust * 1.1;
      u +=
        amp *
        (0.68 * vn(p[0] * 1.9, p[1] * 1.9, p[2] * 1.9) +
          0.32 * vn(p[0] * 5.3 + 3, p[1] * 5.3, p[2] * 5.3));
      w +=
        amp *
        (0.68 * vn(p[2] * 1.9 + 5, p[0] * 1.9, p[1] * 1.9) +
          0.32 * vn(p[2] * 5.3 + 8, p[0] * 5.3, p[1] * 5.3));
    }
    return { u, w, edge: free ? 0.85 : 0.15 };
  };
  const push = (p: Vec3, n: Vec3, edge: number) =>
    out.push(p[0], p[1], p[2], n[0], n[1], n[2], edge);
  const neg = (v: Vec3): Vec3 => [-v[0], -v[1], -v[2]];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      if (!has(i, j)) continue;
      const c = [
        corner(i, j),
        corner(i + 1, j),
        corner(i + 1, j + 1),
        corner(i, j + 1),
      ];
      for (const side of [1, -1]) {
        const n = side > 0 ? s.ey : neg(s.ey);
        for (const k of [0, 1, 2, 0, 2, 3]) {
          const p0 = slabPoint(s, c[k].u, side * s.hy, c[k].w);
          push(lumpOut(p0, n, c[k].edge), n, c[k].edge);
        }
      }
      // Its thickness, where the next piece is missing: swollen, rounded pillow edge when overgrown.
      for (const [a, b, di, dj] of [
        [0, 1, 0, -1],
        [1, 2, 1, 0],
        [2, 3, 0, 1],
        [3, 0, -1, 0],
      ]) {
        if (has(i + di, j + dj)) continue;
        const n = norm(add(add([0, 0, 0], s.ex, di), s.ez, dj)),
          down = neg(s.ey),
          t0 = lumpOut(slabPoint(s, c[a].u, s.hy, c[a].w), s.ey, 0.85),
          t1 = lumpOut(slabPoint(s, c[b].u, s.hy, c[b].w), s.ey, 0.85),
          b1 = lumpOut(slabPoint(s, c[b].u, -s.hy, c[b].w), down, 0.85),
          b0 = lumpOut(slabPoint(s, c[a].u, -s.hy, c[a].w), down, 0.85);
        if (crust > 0) {
          // Beveled/rounded swollen mid-edge seam eliminates sharp 90° box edges.
          const m0 = lumpOut(slabPoint(s, c[a].u, 0, c[a].w), n, 0.95),
            m1 = lumpOut(slabPoint(s, c[b].u, 0, c[b].w), n, 0.95),
            nTop = norm(add(n, s.ey, 0.6)),
            nBot = norm(add(n, down, 0.6));
          for (const [p, nr] of [
            [t0, nTop],
            [t1, nTop],
            [m1, n],
            [t0, nTop],
            [m1, n],
            [m0, n],
            [m0, n],
            [m1, n],
            [b1, nBot],
            [m0, n],
            [b1, nBot],
            [b0, nBot],
          ] as [Vec3, Vec3][])
            push(p, nr, 0.9);
        } else {
          const q = [t0, t1, b1, b0];
          for (const k of [0, 1, 2, 0, 2, 3]) push(q[k], n, 0.85);
        }
      }
    }
}

function polyMesh(
  s: Slab,
  poly: [number, number][],
  out: number[],
  crust = 0,
): void {
  const middle = poly.reduce(
    (m, [u, w]) => [m[0] + u / poly.length, m[1] + w / poly.length],
    [0, 0],
  );
  const bump = (p: Vec3, n: Vec3, edge: number): Vec3 => {
    if (crust <= 0) return p;
    const w =
      crust *
      (0.25 +
        0.6 * edge +
        (0.55 + 0.8 * edge) *
          (0.6 * vn(p[0] * 3.1 + 1.3, p[1] * 3.1 + 4.7, p[2] * 3.1 + 9.2) +
            0.4 * vn(p[0] * 8.7 + 5.1, p[1] * 8.7 + 2.3, p[2] * 8.7 + 7.4)));
    return add(p, n, w);
  };
  const push = (p: Vec3, n: Vec3, edge: number) =>
    out.push(p[0], p[1], p[2], n[0], n[1], n[2], edge);
  const down: Vec3 = [-s.ey[0], -s.ey[1], -s.ey[2]];
  poly.forEach(([u, w], i) => {
    const [u1, w1] = poly[(i + 1) % poly.length];
    for (const [t, n] of [
      [s.hy, s.ey],
      [-s.hy, down],
    ] as [number, Vec3][]) {
      push(bump(slabPoint(s, middle[0], t, middle[1]), n, 0.2), n, 0.2);
      push(bump(slabPoint(s, u, t, w), n, 0.85), n, 0.85);
      push(bump(slabPoint(s, u1, t, w1), n, 0.85), n, 0.85);
    }
    // Its thickness, round the edge.
    const side = norm(add(add([0, 0, 0], s.ex, w1 - w), s.ez, u - u1)),
      q = [
        bump(slabPoint(s, u, s.hy, w), s.ey, 0.85),
        bump(slabPoint(s, u1, s.hy, w1), s.ey, 0.85),
        bump(slabPoint(s, u1, -s.hy, w1), down, 0.85),
        bump(slabPoint(s, u, -s.hy, w), down, 0.85),
      ];
    for (const k of [0, 1, 2, 0, 2, 3]) push(q[k], side, 0.85);
  });
}
