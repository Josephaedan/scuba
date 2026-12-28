// The big ocean animals. Each has its own outline and mesh, built in fractions of its total length (a manta's
// is its disc width), +x forward, +y up, +z to its right. Every surface takes the hide: the position along the
// skin texture and around it says which part it is, and species/hides.ts paints each part by that.
import { Fish } from "./base";
import { anatomy, buildFish, cone, curve, eyeDome, type Put } from "./mesh";
import { limb, mesh, sheet } from "./creatures";
import type { Curve } from "./types";
import { hideCode } from "../species/hides";
import type { FishFamily, Traits } from "../species/schema";
import type { Vec3 } from "../maths/types";
import { add } from "../maths/vec";
import { tips, type Ends } from "./graphic";
import { clamp, ss } from "../maths/util";

/** A flat, fleshy fin or flipper between a leading and a trailing edge, root (b = 0) to tip (b = 1). */
function blade(
  put: Put,
  lead: (b: number) => Vec3,
  trail: (b: number) => Vec3,
  /** Which way its first face looks. */
  face: Vec3,
  thick: (b: number) => number,
  /** Height on the skin of the first face and of the other. */
  [front, back]: [number, number],
  u: (a: number, b: number) => number,
  weight: (b: number) => number,
  [na, nb]: [number, number],
  /** How far round the skin the faces run from root to tip, and from front edge to back, so that a mottled
   * or scaled hide breaks up on them too, instead of drawing bands. */
  [spread, across]: [number, number] = [0, 0],
  ends?: Ends,
): void {
  [lead, trail] = tips(ends, lead, trail);
  for (const side of [1, -1]) {
    sheet(
      put,
      na,
      nb,
      (a, b) => {
        const l = lead(b),
          t = trail(b),
          d = side * thick(b) * Math.sqrt(Math.max(0, a * (1 - a))) * 1.6;
        return [
          l[0] + (t[0] - l[0]) * a + face[0] * d,
          l[1] + (t[1] - l[1]) * a + face[1] * d,
          l[2] + (t[2] - l[2]) * a + face[2] * d,
        ];
      },
      (a, b) => [
        u(a, b),
        (side > 0 ? front : back) + spread * b + across * a,
        0,
        weight(b),
      ],
      () => [face[0] * side, face[1] * side, face[2] * side],
    );
  }
}

/** An edge through points given as [how far to the tip, x, y, z]. */
const edge = (points: [number, number, number, number][]) => {
  const at = [1, 2, 3].map((i) =>
    curve(points.map((p): [number, number] => [p[0], p[i]])),
  );
  return (b: number): Vec3 => [at[0](b), at[1](b), at[2](b)];
};

/** A fin standing in the midline, on top of the body (up) or under it. */
function median(
  F: Fish,
  put: Put,
  hi: boolean,
  [from, to]: [number, number],
  tip: [number, number],
  height: number,
  sign = 1,
  spread = 0,
): void {
  const A = anatomy(F),
    at = (s: number): Vec3 => [
      0.5 - F.body * s,
      A.sec(s)[sign > 0 ? 0 : 1] * 0.9,
      0,
    ],
    a = at(from),
    b = at(to),
    top: Vec3 = [a[0] - tip[0], a[1] + sign * height, 0];
  const [lead, trail] = tips(
    F.ends,
    edge([
      [0, ...a],
      [0.6, a[0] - tip[0] * 0.5, a[1] + sign * height * 0.66, 0],
      [1, ...top],
    ]),
    edge([
      [0, ...b],
      [0.6, b[0] - tip[0] * 0.15, b[1] + sign * height * 0.55, 0],
      [1, top[0] - tip[1], top[1] - sign * height * 0.06, 0],
    ]),
    true,
  );
  blade(
    put,
    lead,
    trail,
    [0, 0, 1],
    (t) => height * 0.09 * (1 - t * 0.9),
    [0.07, 0.07],
    (x, t) => from + (to - from) * x + t * 0.04,
    () => 0,
    hi ? [10, 8] : [3, 3],
    [spread, spread && 0.12],
  );
}

