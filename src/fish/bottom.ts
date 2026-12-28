// Rays and skates, brittle stars, the spiny lobster and small jellies. Like the animals of creatures.ts, each builds
// its own mesh, in fractions of its size, and the motion weights are read by shaders/animal.ts.
import { blob, Creature, mesh, noise, sheet, limb } from "./creatures";
import type { Traits } from "../species/schema";
import { cone, curve, eyeDome, type Put } from "./mesh";
import type { Curve, Eye } from "./types";
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";

/** A flat triangle fan of a fin or a tail leaf: a sheet between two edges that run from root to tip. */
function leaf(
  put: Put,
  lead: (b: number) => Vec3,
  trail: (b: number) => Vec3,
  [u0, u1]: [number, number],
  v: number,
  weight = 0,
): void {
  sheet(
    put,
    6,
    3,
    (a, b) => add(lead(a), sub(trail(a), lead(a)), b),
    (a, b) => [u0 + (u1 - u0) * b, v, 0, weight],
  );
}

/** A run of straight pieces through points, taken by t from 0 to 1. */
const through = (points: Vec3[]) => (t: number) => {
  const k = Math.min(points.length - 2, Math.floor(t * (points.length - 1))),
    f = t * (points.length - 1) - k;
  return add(points[k], sub(points[k + 1], points[k]), f);
};

/** A smooth curve through points, for a feeler or a whip. */
const smooth = (points: Vec3[]): ((t: number) => Vec3) => {
  const at = [0, 1, 2].map((i) =>
    curve(
      points.map((p, k): [number, number] => [k / (points.length - 1), p[i]]),
    ),
  );
  return (t) => [at[0](t), at[1](t), at[2](t)];
};

/* ---- rays and skates ---- */

interface Disc {
  /** Half the width across the wings, and where the front and rear edges are from the middle out to a tip. */
  half: number;
  front: Curve;
  rear: Curve;
  /** The tail's thickness at its root. */
  tail: number;
  /** Small fins on the tail: where along the animal (x), and how high. */
  fins: [number, number][];
  /** A fin at the end of the tail, as a guitarfish has. */
  caudal?: boolean;
  /** Rows of thorns down the back and tail. */
  thorns?: number;
}

/** The outlines: snout at x = 0.5, the tail's end at -0.5. */
const DISCS: Record<string, Disc> = {
  // the maskrays: angular wing tips
  kite: {
    half: 0.27,
    front: [
      [0, 0.5],
      [0.2, 0.468],
      [0.6, 0.39],
      [0.9, 0.305],
      [1, 0.25],
    ],
    rear: [
      [0, 0.055],
      [0.5, 0.075],
      [0.82, 0.125],
      [1, 0.25],
    ],
    tail: 0.026,
    fins: [],
  },
  // the fantail ray: a rounded oval
  oval: {
    half: 0.215,
    front: [
      [0, 0.5],
      [0.3, 0.484],
      [0.6, 0.445],
      [0.85, 0.375],
      [1, 0.28],
    ],
    rear: [
      [0, 0.055],
      [0.5, 0.075],
      [0.82, 0.135],
      [1, 0.28],
    ],
    tail: 0.032,
    fins: [],
  },
  // the whiprays: a broad rounded diamond and a long whip
  whip: {
    half: 0.23,
    front: [
      [0, 0.5],
      [0.3, 0.458],
      [0.75, 0.37],
      [1, 0.29],
    ],
    rear: [
      [0, 0.1],
      [0.55, 0.11],
      [0.85, 0.165],
      [1, 0.29],
    ],
    tail: 0.034,
    fins: [],
  },
  // the eagle rays: long pointed wings swept back from a head that stands out in front of them, and a whip of a tail
  eagle: {
    half: 0.4,
    front: [
      [0, 0.43],
      [0.14, 0.4],
      [0.45, 0.33],
      [0.75, 0.22],
      [1, 0.085],
    ],
    rear: [
      [0, 0.06],
      [0.18, 0.13],
      [0.4, 0.17],
      [0.7, 0.14],
      [1, 0.085],
    ],
    tail: 0.014,
    fins: [[0.02, 0.035]],
  },
  // the skates: a pointed snout and a stout tail with two small fins near its end
  skate: {
    half: 0.34,
    front: [
      [0, 0.5],
      [0.08, 0.445],
      [0.3, 0.385],
      [0.7, 0.265],
      [0.92, 0.18],
      [1, 0.13],
    ],
    rear: [
      [0, -0.075],
      [0.35, -0.1],
      [0.75, -0.045],
      [1, 0.13],
    ],
    tail: 0.034,
    fins: [
      [-0.36, 0.045],
      [-0.425, 0.04],
    ],
    thorns: 1,
  },
  // the thornback guitarfish: a heart-shaped disc running into a thick tail with two fins and a tail fin
  guitar: {
    half: 0.215,
    front: [
      [0, 0.5],
      [0.25, 0.482],
      [0.65, 0.42],
      [0.9, 0.33],
      [1, 0.25],
    ],
    rear: [
      [0, 0],
      [0.45, 0.04],
      [0.8, 0.11],
      [1, 0.25],
    ],
    tail: 0.06,
    fins: [
      [-0.2, 0.08],
      [-0.33, 0.066],
    ],
    caudal: true,
    thorns: 3,
  },
};

