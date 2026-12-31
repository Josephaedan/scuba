// Animals that are not a body with fins: each family builds its own mesh. Lengths are fractions of the animal's
// size. An animal that sits on the rock has the rock at y = 0; one in open water is centred on it.
// The motion weights are read by shaders/animal.ts.
import { Fish } from "./base";
import { anatomy, around, cone, eyeDome, type Put } from "./mesh";
import type { Curve } from "./types";
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";

type Point = (t: number) => Vec3;

/** Numbers that look random and are the same on every visit. */
export const noise = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** A grid of quads over two parameters, with normals taken from its own slope. `out` points away from inside. */
export function sheet(
  put: Put,
  na: number,
  nb: number,
  point: (a: number, b: number) => Vec3,
  attr: (a: number, b: number) => [u: number, v: number, r: number, w: number],
  out?: (a: number, b: number) => Vec3,
): void {
  const normal = (a: number, b: number): Vec3 => {
    const e = 0.004,
      A = Math.min(1 - e, Math.max(e, a)),
      B = Math.min(1 - e, Math.max(e, b));
    let n = norm(
      cross(
        sub(point(A + e, B), point(A - e, B)),
        sub(point(A, B + e), point(A, B - e)),
      ),
    );
    if (out) {
      const o = out(a, b);
      if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0)
        n = [-n[0], -n[1], -n[2]];
    }
    return n;
  };
  // Each grid point is shared by up to six corners, so it is worked out once.
  const grid: Parameters<Put>[] = [];
  for (let x = 0; x <= na; x++)
    for (let y = 0; y <= nb; y++) {
      const a = x / na,
        b = y / nb;
      grid.push([point(a, b), normal(a, b), ...attr(a, b)]);
    }
  for (let i = 0; i < na; i++)
    for (let j = 0; j < nb; j++)
      for (const [x, y] of [
        [i, j],
        [i + 1, j],
        [i + 1, j + 1],
        [i, j],
        [i + 1, j + 1],
        [i, j + 1],
      ])
        put(...grid[x * (nb + 1) + y]);
}

/** A round limb along a path, painted with the hide from u0 to u1. Its end is closed to a point. */
export function limb(
  put: Put,
  path: Point,
  radius: (t: number) => number,
  nt: number,
  ns: number,
  [u0, u1]: [number, number],
  weight: (t: number) => number = () => 0,
): void {
  const frame = (t: number) => {
    const d = norm(
        sub(path(Math.min(1, t + 0.01)), path(Math.max(0, t - 0.01))),
      ),
      x = norm(cross(d, Math.abs(d[1]) < 0.92 ? [0, 1, 0] : [0, 0, 1])),
      y = cross(x, d);
    return [x, y];
  };
  const out = (t: number, b: number): Vec3 => {
    const [x, y] = frame(t),
      g = b * 6.28318;
    return add(add([0, 0, 0], y, Math.cos(g)), x, Math.sin(g));
  };
  sheet(
    put,
    nt,
    ns,
    (t, b) => add(path(t), out(t, b), t > 0.999 ? 0 : radius(t)),
    (t, b) => [u0 + (u1 - u0) * t, around(b * 6.28318), 0, weight(t)],
    out,
  );
}

/** An ellipsoid, painted with the hide from u0 at its +x end to u1. */
export function blob(
  put: Put,
  centre: Vec3,
  [rx, ry, rz]: Vec3,
  n: number,
  [u0, u1]: [number, number],
  weight = 0,
  tilt = 0,
): void {
  const unit = (a: number, b: number): Vec3 => {
      const t = a * Math.PI,
        g = b * 6.28318;
      return [
        Math.cos(t),
        Math.sin(t) * Math.cos(g),
        Math.sin(t) * Math.sin(g),
      ];
    },
    turn = ([x, y, z]: Vec3): Vec3 => [
      x * Math.cos(tilt) - y * Math.sin(tilt),
      x * Math.sin(tilt) + y * Math.cos(tilt),
      z,
    ];
  sheet(
    put,
    n,
    n,
    (a, b) => {
      const [x, y, z] = unit(a, b);
      return add(centre, turn([x * rx, y * ry, z * rz]));
    },
    (a, b) => [u0 + (u1 - u0) * a, around(b * 6.28318), 0, weight],
    (a, b) => {
      const [x, y, z] = unit(a, b);
      return turn([x / rx, y / ry, z / rz]);
    },
  );
}