/** The paired fins under the front of a shark or dolphin: out, back and down from the body. */
function flippers(
  F: Fish,
  put: Put,
  hi: boolean,
  [from, to]: [number, number],
  [back, down, out]: Vec3,
  tip: number,
  spread = 0,
): void {
  const A = anatomy(F);
  for (const side of [1, -1]) {
    const root = (s: number): Vec3 => {
        const p = A.pt(s, side * 2.1);
        return [p[0], p[1], p[2] * 0.85];
      },
      a = root(from),
      b = root(to),
      end: Vec3 = [a[0] - back, a[1] - down, a[2] + side * out];
    blade(
      put,
      edge([
        [0, ...a],
        [0.6, a[0] - back * 0.42, a[1] - down * 0.6, a[2] + side * out * 0.66],
        [1, ...end],
      ]),
      edge([
        [0, ...b],
        [0.6, b[0] - back * 0.55, b[1] - down * 0.6, b[2] + side * out * 0.55],
        [1, end[0] - tip, end[1], end[2]],
      ]),
      [0, 1, side * 0.35],
      (t) => 0.009 * (1 - t * 0.85),
      [0.1, 0.93],
      (x, t) => from + t * 0.03 + x * 0.04,
      () => 0,
      hi ? [10, 10] : [3, 3],
      [spread, spread && 0.12],
      F.ends,
    );
  }
}

/** Eyes standing just proud of the head at a point on each side. */
function eyes(put: Put, hi: boolean, at: Vec3, r: number): void {
  for (const side of [1, -1])
    eyeDome(put, hi, [at[0], at[1], at[2] * side], [0.15, 0.05, side], r);
}

const flat = (V: Float32Array[]) => {
  const all = new Float32Array(V.reduce((n, v) => n + v.length, 0));
  let at = 0;
  for (const v of V) {
    all.set(v, at);
    at += v.length;
  }
  return all;
};

/** Takes on the look in a species entry: the size of its eyes is its mesh's, and it has no ray fins. */
function wear<F extends FishFamily>(animal: Fish<F>, t: Traits<F>): void {
  const { colours, pattern } = t as unknown as Traits<"dolphin">;
  animal.eye = { ...animal.eye, iris: colours.iris };
  animal.skin = hideCode(pattern);
}

/** A giant whose body is a fish's: one outline, with fins of its own added to it. */
abstract class Lofted<
  F extends "whale-shark" | "hammerhead" | "dolphin" | "iguana" | "seal",
> extends Fish<F> {
  giant = true;
  scales = 0;
  relief = 0.4;
  gill = 0;
  fins = [];
  /** The body's eye, too small to see: the eyes drawn are set by `detail`. */
  eye = { s: 0.05, y: 0, r: 0.0002, iris: "#000000", pupil: 0.6 };
  mouth = { len: 0, y: -1 };
  protected abstract detail(put: Put, hi: boolean): void;
  apply(t: Traits<F>): void {
    wear(this, t);
  }
  build = (hi: boolean) =>
    flat([buildFish(this, hi), mesh((put) => this.detail(put, hi))]);
}

export class WhaleShark extends Lofted<"whale-shark"> {
  readonly family = "whale-shark";
  body = 0.8;
  blunt = 0.016;
  e = 2.5;
  // Broad and flat in front, a high back, a slim stem before the tail.
  top: Curve = [
    [0, 0.014],
    [0.04, 0.033],
    [0.12, 0.052],
    [0.3, 0.084],
    [0.45, 0.086],
    [0.65, 0.052],
    [0.88, 0.019],
    [1, 0.019],
  ];
  bot: Curve = [
    [0, -0.02],
    [0.05, -0.036],
    [0.15, -0.056],
    [0.3, -0.072],
    [0.5, -0.064],
    [0.7, -0.034],
    [0.9, -0.016],
    [1, -0.016],
  ];
  wid: Curve = [
    [0, 0.074],
    [0.04, 0.085],
    [0.12, 0.09],
    [0.28, 0.086],
    [0.45, 0.078],
    [0.65, 0.046],
    [0.88, 0.017],
    [1, 0.011],
  ];
  swim = {
    a0: 0.006,
    a1: 0.084,
    pow: 1.7,
    k: 4.6,
    flap: 0,
    rate: 0.55,
    stride: 0.85,
  };
  // Three ridges along each side of the back.
  ridge = (s: number, a: number) => {
    const from = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))),
      run = ss(0.1, 0.25, s) * (1 - ss(0.8, 0.95, s));
    let r = 0;
    for (const line of [0.3, 0.82, 1.38])
      r += Math.exp(-(((from - line) / 0.075) ** 2));
    return 0.12 * r * run;
  };
  protected detail(put: Put, hi: boolean) {
    median(this, put, hi, [0.45, 0.6], [0.085, 0.022], 0.095, 1, 0.3);
    median(this, put, hi, [0.76, 0.82], [0.035, 0.012], 0.032, 1, 0.25);
    median(this, put, hi, [0.79, 0.84], [0.03, 0.01], 0.026, -1);
    flippers(this, put, hi, [0.27, 0.39], [0.13, 0.055, 0.17], 0.035, 0.3);
    flippers(this, put, hi, [0.62, 0.67], [0.045, 0.028, 0.03], 0.018);
    // the tail: a long upper lobe and a shorter lower one
    const x = 0.5 - this.body;
    for (const [sign, long] of [
      [1, 0.19],
      [-1, 0.11],
    ])
      blade(
        put,
        edge([
          [0, x + 0.04, sign * 0.014, 0],
          [0.55, x - 0.045, sign * long * 0.6, 0],
          [1, x - 0.11, sign * long, 0],
        ]),
        edge([
          [0, x - 0.02, 0, 0],
          [0.55, x - 0.075, sign * long * 0.48, 0],
          [1, x - 0.128, sign * long * 0.96, 0],
        ]),
        [0, 0, 1],
        (t) => 0.008 * (1 - t * 0.85),
        [0.07, 0.07],
        (a, t) => 0.944 + 0.012 * t + a * 0.008,
        () => 0,
        hi ? [10, 14] : [3, 4],
        [0.3, 0.1],
        this.ends,
      );
    eyes(put, hi, [0.5 - this.body * 0.055, -0.004, 0.084], 0.0065);
  }
}

