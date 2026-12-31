// The slugs with cerata (aeolids), drawn round and soft: one closed, plump body from a rounded head to a rounded
// tail, with stout feelers and gummy fingers that grow out of it.
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";
import type { Paint } from "../species/macro";
import { Builder, Move, type Attr, type MacroMesh } from "./mesh";
import { colourAt, type Colour } from "./paint";
import type { Shape } from "./shapes";

type Body = Shape<"nudibranch">;

/** Numbers that look random and are the same on every visit. */
const noise = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mixed = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
/** One colour melting into another, with what each gives back of blue light. */
const blend = (a: Colour, b: Colour, t: number): Colour => {
  const c: Colour = mixed(a, b, t);
  if (a.glow || b.glow)
    c.glow = mixed(a.glow ?? [0, 0, 0], b.glow ?? [0, 0, 0], t);
  return c;
};

/** How plump it is along its length: a round head, a soft neck, a full belly, a thick tail. */
const PLUMP: [number, number][] = [
  [0, 0.86],
  [0.14, 0.88],
  [0.27, 0.86],
  [0.48, 1],
  [0.72, 0.84],
  [1, 0.44],
];
const plump = (u: number) => {
  const i = Math.max(
      1,
      PLUMP.findIndex(([at]) => at >= u),
    ),
    [a, x] = PLUMP[i - 1],
    [b, y] = PLUMP[i];
  return x + (y - x) * smooth(a, b, u);
};

