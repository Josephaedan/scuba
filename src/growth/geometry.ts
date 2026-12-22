// Mesh builder for corals. Ten floats per vertex: position, normal, texture coordinate, part and shade.
import type { Vec, Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";

/** What a vertex belongs to. The shader switches on this; keep the numbers in step with shaders/softcoral. */
export const PART = {
  skin: 0,
  polyp: 1,
  cluster: 2,
  core: 3,
  net: 4,
  branch: 5,
} as const;
export type Part = (typeof PART)[keyof typeof PART];

export const STRIDE = 10;

export class CoralMesh {
  readonly v: number[] = [];

  vertex(
    p: Vec,
    n: Vec,
    u: number,
    v: number,
    part: Part,
    shade: number,
  ): void {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], u, v, part, shade);
  }

  /** A square card centred on c, facing n, turned by `turn` about n. */
  card(
    c: Vec,
    n: Vec,
    half: number,
    turn: number,
    part: Part,
    shade: number,
    normal: Vec = n,
    layer = 0,
  ): void {
    const s = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      t = cross(n, s),
      a = add(add([0, 0, 0], s, Math.cos(turn)), t, Math.sin(turn)),
      b = cross(n, a);
    const q = (i: number, j: number): [Vec3, number, number] => [
      add(add(c, a, i * half), b, j * half),
      i * 0.5 + 0.5 + layer,
      j * 0.5 + 0.5,
    ];
    for (const [i, j] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const [p, u, v] = q(i, j);
      this.vertex(p, normal, u, v, part, shade);
    }
  }

  /** A square like \`card\`, but dished: its middle sits back from its corners, and the light turns across it. */
  cup(
    c: Vec,
    n: Vec,
    half: number,
    turn: number,
    part: Part,
    shade: number,
    normal: Vec = n,
  ): void {
    const s = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      t = cross(n, s),
      a = add(add([0, 0, 0], s, Math.cos(turn)), t, Math.sin(turn)),
      b = cross(n, a);
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    const middle = add(c, n, -half * 0.55);
    for (let k = 0; k < 4; k++) {
      this.vertex(middle, normal, 0.5, 0.5, part, shade * 0.85);
      for (const [i, j] of [corners[k], corners[(k + 1) % 4]]) {
        const out = add(add([0, 0, 0], a, i), b, j);
        this.vertex(
          add(add(c, a, i * half), b, j * half),
          norm(add(normal, out, 0.45)),
          i * 0.5 + 0.5,
          j * 0.5 + 0.5,
          part,
          shade * 1.08,
        );
      }
    }
  }

  /** A tube along a path, with a radius at each point. `u` runs round it, `v` along it in world-sized units. */
  tube(
    path: Vec[],
    radius: number[],
    sides: number,
    part: Part,
    shade: (i: number) => number,
  ): void {
    const rings: { p: Vec3; n: Vec3; u: number; v: number; s: number }[][] = [];
    let along = 0,
      side: Vec3 | undefined;
    for (let i = 0; i < path.length; i++) {
      const d = norm(
        sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]),
      );
      // Carry the side vector along the path, so the tube does not twist.
      side = norm(
        cross(
          d,
          cross(side ?? (Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]), d),
        ),
      );
      const up = cross(side, d);
      if (i) along += Math.hypot(...sub(path[i], path[i - 1]));
      const ring = [];
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2,
          n = add(add([0, 0, 0], side, Math.cos(a)), up, Math.sin(a));
        ring.push({
          p: add(path[i], n, radius[i]),
          n,
          u: k / sides,
          v: along,
          s: shade(i),
        });
      }
      rings.push(ring);
    }
    for (let i = 0; i + 1 < rings.length; i++)
      for (let k = 0; k < sides; k++)
        for (const [r, j] of [
          [i, k],
          [i, k + 1],
          [i + 1, k + 1],
          [i, k],
          [i + 1, k + 1],
          [i + 1, k],
        ]) {
          const q = rings[r][j];
          this.vertex(q.p, q.n, q.u, q.v, part, q.s);
        }
  }

  /** A lumpy ball: an octahedron, or one subdivided once when `fine`. Its normals lean towards `lean`. */
  ball(
    c: Vec,
    r: number,
    fine: boolean,
    part: Part,
    shade: number,
    lump: () => number,
    lean: Vec = [0, 0, 0],
  ): void {
    const X: Vec3[] = [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
      ],
      F = [
        [0, 2, 4],
        [4, 2, 1],
        [1, 2, 5],
        [5, 2, 0],
        [4, 3, 0],
        [1, 3, 4],
        [5, 3, 1],
        [0, 3, 5],
      ];
    // Lumps are a function of direction, so faces that share a corner stay joined.
    const k = [lump() * 6, lump() * 6, lump() * 6];
    const put = (d: Vec3) => {
      const s =
        1 +
        0.22 * Math.sin(d[0] * 5 + k[0]) * Math.sin(d[1] * 5 + k[1]) +
        0.12 * Math.sin(d[2] * 7 + k[2]);
      this.vertex(
        add(c, d, r * s),
        norm(add(d, lean, 1.6)),
        d[0] * 0.5 + 0.5,
        d[1] * 0.5 + d[2] * 0.2 + 0.5,
        part,
        shade,
      );
    };
    for (const f of F) {
      const [a, b, d] = f.map((i) => X[i]);
      if (!fine) {
        put(a);
        put(b);
        put(d);
        continue;
      }
      const m = (p: Vec3, q: Vec3) => norm(add(p, q));
      const ab = m(a, b),
        bd = m(b, d),
        da = m(d, a);
      for (const t of [
        [a, ab, da],
        [ab, b, bd],
        [da, bd, d],
        [ab, bd, da],
      ])
        t.forEach(put);
    }
  }
}
