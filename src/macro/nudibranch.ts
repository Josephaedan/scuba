// The nudibranch family, drawn smooth and in one piece: a chubby body with a mantle that stands out as a skirt or a
// plain slug's sides, and the horns, feelers, cerata, gills and warts that grow out of it. The entry's `figure`
// gives each its own outline.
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
type Figure = NonNullable<Body["figure"]>;

/** The figure of one whose entry gives none, from the measures of the real animal. */
function plain(f: Body): Figure {
  const look: Figure = {
    length: 0.9,
    width: 0.03 + f.width * 0.65,
    height: 0.06 + f.height * 1.1,
    head: 1,
    neck: f.cerata ? 0.85 : 0.95,
    tail: f.cerata ? 0.35 : 0.2,
    winding: 0,
    skirt: f.overhang * 0.8,
    rim: 0,
    hood: !f.cerata,
    frill: f.wave * 4,
    waves: f.waves,
    horns: { length: 0.13, radius: 0.022 },
  };
  if (f.tentacles) look.feelers = { length: 0.17, radius: 0.022 };
  if (f.gills)
    look.plumes = { count: 7, length: 0.13, radius: 0.016, lobes: 4 };
  if (f.cerata)
    look.tufts = {
      groups: 6,
      rows: 2,
      per: 2,
      from: 0.3,
      to: 0.85,
      top: 1.8,
      low: 3,
      length: 0.17,
      radius: 0.024,
      belly: 0.3,
      end: 0.8,
      fan: 0.3,
      fill: 0.6,
      lean: 0.5,
      splay: 0.1,
      lift: 0.5,
      curl: 0.2,
      peak: 0.6,
      fall: 0.5,
    };
  return look;
}

interface Wart {
  p: Vec3;
  radius: number;
  height: number;
}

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

