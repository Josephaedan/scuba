// The shelled snail family, drawn smooth and chubby: a smooth egg (cowries), a spindle with long beaks, or a murex with stubby fronds, over a
// plump foot with a round head and two tentacles.
import { hypot2 } from "../maths/hypot";
import type { Vec3 } from "../maths/types";
import { add, norm } from "../maths/vec";
import { Builder, Move, type MacroMesh } from "./mesh";
import { eyeball, lerp, painted, rounded, smooth, thread } from "./parts";
import type { Shape } from "./shapes";

type Body = Shape<"snail">;

/** The same along a turret, a plain coiled cone with no canal. */
const TURRET: [number, number][] = [
  [0, 0.12],
  [0.35, 0.56],
  [0.66, 0.92],
  [0.8, 1.04],
  [0.92, 0.86],
  [1, 0.4],
];

/** Half width of a murex shell along it, from the tip of the spire (0) to the end of the canal (1). */
const MUREX: [number, number][] = [
  [0, 0.12],
  [0.3, 0.7],
  [0.47, 1.06],
  [0.62, 0.94],
  [0.78, 0.46],
  [0.88, 0.3],
  [1, 0.2],
];

/**
 * A murex: a short stepped spire, a swollen last whorl and a long canal, rough all over, with three ridges
 * that carry branched fronds and a pink opening to one side. A turret (a wentletrap) is the same coil without
 * canal or ridges: rounded whorls that step in sharply, crossed by fine ribs.
 */
