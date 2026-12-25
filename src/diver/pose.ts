// Diver pose: frog kick, rotation helpers and the per-frame bone pose.
import type { Mat3, Vec, Vec3 } from "../maths/types";
import { BN, FA, sd } from "./skeleton";
import { clamp } from "../maths/util";
import { add, cross, dot, norm, sub } from "../maths/vec";
import type { SwimState } from "../swim/swim";

/** One key of the frog kick: its time, then the directions of thigh, shin, fin blade and sole. */
export type FrogKey = [number, Vec3, Vec3, Vec3, Vec3];

/** The posed diver: the state the pose keeps between frames, the bone buffer, and the torch and fin tip. */
export interface DiverRig {
  flex: number[];
  lk: number[][][];
  ft: number[][];
  yaw: number;
  pit: number;
  roll: number;
  ph: number;
  go: number;
  lamp: number[];
  mouth: number[];
  back: number[];
  aim?: number[];
  feet?: number[];
  ldir?: number[];
  sg?: number;
  tip: number[];
  out: Float32Array;
  pose(
    p: number[],
    q: SwimState,
    F: number[],
    aim: number[],
    dt: number,
    t: number,
  ): void;
}

/* Frog kick, right leg (the left mirrors it): time, then directions for thigh, shin, fin blade and sole.
   Glide with legs long, draw the heels up, turn the feet out, sweep round and back, and finish sole to sole. */