/** Rays, skates and guitarfish: a flat disc lying on the sand, or rippling its wing edges to swim. */
export class Ray extends Creature<"ray"> {
  readonly family = "ray";
  motion = 11;
  relief = 0.5;
  onSand = true;
  outline = "kite";
  eye: Eye = { s: 0.2, y: 0.5, r: 0.017, iris: "#c8b060", pupil: 0.4 };
  apply(traits: Traits<"ray">): void {
    super.apply(traits);
    // an eagle ray flies in open water on beating wings, as a manta does, and never lies on the sand
    if (this.outline === "eagle") {
      this.motion = 6;
      this.onSand = false;
      // all but round: it only tells the graphic look that these wings are not a manta's (shaders/graphic.ts)
      this.eye = { ...this.eye, slit: 0.01 };
    }
  }
  build = (hi: boolean): Float32Array =>
    mesh((put) => {
      const eagle = this.outline === "eagle",
        D = DISCS[this.outline],
        front = curve(D.front),
        rear = curve(D.rear);
      /** The top of the back, at t across (-1 to 1) and c from the front edge to the rear. */
      const at = (t: number, c: number, top: boolean): Vec3 => {
        const q = Math.min(1, Math.abs(t)),
          x = front(q) + (rear(q) - front(q)) * c,
          lens = Math.max(0, Math.sin(Math.PI * c ** 0.85)) ** 0.65,
          high = 0.062 * (1 - q * q) ** 2 + 0.01 * (1 - q),
          // a low ridge over the backbone
          ridge = 0.012 * Math.exp(-((t / 0.12) ** 2));
        return [x, 0.004 + (top ? (high + ridge) * lens : 0), t * D.half];
      };
      for (const top of [true, false])
        sheet(
          put,
          hi ? 30 : 9,
          hi ? 56 : 14,
          (a, b) => at(b * 2 - 1, (1 - Math.cos(a * Math.PI)) / 2, top),
          (a, b) => {
            const p = at(b * 2 - 1, (1 - Math.cos(a * Math.PI)) / 2, top);
            return [
              0.5 - p[0],
              (top ? 0.02 : 0.55) + 0.44 * Math.abs(b * 2 - 1),
              0,
              Math.abs(b * 2 - 1),
            ];
          },
          () => [0, top ? 1 : -1, 0],
        );
      // The pelvic fins: two rounded lobes behind the disc, beside the tail.
      const hind = rear(0.15);
      for (const side of [1, -1])
        leaf(
          put,
          (a) => [
            hind + 0.035 - 0.12 * a,
            0.006,
            side * (0.02 + 0.075 * Math.sin((Math.PI * a) / 1.4)),
          ],
          (a) => [hind + 0.035 - 0.12 * a, 0.012, side * 0.012],
          [0.5 - hind, 0.6 - hind],
          0.3,
        );
      // The tail, from under the back of the disc to the tip.
      const from = hind + 0.07,
        tail = (t: number): Vec3 => [
          from - (from + 0.5) * t,
          0.02 * (1 - t) + 0.01,
          0.02 * t * t * Math.sin(t * 3),
        ],
        girth = (t: number) =>
          D.tail * (1 - t) ** (D.caudal ? 0.8 : 1.4) + 0.0026;
      limb(put, tail, girth, hi ? 30 : 8, hi ? 10 : 5, [0.5 - from, 1], (t) =>
        eagle ? 0 : -t,
      );
      for (const [x, high] of D.fins) {
        const y = 0.012 + girth((from - x) / (from + 0.5));
        leaf(
          put,
          (a) => [x + 0.035 - 0.05 * a, y + high * a, 0],
          (a) => [x - 0.03 - 0.028 * a, y - 0.006 + high * a * 0.8, 0],
          [0.5 - x, 0.54 - x],
          0.15,
          eagle ? 0 : -0.6,
        );
      }
      if (D.caudal)
        for (const up of [1, -1])
          leaf(
            put,
            (a) => [-0.4 - 0.09 * a, 0.02 + (up > 0 ? 0.072 : -0.012) * a, 0],
            () => [-0.5, 0.014, 0],
            [0.9, 1],
            0.2,
            -0.9,
          );
      // Thorns down the middle of the back and along the tail.
      const rows = D.thorns ?? 0;
      for (let row = 0; row < rows; row++) {
        const t = rows > 1 ? (row - 1) * 0.16 : 0;
        for (let i = 0; i < (row === 1 || rows === 1 ? 16 : 7); i++) {
          const x = (row === 1 || rows === 1 ? 0.3 : 0.26) - 0.042 * i,
            edge = from + 0.05,
            q = Math.abs(t),
            c = (x - front(q)) / (rear(q) - front(q)),
            base: Vec3 =
              x > edge
                ? add(at(t, c, true), [0, -0.003, 0])
                : [x, 0.014 + girth((from - x) / (from + 0.5)), t * 0.1];
          cone(
            put,
            base,
            add(base, [-0.012, 0.022, 0]),
            0.0075,
            [0.5 - x, 0.5 - x],
            i,
            0,
          );
        }
      }
      // An eagle ray's head: a deep wedge ahead of the wings, ending in a flat rounded snout.
      if (eagle) {
        blob(
          put,
          [0.418, 0.017, 0],
          [0.086, 0.034, 0.055],
          hi ? 18 : 6,
          [0.03, 0.12],
        );
        for (const side of [1, -1])
          eyeDome(
            put,
            hi,
            [0.405, 0.028, side * 0.06],
            norm([0.15, 0.25, side]),
            this.eye.r,
          );
        return;
      }
      // Raised eyes, each with the dark breathing hole behind it.
      const eye = front(0) - (this.outline === "skate" ? 0.17 : 0.11);
      for (const side of [1, -1]) {
        const t = (side * 0.045) / D.half,
          c =
            (eye - front(Math.abs(t))) /
            (rear(Math.abs(t)) - front(Math.abs(t))),
          base = at(t, c, true);
        blob(put, add(base, [0, 0.002, 0]), [0.032, 0.02, 0.022], hi ? 12 : 5, [
          0.5 - eye - 0.02,
          0.5 - eye + 0.02,
        ]);
        eyeDome(
          put,
          hi,
          add(base, [0.006, 0.02, side * 0.012]),
          norm([0.3, 0.7, side * 0.65]),
          this.eye.r,
          true,
        );
        const hole = add(base, [-0.042, 0.004, side * 0.004]);
        sheet(
          put,
          3,
          8,
          (a, b) => [
            hole[0] + Math.cos(b * 6.28318) * 0.014 * a,
            hole[1] + 0.006 * (1 - a),
            hole[2] + Math.sin(b * 6.28318) * 0.01 * a,
          ],
          () => [0.9, 0.5, 4, 0],
          () => [0, 1, 0],
        );
      }
    });
}

