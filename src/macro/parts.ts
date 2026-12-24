// Pieces the crab, mantis shrimp, snail and seahorse meshes are built from.
import type { Vec3 } from "../maths/types";
import { add, len, sub } from "../maths/vec";
import type { Paint } from "../species/macro";
import { Builder, Move, type Attr } from "./mesh";
import { colourAt } from "./paint";

export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The colour of a point of a part `length` long whose half width is `radius`: s along it, t across. */
export const painted = (
  paint: Paint,
  s: number,
  t: number,
  length: number,
  radius: number,
  p: Vec3,
) => colourAt(paint, { s, t, ds: length, dt: radius * 3.14, p });

/** Jointed pieces through these points, tapering, waisted at the joints, with one paint along all of them. */
export function limb(
  b: Builder,
  joints: Vec3[],
  radius: number[],
  paint: Paint,
  nt: number,
  ns: number,
  more: Partial<Attr> = {},
  flat = 1,
): void {
  const lengths = joints.slice(1).map((p, i) => len(sub(p, joints[i]))),
    total = lengths.reduce((x, y) => x + y, 0);
  let before = 0;
  for (let i = 0; i < lengths.length; i++) {
    const from = joints[i],
      to = joints[i + 1],
      start = before / total,
      share = lengths[i] / total,
      r0 = radius[i],
      r1 = radius[i + 1];
    b.tube(
      (t) => lerp(from, to, t),
      (t) =>
        (r0 + (r1 - r0) * t) *
        (0.76 + 0.34 * Math.sin(Math.PI * (0.08 + 0.84 * t)) ** 0.7),
      nt,
      ns,
      (t, a, p) => {
        const s = start + share * t;
        return {
          c: painted(paint, s, a, total, (r0 + r1) / 2, p),
          gloss: 0.65,
          thin: Math.max(r0, r1) < 0.008 ? Math.max(r0, r1) : 0,
          weight: s,
          ...more,
        };
      },
      flat,
    );
    before += lengths[i];
  }
}

/** A thread from `from` going `way`, curving down by `droop` of its length. */
export function thread(
  b: Builder,
  from: Vec3,
  way: Vec3,
  length: number,
  radius: number,
  droop: number,
  attr: (t: number, p: Vec3) => Attr,
  nt: number,
): void {
  const path = (t: number): Vec3 => {
    const p = add(from, way, length * t);
    p[1] = Math.max(0.006, p[1] - droop * length * t * t);
    return p;
  };
  b.tube(
    path,
    (t) => radius * (1 - 0.6 * t),
    nt,
    5,
    (t, _, p) => ({
      thin: radius * (1 - 0.6 * t),
      move: Move.antenna,
      weight: t,
      ...attr(t, p),
    }),
  );
}
