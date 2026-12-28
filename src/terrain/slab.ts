// Thin flat parts of a wreck: plates, flanges and frames, too thin for the distance block's 0.45 m cells. Each is
// drawn as triangles of its own and given a slightly thicker stand-in, which a diver bumps into.
import { hypot3 } from "../maths/hypot";
import { vn } from "../maths/noise";
import { clamp } from "../maths/util";
import { add, dot, norm, sub, cross } from "../maths/vec";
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
  /** Drawn on its own even on an overgrown wreck, so that its edges stay straight. */
  crisp?: boolean;
  /** Size of the pieces it is drawn in, m. */
  cell?: number;
  /** Where each point drawn is moved to: sag and dents that the flat plate does not have. */
  bend?: (p: Vec3) => Vec3;
  /** Lit as a thing out in the open whatever overhangs it. */
  lit?: boolean;
  /** Drawn in this surface tone all over, as the edge number of a corner: see shaders/terrain. */
  tone?: number;
}

export const slabPoint = (s: Slab, u: number, t: number, w: number): Vec3 =>
  add(add(add(s.o, s.ex, u), s.ey, t), s.ez, w);

/** A diver's stand-in is never thinner than this either side of the middle: the field would miss it. */
const BODY = 0.3;

/** How far a point is above or below a slab. It is never nearer to the slab than that. */
export const slabHeight = (s: Slab, x: number, y: number, z: number): number =>
  Math.abs(
    (x - s.o[0]) * s.ey[0] + (y - s.o[1]) * s.ey[1] + (z - s.o[2]) * s.ey[2],
  ) - Math.max(s.hy, BODY);

export function slabDistance(s: Slab, x: number, y: number, z: number): number {
  const { o, ex, ey, ez } = s,
    dx = x - o[0],
    dy = y - o[1],
    dz = z - o[2],
    u = dx * ex[0] + dy * ex[1] + dz * ex[2],
    w = dx * ez[0] + dy * ez[1] + dz * ez[2];
  const qu = Math.abs(u) - s.hx,
    qt = Math.abs(dx * ey[0] + dy * ey[1] + dz * ey[2]) - Math.max(s.hy, BODY),
    qw = Math.abs(w) - s.hz;
  const q =
    hypot3(Math.max(qu, 0), Math.max(qt, 0), Math.max(qw, 0)) +
    Math.min(Math.max(qu, qt, qw), 0);
  // Far enough out that a way through an opening is not measured as running up to the plate that is not there.
  if (q < 2 && s.hole?.(clamp(u, -s.hx, s.hx), clamp(w, -s.hz, s.hz)))
    return 1e3;
  return q;
}

/** True where a ray from (px, py, pz) along the unit vector (vx, vy, vz) passes through the slab within `far` metres. */
export function slabBlocksXYZ(
  s: Slab,
  px: number,
  py: number,
  pz: number,
  vx: number,
  vy: number,
  vz: number,
  far: number,
): boolean {
  const dx = px - s.o[0],
    dy = py - s.o[1],
    dz = pz - s.o[2],
    across = vx * s.ey[0] + vy * s.ey[1] + vz * s.ey[2];
  if (Math.abs(across) < 1e-4) return false;
  const t = -(dx * s.ey[0] + dy * s.ey[1] + dz * s.ey[2]) / across;
  if (t < 0 || t > far) return false;
  const u =
      dx * s.ex[0] +
      dy * s.ex[1] +
      dz * s.ex[2] +
      t * (vx * s.ex[0] + vy * s.ex[1] + vz * s.ex[2]),
    w =
      dx * s.ez[0] +
      dy * s.ez[1] +
      dz * s.ez[2] +
      t * (vx * s.ez[0] + vy * s.ez[1] + vz * s.ez[2]);
  return Math.abs(u) < s.hx && Math.abs(w) < s.hz && !s.hole?.(u, w);
}

/** True where a ray from p along the unit vector v passes through the slab within `far` metres. */
export function slabBlocks(
  s: Slab,
  p: number[],
  v: number[],
  far: number,
): boolean {
  return slabBlocksXYZ(s, p[0], p[1], p[2], v[0], v[1], v[2], far);
}

/**
 * Position, unit normal and edge (0 to 1) for every corner of every triangle, seven numbers each. A free edge
 * carries the pale growth that edges do.
 */