export const mesh = (draw: (put: Put) => void): Float32Array => {
  const V: number[] = [];
  draw((p, n, u, v, r, w) => {
    V.push(p[0], p[1], p[2], n[0], n[1], n[2], u, v, r, w);
  });
  return new Float32Array(V);
};

/** What these animals share: no gills, scales or fish mouth, and an outline only for the skin painter. */
export abstract class Creature<
  F extends
    | "cuttlefish"
    | "octopus"
    | "urchin"
    | "sea-star"
    | "feather-star"
    | "sea-cucumber"
    | "sea-squirt"
    | "ray"
    | "brittle-star"
    | "lobster"
    | "jellyfish",
> extends Fish<F> {
  body = 1;
  blunt = 0.02;
  e = 2;
  gill = 0;
  scales = 0;
  relief = 0.6;
  mouth = { len: 0, y: -1 };
  eye = { s: 0.5, y: 0, r: 0.0001, iris: "#101010", pupil: 0.5 };
  swim = { a0: 0, a1: 0, pow: 1, k: 1, flap: 0, rate: 1 };
  fins = [];
  top: Curve = [
    [0, 0.14],
    [1, 0.14],
  ];
  bot: Curve = [
    [0, -0.14],
    [1, -0.14],
  ];
  wid: Curve = [
    [0, 0.14],
    [1, 0.14],
  ];
}

/** Cuttlefish: a broad flat mantle with a fin right round it, big eyes and a bunch of arms held forward. */
export class Cuttlefish extends Creature<"cuttlefish"> {
  readonly family = "cuttlefish";
  motion = 4;
  eye = { s: 0.29, y: 0.45, r: 0.05, iris: "#c8b878", pupil: 0.14 };
  top: Curve = [
    [0, 0.02],
    [0.2, 0.05],
    [0.29, 0.1],
    [0.37, 0.085],
    [0.5, 0.14],
    [0.72, 0.125],
    [0.92, 0.055],
    [1, 0.012],
  ];
  bot: Curve = [
    [0, -0.02],
    [0.2, -0.045],
    [0.29, -0.085],
    [0.37, -0.07],
    [0.5, -0.09],
    [0.72, -0.08],
    [0.92, -0.04],
    [1, -0.012],
  ];
  wid: Curve = [
    [0, 0.02],
    [0.2, 0.06],
    [0.29, 0.125],
    [0.37, 0.1],
    [0.5, 0.17],
    [0.72, 0.15],
    [0.92, 0.07],
    [1, 0.012],
  ];
  build = (hi: boolean): Float32Array =>
    mesh((put) => {
      const A = anatomy(this),
        start = 0.22;
      // head and mantle
      sheet(
        put,
        hi ? 48 : 14,
        hi ? 32 : 10,
        (a, b) => A.pt(start + (1 - start) * a, b * 6.28318),
        (a, b) => [start + (1 - start) * a, around(b * 6.28318), 0, 0],
        (a, b) => [
          a < 0.03 ? 1 : a > 0.97 ? -1 : 0,
          Math.cos(b * 6.28318),
          Math.sin(b * 6.28318),
        ],
      );
      // eight arms held together in front, a blunt bundle that dips a little
      for (let k = 0; k < 8; k++) {
        const g = ((k + 0.5) / 8) * 6.28318,
          y = Math.cos(g),
          z = Math.sin(g),
          reach = 0.24 + 0.05 * Math.abs(z) - 0.035 * Math.max(0, y);
        limb(
          put,
          (t) => [
            0.29 + reach * t,
            // held together at first, then parting and curling a little at the tips
            y * 0.042 * (1 - 0.5 * t) - 0.07 * t * t + 0.02 * y * t ** 3,
            z * 0.062 * (1 - 0.6 * t) + 0.025 * z * t ** 3,
          ],
          (t) => 0.042 * (1 - t) ** 0.6 + 0.003,
          hi ? 14 : 5,
          hi ? 8 : 4,
          [0.2, 0],
        );
      }
      // the fin: one smooth skirt along each side of the mantle, from behind the eyes to the tip
      for (const side of [1, -1])
        for (const face of [1, -1])
          sheet(
            put,
            hi ? 64 : 24,
            3,
            (a, b) => {
              const s = 0.4 + 0.59 * a,
                [t, bt, w] = A.sec(s),
                out = 0.125 * Math.sin(Math.PI * (0.06 + 0.9 * a)) ** 0.5;
              return [
                0.5 - s,
                // the skirt hangs a little, so that it shows from the side
                (t + bt) / 2 + face * 0.0012 - out * b * 0.45,
                side * (w * 0.92 + out * b),
              ];
            },
            (a, b) => [b, (0.04 + 0.92 * a) / 6, 1, side * b],
            () => [0, face, 0],
          );
      for (const side of [1, -1]) {
        const at = add(A.pt(this.eye.s, 1.13 * side), [0, 0.002, side * 0.012]),
          look = norm([0.25, 0.25, side]);
        eyeDome(put, hi, at, look, this.eye.r, true);
        wPupil(put, at, look, this.eye.r);
      }
    });
}

