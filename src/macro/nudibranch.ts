// The nudibranch family: a soft mantle over a foot, with a wavy edge; rhinophores on the head; a ring of gills
// (dorids), warts (phyllidias), or feelers and tufts of cerata (aeolids).
import { hypot2 } from "../maths/hypot";
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";
import type { Paint } from "../species/macro";
import type { Shape } from "./shapes";
import { Builder, Move, type Attr, type MacroMesh } from "./mesh";
import { colourAt } from "./paint";

type Body = Shape<"nudibranch">;

/** Numbers that look random and are the same on every visit. */
const noise = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface Wart {
  s: number;
  t: number;
  radius: number;
  height: number;
}

/** The body lies from the head at x = .5 back to the tail at x = -.5; the mantle stops `tail` short of it. */
function shapeOf(f: Body) {
  const mantle = 1 - f.tail,
    xAt = (s: number) => 0.5 - s * mantle,
    profile = (s: number) =>
      Math.max(0, 1 - Math.abs(2 * s - 1) ** f.square) ** (1 / f.square),
    halfWidth = (s: number) => f.width * profile(s),
    top = (s: number) => f.height * (0.35 + 0.65 * profile(s) ** 0.6),
    // the mantle's edge stands off the ground where it hangs over the foot
    edge = (s: number, side: number) =>
      0.02 +
      f.height * 0.16 * f.overhang +
      f.wave *
        Math.sin(s * f.waves * 6.283 + (side < 0 ? 2.1 : 0)) *
        smooth(0, 0.08, s) *
        smooth(1, 0.92, s);
  /** The back of the mantle, without its warts. */
  const back = (s: number, t: number): Vec3 => {
    const a = Math.abs(t),
      side = t < 0 ? -1 : 1,
      y0 = edge(s, side),
      // round over the shoulder, then out to the thin rim
      across = Math.sin(a * 1.5708),
      drop = (1 - a ** 2.6) ** 0.6,
      w =
        halfWidth(s) *
        (1 +
          0.05 *
            Math.sin(s * f.waves * 6.283 + (side < 0 ? 0.5 : 2.6)) *
            a ** 4 *
            Math.min(1, f.wave * 40));
    return [
      xAt(s),
      y0 + (top(s) * profile(s) ** 0.25 - y0) * drop,
      side * w * across,
    ];
  };
  return { mantle, xAt, halfWidth, top, edge, back, profile };
}

/** Where the warts stand, the same on every visit. */
function placeWarts(f: Body, halfWidth: (s: number) => number): Wart[] {
  const warts: Wart[] = [],
    w = f.warts;
  if (!w) return warts;
  let k = 0;
  for (const row of w.rows ?? [])
    for (const side of row.t ? [1, -1] : [1])
      for (let i = 0; i < row.count; i++) {
        k++;
        warts.push({
          s: 0.06 + (0.88 * (i + 0.5 + (noise(k) - 0.5) * 0.6)) / row.count,
          t: side * (row.t + (noise(k + 90) - 0.5) * 0.09),
          radius: row.radius * (0.8 + 0.45 * noise(k + 41)),
          height: row.height * (0.7 + 0.6 * noise(k + 7)),
        });
      }
  if (w.scatter) {
    const { count, radius, height } = w.scatter;
    for (let i = 0; i < count; i++) {
      // evenly over the mantle by the golden ratio, more where it is wide
      let s = 0.04 + 0.92 * ((i + 0.5) / count),
        t = ((i * 0.618034) % 1) * 1.84 - 0.92;
      s += (noise(i + 5) - 0.5) * 0.05;
      t += (noise(i + 9) - 0.5) * 0.12;
      if (halfWidth(s) < 0.03) continue;
      const size = noise(i + 17);
      warts.push({
        s,
        t,
        radius: radius[0] + (radius[1] - radius[0]) * size,
        height: height[0] + (height[1] - height[0]) * size * size,
      });
    }
  }
  return warts;
}

const paintAt = (
  paint: Paint,
  s: number,
  t: number,
  ds: number,
  dt: number,
  p: Vec3,
) => colourAt(paint, { s, t, ds, dt, p });

