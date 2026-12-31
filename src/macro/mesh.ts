// Indexed meshes of small animals. Lengths are fractions of the body's length, x forward, y up, z to the side,
// with the surface the animal stands on at y = 0. Each vertex carries its colour, painted when the mesh is
// built, and how it moves (see shaders/macro.ts).
import type { Vec3 } from "../maths/types";
import { add, cross, len, norm, sub } from "../maths/vec";
import type { Colour } from "./paint";

/** How a part moves. */
export const Move = {
  still: 0,
  /** A creeping body and the wavy edge of its mantle. */
  mantle: 1,
  /** Rhinophores, gills and feelers. */
  sway: 2,
  /** The cerata of an aeolid. */
  cerata: 3,
  antenna: 4,
  leg: 5,
  /** Claws and mouthparts that pick at things. */
  pick: 6,
  eye: 7,
  /** A tail that bobs. */
  tail: 8,
} as const;
export type Move = (typeof Move)[keyof typeof Move];

export interface Vertex {
  p: Vec3;
  n: Vec3;
  /** Linear red, green and blue. */
  c: Colour;
  gloss: number;
  move: Move;
  /** How much it moves, 0 to 1, and a number that keeps like parts out of step. */
  weight: number;
  phase: number;
  /** The radius of a thread so thin that the shader widens it to stay visible. Otherwise 0. */
  thin: number;
  /** Smooth, soft skin, without the fine grain. */
  soft: boolean;
}

/**
 * Bytes of one vertex: position, normal, colour and gloss, the four numbers of its movement, and what it
 * gives back of blue light.
 */
export const STRIDE = 48;

export interface MacroMesh {
  vertices: ArrayBuffer;
  indices: Uint32Array<ArrayBuffer>;
}

export type Attr = Pick<Vertex, "c" | "gloss"> &
  Partial<Pick<Vertex, "move" | "weight" | "phase" | "thin" | "soft">> & {
    /** A direction that the light sees it face instead, and how much: it melts a part into the one it grows from. */
    face?: [way: Vec3, much: number];
  };

export class Builder {
  private readonly v: Vertex[] = [];
  private readonly i: number[] = [];

  /** `soft` skin is what its parts have unless they say otherwise. */
  constructor(private readonly soft = false) {}