function murex(b: Builder, f: Body, lift: number, hi: boolean): void {
  const turret = f.form === "turret",
    shape = turret ? TURRET : MUREX,
    R = f.height,
    wide = f.width / f.height,
    mouth = { s: 0.55, g: 2.05, ds: 0.15, dg: 0.8 };
  const profile = (s: number): number => {
    let i = 1;
    while (i < shape.length - 1 && shape[i][0] < s) i++;
    const [a, ra] = shape[i - 1],
      [c, rc] = shape[i],
      u = Math.min(1, Math.max(0, (s - a) / (c - a)));
    return (ra + (rc - ra) * smooth(-0.35, 1.35, u)) * rounded(s, 0.05);
  };
  const centre = (s: number): Vec3 => {
    // a turret's mouth is behind its head; a murex's canal reaches forward over it
    const from: Vec3 = [-0.46, lift + R * (turret ? 1.7 : 1.3), 0],
      by: Vec3 = [turret ? -0.1 : 0.02, lift + R * 1.15, 0],
      to: Vec3 = turret ? [0.3, lift + R * 0.6, 0] : [0.52, lift + 0.05, 0];
    return lerp(lerp(from, by, s), lerp(by, to, s), s);
  };
  // how far a point of the surface is from the opening's middle, 1 at its rim
  const open = (s: number, g: number) =>
    hypot2((s - mouth.s) / mouth.ds, (g - mouth.g) / mouth.dg);
  const at = (s: number, g: number, out = 0): Vec3 => {
    const turn = s * (turret ? 5.2 : 6) + g / 6.28318,
      step = turn - Math.floor(turn),
      // the whorls step in where they meet, and three ridges run down them
      suture =
        1 -
        (turret ? 0.26 : s < 0.45 ? 0.16 : 0.03) *
          (1 - Math.sin(Math.PI * step) ** 0.6),
      ridge = turret
        ? 1 + 0.02 * Math.sin(g * 16)
        : 1 + 0.15 * Math.max(0, Math.cos(3 * g)) ** 3,
      rough = turret
        ? 1
        : 1 + 0.025 * Math.sin(s * 38 + g * 3) * Math.sin(g * 7),
      r = R * profile(s) * suture * ridge * rough + out,
      c = centre(s);
    return [c[0], c[1] + Math.cos(g) * r, Math.sin(g) * r * wide];
  };
  const shell = (s: number, g: number, p: Vec3) => {
    const col = painted(f.shell, s, g / Math.PI, 1, R, p),
      d = open(s, g);
    return {
      c: lerp(
        lerp(col, f.lip, 1 - smooth(1, 1.15, d)),
        [0.75, 0.68, 0.62],
        1 - smooth(0.62, 0.76, d),
      ),
      gloss: d < 1 ? 0.8 : f.gloss,
    };
  };
  b.sheet(
    hi ? 140 : 56,
    hi ? 80 : 30,
    (u, v) => at(u, (v * 2 - 1) * Math.PI),
    (u, v, p) => shell(u, (v * 2 - 1) * Math.PI, p),
    (_, v) => {
      const g = (v * 2 - 1) * Math.PI;
      return [0, Math.cos(g), Math.sin(g)];
    },
  );
  // the lip stands proud round the opening
  b.tube(
    (t) => {
      const a = t * 6.28318;
      return at(
        mouth.s + Math.cos(a) * mouth.ds,
        mouth.g + Math.sin(a) * mouth.dg,
        0.01,
      );
    },
    () => R * 0.1,
    hi ? 44 : 18,
    hi ? 10 : 6,
    () => ({ c: f.lip, gloss: 0.8 }),
  );

  // the fronds: stubby round-ended fingers down the three ridges, longest on the last whorl
  const S = f.spines;
  const frond = (from: Vec3, to: Vec3, radius: number, s: number) =>
    b.tube(
      (t) => lerp(from, to, t),
      (t) => radius * (1.15 - 0.45 * t) * rounded(0.5 + t / 2, 0.14),
      hi ? 12 : 4,
      hi ? 9 : 5,
      (t, _, p) => ({
        c: lerp(painted(f.shell, s, 0, 1, R, p), S.colour, t),
        gloss: f.gloss,
      }),
      0.85,
    );
  let made = 0;
  for (const s of [0.5, 0.42, 0.6, 0.32, 0.7, 0.23, 0.84, 0.15])
    for (const k of [-1, 0, 1]) {
      const g = (k * 6.28318) / 3;
      if (made >= S.count || open(s, g) < 1.3) continue;
      made++;
      const size = S.length * (0.4 + 0.6 * profile(s)),
        root = at(s, g, -0.01),
        out: Vec3 = [0.25, Math.cos(g), Math.sin(g) * wide],
        tip = add(root, norm(out), size);
      // it would go into the ground: turn it along it
      const thick = Math.max(0.02, size * 0.2);
      tip[1] = Math.max(thick, tip[1]);
      frond(root, tip, thick, s);
      // short knobs do not branch
      if (size < 0.09) continue;
      for (const side of [1, -1]) {
        const from = lerp(root, tip, 0.3),
          to = add(lerp(root, tip, 0.86), [side * size * 0.36, 0, 0]);
        to[1] = Math.max(0.01, to[1]);
        frond(from, to, size * 0.17, s);
      }
    }
}