export class Hammerhead extends Lofted<"hammerhead"> {
  readonly family = "hammerhead";
  body = 0.75;
  blunt = 0.05;
  top: Curve = [
    [0, 0.008],
    [0.08, 0.026],
    [0.18, 0.055],
    [0.32, 0.078],
    [0.55, 0.064],
    [0.8, 0.03],
    [0.95, 0.019],
    [1, 0.021],
  ];
  bot: Curve = [
    [0, -0.006],
    [0.08, -0.022],
    [0.18, -0.046],
    [0.32, -0.062],
    [0.55, -0.052],
    [0.8, -0.025],
    [0.95, -0.016],
    [1, -0.016],
  ];
  wid: Curve = [
    [0, 0.018],
    [0.08, 0.035],
    [0.18, 0.052],
    [0.32, 0.058],
    [0.55, 0.046],
    [0.8, 0.02],
    [0.95, 0.011],
    [1, 0.008],
  ];
  swim = {
    // a relaxed cruiser: slow beats, but the whole body winds from behind the head to the tail
    a0: 0.012,
    a1: 0.093,
    pow: 1.5,
    k: 5.6,
    flap: 0,
    rate: 0.62,
    stride: 1.05,
  };
  protected detail(put: Put, hi: boolean) {
    // The hammer: a flat wing across the head, its front edge notched in the middle and twice to each side.
    const HALF = 0.138,
      front = (z: number) => {
        const q = Math.abs(z) / HALF,
          notch = (at: number, deep: number) =>
            deep * Math.exp(-(((q - at) / 0.085) ** 2));
        return 0.5 - 0.028 * q ** 2.4 - notch(0, 0.011) - notch(0.55, 0.006);
      },
      back = (z: number) => {
        const q = Math.abs(z) / HALF;
        return 0.388 + 0.05 * ss(0, 0.6, q) - 0.006 * ss(0.75, 1, q);
      };
    for (const side of [1, -1])
      blade(
        put,
        (b) => [front(b * HALF), -0.002, side * b * HALF],
        (b) => [back(b * HALF), -0.002, side * b * HALF],
        [0, 1, 0],
        (b) => 0.02 * (1 - b * 0.62) * (b > 0.96 ? (1 - b) * 25 : 1),
        [0.09, 0.94],
        (a) => a * 0.13,
        () => 0,
        hi ? [12, 30] : [4, 8],
      );
    eyes(put, hi, [0.458, -0.002, HALF * 0.985], 0.0085);
    median(this, put, hi, [0.33, 0.47], [0.085, 0.022], 0.11);
    median(this, put, hi, [0.76, 0.81], [0.03, 0.02], 0.022);
    median(this, put, hi, [0.74, 0.82], [0.035, 0.016], 0.034, -1);
    flippers(this, put, hi, [0.27, 0.35], [0.075, 0.035, 0.095], 0.012);
    flippers(this, put, hi, [0.6, 0.65], [0.035, 0.022, 0.025], 0.012);
    const x = 0.5 - this.body;
    for (const [sign, long, sweep] of [
      [1, 0.2, 0.19],
      [-1, 0.085, 0.06],
    ])
      blade(
        put,
        edge([
          [0, x + 0.035, sign * 0.014, 0],
          [0.55, x - sweep * 0.45, sign * long * 0.62, 0],
          [1, x - sweep, sign * long, 0],
        ]),
        edge([
          [0, x - 0.022, 0, 0],
          [0.55, x - sweep * 0.55, sign * long * 0.42, 0],
          [1, x - sweep - 0.014, sign * long * 0.93, 0],
        ]),
        [0, 0, 1],
        (t) => 0.008 * (1 - t * 0.85),
        [0.07, 0.07],
        (a, t) => 0.9 + 0.09 * t + a * 0.01,
        () => 0,
        hi ? [8, 14] : [3, 4],
        undefined,
        this.ends,
      );
  }
}

