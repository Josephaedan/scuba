// The mantis shrimp family, drawn smooth and chubby: a shield over the head, a long flat body of rings, a fan at the end, clubs folded
// under the chin, walking legs, leaf-like scales on the feelers and big eyes on stalks.
import { hypot2 } from "../maths/hypot";
import type { Vec3 } from "../maths/types";
import { add, norm } from "../maths/vec";
import { Builder, Move, type MacroMesh } from "./mesh";
import { eyeball, lerp, limb, painted, smooth, thread } from "./parts";
import type { Shape } from "./shapes";

type Body = Shape<"mantis-shrimp">;

const mix = (a: Vec3, b: Vec3, t: number) => lerp(a, b, t);

export function buildMantis(f: Body, hi: boolean): MacroMesh {
  const b = new Builder(true),
    k = hi ? 1 : 0.45,
    n = (x: number) => Math.max(3, Math.round(x * k)),
    c = {
      ...f.carapace,
      width: f.carapace.width * 1.15,
      height: f.carapace.height * 1.35,
    },
    a = {
      ...f.abdomen,
      width: f.abdomen.width * 1.2,
      height: f.abdomen.height * 1.35,
    };
  // the body lies along x: head at the front, the rear end curled down a little; raised on its legs
  const front = 0.3,
    back = -0.36,
    ride = 0.17;
  const spine = (x: number): number =>
    ride +
    // the front third rears up to hold the eyes and clubs
    0.09 * smooth(-0.02, front, x) -
    0.02 * smooth(-0.2, back, x);

  // abdomen: rings, each drawn over the next, with a coloured seam
  const rings = 8;
  b.sheet(
    n(180),
    n(56),
    (u, v) => {
      const x = front - 0.12 - u * (front - 0.12 - back),
        seg = u * rings,
        ring = 0.96 + 0.075 * Math.sin(Math.PI * (seg % 1)) ** 0.6,
        ang = (v * 2 - 1) * Math.PI,
        // it narrows to the tail and closes round
        taper =
          (1 - 0.3 * smooth(0.45, 1, u)) *
          Math.sqrt(1 - Math.max(0, (u - 0.93) / 0.07) ** 2),
        w = a.width * ring * taper,
        h = a.height * ring * taper,
        cs = Math.cos(ang);
      return [
        x,
        spine(x) + cs * h * (cs < 0 ? 0.55 : 1),
        Math.sin(ang) * w,
      ] as Vec3;
    },
    (u, v, p) => {
      const t = v * 2 - 1,
        seg = (u * rings) % 1,
        seam = 1 - smooth(0.04, 0.13, Math.min(seg, 1 - seg)),
        col = painted(f.body, u, t, front - back, a.width, p);
      return {
        c: mix(col, a.seam, seam * 0.75),
        gloss: 0.75,
        move: Move.tail,
        weight: u * u,
      };
    },
    (_, v) => {
      const g = (v * 2 - 1) * Math.PI;
      return [0, Math.cos(g), Math.sin(g)];
    },
  );

  // the shield over the head, longer and a little wider than the rings
  b.sheet(
    n(100),
    n(64),
    (u, v) => {
      const x = front + 0.02 - u * u ** 0.25 * (c.length + 0.02),
        ang = (v * 2 - 1) * Math.PI,
        cs = Math.cos(ang),
        // a round forehead
        k2 =
          (0.7 + 0.3 * Math.sin(Math.PI * (0.14 + 0.72 * u))) *
          Math.sqrt(1 - (1 - Math.min(1, (u + 0.004) / 0.3)) ** 2);
      return [
        x,
        spine(x) + cs * c.height * k2 * (cs < 0 ? 0.45 : 1),
        Math.sin(ang) * c.width * k2 * (cs < 0.2 ? 1.02 : 1),
      ] as Vec3;
    },
    (u, v, p) => ({
      c: painted(f.shield, u, v * 2 - 1, c.length, c.width, p),
      gloss: 0.8,
    }),
    (u, v) => {
      const g = (v * 2 - 1) * Math.PI;
      return [u < 0.02 ? 1 : 0, Math.cos(g), Math.sin(g)];
    },
  );
  // tail: the telson in the middle and a blade to each side, broad and edged
  const end: Vec3 = [back + 0.035, spine(back) + 0.012, 0],
    t = {
      ...f.tail,
      length: f.tail.length * 1.2 + 0.02,
      width: f.tail.width * 1.1,
    };
  for (const [spread, long, wide] of [
    [0, 0.95, 1.15],
    [0.55, 1.05, 0.8],
    [-0.55, 1.05, 0.8],
    [1.05, 0.85, 0.65],
    [-1.05, 0.85, 0.65],
  ] as const) {
    const way = norm([-Math.cos(spread), -0.08, Math.sin(spread)]),
      side = norm([Math.sin(spread), 0, Math.cos(spread)]),
      l = t.length * long;
    b.leaf(
      (u) => add(add(end, way, l * u), [0, spread ? -0.006 : 0.004, 0], u),
      side,
      (u) =>
        t.width * wide * Math.sin(Math.PI * (0.16 + 0.8 * u)) ** 0.55 * 0.5,
      0.014,
      n(20),
      n(14),
      (u, q, p) => {
        const rim = smooth(0.62, 0.9, Math.max(Math.abs(q), u * 0.95));
        return {
          c: mix(painted(t.paint, u, q, l, t.width, p), t.rim, rim),
          gloss: 0.7,
          move: Move.tail,
          weight: 1,
        };
      },
    );
  }

  // eyes on stalks, pale with a dark band across
  const E = f.eyes;
  for (const side of [1, -1]) {
    const root: Vec3 = [front - 0.02, spine(front) + 0.02, side * 0.03],
      centre: Vec3 = [
        front + E.stalk * 0.45,
        spine(front) + 0.04 + E.stalk * 0.9,
        side * (0.04 + E.stalk * 0.55),
      ];
    limb(
      b,
      [root, centre],
      [E.radius * 0.55, E.radius * 0.6],
      f.antennae.paint,
      n(10),
      n(10),
      { move: Move.eye, weight: 1, phase: side },
    );
    eyeball(
      b,
      centre,
      E.radius * 1.1,
      side,
      n(22),
      (facing, u) =>
        mix(
          mix(
            E.colour,
            E.band,
            1 - smooth(0.04, 0.11, Math.abs(u[1] - 0.05 + u[0] * 0.1)),
          ),
          [0.004, 0.004, 0.006],
          smooth(0.8, 0.88, facing),
        ),
      1,
    );
  }

  // feelers and their leaf-like scales
  for (const side of [1, -1]) {
    const from: Vec3 = [front, spine(front) + 0.01, side * 0.05],
      A = f.antennae;
    for (const [i, way] of [
      [0, [0.75, 0.35, side * 0.55]],
      [1, [0.8, 0.45, side * 0.18]],
    ] as [number, Vec3][])
      thread(
        b,
        add(from, [0.01, 0.015 * i, -side * 0.012 * i]),
        norm(way),
        A.length * (i ? 0.6 : 0.8),
        A.radius * 1.5,
        0.25,
        (u, p) => ({
          c: painted(A.paint, u, 0, A.length, A.radius, p),
          gloss: 0.5,
          phase: side + i,
        }),
        n(40),
      );
    const S = f.scales,
      out = norm([0.35, 0.35, side * 0.9]),
      root = add(from, [0, -0.012, side * 0.02]);
    limb(b, [from, add(root, out, 0.03)], [0.02, 0.018], A.paint, n(6), n(8));
    b.leaf(
      (u) => add(root, out, 0.03 + S.length * u),
      // stood nearly on edge, so that its face shows from the front
      norm([0.15, 0.85, -side * 0.45]),
      (u) => S.width * Math.sin(Math.PI * (0.08 + 0.87 * u)) ** 0.55 * 0.5,
      0.014,
      n(24),
      n(18),
      (u, q, p) => {
        const rim = smooth(0.66, 0.86, Math.max(Math.abs(q), (u - 0.4) * 1.7)),
          eye = 1 - smooth(0.09, 0.17, hypot2(u - 0.72, q * 0.35));
        return {
          c: mix(
            mix(
              painted(S.paint, u, q, S.length, S.width, p),
              [0.01, 0.015, 0.015],
              eye,
            ),
            S.rim,
            rim,
          ),
          gloss: 0.7,
          move: Move.sway,
          weight: 0.3 * u,
          phase: side,
        };
      },
    );
  }

  // the clubs, folded back under the chin
  const C = f.clubs;
  for (const side of [1, -1]) {
    const shoulder: Vec3 = [
        front - 0.11,
        spine(front - 0.11) - a.height * 0.4,
        side * 0.055,
      ],
      elbow: Vec3 = [front - 0.19, spine(front) - 0.14, side * 0.085],
      wrist: Vec3 = [front + 0.015, spine(front) - 0.085, side * 0.072];
    limb(
      b,
      [shoulder, elbow, wrist],
      [C.size * 0.7, C.size * 0.75, C.size * 0.65],
      C.paint,
      n(16),
      n(12),
      { move: Move.pick, weight: 0.12, phase: side },
      0.8,
    );
    b.blob(
      add(wrist, [0.012, -0.012, 0]),
      [C.size * 1.1, C.size * 0.95, C.size * 0.85],
      n(14),
      (_, p) => ({
        c: painted(C.paint, 0.95, 0.4, 0.2, C.size, p),
        gloss: 0.8,
        move: Move.pick,
        weight: 0.12,
        phase: side,
      }),
    );
  }

  // walking legs under the thorax
  const L = f.legs;
  for (let i = 0; i < 3; i++)
    for (const side of [1, -1]) {
      const x = front - 0.2 - i * 0.07,
        root: Vec3 = [x, spine(x) - a.height * 0.4, side * a.width * 0.55],
        knee: Vec3 = [
          x + 0.02 - i * 0.02,
          spine(x) - 0.07,
          side * L.reach * 0.75,
        ],
        foot: Vec3 = [x + 0.04 - i * 0.05, 0.007, side * L.reach];
      limb(
        b,
        [root, knee, foot],
        [L.radius * 1.4, L.radius * 1.3, L.radius],
        L.paint,
        n(10),
        n(8),
        { move: Move.leg, phase: i * 2.1 + (side > 0 ? 0 : 3.14) },
      );
    }

  // swimming paddles under the abdomen
  for (let i = 0; i < 5; i++)
    for (const side of [1, -1]) {
      const x = -0.03 - i * 0.063,
        from: Vec3 = [x, spine(x) - a.height * 0.45, side * a.width * 0.55],
        to = add(from, [-0.035, -0.075, side * 0.012]);
      b.leaf(
        (u) => lerp(from, to, u),
        [1, 0, 0],
        (u) => 0.029 * Math.sin(Math.PI * (0.16 + 0.8 * u)) ** 0.6,
        0.01,
        hi ? 12 : 4,
        hi ? 8 : 3,
        (u, q, p) => ({
          c: painted(f.swimmers, u, q, 0.08, 0.02, p),
          gloss: 0.5,
          move: Move.pick,
          weight: 0.14 * u,
          phase: i * 1.1,
        }),
      );
    }
  return b.build();
}
