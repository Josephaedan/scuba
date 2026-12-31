// Fish mesh and outline generated from each species anatomy.
import type { Vec3, Vec } from "../maths/types";
import type { Fish } from "./base";
import type { Curve } from "./types";
import { ray, tips } from "./graphic";
import { hex } from "../maths/colour";
import { clamp } from "../maths/util";
import { add, cross, dot, len, norm, sub } from "../maths/vec";

/* ---- anatomy to mesh ---- */
// smooth curve through [position, value] pairs without overshoot
export const curve = (P: Curve): ((x: number) => number) => {
  const n = P.length,
    g = (j: number) => (P[j + 1][1] - P[j][1]) / (P[j + 1][0] - P[j][0]),
    // the slope at each point, worked out once
    slope = P.map((_, j) => {
      if (n < 2) return 0;
      if (j === 0) return g(0);
      if (j === n - 1) return g(n - 2);
      const a = g(j - 1),
        b = g(j);
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    });
  return (x: number): number => {
    if (x <= P[0][0]) return P[0][1];
    if (x >= P[n - 1][0]) return P[n - 1][1];
    let i = 0;
    while (x > P[i + 1][0]) i++;
    const h = P[i + 1][0] - P[i][0],
      t = (x - P[i][0]) / h,
      t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * P[i][1] +
      (t3 - 2 * t2 + t) * h * slope[i] +
      (3 * t2 - 2 * t3) * P[i + 1][1] +
      (t3 - t2) * h * slope[i + 1]
    );
  };
};
export const even = (a: readonly number[], t: number): number => {
  const x = clamp(t, 0, 1) * (a.length - 1),
    i = Math.min(a.length - 2, x | 0),
    f = x - i;
  return a.length < 2
    ? a[0]
    : a[i] + (a[i + 1] - a[i]) * (f * f * (3 - 2 * f) * 0.5 + f * 0.5);
};
export function anatomy(F: Fish) {
  const T = curve(F.top),
    B = curve(F.bot),
    Wd = curve(F.wid),
    cap = (s: number) => {
      const k = 1 - Math.min(1, s / F.blunt);
      return Math.sqrt(Math.max(0, 1 - k * k));
    };
  // The mesh asks for the same section of the body many times over.
  const sections = new Map<number, Vec3>();
  const sec = (s: number): Readonly<Vec3> => {
    let found = sections.get(s);
    if (!found) {
      const c = cap(s),
        t = T(s),
        b = B(s),
        m = (t + b) / 2,
        r = ((t - b) / 2) * c;
      sections.set(s, (found = [m + r, m - r, Wd(s) * c]));
    }
    return found;
  };
  const pt = (s: number, a: number): Vec3 => {
    const [t, b, w] = sec(s),
      c = Math.cos(a),
      n = Math.sin(a),
      p = 2 / F.e,
      out = F.ridge ? 1 + F.ridge(s, a) : 1;
    return [
      0.5 - F.body * s,
      (t + b) / 2 + ((t - b) / 2) * Math.sign(c) * Math.abs(c) ** p * out,
      w * Math.sign(n) * Math.abs(n) ** p * out,
    ];
  };
  return { sec, pt };
}
type Vertex = [p: Vec3, n: Vec3, u: number, v: number];
/** A point of the hide at s along the body and the angle a about it, with its normal and texture position. */
function hide(A: ReturnType<typeof anatomy>, s: number, a: number): Vertex {
  const e = 0.004,
    s0 = Math.max(s, 0.002),
    x = sub(A.pt(Math.min(1, s0 + e), a), A.pt(Math.max(0.0005, s0 - e), a)),
    y = sub(A.pt(s0, a + 0.03), A.pt(s0, a - 0.03));
  let n = norm(cross(x, y));
  const c = A.sec(s0),
    o = [
      0,
      Math.cos(a) * (c[2] + 0.001),
      Math.sin(a) * ((c[0] - c[1]) / 2 + 0.001),
    ];
  if (dot(n, o) < 0) n = [-n[0], -n[1], -n[2]];
  if (s === 0) n = [1, 0, 0];
  return [A.pt(s, a), n, s, around(a)];
}
/** 0 up to 0, 1 from 1 on, and an S between. */
const ease = (x: number) => {
  const k = clamp(x, 0, 1);
  return k * k * (3 - 2 * k);
};
/** The two triangles of one square of a grid. */
const quad = (i: number, j: number) => [
  [i, j],
  [i + 1, j],
  [i + 1, j + 1],
  [i, j],
  [i + 1, j + 1],
  [i, j + 1],
];
export function buildFish(F: Fish, hi: boolean) {
  const V: number[] = [],
    A = anatomy(F),
    put = (p: Vec, n: Vec, u: number, v: number, r: number, w: number) =>
      V.push(p[0], p[1], p[2], n[0], n[1], n[2], u, v, r, w),
    // later species are many, so their near mesh is a little coarser
    later = F.tier > 0,
    RN = hi ? (F.body > 0.95 ? 90 : later ? 40 : 52) : F.body > 0.95 ? 24 : 14,
    // jaws need the columns about the body to fall on the lips, a quarter and three quarters round
    SG = hi ? (later || F.jaws ? 24 : 30) : 8;
  {
    // a fish with jaws has its head built apart, so its body starts at the corner of the mouth
    const from = F.jaws ? F.mouth.len : 0,
      S = (i: number) => from + (1 - from) * Math.pow(i / RN, 1.45),
      G: Vertex[][] = [];
    for (let i = 0; i <= RN; i++) {
      G.push([]);
      for (let j = 0; j <= SG; j++) {
        const g = hide(
          A,
          S(i),
          F.jaws ? jawAngle(F, F.mouth.len, j, SG) : (j / SG) * Math.PI * 2,
        );
        // exact, where around() is not quite: other fish keep the mesh they have always had
        if (!F.jaws) g[3] = 1 - Math.abs(1 - (j / SG) * 2);
        G[i].push(g);
      }
    }
    for (let i = 0; i < RN; i++)
      for (let j = 0; j < SG; j++)
        for (const [a, b] of quad(i, j)) {
          const g = G[a][b];
          put(g[0], g[1], g[2], g[3], 0, 0);
        }
  }
  const quadgrid = (
    NA: number,
    NB: number,
    P: (a: number, b: number) => Vec3,
    k: number,
    r: number,
    w?: (a: number, b: number) => number,
    /** How far along the fin paint from root to tip the grid reaches. */
    span = 1,
  ) => {
    const Pn = (a: number, b: number): Vec3 => {
      const e = 0.01,
        n = cross(
          sub(P(Math.min(1, a + e), b), P(Math.max(0, a - e), b)),
          sub(P(a, Math.min(1, b + e)), P(a, Math.max(0, b - e))),
        );
      return len(n) < 1e-12 ? [0, 0, 1] : norm(n);
    };
    // Each grid point is shared by up to six corners, so it is worked out once.
    const points: [Vec3, Vec3, number, number, number][] = [];
    for (let x = 0; x <= NA; x++)
      for (let y = 0; y <= NB; y++) {
        const a = x / NA,
          b = y / NB;
        points.push([
          P(a, b),
          Pn(a, b),
          b * span,
          (k + 0.04 + 0.92 * a) / 6,
          w ? w(a, b) : 0,
        ]);
      }
    for (let i = 0; i < NA; i++)
      for (let j = 0; j < NB; j++)
        for (const [x, y] of [
          [i, j],
          [i, j + 1],
          [i + 1, j + 1],
          [i, j],
          [i + 1, j + 1],
          [i + 1, j],
        ]) {
          const [p, n, u, v, move] = points[x * (NB + 1) + y];
          put(p, n, u, v, r, move);
        }
  };
  for (const f of F.fins) {
    const k = f.k;
    if (f.foil) {
      const o = f.foil,
        th = o.th || 0.007,
        cu = o.curve || 0.015;
      for (const side of o.side ? [1, -1] : [1]) {
        let r0, r1, t0, ax;
        if (o.tail) {
          const x = 0.5 - F.body,
            s = o.tail;
          r0 = [x + 0.03, s * 0.01, 0];
          r1 = [x - o.root! * 0.35, -s * 0.004, 0];
          r0[1] = s * Math.abs(A.sec(0.97)[s > 0 ? 0 : 1]) * (o.full ? 1 : 0.7);
          // a broad blade starts at the full depth of the tail stalk, with no notch under it
          if (o.full && s > 0) r1 = [x + 0.012, -Math.abs(A.sec(0.97)[1]), 0];
          t0 = [x + 0.02 + o.tip[0], o.tip[1], 0];
          ax = [0, 0, 1];
        } else if (o.side) {
          const a = Math.acos(clamp(o.y!, -1, 1)) * side,
            q = (s: number) => {
              const p = A.pt(s, a);
              p[2] *= 0.86;
              return p;
            };
          r0 = q(o.s![0]);
          r1 = q(o.s![1]);
          t0 = add(r0, [o.tip[0], o.tip[1], o.tip[2] * side]);
          ax = norm([0, 1, side * 0.35]);
        } else {
          const e = o.on === "top" ? 0 : 1,
            q = (s: number) => [0.5 - F.body * s, A.sec(s)[e] * 0.9, 0];
          r0 = q(o.s![0]);
          r1 = q(o.s![1]);
          t0 = add(r0, [o.tip[0], o.tip[1], 0]);
          ax = [0, 0, 1];
        }
        const cv = o.dir || [-1, 0],
          t1 = add(t0, [o.chord * cv[0], o.chord * cv[1], 0]),
          cd = sub(r1, r0),
          [lead, trail] = tips(
            F.ends,
            (b) => add(r0, sub(t0, r0), b),
            (b) => add(r1, sub(t1, r1), b),
          ),
          P =
            (z: number) =>
            (a: number, b: number): Vec3 => {
              const l = lead(b),
                q = trail(b),
                bow = Math.sin(Math.PI * Math.min(1, b)) * cu;
              const ho =
                1 -
                (o.full ? 0 : 0.34) *
                  Math.sin(Math.PI * Math.min(1, b * 1.02)) *
                  (F.ends || b < 0.9 ? 1 : (1 - b) * 10) -
                (o.notch ? 0.42 * Math.exp(-(((b - 0.8) / 0.05) ** 2)) : 0);
              let p = add(l, sub(q, l), a * ho);
              p = add(p, norm(cd), -bow);
              return add(
                p,
                ax,
                z *
                  th *
                  Math.sqrt(Math.max(0, a * (1 - a) * (1.35 - a))) *
                  1.9 *
                  Math.pow(1 - b * 0.93, 0.7),
              );
            };
        for (const z of [1, -1])
          quadgrid(
            hi ? 10 : 3,
            hi ? 14 : 4,
            P(z),
            k,
            3,
            o.side
              ? (a: number, b: number) => side * b * Math.abs(o.tip[2])
              : undefined,
            o.plain ? 0.7 : 1,
          );
      }
      continue;
    }
    if (f.k === 2) {
      const x = 0.5 - F.body + 0.012,
        [t, b] = A.sec(0.985),
        P = (a: number, q: number): Vec3 => {
          const g = f.ang[0] + (f.ang[1] - f.ang[0]) * a,
            l = even(f.l, a) * ray(F.ends, a, true);
          return [
            x - Math.cos(g) * l * q,
            b * 0.92 + (t - b) * 0.92 * a + Math.sin(g) * l * q,
            (hi ? 0.004 : 0.0) * Math.sin(a * Math.PI * 9) * q,
          ];
        };
      quadgrid(hi ? 28 : 8, hi ? 8 : 2, P, k, 1);
      continue;
    }
    if (f.on) {
      const e = f.on === "top" ? 0 : 1,
        sg = e ? -1 : 1,
        P = (a: number, q: number): Vec3 => {
          const s = f.s[0] + (f.s[1] - f.s[0]) * (f.pw ? Math.pow(a, f.pw) : a),
            l = even(f.h, a) * ray(F.ends, a, false),
            d = norm([-f.lean * (0.55 + 0.45 * a), sg, 0]),
            r = [0.5 - F.body * s, A.sec(s)[e] * 0.93, 0];
          const bend = q * q * l * 0.35 * f.lean;
          return [
            r[0] + d[0] * l * q - bend + (f.lead || 0) * 0,
            r[1] + d[1] * l * q,
            (hi ? 0.0025 : 0) * Math.sin(a * Math.PI * 11) * q,
          ];
        };
      quadgrid(
        hi ? Math.min(60, Math.max(18, f.rays * 2)) : 8,
        hi ? 6 : 2,
        P,
        k,
        1,
      );
      continue;
    }
    for (const side of [1, -1]) {
      const a0 = Math.acos(clamp(f.y, -1, 1)) * side,
        r = A.pt(f.s, a0),
        W = 0.1 * Math.max(...f.l) * 2;
      r[2] *= 0.93;
      const P = (a: number, q: number): Vec3 => {
        const g = f.ang[0] + (f.ang[1] - f.ang[0]) * a,
          l = even(f.l, a),
          ou = f.out;
        return [
          r[0] - Math.cos(g) * Math.cos(ou) * l * q,
          r[1] + (a - 0.5) * W + Math.sin(g) * l * q,
          r[2] +
            side *
              (Math.sin(ou) * l * q * (k === 3 ? 1 : 0.8) +
                (hi ? 0.003 : 0) * Math.sin(a * Math.PI * 8) * q),
        ];
      };
      quadgrid(
        hi ? 20 : 5,
        hi ? 8 : 2,
        P,
        k,
        1,
        k === 3
          ? (a: number, q: number) => side * q * Math.max(...f.l)
          : undefined,
      );
    }
  }
  // eyes: domes set into the head (above the mouth line, so on the upper jaw)
  const E = F.eye;
  for (const side of [1, -1]) {
    const a = Math.acos(clamp(E.y, -1, 1)) * side,
      p = A.pt(E.s, a),
      e = 0.01,
      n = norm(
        cross(
          sub(A.pt(E.s + e, a), A.pt(E.s - e, a)),
          sub(A.pt(E.s, a + 0.05), A.pt(E.s, a - 0.05)),
        ),
      ),
      N: Vec3 = n[2] * side < 0 ? [-n[0], -n[1], -n[2]] : n;
    eyeDome(put, hi, p, norm(add(N, [0.12, 0.05, 0])), E.r);
  }
  if (F.lips) lips(F, A, put, hi);
  if (F.horn) horn(F, A, put, hi);
  if (F.legs) legs(F, A, put, hi);
  if (F.sucker) sucker(F, A, put, hi);
  if (F.spikes) {
    const [count, length] = F.spikes;
    // spread over the body by the golden angle, the same on every visit
    for (let i = 0; i < (hi ? count : count / 4); i++) {
      const s = 0.16 + 0.78 * ((i + 0.5) / (hi ? count : count / 4)),
        a = i * 2.39996,
        p = A.pt(s, a),
        [t, b] = A.sec(s),
        out = norm([-0.55, p[1] - (t + b) / 2, p[2]]),
        l = length * (0.7 + 0.3 * Math.sin(i * 7.1));
      cone(put, p, add(p, out, l), length * 0.16, [s, s], a, 0);
    }
  }
  if (F.jaws) jaws(F, A, put, hi, SG);
  if (F.frills) frills(F, A, put, hi);
  if (F.lure) {
    // a thin rod leaning forward over the mouth, with a pale tuft in the colour of the belly
    const root = A.pt(F.eye.s * 0.6, 0),
      end = add(root, [F.lure * 0.45, F.lure * 0.9, 0]);
    cone(put, root, end, 0.004, [0, 0], 0, 0);
    for (const to of [
      [0.022, 0.008, 0],
      [0.006, 0.024, 0.008],
      [0.008, -0.004, -0.016],
    ])
      cone(put, end, add(end, to), 0.007, [0.5, 0.5], 3.14159, 0);
  }
  return new Float32Array(V);
}