export class Dolphin extends Lofted<"dolphin"> {
  readonly family = "dolphin";
  body = 0.93;
  blunt = 0.012;
  motion = 5;
  // A short beak, a rounded forehead over it, and a stem flattened from side to side before the flukes.
  top: Curve = [
    [0, 0.0],
    [0.02, 0.006],
    [0.065, 0.012],
    [0.085, 0.036],
    [0.12, 0.058],
    [0.2, 0.076],
    [0.35, 0.098],
    [0.5, 0.096],
    [0.7, 0.062],
    [0.85, 0.035],
    [0.95, 0.022],
    [1, 0.008],
  ];
  bot: Curve = [
    [0, -0.014],
    [0.03, -0.022],
    [0.08, -0.032],
    [0.15, -0.056],
    [0.3, -0.088],
    [0.5, -0.086],
    [0.7, -0.052],
    [0.85, -0.03],
    [0.95, -0.02],
    [1, -0.008],
  ];
  wid: Curve = [
    [0, 0.009],
    [0.02, 0.014],
    [0.07, 0.018],
    [0.11, 0.042],
    [0.2, 0.068],
    [0.35, 0.084],
    [0.5, 0.074],
    [0.7, 0.04],
    [0.85, 0.015],
    [0.95, 0.007],
    [1, 0.012],
  ];
  swim = {
    a0: 0.006,
    a1: 0.09,
    pow: 2.0,
    k: 4.0,
    flap: 0,
    rate: 1,
    stride: 0.72,
  };
  protected detail(put: Put, hi: boolean) {
    median(this, put, hi, [0.42, 0.56], [0.11, 0.008], 0.095);
    flippers(this, put, hi, [0.24, 0.31], [0.085, 0.07, 0.085], 0.006);
    // Level flukes, with a notch between them.
    const x = 0.5 - this.body;
    for (const side of [1, -1])
      blade(
        put,
        edge([
          [0, x + 0.055, 0, 0],
          [0.5, x + 0.012, 0, side * 0.07],
          [1, x - 0.055, 0, side * 0.138],
        ]),
        edge([
          [0, x - 0.035, 0, 0],
          [0.2, x - 0.058, 0, side * 0.028],
          [0.65, x - 0.052, 0, side * 0.09],
          [1, x - 0.066, 0, side * 0.138],
        ]),
        [0, 1, 0],
        (t) => 0.011 * (1 - t * 0.85),
        [0.1, 0.55],
        (a, t) => 0.92 + 0.07 * t + a * 0.01,
        () => 0,
        hi ? [10, 14] : [3, 4],
        undefined,
        this.ends,
      );
    eyes(put, hi, [0.5 - this.body * 0.135, -0.006, 0.0505], 0.0085);
  }
}

