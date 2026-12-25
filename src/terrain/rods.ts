// Rods and knobs as triangles, seven numbers a corner: position, unit normal and how much of an edge it is.
import { add, cross, norm, sub } from "../maths/vec";
import type { Vec3 } from "../maths/types";

const EDGE = 0.35;

const g = 1.618;
/** The corners and faces of an icosahedron. */
const CORNERS: Vec3[] = [
  [-1, g, 0],
  [1, g, 0],
  [-1, -g, 0],
  [1, -g, 0],
  [0, -1, g],
  [0, 1, g],
  [0, -1, -g],
  [0, 1, -g],
  [g, 0, -1],
  [g, 0, 1],
  [-g, 0, -1],
  [-g, 0, 1],
].map((x) => norm(x as Vec3));
const FACES = [
  0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2,
  10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4,
  11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
];

export function rods() {
  const v: number[] = [];
  const point = (p: number[], n: number[], edge = EDGE) =>
    v.push(p[0], p[1], p[2], n[0], n[1], n[2], edge);
  return {
    v,
    /** A tapered rod from a to b with `seg` sides, open at both ends. */
    tube(
      a: number[],
      b: number[],
      ra: number,
      rb: number,
      seg: number,
      edge = EDGE,
    ): void {
      const d = norm(sub(b as Vec3, a as Vec3)),
        s = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
        u = cross(s, d);
      const q = (o: number[], r: number, i: number): [Vec3, Vec3] => {
        const t = (i / seg) * 6.2832,
          n = add(
            [s[0] * Math.cos(t), s[1] * Math.cos(t), s[2] * Math.cos(t)],
            u,
            Math.sin(t),
          );
        return [add(o as Vec3, n, r), n];
      };
      for (let i = 0; i < seg; i++) {
        const [A, m] = q(a, ra, i),
          [B, n] = q(a, ra, i + 1),
          [C, o] = q(b, rb, i + 1),
          [D, p] = q(b, rb, i);
        point(A, m, edge);
        point(B, n, edge);
        point(C, o, edge);
        point(A, m, edge);
        point(C, o, edge);
        point(D, p, edge);
      }
    },
    /** A rough ball at c, `flat` times as tall as it is wide. */
    ball(c: number[], r: number, flat = 1, edge = EDGE): void {
      for (const i of FACES) {
        const x = CORNERS[i];
        point(add(c as Vec3, [x[0] * r, x[1] * r * flat, x[2] * r]), x, edge);
      }
    },
  };
}