export function buildNudibranch(f: Body, hi: boolean): MacroMesh {
  const b = new Builder(),
    shape = shapeOf(f),
    { mantle, xAt, halfWidth, edge, back } = shape,
    warts = placeWarts(f, halfWidth),
    k = hi ? 1 : 0.45,
    n = (x: number) => Math.max(3, Math.round(x * k));

  /** The height the warts add at a point of the mantle, and how high up its wart that point is. */
  const lump = (s: number, t: number): [number, number] => {
    let h = 0,
      cap = 0;
    for (const w of warts) {
      const dx = (s - w.s) * mantle;
      if (Math.abs(dx) > w.radius) continue;
      const dz = (t - w.t) * halfWidth(w.s) * 1.25,
        d = hypot2(dx, dz) / w.radius;
      if (d >= 1) continue;
      const own = (1 - d * d) ** 0.75 * w.height;
      h = Math.max(h, own);
      cap = Math.max(cap, (1 - d * d) ** 0.75);
    }
    return [h, cap];
  };
  const normalOfBack = (s: number, t: number): Vec3 => {
    const e = 0.004,
      a = sub(back(Math.min(1, s + e), t), back(Math.max(0, s - e), t)),
      c = sub(
        back(s, Math.min(1, t + e * 3)),
        back(s, Math.max(-1, t - e * 3)),
      );
    let n = norm(cross(c, a));
    if (n[1] < 0 && Math.abs(t) < 0.9) n = [-n[0], -n[1], -n[2]];
    if (!Number.isFinite(n[0]) || Math.hypot(...n) < 0.5) n = [0, 1, 0];
    return n;
  };
  const skin = (s: number, t: number): Vec3 => {
    const p = back(s, t),
      [h] = lump(s, t);
    return h ? add(p, normalOfBack(s, t), h) : p;
  };
  const flesh = (s: number, t: number, p: Vec3): Attr => {
    const [h, cap] = lump(s, t);
    let c = paintAt(f.mantle, s, t, mantle, halfWidth(s), p);
    let gloss = 0.3;
    if (h && f.warts) {
      const { side, cap: tip, capSize } = f.warts,
        on = smooth(0.04, 0.3, cap),
        top = smooth(1 - capSize - 0.07, 1 - capSize + 0.07, cap);
      c = [0, 1, 2].map(
        (i) => c[i] * (1 - on) + (side[i] * (1 - top) + tip[i] * top) * on,
      ) as Vec3;
      gloss = 0.45;
    }
    return {
      c,
      gloss,
      move: Move.mantle,
      weight: Math.abs(t) ** 5,
      phase: t < 0 ? 0.5 : 0,
    };
  };

  // the back, with its warts
  const rows = n(warts.length ? 230 : 150),
    cols = n(warts.length ? 190 : 120);
  const sAt = (a: number) => 0.5 - 0.5 * Math.cos(a * Math.PI),
    tAt = (q: number) => q * 2 - 1;
  b.sheet(
    rows,
    cols,
    (a, q) => skin(sAt(a), tAt(q)),
    (a, q, p) => flesh(sAt(a), tAt(q), p),
    (a, q) => normalOfBack(sAt(a), tAt(q)),
  );
  // the underside of the mantle, from its rim back in to the foot
  const footWidth = (s: number) => halfWidth(s) * (1 - 0.75 * f.overhang);
  for (const side of [1, -1])
    b.sheet(
      n(80),
      n(6),
      (a, q) => {
        const s = sAt(a),
          rim = back(s, side),
          in_: Vec3 = [xAt(s), 0.012, side * footWidth(s) * 0.9];
        return [
          rim[0] + (in_[0] - rim[0]) * q,
          rim[1] + (in_[1] - rim[1]) * q ** 2 - 0.006 * Math.sin(q * Math.PI),
          rim[2] + (in_[2] - rim[2]) * q,
        ];
      },
      (a, q, p) => ({
        c: paintAt(f.foot, sAt(a), side, mantle, halfWidth(sAt(a)), p),
        gloss: 0.2,
        move: Move.mantle,
        weight: (1 - q) * 0.9,
        phase: side < 0 ? 0.5 : 0,
      }),
      () => [0, -0.4, side],
    );
  // the foot, which reaches past the mantle behind
  const footEnd = 0.5 - 1,
    footFront = xAt(0.05),
    footAt = (a: number): [number, number] => {
      const x = footFront + (footEnd - footFront) * a,
        s = (0.5 - x) / mantle,
        w =
          Math.max(footWidth(Math.min(0.96, s)), f.width * 0.16) *
          smooth(0, 0.08, a) *
          (1 - smooth(0.72, 1, a) * 0.95);
      return [x, w];
    };
  b.sheet(
    n(70),
    n(20),
    (a, q) => {
      const [x, w] = footAt(a),
        g = q * Math.PI,
        low = Math.min(edge(Math.min(1, a), 1), f.height * 0.3);
      return [x, Math.sin(g) * low * (1 - 0.6 * a ** 3), Math.cos(g) * w];
    },
    (a, q, p) => ({
      c: paintAt(f.foot, a, q * 2 - 1, 1, f.width, p),
      gloss: 0.25,
      move: Move.mantle,
      weight: 0.1,
    }),
    (_, q) => [0, Math.sin(q * Math.PI) + 0.2, Math.cos(q * Math.PI)],
  );

  /** A horn or feeler from a root, leaning, with its colours along it. */
  const horn = (
    root: Vec3,
    way: Vec3,
    length: number,
    radius: (t: number) => number,
    paint: Paint,
    bend: Vec3,
    move: Move,
    phase: number,
    nt: number,
    ns: number,
  ) => {
    const d = norm(way),
      path = (t: number): Vec3 =>
        add(add(root, d, length * t), bend, length * t * t);
    b.tube(path, radius, Math.max(3, nt), Math.max(4, ns), (t, a, p) => ({
      c: paintAt(paint, t, a, length, radius(t) * 3, p),
      gloss: 0.45,
      move,
      weight: t * t,
      phase,
    }));
  };

  // rhinophores: a short stalk and a club, ringed with fine plates
  const r = f.rhinophores;
  for (const side of [1, -1]) {
    const t = (side * r.apart) / Math.max(0.01, halfWidth(r.at)),
      root = add(skin(r.at, Math.max(-0.9, Math.min(0.9, t))), [0, -0.01, 0]),
      radius = (q: number) => {
        const club =
          q < 0.25
            ? 0.62
            : Math.sin(Math.PI * (0.12 + (0.82 * (q - 0.25)) / 0.75)) ** 0.55;
        const plates =
          q > 0.3 && r.rings
            ? 1 + 0.24 * Math.sign(Math.sin(q * r.rings * 9)) * (hi ? 1 : 0)
            : 1;
        return r.radius * club * plates * (1 - 0.35 * q ** 4);
      };
    horn(
      root,
      [0.22, 1, side * 0.28],
      r.length,
      radius,
      r.paint,
      [-0.25, 0, side * 0.05],
      Move.sway,
      side * 1.7,
      n(70),
      n(18),
    );
  }

  // gills: feathery plumes standing in a ring
  const g = f.gills;
  if (g) {
    const centre = skin(g.at, 0);
    for (let i = 0; i < g.count; i++) {
      // the ring is open at the back, as a horseshoe
      const a = ((i + 0.5) / g.count) * 5.3 - 2.65,
        root = add(centre, [Math.cos(a) * 0.028, -0.012, Math.sin(a) * 0.04]),
        way = norm([Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55]),
        length = g.length * (0.8 + 0.35 * noise(i + 3)),
        bend: Vec3 = [Math.cos(a) * 0.18, -0.05, Math.sin(a) * 0.18],
        path = (t: number): Vec3 =>
          add(add(root, way, length * t), bend, length * t * t),
        phase = i * 0.9;
      horn(
        root,
        way,
        length,
        (t) => g.radius * (1 - t) ** 0.6 + 0.0015,
        g.paint,
        bend,
        Move.sway,
        phase,
        n(18),
        n(8),
      );
      // the side leaflets that make each plume a feather
      const m = hi ? 13 : 5,
        side = norm(cross(way, [Math.cos(a), 0, Math.sin(a)]));
      for (let j = 1; j < m; j++) {
        const t = j / m,
          base = path(t),
          long = g.length * 0.23 * Math.sin(Math.PI * (0.15 + 0.8 * t));
        for (const s of [1, -1]) {
          const out = norm(add(add([0, 0, 0], side, s), way, 0.75));
          b.leaf(
            (q) => add(base, out, long * q),
            norm(cross(out, [Math.cos(a), 0.2, Math.sin(a)])),
            (q) => g.radius * 0.42 * (1 - q * 0.9),
            0.0012,
            hi ? 4 : 2,
            2,
            (q, _, p) => ({
              c: paintAt(g.paint, t, q * 2 - 1, g.length, g.radius, p),
              gloss: 0.35,
              move: Move.sway,
              weight: t * t,
              phase,
            }),
          );
        }
      }
    }
  }

  // feelers at the mouth
  const o = f.tentacles;
  if (o)
    for (const side of [1, -1]) {
      const root: Vec3 = [xAt(o.at), f.height * 0.45, side * o.apart];
      horn(
        root,
        [1, 0.35, side * 0.75],
        o.length,
        (t) => o.radius * (1 - 0.82 * t),
        o.paint,
        [-0.05, 0.2, side * 0.2],
        Move.sway,
        side * 2.9,
        n(36),
        n(10),
      );
    }

  // tufts of cerata down both sides
  const c = f.cerata;
  if (c) {
    let i = 0;
    for (let tuft = 0; tuft < c.tufts; tuft++) {
      const at = c.from + ((c.to - c.from) * (tuft + 0.5)) / c.tufts;
      for (const side of [1, -1])
        for (let j = 0; j < c.perTuft; j++) {
          i++;
          // the longest stand at the top of a tuft
          const up = (j + 0.5) / c.perTuft,
            t = side * (0.92 - 0.6 * up),
            s = at + (noise(i) - 0.5) * (0.42 / c.tufts),
            root = add(
              skin(Math.min(0.97, Math.max(0.03, s)), t),
              [0, -0.01, 0],
            ),
            taper = 1 - (0.45 * tuft) / c.tufts,
            length = c.length * (0.55 + 0.55 * up + 0.2 * noise(i + 4)) * taper,
            way: Vec3 = [
              -0.35 + (noise(i + 1) - 0.5) * 0.7,
              0.35 + up,
              side * (1.1 - up * 0.8) + (noise(i + 2) - 0.5) * 0.5,
            ];
          horn(
            root,
            way,
            length,
            (q) =>
              c.radius *
              taper *
              (0.7 + 0.45 * Math.sin(q * 2.6)) *
              (1 - q ** 6 * 0.75),
            c.paint,
            [-0.22, 0.12, 0],
            Move.cerata,
            i * 1.3,
            n(14),
            n(8),
          );
        }
    }
  }
  // the two trailing lobes of a headshield slug
  const tails = f.tails;
  if (tails)
    for (const side of [1, -1]) {
      const from: Vec3 = [-0.36, f.height * 0.45, side * tails.apart * 0.5],
        to: Vec3 = [
          -0.36 - tails.length,
          f.height * 0.3,
          side * (tails.apart * 0.5 + tails.length * 0.28),
        ];
      b.tube(
        (t) => [
          from[0] + (to[0] - from[0]) * t,
          from[1] + (to[1] - from[1]) * t + Math.sin(t * Math.PI) * 0.03,
          from[2] + (to[2] - from[2]) * t,
        ],
        (t) => tails.radius * (1 - 0.8 * t),
        hi ? 20 : 8,
        hi ? 10 : 5,
        (t, a, p) => ({
          c: colourAt(tails.paint, {
            s: t,
            t: a,
            ds: tails.length,
            dt: tails.radius * 3.14,
            p,
          }),
          gloss: 0.6,
          move: Move.sway,
          weight: t * 0.6,
          phase: side,
        }),
        0.6,
      );
    }
  return b.build();
}