/** The W-shaped pupil of a cuttlefish, laid just over its eye in the colour the pectoral fins would have. */
function wPupil(put: Put, at: Vec3, look: Vec3, r: number): void {
  const up = norm(cross(look, [1, 0, 0])),
    ahead = norm(cross(up, look)),
    centre = add(at, look, -r * 0.52),
    on = (x: number, y: number): Vec3 => norm(add(add(look, ahead, x), up, y));
  const corners = [
    [-0.62, 0.3],
    [-0.36, -0.22],
    [0, 0.1],
    [0.36, -0.22],
    [0.62, 0.3],
  ];
  for (let i = 0; i + 1 < corners.length; i++) {
    const [x0, y0] = corners[i],
      [x1, y1] = corners[i + 1];
    for (const [x, y] of [
      [x0, y0 - 0.09],
      [x1, y1 - 0.09],
      [x1, y1 + 0.09],
      [x0, y0 - 0.09],
      [x1, y1 + 0.09],
      [x0, y0 + 0.09],
    ]) {
      const d = on(x, y);
      put(add(centre, d, r * 1.035), d, 0.5, (3 + 0.5) / 6, 3, 0);
    }
  }
}

/** Octopus: a soft sac of a mantle, raised eyes and eight curling arms spread over the rock. */
export class Octopus extends Creature<"octopus"> {
  readonly family = "octopus";
  motion = 2;
  eye = { s: 0, y: 0, r: 0.034, iris: "#c8a050", pupil: 0.55 };
  top: Curve = [
    [0, 0.05],
    [1, 0.05],
  ];
  bot: Curve = [
    [0, -0.05],
    [1, -0.05],
  ];
  wid: Curve = [
    [0, 0.05],
    [1, 0.05],
  ];
  build = (hi: boolean): Float32Array =>
    mesh((put) => {
      const arm = (k: number): Point => {
        const a = ((k + 0.5) / 8) * 6.28318,
          curl = (k % 3 ? 1 : -1) * (0.3 + 0.55 * noise(k)),
          len = 0.4 + 0.11 * noise(k + 9);
        return (t) => {
          const g = a + curl * t * t * t,
            r = 0.04 + len * t * (1 - 0.18 * t);
          return [
            Math.cos(g) * r + 0.02,
            0.012 +
              0.11 * (1 - t) ** 2.2 +
              0.045 * Math.max(0, t - 0.8) ** 0.5 * noise(k + 3),
            Math.sin(g) * r,
          ];
        };
      };
      for (let k = 0; k < 8; k++)
        limb(
          put,
          arm(k),
          (t) => 0.052 * (1 - t) ** 0.7 + 0.008 * (1 - t ** 6),
          hi ? 36 : 10,
          hi ? 10 : 5,
          [0.35, 1],
          // whole part: which arm; the rest: how far along it
          (t) => k + 1 + t * 0.99,
        );
      // the web between the arms
      for (let k = 0; k < 8; k++) {
        const a = arm(k),
          b = arm((k + 1) % 8);
        sheet(
          put,
          hi ? 8 : 3,
          hi ? 4 : 2,
          (t, s) => {
            const p = add(a(t * 0.36), sub(b(t * 0.36), a(t * 0.36)), s);
            p[1] -= 0.035 * Math.sin(Math.PI * s) * t;
            return p;
          },
          (t, s) => [0.3 + 0.2 * t, s, 0, 0],
          () => [0, 1, 0],
        );
      }
      // head, and the mantle sac leaning back over it
      blob(
        put,
        [0.02, 0.125, 0],
        [0.1, 0.085, 0.095],
        hi ? 24 : 8,
        [0.1, 0.35],
      );
      blob(
        put,
        [-0.115, 0.2, 0],
        [0.17, 0.115, 0.125],
        hi ? 30 : 10,
        [0.4, 0],
        -1,
        -0.45,
      );
      for (const side of [1, -1]) {
        const at: Vec3 = [0.045, 0.19, side * 0.062];
        blob(put, at, [0.042, 0.04, 0.038], hi ? 14 : 6, [0.12, 0.2]);
        eyeDome(
          put,
          hi,
          add(at, [0.008, 0.012, side * 0.034]),
          norm([0.3, 0.3, side]),
          this.eye.r,
          true,
        );
      }
    });
}

