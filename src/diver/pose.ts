// Diver pose: frog kick, rotation helpers and the per-frame bone pose.
import { hypot2 } from "../maths/hypot";
import type { Mat3, Vec, Vec3 } from "../maths/types";
import { BN, FA, FOREARM, INFLATOR_REST_Z, sd } from "./skeleton";
import { clamp, ss } from "../maths/util";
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
  vent: number[];
  back: number[];
  inf: number;
  def: number;
  fill: number;
  aim?: number[];
  feet?: number[];
  ldir?: number[];
  sg?: number;
  /** 0 = frog kick (open water), 1 = flutter kick (tight space). */
  flutter: number;
  /** Hysteresis latch for tight-space kick selection. */
  tight: boolean;
  /** Seconds since `tight` last changed. */
  held: number;
  /** The flutter kick's angle so far, rad. Unset until the first pose. */
  beat?: number;
  /** Key world-space body check points (head, tank, shoulders, hips, knees, fin tips) for plate-clipping prevention. */
  bodyPoints: Vec3[];
  tip: number[];
  out: Float32Array;
  pose(
    p: number[],
    q: SwimState,
    F: number[],
    aim: number[],
    dt: number,
    t: number,
    room?: number,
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

/** Hysteresis thresholds (m past the real ±0.93 m frog-kick fin reach) for switching between frog and flutter kick. */
export const TIGHT_ENTER = 0.85;
export const TIGHT_EXIT = 1.15;
/** Seconds a kick is kept before the diver may change back: a bobbing diver does not switch to and fro. */
export const TIGHT_HOLD = 1.5;
/** Flutter kicks a second: hanging still, and under way. */
export const FLUTTER_HZ = { rest: 0.5, moving: 0.85 };
/* A foot turns out in a frog kick from the hip and the bent knee far more than from the ankle. These shares of the
   turn go to the thigh and to the shin (counted from the body, so the knee adds the difference); the ankle the rest. */
const TURN = { hip: 0.35, shin: 0.65 };

/** Measures clearance around the diver's real frog-kick fin sweep (±0.93 m left/right at the legs). */
export function tightRoom(
  smp: (p: number[]) => number,
  p: number[],
  yaw: number,
  pit: number,
): number {
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pit),
    back: Vec3 = [-sy * cp, -Math.sin(pit), cy * cp],
    right: Vec3 = [cy, 0, sy],
    legs = add(p, back, 1.35);
  return Math.min(
    smp(legs),
    smp(add(legs, right, -0.93)),
    smp(add(legs, right, 0.93)),
  );
}

/**
 * Narrow alternating flutter kick for one leg (mirrored by caller via `s`): small amplitude, nearly straight legs.
 * `beat` is the angle run through so far, rad: the caller adds it up, so a change of speed never makes it jump.
 */
export function flutter(beat: number, side: number): [Vec3, Vec3, Vec3, Vec3] {
  const phase = beat + (side > 0 ? Math.PI : 0);
  const hip = Math.sin(phase) * 0.16;
  const knee = Math.max(0, Math.sin(phase - 0.55)) * 0.18;
  const ankle = Math.sin(phase - 1.0) * 0.2;
  return [
    norm([0.075, -Math.cos(hip), Math.sin(hip)]),
    norm([0.06, -Math.cos(hip + knee), Math.sin(hip + knee)]),
    norm([0.05, -Math.cos(hip + knee + ankle), Math.sin(hip + knee + ankle)]),
    norm([0, Math.sin(hip + knee + ankle), Math.cos(hip + knee + ankle)]),
  ];
}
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
const mm = (A: Mat3, B: Mat3): Mat3 => [mv(A, B[0]), mv(A, B[1]), mv(A, B[2])];
/** Rotation by `a` radians about the unit vector `n`. */
const about = (n: Vec3, a: number): Mat3 => {
  const c = Math.cos(a),
    s = Math.sin(a),
    r = (v: Vec3) =>
      add(
        add([v[0] * c, v[1] * c, v[2] * c], cross(n, v), s),
        n,
        dot(n, v) * (1 - c),
      );
  return [r([1, 0, 0]), r([0, 1, 0]), r([0, 0, 1])];
};
/** How far `M` turns about the unit vector `n`, which must lie across x, once its swing of `n` is taken out. */
const twistAbout = (M: Mat3, n: Vec3): number => {
  const S = rotTo(n, mv(M, n)),
    u = mv(M, [1, 0, 0]),
    // the transpose of the swing undoes it
    v: Vec3 = [dot(S[0], u), dot(S[1], u), dot(S[2], u)];
  return Math.atan2(dot(v, cross(n, [1, 0, 0])), v[0]);
};
const scale = (v: Vec, k: number): Vec3 => [v[0] * k, v[1] * k, v[2] * k];
const FORWARD: Vec3 = [0, 1, 0];
/* How far the torch hand turns from straight ahead: right, left, up and down, in radians. Past these the shoulder
   or wrist of a real diver stops, and the body has to turn instead. */
