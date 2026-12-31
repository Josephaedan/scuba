// The slugs with cerata (aeolids), drawn smooth and in one piece: a short, chubby body with an arched back that flows out
// into a wavy skirt with a rolled, coloured rim, and horns and tufts of soft flames that grow out of it.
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

/** A smooth curve through [place, value] pairs. */
const curve = (at: [number, number][]) => (u: number) => {
  const i = Math.max(
      1,
      at.findIndex(([x]) => x >= u),
    ),
    [a, x] = at[i - 1],
    [b, y] = at[i];
  return x + (y - x) * smooth(a, b, u);
};
/** Along the body from head to tail: how wide it is, how high its back, and how far its skirt stands out. */
const WIDE = curve([
    [0, 1],
    [0.09, 1],
    [0.21, 0.76],
    [0.5, 1],
    [1, 0.66],
  ]),
  HIGH = curve([
    [0, 0.72],
    [0.16, 0.76],
    [0.52, 1],
    [1, 0.5],
  ]),
  SKIRT = curve([
    [0, 1],
    [0.08, 1],
    [0.2, 0.12],
    [0.34, 1],
    [1, 1],
  ]);

/**
 * Half of a slice through the body, from the middle of the back round to the middle of the belly, as the control
 * points of a smooth curve: out and up in widths and heights, and how much of the point belongs to the rim.
 */
const SLICE: [number, number, number][] = [
  [0, 1.04, 0],
  [0.42, 1, 0],
  [0.8, 0.8, 0],
  [0.94, 0.58, 0.05],
  [1.1, 0.46, 0.5],
  [1.42, 0.5, 1],
  [1.44, 0.32, 1],
  [1.04, 0.32, 0.5],
  [0.96, 0.08, 0],
  [0.7, 0, 0],
  [0, 0, 0],
];
const LAST = SLICE.length - 1,
  /** Where the rim is. */
  RIM = 5.5;

/** The strongest colour of the horns and feelers, which the rim takes up. */
function accentOf(f: Body): Vec3 {
  const vivid = (c: Vec3) => Math.max(...c) - Math.min(...c);
  return [f.rhinophores.paint, ...(f.tentacles ? [f.tentacles.paint] : [])]
    .flatMap((p) => [
      p.base,
      ...p.marks.flatMap((m) => ("colour" in m ? [m.colour] : [])),
    ])
    .reduce((a, b) => (vivid(b) > vivid(a) ? b : a));
}