/**
 * The angle of the lips about the body so far along it: the upper jaw is above it on both sides, the lower jaw
 * below. The lips ride high at the tip and low at the corner, so that from the front the upper lip is an arch.
 */
const lipAngle = (F: Fish, s = F.mouth.len) =>
  Math.acos(
    clamp(F.mouth.y + 0.25 - 0.5 * clamp(s / F.mouth.len, 0, 1), -1, 1),
  );

/** Column j of SG about a body with jaws. A quarter and three quarters of the way round lie on the lips. */
function jawAngle(F: Fish, s: number, j: number, SG: number): number {
  const lip = lipAngle(F, s),
    q = SG / 4;
  if (j <= q) return (lip * j) / q;
  if (j >= SG - q) return Math.PI * 2 - (lip * (SG - j)) / q;
  return lip + ((Math.PI - lip) * (j - q)) / q;
}

/**
 * A head with two jaws: the hide of each, the lining of the mouth, which curves into both and ends in a throat,
 * the skin of the cheeks, teeth along both lips and two tube nostrils. The lower jaw swings open about the
 * corner of the mouth. Its vertices carry how far they are in front of the corner, so that the shader can
 * swing it further to breathe.
 */
function jaws(
  F: Fish,
  A: ReturnType<typeof anatomy>,
  put: Put,
  hi: boolean,
  SG: number,
) {
  const len = F.mouth.len,
    hinge = A.pt(len, lipAngle(F)),
    NS = hi ? 16 : 6,
    NT = hi ? 12 : 4,
    along = (i: number) => len * Math.pow(i / NS, 1.3);
  /** How fully a section so far along swings with the lower jaw: not at all at the corner. */
  const swing = (s: number) => ease((len - s) / (len * 0.45));
  /** How much of the head's width the hide keeps: the lips are drawn in, inside the cheeks behind them. */
  const drawn = (s: number, a: number) => {
    const from = (Math.acos(Math.cos(a)) - lipAngle(F, s)) / 0.6;
    return 1 - 0.4 * ease((len - s) / (len * 0.35)) * Math.exp(-from * from);
  };
  const skin = (s: number, a: number) => {
    const g = hide(A, s, a);
    g[0] = [g[0][0], g[0][1], g[0][2] * drawn(s, a)];
    return g;
  };
  const turn = (v: Vec3, angle: number): Vec3 => [
    v[0] * Math.cos(angle) + v[1] * Math.sin(angle),
    v[1] * Math.cos(angle) - v[0] * Math.sin(angle),
    v[2],
  ];
  /** Puts a vertex of the section at s on the upper or the lower jaw. */
  const on =
    (lower: boolean): ((s: number) => Put) =>
    (s) =>
    (p, n, u, v, r) => {
      if (!lower) return put(p, n, u, v, r, 0);
      const angle = F.gape * swing(s),
        d = sub(p as Vec3, hinge);
      put(
        add(hinge, turn(d, angle)),
        turn(n as Vec3, angle),
        u,
        v,
        r,
        swing(s) * Math.max(0, d[0]),
      );
    };
  const upper = on(false),
    lower = on(true);

  // the hide of both jaws
  for (let i = 0; i < NS; i++)
    for (let j = 0; j < SG; j++) {
      const jaw = j >= SG / 4 && j < SG - SG / 4 ? lower : upper;
      for (const [a, b] of quad(i, j)) {
        const g = skin(along(a), jawAngle(F, along(a), b, SG));
        jaw(along(a))(g[0], g[1], g[2], g[3], 0, 0);
      }
    }

  // the lining: an arch into the upper jaw and a trough into the lower, from one lip to the other
  const lining = (s: number, t: number, top: boolean): Vec3 => {
    const [x, y, z] = A.pt(s, lipAngle(F, s)),
      [high, low] = A.sec(s),
      deep = top ? (high - y) * 0.6 : (low - y) * 0.7;
    return [x, y + deep * (1 - t * t), z * drawn(s, lipAngle(F, s)) * t];
  };
  // the lining is painted as the pelvic fins would be, darker the deeper it lies
  const inside: Put = (p, n, u, v) => put(p, n, u, v, 4, 0),
    depth = (s: number, t: number) =>
      clamp((s / len) * 0.8 + 0.3 * (1 - t * t), 0, 1),
    pelvic = (4 + 0.5) / 6;
  for (const top of [true, false]) {
    const jaw = top ? upper : lower;
    for (let i = 0; i < NS; i++)
      for (let j = 0; j < NT; j++)
        for (const [a, b] of quad(i, j)) {
          const s = along(a),
            t = (b / NT) * 2 - 1;
          jaw(s)(
            lining(s, t, top),
            norm([0, top ? -1 : 1, (top ? 0.9 : -0.9) * t]),
            depth(s, t),
            pelvic,
            4,
            0,
          );
        }
  }
  // the throat closes the lining behind the corner
  const deepest: Vec3 = [hinge[0] - F.body * len * 0.3, hinge[1], 0],
    rim = [true, false].flatMap((top) =>
      Array.from({ length: NT + 1 }, (_, j) => {
        const t = ((top ? j : NT - j) / NT) * 2 - 1;
        return { p: lining(len, t, top), u: depth(len, t) };
      }),
    );
  rim.forEach((a, i) => {
    const b = rim[(i + 1) % rim.length];
    for (const c of [a, b, { p: deepest, u: 1 }])
      inside(c.p, [1, 0, 0], c.u, pelvic, 4, 0);
  });

  // cheeks: skin grows from both lips towards the corner, where it closes the side of the mouth
  const shut = (s: number) => ease((s / len - 0.15) / 0.5);
  for (const side of [1, -1])
    for (const top of [true, false])
      for (let i = 0; i < NS; i++)
        for (const [a, b] of quad(i, 0)) {
          const s = along(a),
            [p, n, u, v] = skin(s, side * lipAngle(F, s));
          if (!b) {
            (top ? upper : lower)(s)(p, n, u, v, 0, 0);
            continue;
          }
          // the free edge reaches half way to the other lip
          const d = sub(p, hinge),
            below = add(hinge, turn(d, F.gape * swing(s))),
            k = shut(s) / 2,
            free = add(top ? p : below, sub(below, p), top ? k : -k),
            // painted as the hide a little further round: with one v along both edges the bumps have no slope
            round = lipAngle(F, s) + (top ? 0.3 : -0.3),
            lever = swing(s) * Math.max(0, d[0]);
          put(free, n, u, around(side * round), 0, lever * (top ? k : 1 - k));
        }

  // nostrils: two short tubes at the tip of the snout
  for (const side of [1, -1]) {
    const p = A.pt(0.006, side * 0.55);
    cone(put, p, add(p, [0.011, 0.007, side * 0.004]), 0.0028, [0, 0], 0, 0);
  }
  if (!hi) return;
  // small teeth, white in the colour the pectoral fins would have, standing just inside both lips
  for (const [jaw, down] of [
    [upper, -1],
    [lower, 1],
  ] as const)
    for (const side of [1, -1])
      for (let i = 0; i < 7; i++) {
        const s = len * (0.04 + 0.085 * i),
          long =
            len * F.body * 0.062 * (i % 2 ? 0.6 : 1) * (1 - (s / len) * 0.5),
          base = A.pt(s, side * lipAngle(F, s));
        base[2] *= drawn(s, lipAngle(F, s)) * 0.86;
        cone(
          (p, n) => jaw(s)(p, n, 0.5, (3 + 0.5) / 6, 3, 0),
          base,
          add(base, [-long * 0.25, down * long, -side * long * 0.15]),
          long * 0.22,
          [0, 0],
          0,
          0,
        );
      }
}