export function buildPlumpSlug(f: Body, hi: boolean): MacroMesh {
  // The body is shorter than the real animal's, which makes it rounder. A slender one, known by its length, keeps it.
  const LONG = f.width < 0.065 ? 1 : 0.8,
    b = new Builder(),
    n = (x: number) => Math.max(4, Math.round(x * (hi ? 1 : 0.4))),
    mantle = 1 - f.tail,
    wide = f.width * 1.62,
    tall = f.height * 1.8,
    head = (wide * 0.95) / LONG,
    end = (wide * 0.5) / LONG;
  /** The body's size at u, from the head (0) to the tail (1), closed at both ends by a round dome. */
  const size = (u: number) => {
    const front = u < head ? Math.sqrt(1 - (1 - u / head) ** 2) : 1,
      back = u > 1 - end ? Math.sqrt(1 - ((u - 1 + end) / end) ** 2) : 1;
    return plump(u) * front * back;
  };
  /** A point of the skin: t is 0 on the back, 1 and -1 at the sides, 2 and -2 under the belly. */
  const skin = (u: number, t: number): Vec3 => {
    const r = size(u),
      whole = plump(u),
      a = (t * Math.PI) / 2,
      up = Math.cos(a),
      // the middle line sinks towards the tail, so that all of the belly rests on the ground
      middle = tall * 0.4 * whole;
    return [
      LONG * (0.5 - u),
      middle + up * r * tall * (up > 0 ? 0.6 : 0.4),
      Math.sin(a) * r * wide,
    ];
  };
  const out = (u: number, t: number): Vec3 => {
    const e = 0.01,
      v = clamp(u, 0.02, 0.98),
      way = norm(
        cross(
          sub(skin(v, t + e), skin(v, t - e)),
          sub(skin(v + e, t), skin(v - e, t)),
        ),
      ),
      p = skin(v, t),
      from = sub(p, [p[0], tall * 0.4 * plump(v), 0]);
    return way[1] * from[1] + way[2] * from[2] < 0
      ? [-way[0], -way[1], -way[2]]
      : way;
  };
  const paint = (
    q: Paint,
    s: number,
    t: number,
    ds: number,
    dt: number,
    p: Vec3,
  ) => colourAt(q, { s, t, ds, dt, p });
  /** The body's colour: the mantle's above, melting into the foot's below. */
  const painted = (u: number, t: number, p: Vec3) => {
    const a = Math.abs(t),
      side = t < 0 ? -1 : 1,
      above = paint(f.mantle, u, clamp(t, -1, 1), mantle, f.width, p);
    if (a < 0.95) return above;
    const below = paint(f.foot, u, side * clamp(2 - a, 0, 1), 1, f.width, p);
    return blend(above, below, smooth(0.95, 1.2, a));
  };

  // the rings follow the domes at both ends, so that they close without slivers
  const ring = (a: number) =>
    a < 0.2
      ? head * (1 - Math.cos((a / 0.2) * (Math.PI / 2)))
      : a > 0.88
        ? 1 - end * (1 - Math.cos(((1 - a) / 0.12) * (Math.PI / 2)))
        : head + ((1 - end - head) * (a - 0.2)) / 0.68;
  /** The same, with one colour at the very tips, where stripes would pinch together to a dark speck. */
  const colour = (u: number, t: number, p: Vec3) => {
    const tip = u < 0.5 ? 0 : 1,
      near = 1 - smooth(0.004, 0.03, Math.abs(u - tip));
    return near
      ? blend(painted(u, t, p), painted(tip, 0, skin(tip, 0)), near)
      : painted(u, t, p);
  };
  b.sheet(
    n(130),
    n(76),
    (a, q) => skin(ring(a), q * 4 - 2),
    (a, q, p) => ({
      c: colour(ring(a), q * 4 - 2, p),
      gloss: 0.4,
      move: Move.mantle,
      weight: 0,
      soft: true,
    }),
    (a, q) =>
      a === 0 ? [1, 0, 0] : a === 1 ? [-1, 0, 0] : out(ring(a), q * 4 - 2),
  );

  /**
   * A soft finger that grows out of the skin at (u, t): a flared foot in the body's own colour, one thickness
   * all along, and a round end. `swell` makes it fuller towards the end.
   */
  const finger = (
    u: number,
    t: number,
    way: Vec3,
    length: number,
    /** The real part's length, by which its markings are measured. */
    real: number,
    radius: number,
    swell: number,
    bend: Vec3,
    paintOf: Paint,
    move: Move,
    phase: number,
    nt: number,
    ns: number,
  ) => {
    const d = norm(way),
      foot = skin(u, t),
      // it starts under the skin, so that no edge shows
      up = out(u, t),
      root = add(foot, up, -radius * 0.4),
      body = colour(u, t, foot),
      dome = (radius * swell) / length,
      along = (a: number) =>
        a < 0.62
          ? (a / 0.62) * (1 - dome)
          : 1 - dome + dome * Math.sin(((a - 0.62) / 0.38) * (Math.PI / 2)),
      thick = (a: number) => {
        const q = along(a),
          flare = 1 + 0.5 * Math.exp(-((q / 0.16) ** 2)),
          round = a > 0.62 ? Math.cos(((a - 0.62) / 0.38) * (Math.PI / 2)) : 1;
        return radius * (1 + (swell - 1) * smooth(0.1, 0.8, q)) * flare * round;
      };
    b.tube(
      (a) => {
        const q = along(a);
        return add(add(root, d, length * q), bend, length * q * q);
      },
      thick,
      n(nt),
      n(ns),
      (a, around, p): Attr => {
        const q = along(a);
        return {
          c: blend(
            body,
            paint(paintOf, q, around, real, radius * 3, p),
            smooth(0.04, 0.32, q),
          ),
          gloss: 0.5,
          move,
          weight: q * q * 0.8,
          phase,
          soft: true,
          face: [up, 1 - smooth(0.02, 0.26, q)],
        };
      },
    );
  };

  // the feelers at the mouth, short and stout
  const o = f.tentacles;
  if (o)
    for (const side of [1, -1])
      finger(
        0.055,
        side * 0.85,
        [0.95, 0.32, side * 0.62],
        clamp(o.length * 0.62, 0.13, 0.2),
        o.length,
        clamp(o.radius * 1.7, 0.024, 0.03),
        1.05,
        [-0.12, 0.3, side * 0.12],
        o.paint,
        Move.sway,
        side * 2.9,
        24,
        18,
      );
  // the rhinophores on the head: two soft clubs
  const r = f.rhinophores;
  for (const side of [1, -1])
    finger(
      0.17,
      side * 0.36,
      [0.3, 1, side * 0.42],
      clamp(r.length * 0.72, 0.1, 0.13),
      r.length,
      clamp(r.radius * 1.35, 0.017, 0.022),
      1.3,
      [-0.15, 0, side * 0.05],
      r.paint,
      Move.sway,
      side * 1.7,
      24,
      18,
    );

  // the cerata: plump fingers in three staggered rows down each side
  const c = f.cerata;
  if (c) {
    const thick = clamp(c.radius * 2.4, 0.027, 0.035),
      long = clamp(c.length * 0.72, 0.115, 0.17),
      from = 0.29,
      to = 0.9,
      count = Math.round(((to - from) * LONG) / (thick * 2.6));
    let i = 0;
    for (const side of [1, -1])
      [0.38, 0.74].forEach((t, row) => {
        for (let j = 0; j < count; j++) {
          i++;
          const q = (j + 0.5 + (row % 2 ? 0.25 : -0.25)) / count,
            u = from + (to - from) * q + (noise(i) - 0.5) * 0.012,
            // smaller towards the tail and lower down
            small = (1 - 0.36 * q) * (1 - 0.16 * row),
            o_ = out(u, side * t);
          finger(
            u,
            side * (t + (noise(i + 9) - 0.5) * 0.06),
            [o_[0] - 0.55, o_[1] + 0.3, o_[2]],
            long * small * (0.94 + 0.14 * noise(i + 4)),
            c.length,
            thick * (0.55 + 0.45 * small),
            1.3,
            [-0.16, 0.14, 0],
            c.paint,
            Move.cerata,
            i * 1.3,
            16,
            14,
          );
        }
      });
  }
  return b.build();
}
