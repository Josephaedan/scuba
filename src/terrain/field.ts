// Rock and sand distance field, sampled on a grid, with light baking.
import type { Vec } from "../maths/types";
import { vn } from "../maths/noise";
import { clamp, ss } from "../maths/util";
import { add, norm } from "../maths/vec";
import { SITE } from "../site/recipe";

/* ============================ terrain from the recipe ============================ */
export const floorY = (x: number, z: number) => {
  const b = SITE.bay,
    d = Math.hypot(x - b.x, z - b.z);
  return (
    SITE.sand +
    b.rise * (1 - ss(0, b.r, d)) +
    0.5 * vn(x * 0.07, 3, z * 0.07) +
    0.15 * vn(x * 0.3, 9, z * 0.3)
  );
};
export function rockD(x: number, y: number, z: number) {
  let d = 1e3;
  for (const [px, pz, top, rt, rb] of SITE.peaks) {
    const f = clamp((top - y) / (top - SITE.sand), 0, 1),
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
  return d;
}
export const CELL = 0.45,
  O = [-58, -37, -58],
  N = [258, 78, 258],
  NX = N[0],
  NXY = N[0] * N[1];
export const D = new Float32Array(NXY * N[2]);
export function smp(p: Vec) {
  let x = (p[0] - O[0]) / CELL,
    y = (p[1] - O[1]) / CELL,
    z = (p[2] - O[2]) / CELL;
  if (x < 0 || z < 0 || x >= NX - 1 || z >= N[2] - 1) return p[1] - SITE.sand;
  y = clamp(y, 0, N[1] - 1.01);
  const X = x | 0,
    Y = y | 0,
    Z = z | 0;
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
export const grad = (p: Vec, e = 0.45) =>
  norm([
    smp([p[0] + e, p[1], p[2]]) - smp([p[0] - e, p[1], p[2]]),
    smp([p[0], p[1] + e, p[2]]) - smp([p[0], p[1] - e, p[2]]),
    smp([p[0], p[1], p[2] + e]) - smp([p[0], p[1], p[2] - e]),
  ]);
export const SUN = norm([0.35, 0.88, 0.32]);
export function bakeLight(p: Vec, n: Vec) {
  let ao = 0;
  for (let i = 1; i <= 4; i++) {
    const h = i * 0.7;
    ao += Math.max(0, h - smp(add(p, n, h))) / h;
  }
  ao = clamp(1 - ao * 0.3, 0.15, 1);
  let sh = 1,
    t = 0.8;
  while (t < 26) {
    const h = smp(add(p, SUN, t));
    sh = Math.min(sh, (3.5 * h) / t + 0.35);
    if (sh < 0.02) break;
    t += Math.max(0.5, h);
  }
  return [ao, clamp(sh, 0, 1)];
}
