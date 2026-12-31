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

/** How thick a limb with round ends is, x of the way along, against its full thickness; `cap` is an end's share. */
export const rounded = (x: number, cap: number) => {
  const d = Math.min(1, x / cap, (1 - x) / cap);
  return Math.sqrt(Math.max(0, 1 - (1 - d) ** 2));
};

/**
 * A soft limb through these joints, in one piece: it bends round at each, is a little fuller between them and ends
 * in a round tip. One paint runs along all of it.
 */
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
  const stops = [0];
  for (let i = 1; i < joints.length; i++)
    stops.push(stops[i - 1] + len(sub(joints[i], joints[i - 1])));
  const total = stops[stops.length - 1],
    last = radius[radius.length - 1];
  /** Which piece s is on, and how far along it. */
  const piece = (s: number): [number, number] => {
    const x = Math.min(1, Math.max(0, s)) * total;
    let i = 0;
    while (i < stops.length - 2 && stops[i + 1] < x) i++;
    return [i, (x - stops[i]) / Math.max(1e-6, stops[i + 1] - stops[i])];
  };
  const straight = (s: number): Vec3 => {
    const [i, t] = piece(s);
    return lerp(joints[i], joints[i + 1], t);
  };
  const path = (s: number): Vec3 => {
    const near = Math.min(0.13, s, 1 - s);
    let p: Vec3 = [0, 0, 0];
    for (const q of [-1, -0.5, 0, 0.5, 1])
      p = add(p, straight(s + q * near), 0.2);
    return p;
  };
  // the rings lie closer together at the round ends
  const along = (a: number) => {
    const e = 0.5 - 0.5 * Math.cos(a * Math.PI);
    return a + (e - a) * 0.75;
  };
  const cap = Math.min(0.45, (last * 1.1) / total);
  b.tube(
    (a) => path(along(a)),
    (a) => {
      const s = along(a),
        [i, t] = piece(s);
      return (
        (radius[i] + (radius[i + 1] - radius[i]) * smooth(0, 1, t)) *
        (0.93 + 0.13 * Math.sin(Math.PI * t)) *
        rounded(s, cap)
      );
    },
    Math.max(6, Math.round(nt * (joints.length - 1) * 0.8)),
    ns,
    (a, around, p) => {
      const s = along(a);
      return {
        c: painted(paint, s, around, total, last, p),
        gloss: 0.5,
        weight: s,
        ...more,
      };
    },
    flat,
  );
}

/** A soft feeler from `from` going `way`, curving down by `droop` of its length, with a round end. */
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
    p[1] = Math.max(radius, p[1] - droop * length * t * t);
    return p;
  };
  const thick = (t: number) => radius * (1 - 0.3 * t);
  b.tube(
    path,
    (t) => thick(t) * rounded(t, Math.min(0.3, (radius * 1.5) / length)),
    nt,
    7,
    (t, _, p) => ({
      thin: radius < 0.008 ? thick(t) : 0,
      move: Move.antenna,
      weight: t,
      ...attr(t, p),
    }),
  );
}

/** A shiny round eye that looks out ahead and to its side, with a spot of light in it. */
export function eyeball(
  b: Builder,
  centre: Vec3,
  radius: number,
  side: number,
  n: number,
  colour: (facing: number, unit: Vec3) => Vec3,
  weight = 0.6,
): void {
  const look = [0.62, 0.32, side * 0.72],
    light = [0.42, 0.72, side * 0.55];
  const dot = (u: Vec3, v: number[]) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  b.blob(centre, [radius, radius, radius], n, (u) => ({
    c: lerp(
      colour(dot(u, look), u),
      [0.9, 0.93, 0.95],
      smooth(0.93, 0.965, dot(u, light)),
    ),
    gloss: 1,
    move: Move.eye,
    weight,
    phase: side,
  }));
}