/** Two fleshy rolls on each side of the head, one above the painted mouth line and one below it. */
function lips(F: Fish, A: ReturnType<typeof anatomy>, put: Put, hi: boolean) {
  const NS = hi ? 12 : 4,
    NR = hi ? 10 : 4,
    end = F.mouth.len * 0.72;
  for (const side of [1, -1])
    for (const [off, thick] of [
      [0.5, 1],
      [-0.48, 0.85],
    ]) {
      const at = (t: number) => {
        const s = 0.006 + (end - 0.006) * t,
          a =
            Math.acos(clamp(F.mouth.y + off * (1 - 0.6 * t) - 0.9 * s, -1, 1)) *
            side,
          r = F.lips * thick * Math.sqrt(Math.max(0.04, 1 - t ** 3)),
          p = A.pt(s, a),
          [high, low] = A.sec(s),
          out = norm([0.15, p[1] - (high + low) / 2, p[2]]);
        const q = add(p, out, r * 0.3);
        // the rolls of the two sides close on the middle in front
        q[2] *= 0.1 + 0.65 * ease(t * 2.2);
        return { s, a, r, p: q };
      };
      const ring = (i: number, j: number): [Vec3, Vec3, number, number] => {
        const t = i / NS,
          here = at(t),
          along = norm(
            sub(at(Math.min(1, t + 0.05)).p, at(Math.max(0, t - 0.05)).p),
          ),
          x = norm(cross(along, [0, 1, 0])),
          y = cross(x, along),
          g = (j / NR) * Math.PI * 2,
          n = add(add([0, 0, 0], x, Math.cos(g)), y, Math.sin(g));
        return [add(here.p, n, here.r), n, here.s, around(here.a)];
      };
      for (let i = 0; i < NS; i++)
        for (let j = 0; j < NR; j++)
          for (const [a, b] of quad(i, j)) {
            const [p, n, u, v] = ring(a, b);
            put(p, n, u, v, 0, 0);
          }
      // rounded off in front, where the two sides meet
      const front = at(0),
        nose = norm(sub(front.p, at(0.1).p)),
        tip = add(front.p, nose, front.r * 0.8);
      for (let j = 0; j < NR; j++)
        for (const [p, n, u, v] of [ring(0, j), ring(0, j + 1)].concat([
          [tip, nose, front.s, around(front.a)],
        ]))
          put(p, n, u, v, 0, 0);
    }
}