const REACH = { right: 0.75, left: 0.85, up: 0.55, down: 1.1 };
/** The nearest direction to `d` the torch hand can hold. A target behind the diver is let go of, not reached for. */
export const reachable = (d: Vec): Vec3 => {
  const behind = Math.acos(clamp(d[1], -1, 1)),
    k = 1 - ss(1.75, 2.6, behind),
    az = clamp(
      Math.atan2(d[0], Math.max(d[1], 0.05)),
      -REACH.left,
      REACH.right,
    ),
    el = clamp(Math.atan2(d[2], hypot2(d[0], d[1])), -REACH.down, REACH.up),
    a = az * k,
    e = el * k;
  return [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e)];
};
/** Between a forearm and the bar its fist holds. A relaxed wrist makes about 55 degrees; it ends near 40 and 80. */
const GRIP_MIN = 0.78,
  GRIP_MAX = 1.25;
/** The axes of a fist round a bar along `bar`, on a forearm along `f`: y along the bar, z the way the fingers leave the palm. */
const fist = (bar: Vec3, f: Vec): Mat3 => {
  const z = norm(add(f, bar, -dot(f, bar)));
  return [cross(bar, z), bar, z];
};
/** From wrist to the middle of the bar: along the forearm, then from the palm out to the bar. */
const PALM = 0.06,
  PALM_TO_BAR = 0.022;