export class Iguana extends Lofted<"iguana"> {
  readonly family = "iguana";
  body = 1;
  blunt = 0.022;
  e = 2.4;
  motion = 8;
  sit = 0.1;
  // A short blunt head, a thick trunk, and a long tail much taller than it is wide.
  top: Curve = [
    [0, 0.024],
    [0.04, 0.041],
    [0.1, 0.046],
    [0.15, 0.034],
    [0.22, 0.046],
    [0.34, 0.052],
    [0.46, 0.038],
    [0.62, 0.05],
    [0.85, 0.032],
    [1, 0.003],
  ];
  bot: Curve = [
    [0, -0.014],
    [0.04, -0.026],
    [0.1, -0.034],
    [0.16, -0.034],
    [0.25, -0.052],
    [0.36, -0.052],
    [0.47, -0.03],
    [0.62, -0.035],
    [0.85, -0.024],
    [1, -0.003],
  ];
  wid: Curve = [
    [0, 0.022],
    [0.04, 0.033],
    [0.1, 0.038],
    [0.15, 0.028],
    [0.24, 0.05],
    [0.36, 0.052],
    [0.47, 0.028],
    [0.6, 0.014],
    [0.8, 0.007],
    [1, 0.001],
  ];
  swim = {
    a0: 0.003,
    a1: 0.065,
    pow: 1.5,
    k: 9,
    flap: 0,
    rate: 1.1,
    stride: 0.55,
  };
  protected detail(put: Put, hi: boolean) {
    const A = anatomy(this);
    // The crest: a row of pointed scales from the neck to well down the tail, tallest behind the head.
    const spines = hi ? 46 : 14;
    for (let i = 0; i < spines; i++) {
      const s = 0.09 + (0.78 * i) / (spines - 1),
        p = A.pt(s, 0),
        long =
          (s < 0.3 ? 0.034 : 0.022 - 0.012 * ss(0.5, 0.87, s)) *
          (0.8 + 0.2 * Math.sin(i * 7.3));
      cone(
        put,
        [p[0], p[1] - 0.003, p[2]],
        [p[0] - long * 0.4, p[1] + long, p[2]],
        hi ? 0.006 : 0.009,
        [0.98, 0.98],
        0,
        0,
      );
    }
    // Knobbly scales on the crown of the head.
    for (let i = 0; i < (hi ? 26 : 0); i++) {
      const s = 0.035 + 0.085 * ((i * 0.618) % 1),
        a = ((i * 0.381) % 1) * 1.6 - 0.8,
        p = A.pt(s, a);
      cone(
        put,
        [p[0], p[1] - 0.003, p[2] * 0.95],
        [p[0], p[1] + 0.007, p[2] * 1.06],
        0.006,
        [0.06, 0.06],
        0,
        0,
      );
    }
    eyes(put, hi, [0.5 - 0.066, 0.016, 0.033], 0.0085);
    // Legs, held back along the body as it swims. The vertex shader sets them out below it when it grazes:
    // a weight of the leg's number (1, 2 in front, 3, 4 behind) and how far along it.
    let leg = 1;
    for (const [s, long, thick] of [
      [0.23, 0.13, 0.025],
      [0.45, 0.16, 0.031],
    ])
      for (const side of [1, -1]) {
        const x = 0.5 - s,
          root: Vec3 = [x, -0.022, side * 0.035],
          knee: Vec3 = [x - long * 0.45, -0.042, side * 0.08],
          foot: Vec3 = [x - long, -0.052, side * 0.078],
          path = (t: number): Vec3 =>
            t < 0.5
              ? add(root, [
                  (knee[0] - root[0]) * t * 2,
                  (knee[1] - root[1]) * t * 2,
                  (knee[2] - root[2]) * t * 2,
                ])
              : add(knee, [
                  (foot[0] - knee[0]) * (t * 2 - 1),
                  (foot[1] - knee[1]) * (t * 2 - 1),
                  (foot[2] - knee[2]) * (t * 2 - 1),
                ]),
          n = leg++;
        limb(
          put,
          path,
          (t) => thick * (1 - 0.66 * t),
          hi ? 12 : 4,
          hi ? 8 : 4,
          [0.3, 0.36],
          (t) => n + Math.min(t, 0.999),
        );
        // five long toes, moving with the foot
        for (let k = -2; k <= 2; k++)
          limb(
            put,
            (t) =>
              add(foot, [
                t * (-0.036 + Math.abs(k) * 0.006),
                t * -0.008,
                t * (side * 0.012 + k * 0.014),
              ]),
            (t) => 0.0065 * (1 - t * 0.8),
            hi ? 4 : 2,
            4,
            [0.4, 0.42],
            () => n + 0.999,
          );
      }
  }
}

/* ---- mantas ---- */

/** Where a manta's front and back edges are, and how thick it is, out from the middle (0) to the wing tip (1). */
const front = curve([
    [0, 0.19],
    [0.2, 0.188],
    [0.3, 0.15],
    [0.55, 0.088],
    [0.8, 0.02],
    [1, -0.09],
  ]),
  rear = curve([
    [0, -0.235],
    [0.12, -0.215],
    [0.25, -0.16],
    [0.45, -0.118],
    [0.7, -0.112],
    [1, -0.108],
  ]),
  deep = curve([
    [0, 0.1],
    [0.12, 0.092],
    [0.25, 0.05],
    [0.5, 0.026],
    [1, 0.003],
  ]);