export function buildSnail(given: Body, hi: boolean): MacroMesh {
  const plump = given.form === "spindle" ? 1.35 : 1.12,
    f = {
      ...given,
      width: given.width * plump,
      height: given.height * plump,
    };
  const b = new Builder(true),
    k = hi ? 1 : 0.45,
    n = (x: number) => Math.max(3, Math.round(x * k)),
    // the shell of a cowry sits down into its foot
    lift = f.form === "murex" || f.form === "turret" ? 0.05 : 0.025;

  if (f.form === "murex" || f.form === "turret") {
    murex(b, f, lift, hi);
  } else {
    const spindle = f.form === "spindle",
      front = 0.5,
      profile = (s: number): number => {
        const q = Math.sin(Math.PI * (0.02 + 0.96 * s));
        // a spindle draws out into two long thin beaks
        return spindle
          ? (0.3 + 0.7 * smooth(0.05, 0.95, q ** 2.6)) * rounded(s, 0.06)
          : Math.min(1, q ** (f.taper * 0.82)) * rounded(s, 0.07);
      };
    const shellAt = (s: number, t: number): Vec3 => {
      const g = t * Math.PI,
        cs = Math.cos(g),
        r = profile(s),
        // the egg is highest behind the middle
        high =
          f.height * r * (spindle ? 1 : 0.92 + 0.16 * smooth(0.2, 0.75, s));
      return [
        front - s,
        lift + f.height * 0.55 + cs * high * (cs < 0 ? 0.55 : 1),
        Math.sin(g) * f.width * r,
      ];
    };
    // the rings lie closer together at both ends
    const end = (a: number) => 0.5 - 0.5 * Math.cos(Math.PI * a);
    b.sheet(
      n(150),
      n(90),
      (a, v) => shellAt(end(a), v * 2 - 1),
      (a, v, p) => {
        const s = end(a),
          t = v * 2 - 1,
          col = painted(f.shell, s, t, 1, (f.width + f.height) / 2, p),
          // the opening underneath
          lip = smooth(0.84, 0.92, Math.abs(t)),
          gap = smooth(0.97, 0.99, Math.abs(t));
        return {
          c: lerp(lerp(col, f.lip, lip), [0.02, 0.012, 0.01], gap),
          gloss: f.gloss,
        };
      },
      (s, v) => {
        const g = (v * 2 - 1) * Math.PI;
        return [s < 0.02 ? 1 : s > 0.98 ? -1 : 0, Math.cos(g), Math.sin(g)];
      },
    );
  }

  // the foot: one plump body, low and wide, with a round head that looks out in front
  const coiled = f.form === "murex" || f.form === "turret",
    long = f.form === "spindle" ? 0.8 : coiled ? 0.62 : 1.02,
    wide = f.width * (coiled ? 0.62 : f.form === "spindle" ? 0.95 : 0.98),
    thick = 0.055,
    nose = 0.6;
  /** The foot's half width, t from the head back. */
  const spread = (t: number) => {
    const head = Math.min(wide, 0.085),
      body = head + (wide - head) * smooth(0.08, 0.34, t);
    return body * (1 - 0.45 * smooth(0.6, 1, t));
  };
  const along = (a: number) => 0.5 - 0.5 * Math.cos(Math.PI * a);
  b.sheet(
    n(60),
    n(36),
    (a, v) => {
      const t = along(a),
        g = (v * 2 - 1) * Math.PI,
        cs = Math.cos(g),
        end = rounded(t, 0.12),
        // the head stands higher than the sole behind it
        high = thick * (1 + 0.55 * (1 - smooth(0.1, 0.3, t)));
      return [
        nose - long * t,
        0.012 + (cs > 0 ? cs ** 0.8 * high * 1.35 : cs * 0.012) * end,
        Math.sin(g) * spread(t) * end,
      ];
    },
    (a, v, p) => {
      const q = Math.sin((v * 2 - 1) * Math.PI);
      return {
        c: painted(f.foot, along(a), q, long, wide, p),
        gloss: 0.45,
        move: Move.mantle,
        weight: 0.25 * Math.abs(q) * smooth(0.15, 0.4, along(a)),
        phase: along(a),
      };
    },
    (a, v) => {
      const g = (v * 2 - 1) * Math.PI;
      return a < 0.03
        ? [1, 0.2, 0]
        : a > 0.97
          ? [-1, 0.2, 0]
          : [0, Math.cos(g), Math.sin(g)];
    },
  );
  // two soft tentacles with an eye at the root of each
  const T = f.tentacles;
  for (const side of [1, -1]) {
    const from: Vec3 = [nose - 0.055, thick * 1.5, side * 0.045];
    thread(
      b,
      from,
      norm([0.45, 0.95, side * 0.4]),
      T.length * 0.75 + 0.02,
      Math.max(0.015, T.radius * 1.25),
      0.2,
      () => ({ c: T.colour, gloss: 0.45, phase: side }),
      n(20),
    );
    eyeball(
      b,
      add(from, [0.03, -0.006, side * 0.02]),
      0.021,
      side,
      n(12),
      () => [0.008, 0.008, 0.01],
      0,
    );
  }
  return b.build();
}
