// Indexed mesh builder for reef growth. A shape is one unit across (the piece's size scales it), with y up from
// the rock. Fourteen floats per vertex: position, normal, texture coordinate, part, shade, retraction offset and
// sway phase. A polyp closes by moving each vertex back by its offset, so a closed tentacle has no size at all.
import type { Vec, Vec3 } from "../maths/types";
import { add, cross, norm, sub, dot } from "../maths/vec";

/** What a vertex belongs to. The shader switches on this; keep the numbers in step with shaders/reef. */
export const SKIN = {
  tissue: 0,
  stony: 1,
  tentacle: 2,
  sponge: 3,
  turf: 4,
  cupWall: 5,
  cupMouth: 6,
  branchlet: 7,
  frond: 8,
  /** The mat of turf on the rock, with a ragged edge. */
  mat: 9,
  /** A twig of a Mediterranean gorgonian: its own colour only close to. */
  gorgonian: 10,
} as const;
export type Skin = (typeof SKIN)[keyof typeof SKIN];

export const REEF_STRIDE = 14;

export interface Look {
  part: Skin;
  shade?: number;
  /** Sway phase of this limb. */
  ph?: number;
  /** The point it closes back to. Left out for parts that never close. */
  base?: Vec;
}

/**
 * A tentacle for close looking: a smooth curve through the same points, three rings to each step, ending in a
 * round dome. `tip` is the ring the dome starts at.
 */