export function slabMesh(s: Slab, out: number[]): void {
  if (s.poly) return polyMesh(s, s.poly, out);
  const cell = s.cell ?? 0.4,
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
  const start = out.length;
  const has = (i: number, j: number) =>
    i >= 0 && j >= 0 && i < nx && j < nz && kept[i + j * nx];
  /** A grid corner, moved about if it is on an edge of the plate. */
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
    if (free && rag) {
      const p = slabPoint(s, u, 0, w);
      u += rag * 2 * vn(p[0] * 2.3, p[1] * 2.3, p[2] * 2.3);
      w += rag * 2 * vn(p[2] * 2.3 + 5, p[0] * 2.3, p[1] * 2.3);
    }
    return { u, w, edge: free ? 0.85 : 0.15 };
  };
  const push = (p: Vec3, n: Vec3, edge: number) =>
    out.push(p[0], p[1], p[2], n[0], n[1], n[2], s.tone ?? edge);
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
        for (const k of [0, 1, 2, 0, 2, 3])
          push(slabPoint(s, c[k].u, side * s.hy, c[k].w), n, c[k].edge);
      }
      // Its thickness, where the next piece is missing.
      for (const [a, b, di, dj] of [
        [0, 1, 0, -1],
        [1, 2, 1, 0],
        [2, 3, 0, 1],
        [3, 0, -1, 0],
      ]) {
        if (has(i + di, j + dj)) continue;
        const n = norm(add(add([0, 0, 0], s.ex, di), s.ez, dj)),
          q = [
            slabPoint(s, c[a].u, s.hy, c[a].w),
            slabPoint(s, c[b].u, s.hy, c[b].w),
            slabPoint(s, c[b].u, -s.hy, c[b].w),
            slabPoint(s, c[a].u, -s.hy, c[a].w),
          ];
        for (const k of [0, 1, 2, 0, 2, 3]) push(q[k], n, 0.85);
      }
    }
  if (s.bend) bendMesh(s.bend, out, start);
}

/** Moves every corner from `start` on, and turns each triangle's normal to the way it then faces. */
function bendMesh(bend: (p: Vec3) => Vec3, out: number[], start: number): void {
  for (let t = start; t < out.length; t += 21) {
    const c = [0, 7, 14].map((k) =>
      bend([out[t + k], out[t + k + 1], out[t + k + 2]]),
    );
    let n = norm(cross(sub(c[1], c[0]), sub(c[2], c[0])));
    if (dot(n, [out[t + 3], out[t + 4], out[t + 5]]) < 0)
      n = [-n[0], -n[1], -n[2]];
    c.forEach((p, k) => {
      for (let a = 0; a < 3; a++) {
        out[t + k * 7 + a] = p[a];
        out[t + k * 7 + 3 + a] = n[a];
      }
    });
  }
}

function polyMesh(s: Slab, poly: [number, number][], out: number[]): void {
  const middle = poly.reduce(
    (m, [u, w]) => [m[0] + u / poly.length, m[1] + w / poly.length],
    [0, 0],
  );
  const push = (p: Vec3, n: Vec3, edge: number) =>
    out.push(p[0], p[1], p[2], n[0], n[1], n[2], s.tone ?? edge);
  const down: Vec3 = [-s.ey[0], -s.ey[1], -s.ey[2]];
  poly.forEach(([u, w], i) => {
    const [u1, w1] = poly[(i + 1) % poly.length];
    for (const [t, n] of [
      [s.hy, s.ey],
      [-s.hy, down],
    ] as [number, Vec3][]) {
      push(slabPoint(s, middle[0], t, middle[1]), n, 0.2);
      push(slabPoint(s, u, t, w), n, 0.85);
      push(slabPoint(s, u1, t, w1), n, 0.85);
    }
    // Its thickness, round the edge.
    const side = norm(add(add([0, 0, 0], s.ex, w1 - w), s.ez, u - u1)),
      q = [
        slabPoint(s, u, s.hy, w),
        slabPoint(s, u1, s.hy, w1),
        slabPoint(s, u1, -s.hy, w1),
        slabPoint(s, u, -s.hy, w),
      ];
    for (const k of [0, 1, 2, 0, 2, 3]) push(q[k], side, 0.85);
  });
}