/** A round tapering horn from the forehead, just ahead of the eye, pointing forward: a unicornfish's. */
function horn(F: Fish, A: ReturnType<typeof anatomy>, put: Put, hi: boolean) {
  const s = F.eye.s * 0.72,
    top = A.pt(s, 0),
    root: Vec3 = [top[0] - 0.012, top[1] - 0.016, 0],
    tip: Vec3 = [top[0] + F.horn, top[1] + 0.004, 0],
    NS = hi ? 8 : 3,
    NR = hi ? 10 : 5;
  const ring = (i: number, j: number): [Vec3, Vec3, number, number] => {
    const t = i / NS,
      g = (j / NR) * Math.PI * 2,
      // thick where it leaves the head, blunt at the end
      r = 0.026 * (1 - t) ** 1.6 + 0.0085 * Math.sqrt(1 - t ** 6),
      c = add(root, sub(tip, root), t),
      n: Vec3 = [0.25, Math.cos(g), Math.sin(g)];
    return [
      [c[0], c[1] + Math.cos(g) * r, c[2] + Math.sin(g) * r * 0.8],
      norm(n),
      // painted as the back of the head
      s - 0.02 * t,
      0.02 + 0.12 * (0.5 - 0.5 * Math.cos(g)),
    ];
  };
  for (let i = 0; i < NS; i++)
    for (let j = 0; j < NR; j++)
      for (const [a, b] of quad(i, j)) {
        const [p, n, u, v] = ring(a, b);
        put(p, n, u, v, 0, 0);
      }
  for (let j = 0; j < NR; j++)
    for (const [p, n, u, v] of [ring(NS, j), ring(NS, j + 1)].concat([
      [add(tip, [0.004, 0, 0]), [1, 0, 0], s - 0.02, 0.08],
    ]))
      put(p, n, u, v, 0, 0);
}

