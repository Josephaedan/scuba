// Diver skeleton: bone rest positions and colour slots.
import type { Vec, Vec3 } from "../maths/types";

/* ============================ the diver ============================
   Modelled standing: x right, y toward the head, z toward the back, with knees and elbows half bent so the joints
   deform evenly. The whole body is one skin polygonised from a smooth distance function, so no part meets
   another at a seam. Suit lines are painted per pixel. 13 bones bend it; swimming maps y to forward and z to up. */
export const nrm = (a: Vec): Vec3 => {
    const l = Math.hypot(...a);
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  UA = nrm([0.44, 0.24, -0.82]),
  FA = nrm([0.14, 0.72, -0.62]),
  SD = nrm([0, -0.87, 0.49]);
export const sd = (s: number, v: Vec): Vec3 => [s * v[0], v[1], v[2]],
  off3 = (p: Vec, d: Vec, l: number): Vec3 => [
    p[0] + d[0] * l,
    p[1] + d[1] * l,
    p[2] + d[2] * l,
  ],
  SHO = [0.168, 0.455, 0.004],
  HIP = [0.072, -0.03, 0],
  KNE = [0.078, -0.5, -0.01];
export const BN: Vec3[] = [
  [0, 0, 0],
  [0, 0.22, 0],
  [0, 0.54, 0],
  ...[-1, 1].flatMap((s) => [
    sd(s, HIP),
    sd(s, KNE),
    off3(sd(s, KNE), SD, 0.46),
  ]),
  ...[-1, 1].flatMap((s) => [sd(s, SHO), off3(sd(s, SHO), sd(s, UA), 0.295)]),
  // 13: BCD power inflator head (clipped on front-left chest at rest).
  [-0.12, 0.34, -0.136],
  // 14: not a bone. Its matrix carries the colours and the fin, air cell and hand states.
  [0, 0, 0],
  // 15: right hand, closed round the torch: y along the beam, z the way the fingers leave the palm.
  [0.36, 0.72, -0.5],
];
/** Elbow to wrist. */
export const FOREARM = 0.25;
/** How far toward the body the inflator lies at rest, from its place in BN. */
export const INFLATOR_REST_Z = 0.035;
// colours above 1 are slots filled per diver: 1.5 tank, 1.8 accent
export const DARK = [0.018, 0.015, 0.045],
  GREY = [0.048, 0.042, 0.11],
  METAL = [0.34, 0.37, 0.38],
  YELLOW = [0.88, 0.64, 0.06],
  TANK = [1.5, 0, 0],
  ACC = [1.8, 0, 0];