/* ---- brittle stars ---- */

/** Brittle stars: a small round disc and five thin snaking arms, bristling with spines. */
export class BrittleStar extends Creature<"brittle-star"> {
  readonly family = "brittle-star";
  motion = 3;
  relief = 1.2;
  /** Tucks itself against the rock (wildlife/spots.ts). */
  shelter = true;
  /** The disc's radius and an arm's at its root. */
  disc = 0.085;
  armWidth = 0.022;
  /** Spines on each side of an arm, and how long they are. */
  spines = 26;
  spine = 0.035;
  build = (hi: boolean): Float32Array =>
    mesh((put) => {
      const r = this.disc,
        w = this.armWidth;
      sheet(
        put,
        hi ? 14 : 5,
        hi ? 50 : 15,
        (a, b) => {
          const g = b * 6.28318,
            // five-cornered, bulging between the arms
            out = r * (1 - 0.1 * Math.cos(5 * (g - 0.3))) * a;
          return [
            Math.cos(g) * out,
            0.012 + r * 0.42 * (1 - a ** 4) ** 0.5,
            Math.sin(g) * out,
          ];
        },
        (a, b) => {
          const g = b * 6.28318;
          return [
            a * 0.15,
            Math.abs(Math.sin((2.5 * (g - 0.3)) % 3.14159)) * 0.3,
            0,
            0,
          ];
        },
        () => [0, 1, 0],
      );
      for (let k = 0; k < 5; k++) {
        const g = (k / 5) * 6.28318 + 0.3,
          long = 0.5 - r * 0.7 - 0.05 * noise(k + 2),
          // each arm snakes and curls its own way
          wave = 5 + 4 * noise(k + 7),
          swing = (0.05 + 0.05 * noise(k + 11)) * (k % 2 ? 1 : -1),
          curl = (noise(k + 5) - 0.5) * 1.3,
          path = (t: number): Vec3 => {
            const a = g + curl * t * t,
              out = r * 0.7 + long * t * (1 - 0.12 * Math.abs(curl) * t),
              side = swing * Math.sin(t * wave) * Math.min(1, t * 3);
            return [
              Math.cos(a) * out - Math.sin(a) * side,
              0.008 + (r * 0.3 + w) * (1 - t) ** 2,
              Math.sin(a) * out + Math.cos(a) * side,
            ];
          },
          radius = (t: number) => w * (1 - 0.72 * t) * (1 - t ** 10) ** 0.5;
        limb(
          put,
          path,
          radius,
          hi ? 40 : 10,
          hi ? 8 : 4,
          [0.2, 1],
          (t) => t * 0.9,
        );
        const n = hi ? this.spines : Math.round(this.spines / 3);
        for (let i = 0; i < n; i++) {
          const t = 0.05 + (0.92 * i) / n,
            along = norm(sub(path(t + 0.01), path(t - 0.01))),
            side = norm(cross(along, [0, 1, 0]));
          for (const s of [1, -1]) {
            const base = add(path(t), side, s * radius(t) * 0.8),
              len =
                this.spine * (1 - 0.5 * t) * (0.8 + 0.4 * noise(i + k * 31)),
              tip = add(add(base, side, s * len), along, len * 0.45);
            tip[1] += len * (0.25 + 0.3 * noise(i * 3 + k));
            cone(
              put,
              base,
              tip,
              Math.max(0.0022, this.spine * 0.09),
              [0.2 + 0.8 * t, 0.2 + 0.8 * t],
              0.5,
              t * 0.9,
            );
          }
        }
      }
    });
}