/**
 * A sharksucker's disc: a flat oval pad on the head with a raised rim and two rows of slanted slats. It is
 * painted as fins are, the pad in the pelvic fins' colour and the rim and slats in the pectorals'.
 */
function sucker(F: Fish, A: ReturnType<typeof anatomy>, put: Put, hi: boolean) {
  const [from, to] = F.sucker!,
    NS = hi ? 24 : 6;
  /** A point on the disc: t along it from front to back, x across it from -1 to 1, raised by h. */
  const at = (t: number, x: number, h: number): Vec3 => {
    const s = from + (to - from) * t,
      half = A.sec(s)[2] * 0.82 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 4));
    return [0.5 - F.body * s, A.sec(s)[0] + h - 0.004 * x * x, x * half];
  };
  const face = (p: Vec3[], k: number) => {
    const n = norm(cross(sub(p[1], p[0]), sub(p[2], p[0]))),
      up: Vec3 = n[1] < 0 ? [-n[0], -n[1], -n[2]] : n;
    for (const i of [0, 1, 2, 0, 2, 3])
      put(p[i], up, 0.35, (k + 0.5) / 6, 3, 0);
  };
  for (let i = 0; i < NS; i++) {
    const a = i / NS,
      b = (i + 1) / NS;
    face(
      [at(a, -1, 0.005), at(a, 1, 0.005), at(b, 1, 0.005), at(b, -1, 0.005)],
      4,
    );
    for (const side of [-1, 1]) {
      // the rim, down to the hide
      face(
        [
          at(a, side, 0.009),
          at(b, side, 0.009),
          at(b, side * 1.12, -0.003),
          at(a, side * 1.12, -0.003),
        ],
        3,
      );
      face(
        [
          at(a, side * 0.86, 0.005),
          at(b, side * 0.86, 0.005),
          at(b, side, 0.009),
          at(a, side, 0.009),
        ],
        3,
      );
    }
  }
  if (!hi) return;
  const slats = 19;
  for (let i = 1; i < slats; i++) {
    const t = i / slats;
    for (const side of [-1, 1])
      face(
        [
          at(t, side * 0.08, 0.0085),
          at(t + 0.028, side * 0.82, 0.0085),
          at(t + 0.052, side * 0.82, 0.0055),
          at(t + 0.024, side * 0.08, 0.0055),
        ],
        3,
      );
  }
}