  /**
   * A grid of na by nb quads over two parameters from 0 to 1. Normals come from the grid's own slope, turned
   * to agree with `out`, the way away from the inside.
   */
  sheet(
    na: number,
    nb: number,
    point: (a: number, b: number) => Vec3,
    attr: (a: number, b: number, p: Vec3) => Attr,
    out: (a: number, b: number, p: Vec3) => Vec3,
  ): void {
    const points: Vec3[] = [];
    for (let i = 0; i <= na; i++)
      for (let j = 0; j <= nb; j++) points.push(point(i / na, j / nb));
    const at = (i: number, j: number) => points[i * (nb + 1) + j];
    const first = this.v.length;
    for (let i = 0; i <= na; i++)
      for (let j = 0; j <= nb; j++) {
        const p = at(i, j),
          a = i / na,
          b = j / nb;
        let n = cross(
          sub(at(Math.min(na, i + 1), j), at(Math.max(0, i - 1), j)),
          sub(at(i, Math.min(nb, j + 1)), at(i, Math.max(0, j - 1))),
        );
        const o = out(a, b, p);
        // where the grid closes to a point its slope says nothing
        if (len(n) < 1e-9) n = o;
        else if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0)
          n = [-n[0], -n[1], -n[2]];
        const t = attr(a, b, p);
        if (t.face) n = add(add([0, 0, 0], norm(n), 1 - t.face[1]), ...t.face);
        this.v.push({
          p,
          n: norm(n),
          c: t.c,
          gloss: t.gloss,
          move: t.move ?? Move.still,
          weight: t.weight ?? 0,
          phase: t.phase ?? 0,
          thin: t.thin ?? 0,
          soft: t.soft ?? this.soft,
        });
      }
    for (let i = 0; i < na; i++)
      for (let j = 0; j < nb; j++) {
        const q = first + i * (nb + 1) + j;
        this.i.push(q, q + nb + 1, q + nb + 2, q, q + nb + 2, q + 1);
      }
  }

  /**
   * A round limb along a path, closed at both ends. `flat` squashes its section sideways. `beside` is a way that
   * the path never takes: a limb that curls through the upright needs one, or it would twist there.
   */
  tube(
    path: (t: number) => Vec3,
    radius: (t: number) => number,
    nt: number,
    ns: number,
    attr: (t: number, around: number, p: Vec3) => Attr,
    flat = 1,
    beside?: Vec3,
  ): void {
    const frames: [Vec3, Vec3, Vec3][] = [];
    for (let i = 0; i <= nt; i++) {
      const t = i / nt,
        d = norm(sub(path(Math.min(1, t + 0.01)), path(Math.max(0, t - 0.01)))),
        x = norm(
          cross(d, beside ?? (Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
        ),
        y = cross(x, d);
      frames.push([path(t), x, y]);
    }
    const ring = (i: number, b: number): Vec3 => {
      const [, x, y] = frames[i],
        g = b * 6.28318;
      return add(add([0, 0, 0], y, Math.cos(g)), x, Math.sin(g) * flat);
    };
    this.sheet(
      nt,
      ns,
      (a, b) => {
        const i = Math.round(a * nt);
        return add(
          frames[i][0],
          ring(i, b),
          i === 0 || i === nt ? 0 : radius(a),
        );
      },
      (a, b, p) => attr(a, b * 2 - 1, p),
      (a, b) => {
        const i = Math.round(a * nt);
        // the closed ends face along the path
        if (i === 0) return norm(sub(frames[0][0], frames[Math.min(1, nt)][0]));
        if (i === nt) return norm(sub(frames[nt][0], frames[nt - 1][0]));
        return ring(i, b);
      },
    );
  }

  /** An ellipsoid with half widths r. */
  blob(
    centre: Vec3,
    r: Vec3,
    n: number,
    attr: (unit: Vec3, p: Vec3) => Attr,
  ): void {
    const unit = (a: number, b: number): Vec3 => {
      const t = a * Math.PI,
        g = b * 6.28318;
      return [
        Math.cos(t),
        Math.sin(t) * Math.cos(g),
        Math.sin(t) * Math.sin(g),
      ];
    };
    this.sheet(
      n,
      n * 2,
      (a, b) => {
        const u = unit(a, b);
        return [
          centre[0] + u[0] * r[0],
          centre[1] + u[1] * r[1],
          centre[2] + u[2] * r[2],
        ];
      },
      (a, b, p) => attr(unit(a, b), p),
      (a, b) => {
        const u = unit(a, b);
        return norm([u[0] / r[0], u[1] / r[1], u[2] / r[2]]);
      },
    );
  }

  /**
   * A thin leaf from root to tip: `width` is its half width along its length, `side` the way across it and
   * `thick` its thickness. Both faces are built, so that it has a front and a back.
   */
  leaf(
    path: (t: number) => Vec3,
    side: Vec3,
    width: (t: number) => number,
    thick: number,
    nt: number,
    nw: number,
    attr: (t: number, across: number, p: Vec3) => Attr,
  ): void {
    for (const face of [1, -1]) {
      const normal = (t: number): Vec3 => {
        const d = sub(path(Math.min(1, t + 0.01)), path(Math.max(0, t - 0.01)));
        const n = norm(cross(d, side));
        return [n[0] * face, n[1] * face, n[2] * face];
      };
      this.sheet(
        nt,
        nw,
        (a, b) => {
          const q = b * 2 - 1,
            w = width(a),
            // the two faces meet at the rim
            h = thick * Math.sqrt(Math.max(0, 1 - q * q)) * Math.min(1, w * 30);
          return add(add(path(a), side, q * w), normal(a), h);
        },
        (a, b, p) => attr(a, b * 2 - 1, p),
        (a) => normal(a),
      );
    }
  }

  build(): MacroMesh {
    const vertices = new ArrayBuffer(this.v.length * STRIDE),
      f = new Float32Array(vertices),
      b = new Uint8Array(vertices);
    const byte = (x: number) =>
      Math.round(Math.sqrt(Math.min(1, Math.max(0, x))) * 255);
    this.v.forEach((v, k) => {
      const at = k * (STRIDE / 4);
      f.set(v.p, at);
      f.set(v.n, at + 3);
      b.set(
        [byte(v.c[0]), byte(v.c[1]), byte(v.c[2]), Math.round(v.gloss * 255)],
        k * STRIDE + 24,
      );
      f.set([v.move, v.weight, v.phase, v.thin], at + 7);
      if (v.c.glow) b.set(v.c.glow.map(byte), k * STRIDE + 44);
      if (v.soft) b[k * STRIDE + 47] = 255;
    });
    return { vertices, indices: new Uint32Array(this.i) };
  }
}