export class Manta extends Fish<"manta"> {
  readonly family = "manta";
  giant = true;
  motion = 6;
  body = 0.45;
  blunt = 0.05;
  e = 2.2;
  scales = 0;
  relief = 0.4;
  gill = 0;
  fins = [];
  top: Curve = [
    [0, 0.02],
    [0.2, 0.06],
    [0.5, 0.06],
    [1, 0.01],
  ];
  bot: Curve = [
    [0, -0.02],
    [0.2, -0.04],
    [0.5, -0.04],
    [1, -0.006],
  ];
  wid: Curve = [
    [0, 0.12],
    [0.2, 0.3],
    [0.5, 0.4],
    [1, 0.05],
  ];
  eye = { s: 0.05, y: 0, r: 0.0002, iris: "#000000", pupil: 0.6 };
  mouth = { len: 0, y: -1 };
  swim = { a0: 0, a1: 0, pow: 1, k: 1, flap: 0, rate: 0.5, stride: 0.85 };
  apply(t: Traits<"manta">): void {
    wear(this, t);
  }
  build = (hi: boolean) =>
    mesh((put) => {
      // The disc, above and below: across it from tip to tip, and along it from the front edge to the back.
      for (const top of [true, false])
        sheet(
          put,
          hi ? 26 : 8,
          hi ? 56 : 16,
          (a, b) => {
            const t = b * 2 - 1,
              q = Math.abs(t),
              c = (1 - Math.cos(a * Math.PI)) / 2,
              x =
                front(q) +
                (rear(q) - front(q)) * c -
                // wing tips swept back a little further
                (this.ends === "sharp" ? 0.05 * q ** 7 : 0),
              lens = Math.pow(Math.max(0, Math.sin(Math.PI * a)), 0.75),
              y = deep(q) * lens * (top ? 0.62 : -0.38);
            // the wing tips are swept back and lifted a little
            return [x, y + 0.02 * q * q, t * 0.5];
          },
          (a, b) => {
            const t = b * 2 - 1,
              c = (1 - Math.cos(a * Math.PI)) / 2;
            return [b, top ? 0.01 + c * 0.47 : 0.52 + c * 0.47, 0, Math.abs(t)];
          },
          () => [0, top ? 1 : -1, 0],
        );
      // The head fins, standing forward of the mouth's corners, rolled inwards at the tips.
      for (const side of [1, -1]) {
        const lobe = edge([
            [0, 0.175, 0.004, side * 0.086],
            [0.5, 0.248, -0.002, side * 0.082],
            [1, 0.305, -0.012, side * 0.058],
          ]),
          wide = (b: number) => 0.03 * (1 - b * 0.55);
        blade(
          put,
          (b) => add(lobe(b), [0, wide(b), side * 0.006 * b]),
          (b) => add(lobe(b), [0, -wide(b), side * -0.01 * b]),
          [0, 0, side],
          (b) => 0.011 * (1 - b * 0.6),
          [0.005, 0.99],
          (_, b) => 0.5 + side * (0.09 - 0.02 * b),
          () => 0,
          hi ? [8, 12] : [3, 4],
        );
      }
      // The wide mouth, dark inside, between the head fins.
      sheet(
        put,
        4,
        12,
        (a, b) => {
          const z = (b * 2 - 1) * 0.074,
            open = 0.022 * Math.sqrt(Math.max(0, 1 - (b * 2 - 1) ** 2));
          return [
            0.192 - 0.01 * (b * 2 - 1) ** 2,
            (a * 2 - 1) * open - 0.004,
            z,
          ];
        },
        () => [0.5, 0.995, 0, 0],
        () => [1, 0, 0],
      );
      eyes(put, hi, [0.158, 0.002, 0.102], 0.011);
      // A small fin at the root of a thin tail.
      limb(
        put,
        (t) => [-0.22 - 0.34 * t, 0.004, 0],
        (t) => 0.014 * (1 - t) + 0.0022,
        hi ? 14 : 4,
        hi ? 8 : 4,
        [0.5, 0.5],
      );
      blade(
        put,
        (b) => [-0.215 - 0.04 * b, 0.012 + 0.05 * b, 0],
        (b) => [-0.265 - 0.012 * b, 0.008 + 0.047 * b, 0],
        [0, 0, 1],
        (b) => 0.006 * (1 - b),
        [0.2, 0.2],
        () => 0.5,
        () => 0,
        hi ? [6, 6] : [2, 2],
      );
    });
}

/* ---- sea turtles ---- */