export function makeDiver(
  p: number[],
  tank: number[],
  fin: number[],
  suit: number[],
  lead = true,
): DiverRig {
  const out = new Float32Array(16 * 16);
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
    vent: [...p],
    back: [0, 0, 1],
    inf: 0,
    def: 0,
    fill: 0.32,
    flutter: 0,
    tight: false,
    held: TIGHT_HOLD,
    bodyPoints: [],
    tip: [],
    out,
    pose: () => {},
  };
  const I3: Mat3 = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  out.set([0, ...suit], 14 * 16);
  out.set([0, 0.32, 0, 0], 14 * 16 + 4);
  // the slot after the fin colour tells the shader that this diver's right hand is closed round a torch
  out.set([...fin, lead ? 1 : 0, ...tank, 0], 14 * 16 + 8);
  st.pose = (p, q, F, aim, dt, t, room) => {
    st.held += dt;
    let tight = st.tight;
    if (room === undefined || room > TIGHT_EXIT) tight = false;
    else if (room < TIGHT_ENTER) tight = true;
    if (tight !== st.tight && st.held >= TIGHT_HOLD) {
      st.tight = tight;
      st.held = 0;
    }
    const wantFlutter = st.tight ? 1 : 0;
    st.flutter += (wantFlutter - st.flutter) * (1 - Math.exp(-dt * 4.5));
    if (wantFlutter === 0 && st.flutter < 0.005) st.flutter = 0;
    if (wantFlutter === 1 && st.flutter > 0.995) st.flutter = 1;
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
    const R: Mat3[] = new Array<Mat3>(16),
      J: Vec3[] = new Array<Vec3>(16),
      set = (b: number, rot: Mat3, par?: number) => {
        R[b] = rot;
        J[b] =
          par === undefined
            ? BN[b]
            : add(J[par], mv(R[par], sub(BN[b], BN[par])));
      };
    const g = st.go,
      { rest: slow, moving: fast } = FLUTTER_HZ;
    // added up frame by frame: a rate times the clock would jump further the longer the dive had lasted
    st.beat =
      (st.beat ?? t * 2 * Math.PI * slow) +
      dt * 2 * Math.PI * (slow + (fast - slow) * g);
    const br = Math.sin(t * 1.256) * 0.02;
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
        amt = g * lg.a;
      const fl = st.flutter > 0 ? flutter(st.beat, s) : null;
      const to = frog(lg.ph % 1).map((fq, i) => {
        const base = fq.map(
          (x, a) => (HOVER[i][a] + (x - HOVER[i][a]) * amt) * (a ? 1 : s),
        );
        if (!fl) return norm(base);
        const fDir = fl[i].map((x, a) => x * (a ? 1 : s));
        return norm(base.map((x, a) => x + (fDir[a] - x) * st.flutter));
      });
      to[1][2] += 0.05 * (1 - g) * Math.sin(t * 0.9 + s);
      const k = (st.lk[h] = st.lk[h]
        ? st.lk[h].map((q, i) => norm(add(q, sub(to[i], q), sm)))
        : to);
      const y: Vec3 = [-k[2][0], -k[2][1], -k[2][2]],
        z = norm(add(k[3], y, -dot(k[3], y))),
        sole: Mat3 = [cross(y, z), y, z],
        thigh = rest(b, b + 1),
        shin = rest(b + 1, b + 2),
        bent = rotTo(shin, k[1]),
        // how far the foot is turned about the shin, as the shin lies before it turns too
        turn = twistAbout(
          mm(
            [
              [bent[0][0], bent[1][0], bent[2][0]],
              [bent[0][1], bent[1][1], bent[2][1]],
              [bent[0][2], bent[1][2], bent[2][2]],
            ],
            sole,
          ),
          shin,
        );
      set(b, mm(rotTo(thigh, k[0]), about(thigh, turn * TURN.hip)), 0);
      set(b + 1, mm(bent, about(shin, turn * TURN.shin)), b);
      set(b + 2, sole, b + 1);
      // the blade bends against the water it is pushing
      const tp = add(J[b + 2], y, -0.55),
        v = st.ft[h] && dt > 0 ? dot(sub(tp, st.ft[h]), z) / dt : 0;
      st.ft[h] = tp;
      st.flex[h] +=
        (clamp(-v * 0.42, -0.75, 0.75) - st.flex[h]) * (1 - Math.exp(-dt * 11));
      out[14 * 16 + h * 4] = st.flex[h];
    }

    // Real buoyancy state from swim.ts drives the BCD air cell fill (0 = empty, 1 = full).
    st.fill = clamp(0.32 + (q.b / 0.42) * 0.68, 0, 1);
    out[14 * 16 + 5] = st.fill;

    // Smooth inflate (Space: z > 0) and deflate (Ctrl: z < 0) reach transitions.
    // Fast release decay ensures nothing lingers at rest in first person.
    const wantInf = clamp(q.z, 0, 1);
    const wantDef = clamp(-q.z, 0, 1);
    const infK = 1 - Math.exp(-dt * (wantInf > st.inf ? 9 : 14));
    const defK = 1 - Math.exp(-dt * (wantDef > st.def ? 9 : 14));
    st.inf += (wantInf - st.inf) * infK;
    st.def += (wantDef - st.def) * defK;
    if (wantInf === 0 && st.inf < 0.015) st.inf = 0;
    if (wantDef === 0 && st.def < 0.015) st.def = 0;

    const mx = (a: Vec, b: Vec, t: number): Vec3 =>
        norm(a.map((v, i) => v + (b[i] - v) * t)),
      zu = st.inf,
      zd = st.def,
      lh = (a: Vec, u: Vec, d: Vec): Vec3 => mx(mx(a, u, zu), d, zd);
    // Left arm reaches in toward the front-left chest/strap on Space (inflate),
    // and raises the inflator cleanly beside/above the left shoulder on Ctrl (deflate).
    // Keeps the corrugated & LP hoses short and natural — never stretched across the face.
    const uaRest = norm([-0.34, 0.3, -0.8 + 0.05 * surge]);
    const faRest = norm([0.3, 0.9, -0.1 + 0.1 * surge]);
    const uaInf = norm([-0.55, 0.05, -0.83]);
    const faInf = norm([0.5, 0.7, 0.35]);
    const uaDef = norm([-0.58, 0.28, -0.58]);
    const faDef = norm([0.38, 0.52, 0.76]);
    set(9, rotTo(rest(9, 10), lh(uaRest, uaInf, uaDef)), 1);
    set(10, rotTo(sd(-1, FA), lh(faRest, faInf, faDef)), 9);
    // Bone 13: BCD power inflator head.
    // Clipped at chest at rest; follows the EXACT left hand PALM center on inflate and deflate
    // so the inflator lies inside the closed fist (never wrapped around the wrist).
    const infChest = add(
      J[1],
      mv(R[1], add(sub(BN[13], BN[1]), [0, 0, INFLATOR_REST_Z])),
    );
    const holdAmt = clamp(Math.max(zu, zd) * 2.6, 0, 1);
    out[14 * 16 + 6] = holdAmt;
    out[14 * 16 + 7] = zd;
    const bar = mx(
        mx([0, 1, 0], norm([-0.35, 0.75, 0.55]), zu),
        norm([-0.4, 0.78, 0.48]),
        zd,
      ),
      fore = mv(R[10], sd(-1, FA)),
      held = fist(bar, fore),
      // the left palm is on the other side of the bar from a right one
      leftPalm = add(
        add(add(J[10], fore, FOREARM), fore, PALM),
        held[0],
        -PALM_TO_BAR,
      ),
      up = rotTo([0, 1, 0], bar),
      // the turn about the bar that brings the inflator into the fist, taken up as the hand closes
      twist = Math.atan2(dot(held[2], up[0]), dot(held[2], up[2])) * holdAmt,
      tilt: Mat3 = [
        add(scale(up[0], Math.cos(twist)), up[2], -Math.sin(twist)),
        up[1],
        add(scale(up[2], Math.cos(twist)), up[0], Math.sin(twist)),
      ];
    // At rest it hangs from its hose, buttons lowest; the hand turns it upright.
    const over = Math.PI * (1 - holdAmt),
      co = Math.cos(over),
      si = Math.sin(over);
    R[13] = [mv(tilt, [co, si, 0]), mv(tilt, [-si, co, 0]), tilt[2]];
    J[13] = [
      infChest[0] + (leftPalm[0] - infChest[0]) * holdAmt,
      infChest[1] + (leftPalm[1] - infChest[1]) * holdAmt,
      infChest[2] + (leftPalm[2] - infChest[2]) * holdAmt,
    ];

    if (lead) {
      // The torch arm: forearm forward, down and a little inward, the fist closed round the torch, the beam ahead.
      // Shoulder, forearm and wrist each take a part of every turn, so that none of them is bent past its range.
      const ra = norm([0.42, 0.42, -0.66]),
        elbow = add(add(J[1], mv(R[1], sub(BN[11], BN[1]))), ra, 0.295),
        ad = reachable(norm(loc(sub(aim, add(org, mv(W, elbow))))));
      st.aim = st.aim
        ? norm(add(st.aim, sub(ad, st.aim), 1 - Math.exp(-dt * 9)))
        : ad;
      const h = st.aim as Vec3,
        turn = rotTo(FORWARD, mx(FORWARD, h, 0.6)),
        f0 = mv(turn, norm([-0.42, 0.57, -0.7])),
        across = norm(add(f0, h, -dot(f0, h))),
        g = clamp(Math.acos(clamp(dot(f0, h), -1, 1)), GRIP_MIN, GRIP_MAX),
        f = add(scale(h, Math.cos(g)), across, Math.sin(g));
      set(11, rotTo(rest(11, 12), norm(add(ra, sub(h, FORWARD), 0.25))), 1);
      set(12, rotTo(FA, f), 11);
      R[15] = fist(h, f);
      J[15] = add(add(J[12], f, FOREARM + PALM), R[15][0], PALM_TO_BAR);
    } else {
      set(11, rotTo(rest(11, 12), norm([0.34, 0.3, -0.8 + 0.05 * surge])), 1);
      st.aim = norm([-0.3, 0.9, -0.1 + 0.1 * surge]);
      set(12, rotTo(FA, st.aim), 11);
      R[15] = R[12];
      J[15] = J[12];
    }
    for (let b = 0; b < 16; b++) {
      if (b === 14) continue;
      const M = R[b].map((c: Vec) => mv(W, c)),
        T = add(org, mv(W, sub(J[b], mv(R[b], BN[b]))));
      out.set([...M[0], 0, ...M[1], 0, ...M[2], 0, ...T, 1], b * 16);
    }
    const wp = (b: number, q: Vec) =>
      add(org, mv(W, add(J[b], mv(R[b], sub(q, BN[b])))));
    st.lamp = wp(15, st.tip);
    st.mouth = wp(2, [0, 0.624, -0.12]);
    st.vent = wp(13, [BN[13][0], BN[13][1] + 0.025, BN[13][2]]);
    st.ldir = mv(W, st.aim);
    st.feet = add(org, mv(W, [0, -1.02, 0.05]));
    st.bodyPoints = [
      wp(2, [0, 0.62, 0]), // head
      wp(1, [0, 0.28, 0.26]), // tank top
      wp(9, BN[9]), // left shoulder
      wp(11, BN[11]), // right shoulder
      wp(3, BN[3]), // left hip
      wp(6, BN[6]), // right hip
      wp(4, BN[4]), // left knee
      wp(7, BN[7]), // right knee
      wp(5, add(BN[5], [0, -0.5, 0.12])), // left fin tip
      wp(8, add(BN[8], [0, -0.5, 0.12])), // right fin tip
    ];
  };
  return st;
}
