// Mesh builder for growth shapes.
import { add, cross, norm, sub } from "../maths/vec";
import type { Vec, Vec3 } from "../maths/types";

/** A growth shape being built: a flat vertex list (8 floats per vertex) and the builders that add to it. */
export interface Mesh {
  v: number[];
  tri(a: Vec, b: Vec, c: Vec, t: number, f: number, n?: Vec): void;
  tube(
    a: Vec,
    b: Vec,
    ra: number,
    rb: number,
    ta: number,
    tb: number,
    seg?: number,
  ): void;
  ball(c: Vec, r: number, t: number, sq?: number): void;
  blob(c: Vec, r: number, t: number, sq?: number): void;
}

export const mesh = (): Mesh => {
  const v: number[] = [];
  const P = (p: Vec, n: Vec, t: number, f: number): number =>
    v.push(p[0], p[1], p[2], n[0], n[1], n[2], t, f);
  return {
    v,
    tri(a, b, c, t, f, n) {
      n = n || norm(cross(sub(b, a), sub(c, a)));
      P(a, n, t, f);
      P(b, n, t, f);
      P(c, n, t, f);
    },
    tube(a, b, ra, rb, ta, tb, seg = 5) {
      const d = norm(sub(b, a)),
        s = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
        u = cross(s, d);
      const q = (o: Vec, r: number, i: number): [Vec3, Vec3] => {
        const g = (i / seg) * 6.2832,
          n = add(
            [s[0] * Math.cos(g), s[1] * Math.cos(g), s[2] * Math.cos(g)],
            u,
            Math.sin(g),
          );
        return [add(o, n, r), n];
      };
      for (let i = 0; i < seg; i++) {
        const [A, m] = q(a, ra, i),
          [B, n] = q(a, ra, i + 1),
          [C, o] = q(b, rb, i + 1),
          [E, p] = q(b, rb, i),
          fa = Math.max(a[1], 0),
          fb = Math.max(b[1], 0);
        P(A, m, ta, fa);
        P(B, n, ta, fa);
        P(C, o, tb, fb);
        P(A, m, ta, fa);
        P(C, o, tb, fb);
        P(E, p, tb, fb);
      }
    },
    ball(c, r, t, sq = 1) {
      const g = 1.618,
        X: Vec3[] = [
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
        ].map((x) => norm(x));
      for (const i of [
        0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11,
        10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
        4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
      ])
        P(
          add(c, [X[i][0] * r, X[i][1] * r * sq, X[i][2] * r]),
          X[i],
          t,
          Math.max(c[1], 0),
        );
    },
    blob(c, r, t, sq = 1) {
      const X: Vec3[] = [
          [1, 0, 0],
          [-1, 0, 0],
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
          [0, 0, -1],
        ],
        F: number[][] = [
          [0, 2, 4],
          [4, 2, 1],
          [1, 2, 5],
          [5, 2, 0],
          [4, 3, 0],
          [1, 3, 4],
          [5, 3, 1],
          [0, 3, 5],
        ];
      for (const f of F)
        for (const i of f)
          P(
            add(c, [X[i][0] * r, X[i][1] * r * sq, X[i][2] * r]),
            X[i],
            t,
            Math.max(c[1], 0),
          );
    },
  };
};