export class Turtle extends Fish<"turtle"> {
  readonly family = "turtle";
  giant = true;
  motion = 7;
  body = 0.9;
  blunt = 0.05;
  e = 2.1;
  sit = 0.075;
  scales = 0;
  relief = 0.6;
  gill = 0;
  fins = [];
  /** A hawksbill: a narrow hooked beak and a saw-edged shell. */
  hooked = false;
  top: Curve = [
    [0, 0.03],
    [0.2, 0.08],
    [0.5, 0.12],
    [0.8, 0.07],
    [1, 0.01],
  ];
  bot: Curve = [
    [0, -0.03],
    [0.2, -0.05],
    [0.5, -0.06],
    [0.8, -0.045],
    [1, -0.008],
  ];
  wid: Curve = [
    [0, 0.05],
    [0.2, 0.18],
    [0.45, 0.25],
    [0.8, 0.17],
    [1, 0.02],
  ];
  eye = { s: 0.05, y: 0, r: 0.0002, iris: "#000000", pupil: 0.6 };
  mouth = { len: 0, y: -1 };
  swim = { a0: 0, a1: 0, pow: 1, k: 1, flap: 0, rate: 0.55, stride: 1.1 };
  apply(t: Traits<"turtle">): void {
    wear(this, t);
    this.hooked = t.pattern.name === "hawksbill";
  }
  build = (hi: boolean) =>
    mesh((put) => {
      // The shell: blunt in front, drawing to a point behind, domed above and nearly flat below.
      const FRONT = 0.22,
        BACK = -0.37,
        half = curve([
          [0, 0.02],
          [0.05, 0.13],
          [0.15, 0.2],
          [0.35, 0.235],
          [0.55, 0.215],
          [0.75, 0.15],
          [0.92, 0.06],
          [1, 0.004],
        ]),
        dome = curve([
          [0, 0.02],
          [0.12, 0.085],
          [0.4, 0.122],
          [0.65, 0.103],
          [0.88, 0.05],
          [1, 0.006],
        ]),
        saw = (l: number) =>
          this.hooked && l > 0.5 ? 1 + 0.07 * (((l - 0.5) * 16) % 1) : 1;
      for (const top of [true, false])
        sheet(
          put,
          hi ? 40 : 12,
          hi ? 32 : 10,
          (a, b) => {
            const t = b * 2 - 1,
              x = FRONT + (BACK - FRONT) * a,
              z = t * half(a) * (Math.abs(t) > 0.9 ? saw(a) : 1),
              round = Math.sqrt(Math.max(0, 1 - t * t));
            return [
              x,
              top
                ? 0.002 + dome(a) * Math.pow(round, 1.15)
                : 0.002 -
                  0.052 *
                    Math.sin(Math.PI * Math.min(1, a * 0.9 + 0.05)) *
                    round ** 0.6,
              z,
            ];
          },
          (a, b) => [a, top ? b * 0.4 : 0.4 + b * 0.15, 0, 0],
          () => [0, top ? 1 : -1, 0],
        );
      // Neck and head: one tube from inside the shell to the beak.
      const tip = this.hooked ? 0.505 : 0.47,
        radius = curve(
          this.hooked
            ? [
                [0, 0.055],
                [0.3, 0.046],
                [0.52, 0.062],
                [0.68, 0.056],
                [0.84, 0.028],
                [0.95, 0.015],
                [1, 0.002],
              ]
            : [
                [0, 0.062],
                [0.3, 0.052],
                [0.55, 0.072],
                [0.74, 0.069],
                [0.88, 0.05],
                [0.96, 0.028],
                [1, 0.003],
              ],
        ),
        along = (t: number): Vec3 => [
          0.16 + (tip - 0.16) * t,
          0.008 +
            0.012 * Math.sin(Math.PI * clamp(t * 1.3, 0, 1)) -
            (this.hooked ? 0.03 * ss(0.84, 1, t) : 0),
          0,
        ];
      sheet(
        put,
        hi ? 28 : 8,
        hi ? 20 : 8,
        (a, b) => {
          const g = b * 2 * Math.PI,
            p = along(a),
            r = radius(a);
          return [
            p[0],
            p[1] + Math.cos(g) * r * (Math.cos(g) > 0 ? 0.92 : 0.8),
            p[2] + Math.sin(g) * r,
          ];
        },
        (a, b) => [a, 0.555 + 0.19 * (1 - Math.abs(1 - b * 2)), 0, 0],
        (_, b) => [0, Math.cos(b * 2 * Math.PI), Math.sin(b * 2 * Math.PI)],
      );
      const eyeAt = this.hooked ? 0.63 : 0.68,
        at = along(eyeAt);
      eyes(put, hi, [at[0], at[1] + 0.02, radius(eyeAt) * 0.87], 0.017);
      // Front flippers: long blades, rowed by the vertex shader (a weight of the side times how far out).
      for (const side of [1, -1]) {
        blade(
          put,
          edge([
            [0, 0.155, -0.012, side * 0.15],
            [0.35, 0.165, -0.02, side * 0.3],
            [0.7, 0.07, -0.03, side * 0.42],
            [1, -0.09, -0.034, side * 0.5],
          ]),
          edge([
            [0, 0.04, -0.018, side * 0.16],
            [0.35, 0.02, -0.026, side * 0.28],
            [0.7, -0.035, -0.033, side * 0.39],
            [1, -0.11, -0.035, side * 0.492],
          ]),
          [0, 1, 0],
          (b) => 0.018 * (1 - b * 0.8),
          [0.775, 0.9],
          (a, b) => b * 0.9 + a * 0.1,
          (b) => side * (0.001 + b * 0.999),
          hi ? [10, 20] : [3, 6],
          [0, 0.055],
        );
        blade(
          put,
          edge([
            [0, -0.25, -0.022, side * 0.12],
            [0.6, -0.34, -0.03, side * 0.22],
            [1, -0.43, -0.032, side * 0.21],
          ]),
          edge([
            [0, -0.33, -0.022, side * 0.06],
            [0.6, -0.42, -0.03, side * 0.11],
            [1, -0.445, -0.032, side * 0.18],
          ]),
          [0, 1, 0],
          (b) => 0.012 * (1 - b * 0.7),
          [0.79, 0.915],
          (a, b) => b * 0.6 + a * 0.3,
          (b) => side * (2 + b * 0.999),
          hi ? [8, 10] : [3, 3],
          [0, 0.055],
        );
      }
      cone(
        put,
        [-0.35, -0.02, 0],
        [-0.43, -0.028, 0],
        0.022,
        [0.9, 0.95],
        0,
        0,
      );
    });
}