export function buildNudibranch(f: Body, hi: boolean): MacroMesh {
  const b = new Builder(),
    n = (x: number) => Math.max(4, Math.round(x * (hi ? 1 : 0.4))),
    look = f.figure ?? plain(f),
    hood = look.hood ?? false,
    /** Where the painted mantle ends: at the rim under a hood, else low on the side. */
    brim = hood ? 5.7 : 4.4,
    waves = look.waves ? look.waves * 6.283 : 19,
    frill = look.frill ?? 0.075,
    { length: long, width: wide, height: tall } = look,
    // a slender tail runs out to a small round end
    thin = (u: number) =>
      look.tail ? 1 - 0.86 * smooth(1 - look.tail, 1, u) : 1,
    broad = curve([
      [0, look.head],
      [0.09, look.head],
      [0.21, look.neck],
      [0.48, 1],
      [1, look.tail ? 0.9 : 0.66],
    ]),
    high = curve([
      [0, 0.72],
      [0.16, 0.76],
      [0.5, 1],
      [1, look.tail ? 0.85 : 0.5],
    ]),
    close = look.tail ? 0.05 : 0.3,
    // how far the skirt stands out: least at the neck, and gone from the bare tail
    skirtAt = curve([
      [0, 1],
      [0.08, 1],
      [0.2, hood ? 1 : 0.12],
      [0.34, 1],
      [Math.min(1 - look.tail * 1.1, 0.99), 1],
      [1, hood && look.tail ? 0.1 : 1],
    ]),
    /** How far the head bows to the ground. */
    bow = hood ? 0.35 : 1,
    /** The height that the body closes to at its ends: low at the mouth, so that the face slopes down to its lip. */
    middle = (u: number) =>
      tall * thin(u) * (0.4 - 0.2 * bow * (1 - smooth(0.02, 0.26, u))),
    accent = accentOf(f),
    streak = f.mantle.marks.some((m) => m.type === "stripes") ? 0.07 : 0.004,
    /** How many places its colour is taken from to soften it: many where stripes end. */
    soften = hood && streak < 0.01 ? 3 : 8;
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
      skirt = skirtAt(u) * look.skirt,
      wave =
        tall *
          frill *
          Math.sin(u * waves + side * 0.5) *
          (hood ? smooth(0.01, 0.14, u) : smooth(0.2, 0.36, u)) *
          smooth(1, 0.86, u) *
          skirt -
        // at the head it dips to the ground, as a lip
        tall *
          0.24 *
          bow *
          (0.3 + 0.7 * look.skirt) *
          (1 - smooth(0.04, 0.26, u)),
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
        rise = py > 0.55 ? py * high(u) : py;
      z += w * (j < 0 || j > LAST ? -out : out);
      y += w * (rise * tall * thin(u) + rim * wave);
    });
    const low = middle(u),
      up =
        y > low ? open(u, 0.26, close * 1.2, 2) : open(u, 0.09, close * 0.6, 2);
    return [
      long * (0.5 - u),
      Math.max(0, low + (y - low) * up),
      side *
        z *
        wide *
        broad(u) *
        thin(u) *
        open(u, hood ? 0.24 : 0.13, close, hood ? 2 : 2.3),
    ];
  };
  /** The way round a bend that the winding body makes at x, and a point moved along with it. */
  const turn = (x: number) =>
    Math.atan(look.winding * 7.5 * Math.cos(x * 7.5 + 0.9));
  const wind = ([x, y, z]: Vec3): Vec3 => {
    const a = turn(x),
      side = look.winding * Math.sin(x * 7.5 + 0.9);
    return [x - Math.sin(a) * z, y, side + Math.cos(a) * z];
  };
  const turned = ([x, y, z]: Vec3, at: number): Vec3 => {
    const a = turn(at);
    return [
      x * Math.cos(a) - z * Math.sin(a),
      y,
      x * Math.sin(a) + z * Math.cos(a),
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
        side * Math.min(1, a / brim),
        1 - f.tail,
        f.width,
        p,
      );
    let c = above(u - streak);
    for (let k = 1; k < soften; k++)
      c = blend(
        c,
        above(u + streak * ((2 * k) / (soften - 1) - 1)),
        1 / (k + 1),
      );
    if (a > (hood ? 5.9 : 6))
      c = blend(
        c,
        paint(f.foot, u, side * clamp((LAST - a) / 4, 0, 1), 1, f.width, p),
        hood ? smooth(5.9, 6.3, a) : smooth(6, 7, a),
      );
    const near = Math.abs(a - RIM),
      rim = 1 - smooth(0.75, 1.15, near),
      flush = 0.34 * (1 - smooth(0.8, 3.6, near));
    return blend(
      c,
      accent,
      look.rim * Math.max(rim, flush) * smooth(0.12, 0.5, skirtAt(u)),
    );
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
  // the warts, soft domes that rise out of the skin
  const warts: Wart[] = [],
    W = f.warts;
  if (W) {
    let k = 0;
    const put = (u: number, t: number, radius: number, height: number) =>
      warts.push({ p: skin(u, t), radius, height });
    for (const row of W.rows ?? [])
      for (const side of row.t ? [1, -1] : [1])
        for (let i = 0; i < row.count; i++) {
          k++;
          put(
            0.08 + (0.84 * (i + 0.5 + (noise(k) - 0.5) * 0.5)) / row.count,
            side * (row.t + (noise(k + 90) - 0.5) * 0.07) * 4.8,
            row.radius * (0.85 + 0.35 * noise(k + 41)),
            row.height * (0.8 + 0.4 * noise(k + 7)),
          );
        }
    if (W.scatter) {
      const { count, radius, height } = W.scatter;
      // evenly over the skin: each goes where the most room is left
      const free: { u: number; t: number; p: Vec3; room: number }[] = [];
      for (let i = 0; i < 1400; i++) {
        const u = 0.025 + (0.94 * (i + 0.5)) / 1400,
          t = (((i * 0.618034) % 1) * 2 - 1) * 4.3,
          p = skin(u, t);
        // the horns stand clear
        const horn = Math.min(
          ...[1.7, -1.7].map((h) => Math.hypot(...sub(p, skin(0.145, h)))),
        );
        if (horn > look.horns.radius * 1.3)
          free.push({ u, t, p, room: horn * 1.6 });
      }
      for (let i = 0; i < count; i++) {
        const next = free.reduce((a, b) => (b.room > a.room ? b : a)),
          size = noise(i + 17),
          // smaller towards the rim and both ends
          small =
            (1 - 0.4 * smooth(3, 4.2, Math.abs(next.t))) *
            (0.6 + 0.4 * smooth(0.02, 0.12, Math.min(next.u, 1 - next.u)));
        put(
          next.u,
          next.t,
          (radius[0] + (radius[1] - radius[0]) * size) * small,
          (height[0] + (height[1] - height[0]) * size) * small,
        );
        for (const f of free)
          f.room = Math.min(f.room, Math.hypot(...sub(f.p, next.p)));
      }
    }
  }
  /** How far the warts raise a point of the skin, and how near the top of one it is. */
  const lump = (p: Vec3): [number, number] => {
    let h = 0,
      top = 0;
    for (const wart of warts) {
      const x = p[0] - wart.p[0];
      if (Math.abs(x) >= wart.radius) continue;
      const y = p[1] - wart.p[1],
        z = p[2] - wart.p[2],
        near = (x * x + y * y + z * z) / wart.radius ** 2;
      if (near >= 1) continue;
      const rise = (1 - near) ** 1.3;
      h = Math.max(h, rise * wart.height);
      top = Math.max(top, rise);
    }
    return [h, top];
  };
  const raised = (u: number, t: number): Vec3 => {
    const p = skin(u, t);
    if (!warts.length) return p;
    const [h] = lump(p);
    return h ? add(p, out(u, t), h) : p;
  };
  /** The skin's colour with its warts. */
  const flesh = (u: number, t: number, p: Vec3): Colour => {
    const c = colour(u, t, p);
    if (!W) return c;
    const [, top] = lump(skin(u, t));
    if (!top) return c;
    return blend(
      blend(c, W.side, smooth(0.03, 0.22, top)),
      W.cap,
      smooth(1 - W.capSize - 0.1, 1 - W.capSize + 0.1, top),
    );
  };
  b.sheet(
    n(W ? 180 : 150),
    n(W ? 130 : 100),
    (a, q) => wind(raised(ring(a), (q * 2 - 1) * LAST)),
    (a, q, p) => {
      const u = ring(a),
        t = (q * 2 - 1) * LAST;
      return {
        c: flesh(u, t, p),
        gloss: 0.4,
        move: Move.mantle,
        weight:
          0.45 *
          look.skirt *
          (1 - smooth(0.6, 2, Math.abs(Math.abs(t) - RIM))) *
          (hood ? smooth(0.01, 0.14, u) : smooth(0.2, 0.36, u)) *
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
          : turned(out(ring(a), (q * 2 - 1) * LAST), long * (0.5 - ring(a))),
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
    /** How far its end hooks back over the body. */
    hook?: number;
    /** How much light from above shines through it. */
    clear?: number;
    paint: Paint;
    move: Move;
    phase: number;
    nt: number;
    ns: number;
    /** A lobe that grows from another part instead: the place, and how far along that part its colour is. */
    from?: Vec3;
    at?: number;
    /** The colour at its root, where that is not the skin's. */
    root?: Vec3;
    /** Rings that ripple it, as the plates of a rhinophore. */
    rings?: number;
  }
  /** A soft flame that grows out of the skin: a flared foot in the body's own colour, and a round end. */
  const finger = (g: Finger) => {
    const d = norm(g.way),
      { length, radius } = g,
      foot = g.from ?? skin(g.u, g.t),
      // it starts under the skin, so that no edge shows
      up = g.from ? d : out(g.u, g.t),
      root = add(foot, up, -radius * 0.5),
      body = g.from
        ? paint(g.paint, g.at ?? 0, 0, g.real, radius * 3, foot)
        : (g.root ?? colour(g.u, g.t, foot)),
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
          (g.rings
            ? 1 + 0.1 * Math.sin(q * g.rings * 6.283) * smooth(0.25, 0.4, q)
            : 1) *
          round
        );
      };
    b.tube(
      (a) => {
        const q = along(a);
        return wind(
          add(
            add(add(root, d, length * q), g.bend, length * q * q),
            [d[0], 0, d[2]],
            -length * (g.hook ?? 0) * q ** 3,
          ),
        );
      },
      thick,
      n(g.nt),
      n(g.ns),
      (a, around, p): Attr => {
        const q = along(a),
          // its bands melt into each other
          at = (x: number) =>
            paint(
              g.paint,
              g.at === undefined ? clamp(x, 0, 1) : clamp(g.at + x * 0.3, 0, 1),
              around,
              g.real,
              radius * 3,
              p,
            ),
          soft = blend(
            blend(at(q - 0.05), at(q + 0.05), 0.5),
            blend(at(q - 0.1), at(q + 0.1), 0.5),
            0.4,
          );
        return {
          c: blend(body, soft, smooth(0.03, 0.36, q)),
          gloss: 0.5,
          move: g.move,
          weight: q * q * 0.8,
          phase: g.phase,
          soft: true,
          face:
            g.clear && q > 0.16
              ? [[0, 1, 0], g.clear * smooth(0.16, 0.4, q)]
              : [turned(up, foot[0]), 1 - smooth(0.02, 0.3, q)],
        };
      },
      1,
      // square to the plane that it curls in
      turned(
        Math.hypot(...cross(d, g.bend)) > 0.02
          ? norm(cross(d, g.bend))
          : norm(cross(d, Math.abs(d[1]) < 0.7 ? [0, 1, 0] : [1, 0, 0])),
        foot[0],
      ),
    );
  };

  // the feelers, from the corners of the mouth
  const o = f.tentacles;
  if (o && look.feelers)
    for (const side of [1, -1])
      finger({
        u: 0.05,
        t: side * 3.5,
        way: [0.9, 0.35, side * 0.62],
        length: look.feelers.length,
        real: o.length,
        radius: look.feelers.radius,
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
  const r = f.rhinophores,
    ringed = r.rings && !f.cerata;
  for (const side of [1, -1])
    finger({
      u: 0.145,
      t: side * 1.7,
      way: [0.12, 1, side * 0.3],
      length: look.horns.length,
      real: r.length,
      radius: look.horns.radius,
      belly: 0.12,
      end: 0.75,
      rings: hi && ringed ? 7 : 0,
      bend: [0.12, 0, side * 0.06],
      paint: r.paint,
      move: Move.sway,
      phase: side * 1.7,
      nt: ringed ? 52 : 26,
      ns: 16,
    });

  // the gills: plumes that lean out of a ring on the back, open behind
  const g = f.gills,
    G = look.plumes;
  if (g && G)
    for (let i = 0; i < G.count; i++) {
      const a = ((i + 0.5) / G.count) * 5.6 - 2.8,
        ahead = Math.cos(a),
        aside = Math.sin(a),
        u = clamp(g.at, 0.6, 0.8) - (ahead * G.radius * 1.6) / long,
        t = aside * 0.5,
        way = norm([ahead * 0.5 - 0.1, 1, aside * 0.5]),
        length = G.length * (0.9 + 0.2 * noise(i + 3)),
        bend: Vec3 = [ahead * 0.22, -0.05, aside * 0.22],
        part = {
          u,
          t,
          real: g.length,
          belly: 0.75,
          paint: g.paint,
          move: Move.sway,
          phase: i * 0.9,
        };
      finger({
        ...part,
        way,
        length,
        radius: G.radius,
        end: 0.95,
        bend,
        nt: 16,
        ns: 10,
      });
      // the small lobes that make each a feather
      const across = norm(cross(way, [ahead, 0, aside]));
      for (let j = 0; j < G.lobes; j++)
        for (const side of [1, -1]) {
          const q = 0.24 + (0.5 * j) / Math.max(1, G.lobes - 1),
            lobe = norm(add(add([0, 0, 0], across, side), way, 1.1));
          finger({
            ...part,
            from: add(add(skin(u, t), way, length * q), bend, length * q * q),
            at: q,
            way: lobe,
            length: G.length * (0.5 - 0.3 * q),
            radius: G.radius * 0.7,
            end: 1,
            bend: [0, 0.3, 0],
            nt: 6,
            ns: 6,
          });
        }
    }

  // the two trailing lobes of a headshield slug
  const tails = f.tails;
  if (tails)
    for (const side of [1, -1])
      finger({
        u: 0.9,
        t: side * 2.4,
        way: [-1, 0.12, side * 0.3],
        length: tails.length * (side > 0 ? 1.15 : 0.85),
        real: tails.length,
        radius: tails.radius,
        belly: 0.2,
        end: 0.55,
        bend: [0, 0.25, side * 0.2],
        paint: tails.paint,
        root: tails.paint.base,
        move: Move.sway,
        phase: side,
        nt: 24,
        ns: 16,
      });

  // little fingers round the front of the head
  const B = look.beard;
  if (B)
    for (let i = 0; i < B.count; i++) {
      const t = ((i + 0.5) / B.count) * 2 - 1,
        u = 0.03 + 0.06 * t * t;
      finger({
        u,
        t: t < 0 ? -5 - t : 5 - t,
        way: [1 - 0.5 * t * t, 0.35, t * 1.1],
        length: B.length * (0.85 + 0.3 * noise(i + 2)),
        real: r.length,
        radius: B.radius,
        belly: 0.2,
        end: 1.1,
        bend: [0, 0.2, 0],
        paint: r.paint,
        move: Move.sway,
        phase: i,
        nt: 10,
        ns: 8,
      });
    }

  const c = f.cerata,
    w = look.tufts;
  if (!c || !w) return b.build();
  // the cerata
  const apart = (w.to - w.from) / w.groups;
  let i = 0;
  for (const side of [1, -1])
    for (let j = 0; j < w.groups; j++)
      for (let row = 0; row < w.rows; row++)
        for (let k = 0; k < w.per; k++) {
          i++;
          const across = w.per > 1 ? (k / (w.per - 1)) * 2 - 1 : 0,
            down = w.rows > 1 ? row / (w.rows - 1) : 0,
            u =
              w.from +
              apart *
                (j +
                  0.5 +
                  across * 0.5 * w.fill +
                  // rows stand in each other's gaps
                  (row % 2 ? 0.25 : -0.25) *
                    (w.rows > 1 && w.per === 1 ? 1 : 0) +
                  (noise(i) - 0.5) * 0.16),
            t =
              side *
              (w.top + (w.low - w.top) * down + (noise(i + 9) - 0.5) * 0.25),
            q = (u - w.from) / (w.to - w.from),
            size =
              (1 - w.fall * Math.abs(q - w.peak) ** 1.4) *
              (1 - 0.25 * down) *
              (1 - 0.22 * across * across) *
              (0.92 + 0.16 * noise(i + 4)),
            o_ = out(u, t),
            fan = across * w.fan + (noise(i + 21) - 0.5) * 0.16,
            way = norm([
              o_[0] - w.lean - w.splay * (2 * q - 1),
              o_[1] + w.lift * (1 - 0.4 * down),
              o_[2],
            ]);
          finger({
            u,
            t,
            way: add(
              [
                way[0] * Math.cos(fan),
                way[1] * Math.cos(fan),
                way[2] * Math.cos(fan),
              ],
              [1, 0, 0],
              -Math.sin(fan),
            ),
            length: w.length * size,
            real: c.length,
            radius: w.radius * (0.4 + 0.6 * size),
            belly: w.belly,
            end: w.end,
            bend: [-0.3 * w.curl, w.curl, -side * 0.7 * w.curl],
            hook: w.hook,
            clear: w.clear,
            paint: c.paint,
            move: Move.cerata,
            phase: j * 1.3 + side + row * 0.4,
            nt: w.length > 0.25 ? 20 : 15,
            ns: 10,
          });
        }

  return b.build();
}