/** Sea urchins: a round shell bristling with spines. */
export class Urchin extends Creature<"urchin"> {
  readonly family = "urchin";
  motion = 3;
  relief = 1;
  spines = 260;
  spine = 0.3;
  spineWidth = 0.008;
  cups = 0;
  /** Bare bands running down from the top, between the spines. */
  bands = 0;
  build = (hi: boolean): Float32Array =>
    mesh((put) => {
      const r = Math.max(0.1, 0.5 - this.spine),
        centre: Vec3 = [0, r * 0.78, 0];
      blob(put, centre, [r, r * 0.78, r], hi ? 28 : 9, [0, 0.55]);
      const n = hi ? this.spines : Math.round(this.spines / 4);
      for (let i = 0; i < n; i++) {
        // spread over all but the underside by the golden angle
        const g = i * 2.39996;
        if (this.bands && Math.cos(g * this.bands) > 0.35) continue;
        const y = 1 - (1.62 * (i + 0.5)) / n,
          q = Math.sqrt(1 - y * y),
          d: Vec3 = [q * Math.cos(g), y, q * Math.sin(g)],
          base = add(centre, [d[0] * r, d[1] * r * 0.78, d[2] * r]),
          long = this.spine * (0.45 + 0.55 * noise(i)),
          dir = norm(
            add(d, [noise(i + 1) - 0.5, 0.35, noise(i + 2) - 0.5], 0.55),
          ),
          tip = add(base, dir, this.cups ? long * 0.6 : long);
        tip[1] = Math.max(0.01, tip[1]);
        cone(
          put,
          base,
          tip,
          this.spineWidth * (hi ? 1 : 2.4),
          [0.6, 1],
          g,
          0.4,
        );
        if (this.cups && hi && i % 2 === 0) {
          // a round, scalloped flower of jaws at the end of a stalk
          const x = norm(cross(dir, [0, 1, 0.3])),
            z = cross(dir, x),
            rim = (j: number): Vec3 =>
              add(
                add(
                  add(tip, dir, this.cups * 0.3),
                  x,
                  Math.cos(j * 0.5236) * this.cups * (j % 4 ? 1 : 0.82),
                ),
                z,
                Math.sin(j * 0.5236) * this.cups * (j % 4 ? 1 : 0.82),
              );
          for (let j = 0; j < 12; j++) {
            put(tip, dir, 0.62, 0.5, 0, 0.4);
            put(rim(j), dir, 0.98, j / 12, 0, 0.4);
            put(rim(j + 1), dir, 0.98, (j + 1) / 12, 0, 0.4);
          }
        }
      }
    });
}