/**
 * A frogfish's limbs: each pectoral fin an arm with an elbow, ending in a broad hand of fingers laid on the
 * ground, and each pelvic fin a short foot under the chin. All are painted as the flank is.
 */
function legs(F: Fish, A: ReturnType<typeof anatomy>, put: Put, hi: boolean) {
  const NR = hi ? 10 : 5,
    NS = hi ? 5 : 2;
  /** A round tube from p to q, its radius going from r to t. With a part it is painted as that fin is. */
  const tube = (
    p: Vec3,
    q: Vec3,
    r: number,
    t: number,
    s: number,
    fin?: number,
  ) => {
    const d = norm(sub(q, p)),
      x = norm(cross(d, [0, 0, 1])),
      y = cross(d, x);
    const ring = (i: number, j: number): [Vec3, Vec3, number, number] => {
      const k = i / NS,
        g = (j / NR) * Math.PI * 2,
        n = add(add([0, 0, 0], x, Math.cos(g)), y, Math.sin(g)),
        // rounded off at both ends
        round = r + (t - r) * k;
      return [
        add(add(p, sub(q, p), k), n, round),
        n,
        s + 0.1 * k,
        0.45 + 0.25 * Math.abs(Math.cos(g)),
      ];
    };
    for (let i = 0; i < NS; i++)
      for (let j = 0; j < NR; j++)
        for (const [a, b] of quad(i, j)) {
          point(ring(a, b));
        }
    for (let j = 0; j < NR; j++)
      for (const v of [ring(NS, j), ring(NS, j + 1)].concat([
        [add(q, d, t * 0.8), d, s + 0.1, 0.55],
      ]))
        point(v);
    function point([pt, n, u, v]: [Vec3, Vec3, number, number]) {
      if (fin === undefined) put(pt, n, u, v, 0, 0);
      else put(pt, n, 0.3, (fin + 0.5) / 6, 3, 0);
    }
  };
  // the mouth: two thick lips arching down to the corners on each side of the face, dark between them
  for (const side of [1, -1])
    for (const [drop, thick, fin] of [
      [0, 0.022, undefined],
      [0.17, 0.009, 4],
      [0.36, 0.024, undefined],
    ]) {
      const at = (t: number) => {
        const s = 0.012 + 0.135 * t,
          y = 0.42 - 0.62 * t * t - drop!,
          p = A.pt(s, Math.acos(clamp(y, -1, 1)) * side);
        p[2] *= 1.02;
        return add(p, [0.008 * (1 - t), 0, side * 0.008 * t]);
      };
      const n = hi ? 6 : 2;
      for (let i = 0; i < n; i++)
        tube(
          at(i / n),
          at((i + 1) / n),
          thick! * (1 - (0.35 * i) / n),
          thick! * (1 - (0.35 * (i + 1)) / n),
          0.3,
          fin,
        );
    }
  // the second and third spines of the back are thick knobs on the head
  for (const [s, tall] of [
    [0.19, 0.055],
    [0.3, 0.065],
  ]) {
    const root = A.pt(s, 0);
    tube(
      add(root, [0, -0.02, 0]),
      add(root, [-0.02, tall * 0.7, 0]),
      0.028,
      0.017,
      s,
    );
  }
  // the lure's bait, a pale tuft at the end of the rod (buildFish), in the pectorals' colour
  const bait = add(A.pt(F.eye.s * 0.6, 0), [F.lure * 0.45, F.lure * 0.9, 0]);
  for (let i = 0; i < 7; i++) {
    const g = i * 0.9;
    tube(
      bait,
      add(bait, [
        0.028 * Math.cos(g),
        0.022 * Math.sin(g),
        0.012 * (i % 3) - 0.012,
      ]),
      0.01,
      0.004,
      0.3,
      3,
    );
  }
  for (const side of [1, -1]) {
    // the arm: out and back from the flank to the elbow, then forward and down to the wrist
    const shoulder = A.pt(0.5, side * 1.95),
      elbow = add(shoulder, [-0.085, -0.045, side * 0.075]),
      wrist = add(elbow, [0.035, -0.085, side * 0.02]);
    shoulder[2] *= 0.75;
    tube(shoulder, elbow, 0.07, 0.042, 0.5);
    tube(elbow, wrist, 0.044, 0.038, 0.55);
    for (let i = 0; i < 5; i++) {
      const g = (i - 2) * 0.42,
        end = add(wrist, [
          0.085 * Math.cos(g),
          -0.022,
          side * (0.012 + 0.07 * Math.sin(g)),
        ]);
      tube(wrist, end, 0.027, 0.012, 0.6);
    }
    // the foot under the chin
    const hip = A.pt(0.22, side * 2.6),
      ankle = add(hip, [0.015, -0.06, side * 0.035]);
    hip[1] += 0.02;
    tube(hip, ankle, 0.044, 0.028, 0.2);
    for (let i = 0; i < 4; i++) {
      const g = (i - 1.5) * 0.45;
      tube(
        ankle,
        add(ankle, [
          0.06 * Math.cos(g),
          -0.015,
          side * (0.008 + 0.05 * Math.sin(g)),
        ]),
        0.015,
        0.006,
        0.25,
      );
    }
  }
}