/* ---- spiny lobsters ---- */

/** A spiny lobster: two long thick antennae, a thorny carapace, ten walking legs and a jointed tail. No claws. */
export class Lobster extends Creature<"lobster"> {
  readonly family = "lobster";
  motion = 3;
  relief = 1.3;
  shelter = true;
  eye = { s: 0.2, y: 0.5, r: 0.024, iris: "#3a2a14", pupil: 0.7 };
  build = (hi: boolean): Float32Array =>
    mesh((put) => {
      const n = hi ? 22 : 7;
      // carapace, u 0 to 0.3
      blob(put, [0.1, 0.125, 0], [0.185, 0.082, 0.095], n, [0, 0.3]);
      // thorns over it, pointing forward
      for (let i = 0; i < (hi ? 90 : 24); i++) {
        const x = -0.6 + 1.45 * noise(i),
          g = (noise(i + 200) - 0.5) * 2.6,
          q = Math.sqrt(1 - x * x),
          base: Vec3 = [
            0.1 + x * 0.185,
            0.125 + Math.cos(g) * q * 0.08,
            Math.sin(g) * q * 0.093,
          ];
        cone(
          put,
          base,
          add(base, [0.022, 0.02 * Math.cos(g) + 0.006, 0.014 * Math.sin(g)]),
          0.0065,
          [0.02, 0.29],
          i,
          0,
        );
      }
      // the tail: overlapping rings that curve down behind, u 0.3 to 0.55
      for (let i = 0; i < 6; i++) {
        const x = -0.075 - 0.052 * i,
          y = 0.12 - 0.0021 * i * i,
          k = 1 - 0.07 * i,
          u = 0.3 + 0.04 * i;
        blob(put, [x, y, 0], [0.043, 0.065 * k, 0.085 * k], n, [u, u + 0.045]);
        // a spike at each side of a ring
        for (const side of [1, -1])
          cone(
            put,
            [x - 0.01, y - 0.02, side * 0.078 * k],
            [x - 0.045, y - 0.05, side * 0.1 * k],
            0.012,
            [u, u + 0.04],
            i,
            0,
          );
      }
      // the tail fan
      for (let k = -2; k <= 2; k++) {
        const z = k * 0.036;
        leaf(
          put,
          (a) => [
            -0.36 - 0.13 * a,
            0.066 - 0.035 * a,
            z * (0.5 + a) - 0.024 * Math.sin(Math.PI * a ** 0.8) - 0.004,
          ],
          (a) => [
            -0.36 - 0.13 * a,
            0.066 - 0.035 * a,
            z * (0.5 + a) + 0.024 * Math.sin(Math.PI * a ** 0.8) + 0.004,
          ],
          [0.45, 0.55],
          0.1 + 0.05 * Math.abs(k),
        );
      }
      for (const side of [1, -1]) {
        // eyes on short stalks, under a pair of horns
        blob(
          put,
          [0.265, 0.15, side * 0.05],
          [0.026, 0.024, 0.022],
          n,
          [0, 0.05],
        );
        eyeDome(
          put,
          hi,
          [0.282, 0.166, side * 0.06],
          norm([0.55, 0.45, side * 0.7]),
          this.eye.r,
          true,
        );
        for (const [from, to] of [
          [
            [0.23, 0.185, side * 0.045],
            [0.34, 0.235, side * 0.066],
          ],
          [
            [0.28, 0.14, side * 0.015],
            [0.33, 0.15, side * 0.02],
          ],
        ] as [Vec3, Vec3][])
          cone(put, from, to, 0.016, [0.02, 0.08], 0, 0);
        // ten legs: up from the side to a knee, then down to the rock
        for (let k = 0; k < 5; k++) {
          const x = 0.2 - 0.052 * k,
            lean = [0.15, 0.07, 0, -0.08, -0.15][k],
            leg = through([
              [x, 0.085, side * 0.055],
              [x + lean * 0.55, 0.15 - 0.006 * k, side * (0.175 + 0.008 * k)],
              [x + lean, 0.075, side * (0.24 + 0.01 * k)],
              [x + lean * 1.25, 0.003, side * (0.26 + 0.012 * k)],
            ]);
          limb(
            put,
            leg,
            (t) => 0.019 * (1 - 0.7 * t),
            hi ? 24 : 6,
            hi ? 7 : 4,
            [0.56, 0.78],
            (t) => 0.25 * t * (1 - t),
          );
        }
        // the antennae: as thick as a leg at the root, longer than the body, rough with small thorns
        const feeler = smooth([
          [0.27, 0.13, side * 0.045],
          [0.42, 0.19, side * 0.11],
          [0.58, 0.25, side * 0.2],
          [0.72, 0.27, side * 0.34],
          [0.8, 0.22, side * 0.52],
        ]);
        limb(
          put,
          feeler,
          (t) => 0.026 * (1 - t) ** 1.3 + 0.0042,
          hi ? 40 : 10,
          hi ? 8 : 4,
          [0.82, 1],
          (t) => t,
        );
        for (let i = 0; i < (hi ? 14 : 0); i++) {
          const t = 0.03 + i * 0.026,
            p = feeler(t),
            r = 0.026 * (1 - t) ** 1.3 + 0.0042;
          cone(
            put,
            add(p, [0, r * 0.8, 0]),
            add(p, [0.016, r + 0.012, side * 0.004]),
            0.004,
            [0.82 + 0.18 * t, 0.82 + 0.18 * t],
            i,
            t,
          );
        }
        // and the two small forked feelers between them
        for (const [y, z] of [
          [0.33, 0.1],
          [0.27, 0.05],
        ])
          limb(
            put,
            smooth([
              [0.29, 0.145, side * 0.014],
              [0.4, 0.23, side * 0.03],
              [0.52, y, side * z],
            ]),
            (t) => 0.0062 * (1 - 0.7 * t),
            hi ? 14 : 4,
            4,
            [0.82, 0.9],
            (t) => t * 0.8,
          );
      }
    });
}