/** Sea stars: cushions, stars with round arms, and the many-armed crown-of-thorns. */
export class SeaStar extends Creature<"sea-star"> {
  readonly family = "sea-star";
  motion = 3;
  relief = 1.2;
  arms = 5;
  /** Half the width of an arm at its root. */
  armWidth = 0.055;
  /** From 0, separate arms, to 1, a domed cushion with the arms as its corners. */
  cushion = 0;
  /** Webbing between the arms: 0 separate arms, 1 nearly pentagonal. */
  web = 0;
  spines = 0;
  spine = 0.06;
  /** Arms of unlike length, each curving its own way. */
  uneven = 0;
  build = (hi: boolean): Float32Array =>
    mesh((put) => {
      const w = this.armWidth,
        n = this.arms,
        surface: [Vec3, Vec3][] = [];
      if (this.cushion > 0.5 || this.web > 0) {
        const isWeb = this.web > 0;
        const inner = isWeb ? 0.18 + 0.19 * this.web : 0.39;
        const lobe = isWeb ? 0.5 - inner : 0.11;
        const peak = isWeb ? 0.095 + 0.06 * this.cushion : 0.2;
        const pow = isWeb ? 1.85 : 3;
        const at = (a: number, b: number): Vec3 => {
          const g = b * 6.28318,
            corner = Math.abs(Math.cos((g * n) / 2)) ** pow,
            reach = inner + lobe * corner,
            r = reach * a;
          return [
            Math.cos(g) * r,
            peak * (1 - a ** 3.2) ** 0.65 + 0.012,
            Math.sin(g) * r,
          ];
        };
        sheet(
          put,
          hi ? 26 : 8,
          hi ? 60 : 20,
          at,
          (a, b) => [a, Math.abs(1 - 2 * ((b * n) % 1)), 0, 0],
          () => [0, 1, 0],
        );
        for (let i = 0; i < this.spines; i++)
          surface.push([
            at(Math.sqrt(noise(i)) * 0.95, noise(i + 500)),
            [0, 1, 0],
          ]);
      } else {
        blob(
          put,
          [0, w * 0.55, 0],
          [w * 1.7, w * 0.8, w * 1.7],
          hi ? 18 : 7,
          [0, 0.3],
        );
        for (let k = 0; k < n; k++) {
          const g =
              (k / n) * 6.28318 + 0.3 + this.uneven * (noise(k + 31) - 0.5),
            bend = (noise(k) - 0.5) * (0.5 + 2.4 * this.uneven),
            long =
              (0.46 + 0.05 * noise(k + 4)) *
              (1 - this.uneven * 0.5 * noise(k + 17)),
            path: Point = (t) => [
              Math.cos(g + bend * t * t) * long * t,
              w * (0.95 - 0.5 * t),
              Math.sin(g + bend * t * t) * long * t,
            ],
            // an uneven star's arms are round fingers of nearly one width
            thin = this.uneven ? 0.28 : 0.5,
            radius = (t: number) => w * (1 - thin * t) * (1 - t ** 8) ** 0.5;
          limb(put, path, radius, hi ? 24 : 7, hi ? 12 : 6, [0.1, 1]);
          for (let i = 0; i < this.spines / n; i++) {
            const t = 0.08 + (0.9 * i * n) / this.spines,
              round = (noise(i + k * 71) - 0.5) * 2.4,
              side = norm(cross([0, 1, 0], sub(path(t + 0.02), path(t)))),
              d = add([0, Math.cos(round), 0], side, Math.sin(round));
            surface.push([add(path(t), d, radius(t)), norm(d)]);
          }
        }
      }
      const knobby = this.spine < 0.046 && this.armWidth >= 0.068;
      for (let i = 0; i < surface.length; i += hi ? 1 : 3) {
        const [p, d] = surface[i];
        cone(
          put,
          p,
          add(
            p,
            d,
            knobby
              ? this.spine * 0.55 * (0.85 + 0.3 * noise(i))
              : this.spine * (0.6 + 0.6 * noise(i)),
          ),
          knobby ? this.spine * 0.44 : this.spine * 0.16,
          [0.7, 1],
          i,
          0,
        );
      }
    });
}