export function buildPlumpSlug(f: Body, hi: boolean): MacroMesh {
  const b = new Builder(),
    n = (x: number) => Math.max(4, Math.round(x * (hi ? 1 : 0.4))),
    // shorter and much plumper than the real animal; the slender ones stay a little longer
    long = f.width < 0.065 ? 0.95 : 0.8,
    wide = 0.05 + f.width * 1.3,
    tall = wide * 1.8,
    /** The height that the body closes to at its ends: low at the mouth, so that the face slopes down to its lip. */
    middle = (u: number) => tall * (0.4 - 0.2 * (1 - smooth(0.02, 0.26, u))),
    accent = accentOf(f),
    streak = f.mantle.marks.some((m) => m.type === "stripes") ? 0.07 : 0.004;
  /** How far the body has opened at u from the point at either end, over a length of `front` or `back`. */
  const open = (u: number, front: number, back: number, square: number) => {
    const d = Math.min(1, u / front, (1 - u) / back);
    return Math.max(0, 1 - (1 - d) ** square) ** (1 / square);
  };
  /** A point of the skin: t runs from 0 on the back to `LAST` under the belly, and below 0 on the other side. */
  const skin = (u: number, t: number): Vec3 => {
    const a = Math.abs(t),
      side = t < 0 ? -1 : 1,
      i = Math.min(LAST - 1, Math.floor(a)),
      q = a - i,
      skirt = SKIRT(u),
      wave =
        tall *
          0.075 *
          Math.sin(u * 19 + side * 0.5) *
          smooth(0.2, 0.36, u) *
          smooth(1, 0.86, u) -
        // at the head it dips to the ground, as a lip
        tall * 0.24 * (1 - smooth(0.04, 0.26, u)),
      weights = [
        (1 - q) ** 3 / 6,
        (3 * q ** 3 - 6 * q * q + 4) / 6,
        (-3 * q ** 3 + 3 * q * q + 3 * q + 1) / 6,
        q ** 3 / 6,
      ];
    let z = 0,
      y = 0;
    weights.forEach((w, k) => {
      const j = i - 1 + k,
        // the slice is mirrored at the back and at the belly
        [pz, py, rim] = SLICE[j < 0 ? -j : j > LAST ? 2 * LAST - j : j],
        out = pz > 0.86 ? 0.86 + (pz - 0.86) * skirt : pz,
        high = py > 0.55 ? py * HIGH(u) : py;
      z += w * (j < 0 || j > LAST ? -out : out);
      y += w * (high * tall + rim * wave);
    });
    const low = middle(u),
      up = y > low ? open(u, 0.26, 0.34, 2) : open(u, 0.09, 0.16, 2);
    return [
      long * (0.5 - u),
      Math.max(0, low + (y - low) * up),
      side * z * wide * WIDE(u) * open(u, 0.13, 0.26, 2.3),
    ];
  };
  const out = (u: number, t: number): Vec3 => {
    const e = 0.004,
      v = clamp(u, 0.006, 0.994);
    return norm(
      cross(
        sub(skin(v, t + e * 9), skin(v, t - e * 9)),
        sub(skin(v - e, t), skin(v + e, t)),
      ),
    );
  };
  const paint = (
    q: Paint,
    s: number,
    t: number,
    ds: number,
    dt: number,
    p: Vec3,
  ) => colourAt(q, { s, t, ds, dt, p });
  /** The body's colour: the mantle's above, warming towards the rim, and the foot's below. */
  const painted = (u: number, t: number, p: Vec3) => {
    const a = Math.abs(t),
      side = t < 0 ? -1 : 1;
    // a stripe that starts or ends along the back does so softly
    const above = (s: number) =>
      paint(
        f.mantle,
        clamp(s, 0, 1),
        side * Math.min(1, a / 4.4),
        1 - f.tail,
        f.width,
        p,
      );
    let c = above(u - streak);
    for (let k = 1; k < 8; k++)
      c = blend(c, above(u + streak * ((2 * k) / 7 - 1)), 1 / (k + 1));
    if (a > 6)
      c = blend(
        c,
        paint(f.foot, u, side * clamp((LAST - a) / 4, 0, 1), 1, f.width, p),
        smooth(6, 7, a),
      );
    const near = Math.abs(a - RIM),
      rim = 1 - smooth(0.75, 1.15, near),
      flush = 0.34 * (1 - smooth(0.8, 3.6, near));
    return blend(c, accent, Math.max(rim, flush) * smooth(0.12, 0.5, SKIRT(u)));
  };

  // the rings lie closer together at both ends, so that they close without slivers
  const ring = (a: number) =>
    a < 0.2
      ? 0.09 * (1 - Math.cos((a / 0.2) * (Math.PI / 2)))
      : a > 0.84
        ? 1 - 0.12 * (1 - Math.cos(((1 - a) / 0.16) * (Math.PI / 2)))
        : 0.09 + (0.79 * (a - 0.2)) / 0.64;
  /** The same, with one colour at the very tips, where stripes would pinch together to a dark speck. */
  const colour = (u: number, t: number, p: Vec3) => {
    const tip = u < 0.5 ? 0 : 1,
      near = 1 - smooth(0.0005, 0.006, Math.abs(u - tip));
    return near
      ? blend(painted(u, t, p), painted(tip, RIM, skin(tip, RIM)), near)
      : painted(u, t, p);
  };
  b.sheet(
    n(150),
    n(100),
    (a, q) => skin(ring(a), (q * 2 - 1) * LAST),
    (a, q, p) => {
      const u = ring(a),
        t = (q * 2 - 1) * LAST;
      return {
        c: colour(u, t, p),
        gloss: 0.4,
        move: Move.mantle,
        weight:
          0.45 *
          (1 - smooth(0.6, 2, Math.abs(Math.abs(t) - RIM))) *
          smooth(0.2, 0.36, u) *
          smooth(1, 0.86, u),
        phase: t < 0 ? 0.5 : 0,
        soft: true,
      };
    },
    (a, q) =>
      a === 0
        ? [1, 0, 0]
        : a === 1
          ? [-1, 0, 0]
          : out(ring(a), (q * 2 - 1) * LAST),
  );

  interface Finger {
    /** Where on the skin it grows. */
    u: number;
    t: number;
    way: Vec3;
    length: number;
    /** The real part's length, by which its markings are measured. */
    real: number;
    radius: number;
    /** How much fuller it is in its lower half, and how thick its round end is, against its root. */
    belly: number;
    end: number;
    bend: Vec3;
    paint: Paint;
    move: Move;
    phase: number;
    nt: number;
    ns: number;
  }
  /** A soft flame that grows out of the skin: a flared foot in the body's own colour, and a round end. */
  const finger = (g: Finger) => {
    const d = norm(g.way),
      { length, radius } = g,
      foot = skin(g.u, g.t),
      // it starts under the skin, so that no edge shows
      up = out(g.u, g.t),
      root = add(foot, up, -radius * 0.5),
      body = colour(g.u, g.t, foot),
      dome = (radius * g.end) / length,
      along = (a: number) =>
        a < 0.7
          ? (a / 0.7) * (1 - dome)
          : 1 - dome + dome * Math.sin(((a - 0.7) / 0.3) * (Math.PI / 2)),
      thick = (a: number) => {
        const q = along(a),
          flare = 1 + 0.75 * Math.exp(-((q / 0.17) ** 2)),
          round = a > 0.7 ? Math.cos(((a - 0.7) / 0.3) * (Math.PI / 2)) : 1,
          taper = 1 + (g.end - 1) * smooth(0.25, 1, q);
        return (
          radius *
          (taper + g.belly * Math.sin(Math.PI * Math.min(1, q * 1.25)) ** 2) *
          flare *
          round
        );
      };
    b.tube(
      (a) => {
        const q = along(a);
        return add(add(root, d, length * q), g.bend, length * q * q);
      },
      thick,
      n(g.nt),
      n(g.ns),
      (a, around, p): Attr => {
        const q = along(a),
          // its bands melt into each other
          at = (x: number) =>
            paint(g.paint, clamp(x, 0, 1), around, g.real, radius * 3, p),
          soft = blend(
            blend(at(q - 0.05), at(q + 0.05), 0.5),
            blend(at(q - 0.1), at(q + 0.1), 0.5),
            0.4,
          );
        return {
          c: blend(body, soft, smooth(0.05, 0.45, q)),
          gloss: 0.5,
          move: g.move,
          weight: q * q * 0.8,
          phase: g.phase,
          soft: true,
          face: [up, 1 - smooth(0.02, 0.3, q)],
        };
      },
    );
  };

  // the feelers, from the corners of the mouth
  const o = f.tentacles;
  if (o)
    for (const side of [1, -1])
      finger({
        u: 0.05,
        t: side * 3.5,
        way: [0.9, 0.35, side * 0.62],
        length: clamp(o.length * 0.55, 0.12, 0.18),
        real: o.length,
        radius: clamp(o.radius * 1.6, 0.021, 0.026),
        belly: 0,
        end: 0.8,
        bend: [-0.1, 0.32, side * 0.1],
        paint: o.paint,
        move: Move.sway,
        phase: side * 2.9,
        nt: 26,
        ns: 16,
      });
  // the rhinophores: two horns that rise out of the head
  const r = f.rhinophores;
  for (const side of [1, -1])
    finger({
      u: 0.145,
      t: side * 1.7,
      way: [0.12, 1, side * 0.3],
      length: clamp(r.length * 0.85, 0.13, 0.16),
      real: r.length,
      radius: clamp(r.radius * 1.7, 0.022, 0.027),
      belly: 0.12,
      end: 0.75,
      bend: [0.12, 0, side * 0.06],
      paint: r.paint,
      move: Move.sway,
      phase: side * 1.7,
      nt: 26,
      ns: 16,
    });

  // the cerata: tufts of three flames down each side of a bare back, larger towards the tail
  const c = f.cerata;
  if (c) {
    const thick = clamp(c.radius * 2, 0.025, 0.031),
      reach = clamp(c.length * 0.9, 0.15, 0.19),
      from = 0.31,
      to = 0.85,
      count = clamp(c.tufts - 2, 5, 7);
    let i = 0;
    for (const side of [1, -1])
      for (let j = 0; j < count; j++) {
        const q = j / (count - 1),
          u = from + (to - from) * q,
          size = 0.56 + 0.5 * smooth(0, 0.65, q) - 0.28 * smooth(0.75, 1, q),
          t = 2.35 + 0.25 * (j % 2);
        // the tall one in the middle, then one before and below it, and one behind and below
        for (const [du, dt, lean, share] of [
          [0, 0, -0.45, 1],
          [-0.034, 0.75, -0.05, 0.62],
          [0.036, 0.6, -0.95, 0.72],
        ]) {
          i++;
          const at = side * (t + dt),
            o_ = out(u + du, at);
          finger({
            u: u + du,
            t: at,
            way: [
              o_[0] + lean,
              o_[1] * 0.7 + 0.55 - dt * 0.35,
              o_[2] * (0.6 + dt * 0.5),
            ],
            length: reach * size * share * (0.94 + 0.12 * noise(i + 4)),
            real: c.length,
            radius: thick * (0.45 + 0.55 * size) * (0.6 + 0.4 * share),
            belly: 0.3,
            end: 0.8,
            bend: [-0.2, 0.22, 0],
            paint: c.paint,
            move: Move.cerata,
            phase: j * 1.3 + side,
            nt: 18,
            ns: 12,
          });
        }
      }
  }
  return b.build();
}