export const FROG: FrogKey[] = [
  [
    0.0,
    [0.085, -1, -0.03],
    [0.03, -1, 0.16],
    [0.13, -1, 0.04],
    [-0.25, 0.03, 1],
  ],
  [0.32, [0.085, -1, -0.04], [0.03, -1, 0.2], [0.13, -1, 0.05], [0, 0.05, 1]],
  [0.54, [0.24, -0.9, -0.34], [0.1, -0.42, 0.9], [0.18, -1, 0.22], [0, 0.2, 1]],
  [
    0.66,
    [0.46, -0.82, -0.36],
    [0.4, -0.34, 0.85],
    [0.93, -0.3, 0.22],
    [0.1, -0.8, 0.6],
  ],
  [
    0.78,
    [0.4, -0.9, -0.2],
    [0.52, -0.72, 0.46],
    [0.8, -0.62, 0.1],
    [-0.52, -0.75, 0.4],
  ],
  [
    0.89,
    [0.21, -0.97, -0.08],
    [0.12, -0.98, 0.18],
    [0.14, -1, 0.05],
    [-0.92, -0.12, 0.38],
  ],
];
export const HOVER: Vec3[] = [
  [0.16, -0.93, -0.24],
  [0.1, -0.4, 0.91],
  [0.16, -1, 0.16],
  [0, 0.16, 1],
];
export const frog = (ph: number) => {
  const n = FROG.length;
  let i = n - 1;
  while (i && FROG[i][0] > ph) i--;
  const K = (k: number) => {
      const w = Math.floor(k / n),
        q = FROG[k - w * n];
      return { t: q[0] + w, q };
    },
    a = K(i - 1),
    b = K(i),
    c = K(i + 1),
    d = K(i + 2),
    h = c.t - b.t,
    u = (ph - b.t) / h,
    u2 = u * u,
    u3 = u2 * u;
  return ([1, 2, 3, 4] as const).map((j) =>
    [0, 1, 2].map((x) => {
      const m0 = ((c.q[j][x] - a.q[j][x]) / (c.t - a.t)) * h,
        m1 = ((d.q[j][x] - b.q[j][x]) / (d.t - b.t)) * h;
      return (
        (2 * u3 - 3 * u2 + 1) * b.q[j][x] +
        (u3 - 2 * u2 + u) * m0 +
        (3 * u2 - 2 * u3) * c.q[j][x] +
        (u3 - u2) * m1
      );
    }),
  );
};
// rotation taking unit vector a to b, as three columns
export const rotTo = (a: Vec, b: Vec): Mat3 => {
  const v = cross(a, b),
    c = dot(a, b),
    k = 1 / (1 + Math.max(c, -0.999));
  return [
    [c + v[0] * v[0] * k, v[2] + v[0] * v[1] * k, -v[1] + v[0] * v[2] * k],
    [-v[2] + v[0] * v[1] * k, c + v[1] * v[1] * k, v[0] + v[1] * v[2] * k],
    [v[1] + v[0] * v[2] * k, -v[0] + v[1] * v[2] * k, c + v[2] * v[2] * k],
  ];
};
export const mv = (M: Mat3, v: Vec): Vec3 => [
  M[0][0] * v[0] + M[1][0] * v[1] + M[2][0] * v[2],
  M[0][1] * v[0] + M[1][1] * v[1] + M[2][1] * v[2],
  M[0][2] * v[0] + M[1][2] * v[1] + M[2][2] * v[2],
];
export function makeDiver(
  p: number[],
  tank: number[],
  fin: number[],
  suit: number[],
  lead = true,
): DiverRig {
  const out = new Float32Array(14 * 16);
  const st: DiverRig = {
    flex: [0, 0],
    lk: [],
    ft: [],
    yaw: 0,
    pit: 0,
    roll: 0,
    ph: 0,
    go: 0,
    lamp: [...p],
    mouth: [...p],
    back: [0, 0, 1],
    tip: [],
    out,
    pose: () => {},
  };
  const I3: Mat3 = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  out.set([0, ...suit], 13 * 16);
  out.set([...fin, 0, ...tank, 0], 13 * 16 + 8);
  st.pose = (p, q, F, aim, dt, t) => {
    st.go = q.go;
    st.yaw = q.yaw;
    const tp = q.pit + 0.1 + 0.1 * (1 - st.go);
    st.pit += (tp - st.pit) * (1 - Math.exp(-dt * 6));
    st.roll +=
      (clamp(q.rate * 0.5, -0.45, 0.45) - st.roll) * (1 - Math.exp(-dt * 3));
    const surge = (st.sg =
      (st.sg || 0) +
      ((q.th ? Math.sign(q.th) : 0) - (st.sg || 0)) * (1 - Math.exp(-dt * 5)));
    const cy = Math.cos(st.yaw),
      sy = Math.sin(st.yaw),
      cp = Math.cos(st.pit),
      Y: Vec3 = [sy * cp, Math.sin(st.pit), -cy * cp],
      X0: Vec3 = [cy, 0, sy],
      Z0 = cross(X0, Y),
      cr = Math.cos(st.roll),
      sr = Math.sin(st.roll),
      X = add([X0[0] * cr, X0[1] * cr, X0[2] * cr], Z0, -sr),
      Z = add([Z0[0] * cr, Z0[1] * cr, Z0[2] * cr], X0, sr),
      W: Mat3 = [X, Y, Z],
      loc = (d: Vec): Vec3 => [dot(d, X), dot(d, Y), dot(d, Z)],
      org = sub(p, mv(W, [0, 0.3, 0]));
    st.back = Y;
    const R: Mat3[] = new Array<Mat3>(13),
      J: Vec3[] = new Array<Vec3>(13),
      set = (b: number, rot: Mat3, par?: number) => {
        R[b] = rot;
        J[b] =
          par === undefined
            ? BN[b]
            : add(J[par], mv(R[par], sub(BN[b], BN[par])));
      };
    const g = st.go,
      br = Math.sin(t * 1.256) * 0.02;
    set(0, I3);
    set(1, rotTo([0, 1, 0], norm([0, 1, 0.06 + br])), 0);
    let l = norm(loc(F));
    l = norm([
      clamp(l[0], -0.75, 0.75),
      clamp(l[1], -0.1, 0.93),
      Math.min(l[2], -0.28),
    ]);
    set(2, rotTo([0, 0, -1], l), 1);
    const rest = (a: number, b: number) => norm(sub(BN[b], BN[a])),
      sm = 1 - Math.exp(-dt * 16);
    for (const s of [-1, 1]) {
      const b = s < 0 ? 3 : 6,
        h = s < 0 ? 0 : 1,
        lg = q.legs[h],
        amt = g * lg.a,
        to = frog(lg.ph % 1).map((q, i) =>
          norm(
            q.map(
              (x, a) => (HOVER[i][a] + (x - HOVER[i][a]) * amt) * (a ? 1 : s),
            ),
          ),
        );
      to[1][2] += 0.05 * (1 - g) * Math.sin(t * 0.9 + s);
      const k = (st.lk[h] = st.lk[h]
        ? st.lk[h].map((q, i) => norm(add(q, sub(to[i], q), sm)))
        : to);
      set(b, rotTo(rest(b, b + 1), k[0]), 0);
      set(b + 1, rotTo(rest(b + 1, b + 2), k[1]), b);
      const y: Vec3 = [-k[2][0], -k[2][1], -k[2][2]],
        z = norm(add(k[3], y, -dot(k[3], y)));
      set(b + 2, [cross(y, z), y, z], b + 1);
      // the blade bends against the water it is pushing
      const tp = add(J[b + 2], y, -0.55),
        v = st.ft[h] && dt > 0 ? dot(sub(tp, st.ft[h]), z) / dt : 0;
      st.ft[h] = tp;
      st.flex[h] +=
        (clamp(-v * 0.42, -0.75, 0.75) - st.flex[h]) * (1 - Math.exp(-dt * 11));
      out[13 * 16 + h * 4] = st.flex[h];
    }

    const mx = (a: Vec, b: Vec, t: number): Vec3 =>
        norm(a.map((v, i) => v + (b[i] - v) * t)),
      zu = Math.max(q.z, 0),
      zd = Math.max(-q.z, 0),
      lh = (a: Vec, u: Vec, d: Vec): Vec3 => mx(mx(a, u, zu), d, zd);
    set(
      9,
      rotTo(
        rest(9, 10),
        lh(
          norm([-0.34, 0.3, -0.8 + 0.05 * surge]),
          [-0.62, -0.3, -0.7],
          [-0.55, 0.62, 0.5],
        ),
      ),
      1,
    );
    set(
      10,
      rotTo(
        sd(-1, FA),
        lh(
          norm([0.3, 0.9, -0.1 + 0.1 * surge]),
          [0.72, 0.62, -0.25],
          [0.1, 0.72, 0.68],
        ),
      ),
      9,
    );
    const ra = norm([0.42, 0.42, -0.66]);
    set(11, rotTo(rest(11, 12), ra), 1);
    const hand = add(add(J[1], mv(R[1], sub(BN[11], BN[1]))), ra, 0.295),
      wHand = add(org, mv(W, hand));
    if (!lead) {
      set(11, rotTo(rest(11, 12), norm([0.34, 0.3, -0.8 + 0.05 * surge])), 1);
    }
    let ad = lead
      ? norm(loc(sub(aim, wHand)))
      : norm([-0.3, 0.9, -0.1 + 0.1 * surge]);
    if (lead) ad = norm([ad[0], Math.max(ad[1], -0.15), ad[2]]);
    st.aim = st.aim
      ? norm(add(st.aim, sub(ad, st.aim), 1 - Math.exp(-dt * 9)))
      : ad;
    set(12, rotTo(FA, st.aim), 11);
    for (let b = 0; b < 13; b++) {
      const M = R[b].map((c: Vec) => mv(W, c)),
        T = add(org, mv(W, sub(J[b], mv(R[b], BN[b]))));
      out.set([...M[0], 0, ...M[1], 0, ...M[2], 0, ...T, 1], b * 16);
    }
    const wp = (b: number, q: Vec) =>
      add(org, mv(W, add(J[b], mv(R[b], sub(q, BN[b])))));
    st.lamp = wp(12, st.tip);
    st.mouth = wp(2, [0, 0.624, -0.12]);
    st.ldir = mv(W, st.aim);
    st.feet = add(org, mv(W, [0, -1.02, 0.05]));
  };
  return st;
}