/* ---- jellies ---- */

/** A small swimming bell: a see-through dome with its canals, a ring of tentacles and the mouth hanging inside. */
export class Jellyfish extends Creature<"jellyfish"> {
  readonly family = "jellyfish";
  motion = 12;
  openWater = true;
  relief = 0;
  /** The bell's height, its width being 1. */
  tall = 0.4;
  /** Canals from the top to the rim, the tentacles round it, and how long they hang. */
  canals = 4;
  tentacles = 90;
  trail = 0.9;
  build = (hi: boolean): Float32Array =>
    mesh((put) => {
      const H = this.tall,
        low = -H * 0.45;
      /** A point of the bell, a from its top to its rim and b round it. */
      const bell = (a: number, b: number, in_ = 0): Vec3 => {
        const p = a * 1.62,
          g = b * 6.28318,
          r =
            (0.5 - in_) *
            Math.sin(Math.min(p, 1.5708)) ** 0.85 *
            (1 - 0.05 * Math.max(0, a - 0.9) * 10);
        return [
          Math.cos(g) * r,
          low + (H - in_) * Math.cos(p),
          Math.sin(g) * r,
        ];
      };
      sheet(
        put,
        hi ? 20 : 7,
        hi ? 56 : 18,
        (a, b) => bell(a, b),
        (a, b) => [a, b, 5, a],
        (a, b) => {
          const p = bell(a, b);
          return [p[0], p[1] - low + 0.05, p[2]];
        },
      );
      // the canals, on the inside of the bell
      for (let k = 0; k < this.canals; k++) {
        const g = k / this.canals + 0.1,
          thick = this.canals > 8 ? 0.0035 : 0.009;
        limb(
          put,
          (t) => bell(0.04 + 0.96 * t, g, 0.012),
          () => thick,
          hi ? 16 : 6,
          hi ? 5 : 3,
          [0.3, 0.45],
          (t) => 0.04 + 0.96 * t,
        );
      }
      // the ring canal round the rim
      limb(
        put,
        (t) => bell(1, t, 0.006),
        () => 0.011,
        hi ? 56 : 18,
        hi ? 5 : 3,
        [0.3, 0.45],
        () => 1,
      );
      const m = hi ? this.tentacles : Math.round(this.tentacles / 3);
      for (let k = 0; k < m; k++) {
        const g = k / m,
          root = bell(1, g),
          long = this.trail * (0.55 + 0.45 * noise(k)),
          a = g * 6.28318;
        limb(
          put,
          (t) => [
            root[0] + Math.cos(a) * 0.07 * Math.sin(t * 2.6),
            root[1] - long * t,
            root[2] +
              Math.sin(a) * 0.07 * Math.sin(t * 2.6) +
              0.02 * Math.sin(t * 9 + k) * t,
          ],
          (t) => (this.tentacles > 50 ? 0.0032 : 0.011) * (1 - 0.6 * t),
          hi ? 10 : 4,
          3,
          [0.5, 0.65],
          (t) => 1 + t,
        );
      }
      // the mouth: a short stalk under the top, with four frilled lips
      const top = low + H - 0.05,
        stalk = top - H * 0.42;
      limb(
        put,
        (t) => [0, top + (stalk - top) * t, 0],
        (t) => 0.05 * (1 - 0.4 * t),
        hi ? 8 : 3,
        hi ? 8 : 4,
        [0.72, 0.85],
        () => 0.15,
      );
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * 6.28318 + 0.6;
        limb(
          put,
          (t) => [
            Math.cos(a) * 0.14 * t,
            stalk - 0.06 * t * t + 0.02 * Math.sin(t * 7),
            Math.sin(a) * 0.14 * t,
          ],
          (t) => 0.026 * (1 - t) + 0.006,
          hi ? 8 : 3,
          hi ? 6 : 3,
          [0.85, 1],
          () => 0.3,
        );
      }
    });
}