/** Feather stars: many curled arms, each a frond, raised to catch the current. */
export class FeatherStar extends Creature<"feather-star"> {
  readonly family = "feather-star";
  motion = 3;
  arms = 24;
  build = (hi: boolean): Float32Array =>
    mesh((put) => {
      blob(put, [0, 0.05, 0], [0.06, 0.05, 0.06], hi ? 12 : 6, [0, 0.2]);
      for (let k = 0; k < this.arms; k++) {
        const g = k * 2.39996,
          lean = 0.3 + 0.7 * noise(k),
          long = 0.42 + 0.14 * noise(k + 30),
          path: Point = (t) => {
            const out = long * lean * Math.sin(t * 1.9) * 0.9,
              up =
                long * (1.1 - lean * 0.6) * Math.sin(t * 2.3) + 0.05 + 0.03 * t;
            return [Math.cos(g) * out, up, Math.sin(g) * out];
          };
        limb(
          put,
          path,
          (t) => 0.008 * (1 - t) + 0.0015,
          hi ? 14 : 5,
          hi ? 5 : 3,
          [0.2, 0.55],
          (t) => t * 0.8,
        );
        // the side branches that make each arm a feather
        const m = hi ? 30 : 8;
        for (let i = 1; i < m; i++) {
          const t = i / m,
            p = path(t),
            along = norm(sub(path(t + 0.01), path(t - 0.01))),
            side = norm(cross(along, [Math.cos(g), 0.2, Math.sin(g)]));
          for (const s of [1, -1]) {
            const tip = add(
              add(p, side, s * 0.055 * (1 - 0.7 * t)),
              along,
              0.022,
            );
            const base = add(p, along, hi ? 0.008 : 0.025),
              nn = norm(cross(along, side));
            put(p, nn, 0.6, 0.3, 0, t * 0.8);
            put(base, nn, 0.65, 0.5, 0, t * 0.8);
            put(tip, nn, 1, 0.7, 0, t * 0.8);
          }
        }
      }
    });
}

/** Sea cucumbers: a long soft warty tube lying on the sand. */
export class SeaCucumber extends Creature<"sea-cucumber"> {
  readonly family = "sea-cucumber";
  motion = 3;
  relief = 1.4;
  /** A crown of bushy feeding tentacles at the head end: how many. */
  crown = 0;
  /** The tentacles end in flat shields and are held to the ground, not spread as bushy fans. */
  shields = false;
  top: Curve = [
    [0, 0.02],
    [0.06, 0.07],
    [0.3, 0.085],
    [0.7, 0.085],
    [0.94, 0.07],
    [1, 0.02],
  ];
  bot: Curve = [
    [0, -0.02],
    [0.06, -0.06],
    [0.3, -0.07],
    [0.7, -0.07],
    [0.94, -0.06],
    [1, -0.02],
  ];
  wid: Curve = [
    [0, 0.02],
    [0.06, 0.07],
    [0.3, 0.09],
    [0.7, 0.092],
    [0.94, 0.072],
    [1, 0.02],
  ];
  build = (hi: boolean): Float32Array =>
    mesh((put) => {
      const A = anatomy(this),
        at = (a: number, b: number): Vec3 => {
          const [x, y, z] = A.pt(a, b * 6.28318),
            lump = 1 + 0.08 * Math.sin(a * 46) * Math.sin(b * 6.28318 * 3);
          return [x, y * lump + 0.068, z * lump + 0.06 * Math.sin(a * 3.6)];
        };
      sheet(
        put,
        hi ? 60 : 14,
        hi ? 28 : 9,
        at,
        (a, b) => [a, around(b * 6.28318), 0, 0],
        (a, b) => [
          a < 0.03 ? 1 : a > 0.97 ? -1 : 0,
          Math.cos(b * 6.28318),
          Math.sin(b * 6.28318),
        ],
      );
      // the head is at +x: tentacles spread from it, forking twice, painted as the body's head end
      const mouth = at(0.02, 0);
      mouth[1] = 0.075;
      for (let k = 0; k < (this.shields ? this.crown : 0); k++) {
        const g = (k / this.crown) * 6.28318 + 0.4,
          tip: Vec3 = [
            mouth[0] + 0.055 + 0.05 * noise(k),
            0.012,
            mouth[2] + 0.1 * Math.sin(g) * (1 + 0.3 * noise(k + 7)),
          ];
        limb(
          put,
          (t) => add(mouth, sub(tip, mouth), t),
          (t) => 0.02 - 0.008 * t,
          hi ? 6 : 3,
          hi ? 6 : 4,
          [0.001, 0.01],
          (t) => t * 0.3,
        );
        blob(put, tip, [0.03, 0.011, 0.03], hi ? 9 : 4, [0.001, 0.01], 0.3);
      }
      for (let k = 0; k < (this.shields ? 0 : this.crown); k++) {
        const g = (k / this.crown) * 6.28318 + 0.4,
          way = norm([0.75, 0.55 + 0.55 * Math.cos(g), 0.85 * Math.sin(g)]),
          long = 0.3 + 0.08 * noise(k),
          path: Point = (t) => {
            const p = add(mouth, way, long * t);
            p[1] = Math.max(
              0.006,
              p[1] + 0.07 * Math.sin(Math.PI * t) - 0.05 * t * t,
            );
            return p;
          };
        limb(
          put,
          path,
          (t) => 0.018 * (1 - 0.75 * t),
          hi ? 12 : 4,
          hi ? 6 : 4,
          [0.02, 0.06],
          (t) => t * 0.3,
        );
        for (let i = 2; i < (hi ? 11 : 5); i++) {
          const t = i / (hi ? 11 : 5),
            from = path(t),
            side = norm(cross(way, [Math.sin(i * 2.1), 1, Math.cos(i * 2.1)])),
            tip = add(
              add(from, side, (i % 2 ? 1 : -1) * 0.085 * (1 - 0.6 * t)),
              way,
              0.04,
            );
          tip[1] = Math.max(0.006, tip[1]);
          limb(
            put,
            (u) => add(from, sub(tip, from), u),
            (u) => 0.007 * (1 - 0.7 * u),
            hi ? 3 : 2,
            4,
            [0.02, 0.06],
            () => t * 0.3,
          );
        }
      }
    });
}