/** Ragged, forked flaps of skin all over the body, the same on every visit. */
function frills(F: Fish, A: ReturnType<typeof anatomy>, put: Put, hi: boolean) {
  const n = hi ? F.frills : F.frills / 3;
  for (let i = 0; i < n; i++) {
    const s = 0.03 + 0.94 * ((i + 0.5) / n),
      a = i * 2.39996,
      p = A.pt(s, a),
      [t, b] = A.sec(s),
      round = norm([0, p[1] - (t + b) / 2 + 1e-4, p[2]]),
      out = norm(add(round, [Math.sin(i * 5.3) * 0.5, 0, 0])),
      along = norm(sub(A.pt(Math.min(1, s + 0.035), a), p)),
      l = 0.05 * (0.65 + 0.35 * Math.sin(i * 7.1)),
      face = norm(cross(along, out)),
      u = clamp(s, 0, 1),
      v = around(a),
      /** A point of the flap: so far out from the hide, and so far along the body. */
      at = (o: number, x: number) => add(add(p, out, l * o), along, l * x);
    // a narrow stalk that widens and splits into three ragged tips
    const root = [at(0, -0.14), at(0, 0.14)],
      wide = [at(0.6, -0.26), at(0.6, 0.26)],
      middle = at(0.6, 0);
    for (const corner of [
      ...[root[0], root[1], wide[1]],
      ...[root[0], wide[1], wide[0]],
      ...[wide[0], middle, at(0.95, -0.44)],
      ...[at(0.6, -0.13), at(0.6, 0.13), at(1.1, 0.04)],
      ...[middle, wide[1], at(0.88, 0.46)],
    ])
      put(corner, face, u, v, 0, 0);
  }
}