export function rounded(
  points: Vec3[],
  radius: number[],
): { path: Vec3[]; radius: number[]; tip: number } {
  const path: Vec3[] = [],
    r: number[] = [],
    last = points.length - 1,
    at = (i: number) => points[Math.max(0, Math.min(last, i))];
  for (let i = 0; i < last; i++)
    for (let j = 0; j < 3; j++) {
      const t = j / 3;
      path.push(
        [0, 1, 2].map((k) => {
          const a = at(i - 1)[k],
            b = at(i)[k],
            c = at(i + 1)[k],
            d = at(i + 2)[k];
          return (
            b +
            0.5 *
              t *
              (c -
                a +
                t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
          );
        }) as Vec3,
      );
      r.push(radius[i] + (radius[i + 1] - radius[i]) * t);
    }
  // the last radius is that of the dome, a little swollen
  const end = radius[last] * 1.12,
    // on along the curve, or the dome would sit at a kink and its rings cross
    way = norm(add(points[last], path[path.length - 1], -1)),
    tip = path.length;
  for (let j = 0; j <= 5; j++) {
    const a = (j / 5) * (Math.PI / 2);
    path.push(add(points[last], way, end * Math.sin(a)));
    r.push(j === 5 ? 0 : end * Math.cos(a));
  }
  return { path, radius: r, tip };
}

export class ReefMesh {
  readonly v: number[] = [];
  readonly i: number[] = [];
  /**
   * Points that say where things are: both ends of every ribbon, the foot of every tube and the point a surface
   * closes to. A coarser level may leave some out, but has none that level 0 has not (tests/levels.spec.ts).
   */
  readonly marks: Vec3[] = [];

  vertex(p: Vec, n: Vec, u: number, v: number, look: Look): number {
    const b = look.base;
    this.v.push(
      p[0],
      p[1],
      p[2],
      n[0],
      n[1],
      n[2],
      u,
      v,
      look.part,
      look.shade ?? 1,
      b ? p[0] - b[0] : 0,
      b ? p[1] - b[1] : 0,
      b ? p[2] - b[2] : 0,
      look.ph ?? 0,
    );
    return this.v.length / REEF_STRIDE - 1;
  }

  tri(a: number, b: number, c: number): void {
    this.i.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.i.push(a, b, c, a, c, d);
  }

  /**
   * A surface from a function of two coordinates, both 0 to 1, with smooth normals taken from the grid. `wrap`
   * closes it round in the first coordinate. `flip` turns it inside out.
   */
  surface(
    nu: number,
    nv: number,
    at: (u: number, v: number) => Vec3,
    look: Look | ((u: number, v: number, p: Vec3) => Look),
    opts: {
      wrap?: boolean;
      flip?: boolean;
      uv?: (u: number, v: number) => Vec;
    } = {},
  ): void {
    const P: Vec3[][] = [];
    for (let j = 0; j <= nv; j++)
      P.push(
        Array.from({ length: nu + 1 }, (_, k) =>
          at(opts.wrap && k === nu ? 0 : k / nu, j / nv),
        ),
      );
    const base = this.v.length / REEF_STRIDE;
    for (let j = 0; j <= nv; j++)
      for (let k = 0; k <= nu; k++) {
        const left = k > 0 ? k - 1 : opts.wrap ? nu - 1 : 0,
          right = k < nu ? k + 1 : opts.wrap ? 1 : nu,
          du = sub(P[j][right], P[j][left]),
          dv = sub(P[Math.min(nv, j + 1)][k], P[Math.max(0, j - 1)][k]);
        let n = cross(du, dv);
        // at a pole the ring has no width, so the next ring stands in
        if (Math.hypot(...n) < 1e-9)
          n = cross(
            sub(P[j ? j - 1 : 1][right], P[j ? j - 1 : 1][left]),
            j ? sub(P[j][k], P[j - 1][k]) : sub(P[1][k], P[0][k]),
          );
        n = norm(opts.flip ? [-n[0], -n[1], -n[2]] : n);
        const u = k / nu,
          v = j / nv,
          uv = opts.uv?.(u, v) ?? [u, v];
        this.vertex(
          P[j][k],
          n,
          uv[0],
          uv[1],
          typeof look === "function" ? look(u, v, P[j][k]) : look,
        );
      }
    const end = P[nv],
      mid = [0, 1, 2].map(
        (k) => end.slice(1).reduce((s, q) => s + q[k], 0) / nu,
      ) as Vec3;
    if (end.every((q) => Math.hypot(...sub(q, mid)) < 0.002))
      this.marks.push(mid);
    for (let j = 0; j < nv; j++)
      for (let k = 0; k < nu; k++) {
        const a = base + j * (nu + 1) + k;
        this.quad(a, a + 1, a + nu + 2, a + nu + 1);
      }
  }

  /**
   * A tube along a path, with a radius at each point. Its texture coordinate runs round it, and from 0 at the
   * start to 1 at the end. A last radius of 0 closes it to a point.
   */
  tube(
    path: Vec3[],
    radius: number[] | ((i: number) => number),
    sides: number,
    look: Look,
    shade?: (i: number) => number,
    /** Turns the normals with the tube's swelling and narrowing, as a rounded end needs. */
    sloped = false,
    /**
     * Keeps each ring going round the same way where the path turns back on itself, as a lip folding in does.
     * Without it the band there is wound through the middle.
     */
    folds = false,
  ): void {
    const base = this.v.length / REEF_STRIDE,
      r = typeof radius === "function" ? radius : (i: number) => radius[i],
      own: Look = { ...look };
    this.marks.push(path[0]);
    let side: Vec3 | undefined, last: Vec3 | undefined;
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
      let up = cross(side, d);
      if (folds && last && dot(up, last) < 0) up = add([0, 0, 0], up, -1);
      last = up;
      if (shade) own.shade = shade(i);
      let flare = 0;
      if (sloped) {
        const from = Math.max(i - 1, 0),
          to = Math.min(i + 1, path.length - 1);
        flare = Math.atan2(
          r(from) - r(to),
          Math.hypot(...sub(path[to], path[from])),
        );
      }
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2,
          n = add(add([0, 0, 0], side, Math.cos(a)), up, Math.sin(a));
        this.vertex(
          add(path[i], n, r(i)),
          sloped
            ? add(add([0, 0, 0], n, Math.cos(flare)), d, Math.sin(flare))
            : n,
          k / sides,
          i / (path.length - 1),
          own,
        );
      }
    }
    for (let i = 0; i + 1 < path.length; i++)
      for (let k = 0; k < sides; k++) {
        const a = base + i * (sides + 1) + k;
        this.quad(a, a + 1, a + sides + 2, a + sides + 1);
      }
  }

  /** A flat strip along a path, `half` wide each side. Its texture coordinate runs -1 to 1 across it. */
  ribbon(
    path: Vec3[],
    across: Vec,
    half: (t: number) => number,
    look: Look,
  ): void {
    const base = this.v.length / REEF_STRIDE;
    this.marks.push(path[0], path[path.length - 1]);
    for (let i = 0; i < path.length; i++) {
      const t = i / (path.length - 1),
        d = norm(
          sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]),
        ),
        s = norm(cross(d, across)),
        n = cross(s, d);
      this.vertex(add(path[i], s, -half(t)), n, -1, t, look);
      this.vertex(add(path[i], s, half(t)), n, 1, t, look);
    }
    for (let i = 0; i + 1 < path.length; i++) {
      const a = base + i * 2;
      this.quad(a, a + 1, a + 3, a + 2);
    }
  }
}

/** A curve from p, heading d, `n` steps of equal length, turning towards `bend` and jittering by `jitter`. */
export function curve(
  p: Vec,
  d: Vec,
  length: number,
  n: number,
  bend: Vec,
  turn: number,
  jitter: () => number,
  amount = 0,
): Vec3[] {
  const path: Vec3[] = [[p[0], p[1], p[2]]];
  let h = norm(d);
  for (let i = 1; i <= n; i++) {
    h = norm(
      add(add(h, bend, turn), [jitter(), jitter(), jitter()] as Vec3, amount),
    );
    path.push(add(path[i - 1], h, length / n));
  }
  return path;
}

/** A point on a unit sphere, spread evenly: the i-th of n. */
export function sphere(i: number, n: number): Vec3 {
  const y = 1 - (2 * (i + 0.5)) / n,
    s = Math.sqrt(1 - y * y),
    a = i * 2.39996;
  return [s * Math.cos(a), y, s * Math.sin(a)];
}
