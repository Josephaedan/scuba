// Fish mesh and outline generated from each species anatomy.
import type { Vec3, Vec } from "../maths/types";
import type { Fish } from "./base";
import type { Curve } from "./types";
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
      // a gaping mouth drops everything below the mouth line, most at the tip
      open =
        F.gape && s < F.mouth.len && c < F.mouth.y
          ? F.gape * (1 - s / F.mouth.len)
          : 0,
      out = F.ridge ? 1 + F.ridge(s, a) : 1;
    return [
      0.5 - F.body * s,
      (t + b) / 2 +
        ((t - b) / 2) * Math.sign(c) * Math.abs(c) ** p * out -
        open,
      w * Math.sign(n) * Math.abs(n) ** p * out,
    ];
  };
  return { sec, pt };
}
export function buildFish(F: Fish, hi: boolean) {
  const V: number[] = [],
    A = anatomy(F),
    put = (p: Vec, n: Vec, u: number, v: number, r: number, w: number) =>
      V.push(p[0], p[1], p[2], n[0], n[1], n[2], u, v, r, w),
    // later species are many, so their near mesh is a little coarser
    later = F.tier > 0,
    RN = hi ? (F.body > 0.95 ? 90 : later ? 40 : 52) : F.body > 0.95 ? 24 : 14,
    SG = hi ? (later ? 24 : 30) : 8;
  {
    const open = (j: number) => Math.cos((j / SG) * Math.PI * 2) < F.mouth.y,
      S = (i: number) => Math.pow(i / RN, 1.45),
      G: [Vec3, Vec3, number, number][][] = [];
    for (let i = 0; i <= RN; i++) {
      G.push([]);
      for (let j = 0; j <= SG; j++) {
        const s = S(i),
          a = (j / SG) * Math.PI * 2,
          e = 0.004,
          s0 = Math.max(s, 0.002),
          x = sub(
            A.pt(Math.min(1, s0 + e), a),
            A.pt(Math.max(0.0005, s0 - e), a),
          ),
          y = sub(A.pt(s0, a + 0.03), A.pt(s0, a - 0.03));
        let n = norm(cross(x, y));
        const c = A.sec(s0),
          o = [
            0,
            Math.cos(a) * (c[2] + 0.001),
            Math.sin(a) * ((c[0] - c[1]) / 2 + 0.001),
          ];
        if (dot(n, o) < 0) n = [-n[0], -n[1], -n[2]];
        if (i === 0) n = [1, 0, 0];
        G[i].push([A.pt(s, a), n, s, 1 - Math.abs(1 - (j / SG) * 2)]);
      }
      // the lips meet at the corner of a gaping mouth, so that it opens as a wedge
      const s = S(i);
      if (!F.jaws || s > F.mouth.len) continue;
      const shut = (s / F.mouth.len) ** 2;
      for (let j = 0; j < SG; j++) {
        if (open(j) === open(j + 1)) continue;
        const [low, high] = open(j) ? [j, j + 1] : [j + 1, j],
          [from, to] = [G[i][low][0], G[i][high][0]];
        G[i][low][0] = [
          from[0],
          from[1] + (to[1] - from[1]) * shut,
          from[2] + (to[2] - from[2]) * shut,
        ];
      }
    }
    for (let i = 0; i < RN; i++)
      for (let j = 0; j < SG; j++)
        for (const [a, b] of [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j],
          [i + 1, j + 1],
          [i, j + 1],
        ]) {
          const g = G[a][b];
          // What is stretched between the lips of a gaping mouth is its dark inside, drawn in the colour
          // the pelvic fins would have.
          if (F.jaws && S(i + 1) <= F.mouth.len && open(j) !== open(j + 1))
            put(g[0], g[1], 0.3, (4 + 0.5) / 6, 3, 0);
          else put(g[0], g[1], g[2], g[3], 0, 0);
        }
  }
  const quadgrid = (
    NA: number,
    NB: number,
    P: (a: number, b: number) => Vec3,
    k: number,
    r: number,
    w?: (a: number, b: number) => number,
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
          b,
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
          r0[1] = s * Math.abs(A.sec(0.97)[s > 0 ? 0 : 1]) * 0.7;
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
          P =
            (z: number) =>
            (a: number, b: number): Vec3 => {
              const l = add(r0, sub(t0, r0), b),
                q = add(r1, sub(t1, r1), b),
                bow = Math.sin(Math.PI * Math.min(1, b)) * cu;
              const ho =
                1 -
                0.34 *
                  Math.sin(Math.PI * Math.min(1, b * 1.02)) *
                  (b < 0.9 ? 1 : (1 - b) * 10) -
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
          );
      }
      continue;
    }
    if (f.k === 2) {
      const x = 0.5 - F.body + 0.012,
        [t, b] = A.sec(0.985),
        P = (a: number, q: number): Vec3 => {
          const g = f.ang[0] + (f.ang[1] - f.ang[0]) * a,
            l = even(f.l, a);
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
            l = even(f.h, a),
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
  // eyes: domes set into the head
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
  if (F.jaws) jaws(F, A, put, hi);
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

/** Two tube nostrils at the tip of the snout, and a row of teeth along each lip. */
function jaws(F: Fish, A: ReturnType<typeof anatomy>, put: Put, hi: boolean) {
  const lip = Math.acos(clamp(F.mouth.y, -1, 1));
  for (const side of [1, -1]) {
    const p = A.pt(0.006, side * 0.55);
    cone(put, p, add(p, [0.011, 0.007, side * 0.004]), 0.0028, [0, 0], 0, 0);
    if (!hi) continue;
    // white, in the colour the pectoral fins would have
    const tooth: Put = (q, n) => put(q, n, 0.5, (3 + 0.5) / 6, 3, 0);
    for (let i = 0; i < 6; i++) {
      const s = F.mouth.len * (0.1 + 0.12 * i),
        long = F.gape * 0.55 * (1 - s / F.mouth.len) * (i % 2 ? 0.7 : 1);
      // one row hangs from the upper lip and one stands on the lower
      for (const [a, up] of [
        [lip - 0.2, -1],
        [lip + 0.22, 1],
      ]) {
        const base = A.pt(s, side * a);
        base[2] *= 0.94;
        cone(tooth, base, add(base, [0, up * long, 0]), 0.003, [0, 0], 0, 0);
      }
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
            E.slit || 0,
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