/** Sea squirts: a leathery sac on the rock with two open siphons, one at the top and one to the side. */
export class SeaSquirt extends Creature<"sea-squirt"> {
  readonly family = "sea-squirt";
  motion = 3;
  relief = 0.8;
  build = (hi: boolean): Float32Array =>
    mesh((put) => {
      // [along the hide, height, radius] up the sac; the hide is painted from its foot to the rims
      const tube = (
        base: Vec3,
        way: Vec3,
        profile: [number, number, number][],
        lumps: number,
      ) => {
        const axis = norm(way),
          x = norm(cross(axis, [0, 0, 1])),
          z = cross(x, axis);
        // the profile's row at a (0 to 1) up the tube
        const row = (a: number) => {
          const i = Math.min(
              profile.length - 2,
              Math.floor(a * (profile.length - 1)),
            ),
            f = a * (profile.length - 1) - i;
          return profile[i].map((v, j) => v + (profile[i + 1][j] - v) * f);
        };
        const at = (a: number, b: number): Vec3 => {
          const [, h, r] = row(a),
            g = b * 6.28318,
            k = 1 + lumps * Math.sin(g * 3 + h * 23) * Math.sin(h * 17);
          const p = add(
            add(add(base, axis, h), x, Math.cos(g) * r * k),
            z,
            Math.sin(g) * r * k,
          );
          p[1] = Math.max(0, p[1]);
          return p;
        };
        sheet(
          put,
          hi ? (profile.length - 1) * 5 : profile.length - 1,
          hi ? 36 : 10,
          at,
          (a, b) => [row(a)[0], around(b * 6.28318), 0, 0],
        );
      };
      // the sac, narrowing into the mouth siphon, over its thick lip and down into the dark
      tube(
        [0, 0, 0],
        [0.12, 1, 0],
        [
          [0, 0, 0.14],
          [0.15, 0.12, 0.25],
          [0.35, 0.32, 0.27],
          [0.55, 0.52, 0.21],
          [0.68, 0.66, 0.14],
          [0.8, 0.76, 0.14],
          [0.85, 0.8, 0.165],
          [0.86, 0.815, 0.13],
          [0.96, 0.78, 0.1],
          [1, 0.66, 0.02],
        ],
        0.07,
      );
      // the second siphon, out of the side
      tube(
        [0.1, 0.3, 0],
        [1, 0.6, 0.15],
        [
          [0.4, 0, 0.13],
          [0.62, 0.17, 0.11],
          [0.8, 0.27, 0.095],
          [0.85, 0.3, 0.115],
          [0.86, 0.315, 0.09],
          [0.96, 0.29, 0.07],
          [1, 0.2, 0.015],
        ],
        0.03,
      );
    });
}