/** Adds one vertex: position, normal, texture position, the part it belongs to and how it moves. */
export type Put = (
  p: Vec,
  n: Vec,
  u: number,
  v: number,
  r: number,
  w: number,
) => void;

/** Height on the skin texture (0 back, 1 belly) of the angle a about the body. */
export const around = (a: number) =>
  1 - Math.abs(1 - ((((a / 6.28318) % 1) + 1) % 1) * 2);

/** A pointed spine or arm tip from base to tip, painted with the hide between two positions along the body. */
export function cone(
  put: Put,
  base: Vec,
  tip: Vec,
  radius: number,
  [u0, u1]: [number, number],
  angle: number,
  w: number,
): void {
  const d = norm(sub(tip, base)),
    x = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
    y = cross(d, x);
  const ring = (i: number): Vec3 => {
    const g = i * 2.0944;
    return add(add([0, 0, 0], x, Math.cos(g)), y, Math.sin(g));
  };
  for (let i = 0; i < 3; i++) {
    const a = ring(i),
      b = ring(i + 1);
    put(add(base, a, radius), a, u0, around(angle + i), 0, 0);
    put(add(base, b, radius), b, u0, around(angle + i + 1), 0, 0);
    put(tip, d, u1, around(angle + i + 0.5), 0, w);
  }
}

/** An eye of radius r set into the surface at p, looking along D. A flat eye has its slit pupil across. */
export function eyeDome(
  put: Put,
  hi: boolean,
  p: Vec,
  D: Vec3,
  r: number,
  across = false,
): void {
  const U = norm(cross(D, [1, 0, 0])),
    X = norm(cross(U, D)),
    c = add(p, D, -r * 0.52),
    nr = hi ? 9 : 2,
    ns = hi ? 22 : 6,
    Pe = (i: number, j: number): [Vec3, Vec3, number, number] => {
      const t = (i / nr) * 1.25,
        g = (j / ns) * 6.28318,
        d = add(
          add(
            D.map((x) => x * Math.cos(t)),
            X,
            Math.sin(t) * Math.cos(g),
          ),
          U,
          Math.sin(t) * Math.sin(g),
        ),
        ex = Math.sin(t) * Math.cos(g),
        ey = Math.sin(t) * Math.sin(g);
      return [add(c, d, r), d, across ? ey : ex, across ? ex : ey];
    };
  for (let i = 0; i < nr; i++)
    for (let j = 0; j < ns; j++)
      for (const [x, y] of [
        [i, j],
        [i + 1, j],
        [i + 1, j + 1],
        [i, j],
        [i + 1, j + 1],
        [i, j + 1],
      ]) {
        const q = Pe(x, y);
        put(q[0], q[1], q[2], q[3], 2, 0);
      }
}

// per-species numbers the shaders need, and the outline the painter needs
// A dive with no species still needs a buffer that is not empty.
export const fishParams = (zoo: Fish[]) =>
  zoo.length === 0
    ? new Float32Array(32)
    : new Float32Array(
        zoo.flatMap((F) => {
          const s = F.swim,
            E = F.eye,
            M = F.mouth,
            ry = (k: number) => F.fins.find((f) => f.k === k)?.rays || 12;
          return [
            s.a0,
            s.a1,
            s.pow,
            s.k,
            s.flap,
            s.rate,
            F.puff || 0,
            F.body,
            F.scales,
            F.gill,
            M.len,
            M.y,
            E.s,
            E.y,
            E.pupil,
            F.strips ? 2 : E.slit || 0,
            ...hex(E.iris),
            E.r,
            ry(0),
            ry(1),
            ry(2),
            ry(3),
            ry(4),
            ry(5),
            F.fins.find((f) => f.web)?.web || 0,
            F.web3 || 0,
            F.relief,
            M.from || 0,
            M.beak || 0,
            F.motion,
          ];
        }),
      );
export const fishOutline = (zoo: Fish[]) =>
  zoo.length === 0
    ? new Float32Array(512)
    : new Float32Array(
        zoo.flatMap((F) => {
          const A = anatomy(F);
          return Array.from({ length: 128 }, (_, i) => [
            ...A.sec(i / 127),
            F.e,
          ]).flat();
        }),
      );

/** The near and the far mesh of a species. */
export const speciesMeshes = (F: Fish): [Float32Array, Float32Array] => {
  const make = (hi: boolean) => (F.build ? F.build(hi) : buildFish(F, hi));
  return [make(true), make(false)];
};