export class Seal extends Lofted<"seal"> {
  readonly family = "seal";
  body = 0.8;
  blunt = 0.022;
  e = 2.05;
  motion = 10;
  // Plump, fusiform true seal: rounded domed earless head with short blunt snout, slight neck, broad torso, tapered rump.
  top: Curve = [
    [0, 0.014],
    [0.028, 0.044],
    [0.072, 0.076],
    [0.125, 0.082],
    [0.185, 0.068],
    [0.28, 0.095],
    [0.44, 0.122],
    [0.62, 0.112],
    [0.8, 0.076],
    [0.93, 0.04],
    [1, 0.022],
  ];
  bot: Curve = [
    [0, -0.022],
    [0.036, -0.04],
    [0.09, -0.056],
    [0.175, -0.062],
    [0.3, -0.095],
    [0.48, -0.116],
    [0.66, -0.092],
    [0.84, -0.05],
    [0.95, -0.028],
    [1, -0.018],
  ];
  wid: Curve = [
    [0, 0.026],
    [0.034, 0.05],
    [0.088, 0.072],
    [0.17, 0.07],
    [0.29, 0.102],
    [0.46, 0.122],
    [0.64, 0.106],
    [0.82, 0.066],
    [0.94, 0.034],
    [1, 0.02],
  ];
  swim = {
    a0: 0.006,
    a1: 0.088,
    pow: 1.8,
    k: 3.6,
    flap: 0,
    rate: 0.9,
    stride: 0.7,
  };
  protected detail(put: Put, hi: boolean) {
    // Clearly visible curved paddle-shaped fore flippers tucked at the shoulders.
    flippers(this, put, hi, [0.26, 0.37], [0.115, 0.078, 0.09], 0.032, 0.18);
    // Two distinct rounded paddle-shaped hind flippers held close together (NOT a forked fish tail).
    const x = 0.5 - this.body;
    for (const side of [1, -1]) {
      blade(
        put,
        edge([
          [0, x + 0.03, 0.016, side * 0.016],
          [0.35, x - 0.04, 0.038, side * 0.026],
          [0.72, x - 0.125, 0.058, side * 0.034],
          [0.9, x - 0.175, 0.05, side * 0.032],
          [1, x - 0.195, 0.018, side * 0.024],
        ]),
        edge([
          [0, x + 0.03, -0.018, side * 0.016],
          [0.35, x - 0.04, -0.04, side * 0.024],
          [0.72, x - 0.12, -0.06, side * 0.03],
          [0.9, x - 0.172, -0.048, side * 0.028],
          [1, x - 0.195, -0.016, side * 0.022],
        ]),
        [0, 0, side],
        (t) => 0.013 * (1 - t * 0.65),
        [0.14, 0.48],
        (a, t) => 0.85 + 0.12 * t + a * 0.01,
        () => 0,
        hi ? [10, 12] : [3, 5],
        [0.1, 0.05],
      );
    }
    // Small blunt tail stub tucked between the hind flippers.
    cone(
      put,
      [x + 0.03, 0, 0],
      [x - 0.045, -0.008, 0],
      0.022,
      [0.9, 0.96],
      0,
      0,
    );
    // Large dark glossy forward-angled harbor seal eyes clearly proud of the rounded head.
    eyes(put, hi, [0.5 - this.body * 0.095, 0.03, 0.068], 0.018);
  }
}
