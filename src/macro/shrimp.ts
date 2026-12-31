// The shrimp family, drawn smooth and chubby: a shield over head and chest with its horn, a segmented tail bent under, a tail fan,
// walking legs, claws (flat paddles, long arms or small pincers), feelers and eyes on stalks.
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";
import type { Paint } from "../species/macro";
import type { Shape } from "./shapes";
import { Builder, Move, type MacroMesh } from "./mesh";
import { colourAt } from "./paint";
import { eyeball, lerp, limb as softLimb, rounded, smooth } from "./parts";

type Body = Shape<"shrimp">;

/**
 * The line down the middle of the body, from the front of the shield (s = 0) to the root of the fan and on to its
 * end (s = 1), with the radius and the way up along it.
 */
function axisOf(f: Body) {
  const c = f.carapace.length,
    a = f.abdomen.length,
    total = c + a + f.fan.length,
    steps = 80,
    line: [Vec3, Vec3][] = [];
  // the shield is straight, the tail turns as it goes back
  let x = c,
    y = 0;
  const ds = total / steps;
  for (let i = 0; i <= steps; i++) {
    const s = i * ds,
      u = Math.min(1, Math.max(0, (s - c) / a)),
      // a hump at the root of the tail, and then down (or up)
      turn =
        f.abdomen.bend * u ** 1.6 -
        0.35 *
          Math.sin(Math.min(1, u * 2.4) * Math.PI) *
          Math.sign(f.abdomen.bend),
      dir: Vec3 = [-Math.cos(turn), -Math.sin(turn), 0];
    line.push([
      [x, y, 0],
      // the way up, square to the line
      [dir[1], -dir[0], 0],
    ]);
    x += dir[0] * ds;
    y += dir[1] * ds;
  }
  const rotate = (p: Vec3): Vec3 => {
    const co = Math.cos(f.tilt),
      si = Math.sin(f.tilt);
    return [p[0] * co - p[1] * si, p[0] * si + p[1] * co, p[2]];
  };
  const placed = line.map(([p, u]): [Vec3, Vec3] => [rotate(p), rotate(u)]);
  // centred on its length, standing at the height of its legs
  const xs = placed.map(([p]) => p[0]),
    front = Math.max(...xs) + f.rostrum.length * 0.8,
    rear = Math.min(...xs),
    shift: Vec3 = [
      -(front + rear) / 2,
      f.stance - placed[Math.round((steps * c) / total)][0][1],
      0,
    ];
  for (const q of placed) q[0] = add(q[0], shift);
  const sample = (s: number): [Vec3, Vec3] => {
    const k = Math.min(steps - 1e-6, Math.max(0, s) * steps),
      i = Math.floor(k),
      t = k - i;
    return [
      lerp(placed[i][0], placed[i + 1][0], t),
      norm(lerp(placed[i][1], placed[i + 1][1], t)),
    ];
  };
  return { total, c: c / total, a: (c + a) / total, sample };
}

/** Half width and half height of the body at s: a plump chest and a soft tail, a little fuller at each ring. */
function sectionOf(f: Body, c: number, a: number) {
  const width = f.carapace.width * 1.25,
    height = f.carapace.height * 1.15,
    root = f.abdomen.width * 1.25;
  return (s: number): [number, number] => {
    const u = Math.min(1, Math.max(0, (s - c) / (a - c))),
      x = Math.min(1, s / c),
      // a round face, full over the chest
      face = Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, x / 0.3)) ** 2)),
      chest = face * (0.74 + 0.26 * Math.sin(Math.PI * (0.1 + 0.62 * x))),
      ring = 1 + 0.045 * Math.sin(Math.PI * ((u * 6) % 1)) ** 0.7,
      thin = root * (1 - 0.52 * u ** 1.3) * ring,
      join = smooth(-0.12, 0.2, (s - c) / (a - c));
    return [
      width * chest * (1 - join) + thin * join,
      height * chest * (1 - join) + thin * 1.1 * join,
    ];
  };
}

export function buildShrimp(f: Body, hi: boolean): MacroMesh {
  const b = new Builder(true),
    k = hi ? 1 : 0.45,
    n = (x: number) => Math.max(3, Math.round(x * k)),
    axis = axisOf(f),
    section = sectionOf(f, axis.c, axis.a);

  /** A point of the body's skin: s along it, t from the back (0) round to the belly (±1). */
  const skin = (s: number, t: number): Vec3 => {
    const [p, up] = axis.sample(s),
      [w, h] = section(s),
      g = t * Math.PI,
      // a little flat beneath
      y = Math.cos(g) * h * (Math.cos(g) < 0 ? 0.82 : 1);
    return add(add(p, up, y), [0, 0, 1], Math.sin(g) * w);
  };
  const paintBody = (s: number, t: number, p: Vec3) => {
    const [w, h] = section(s);
    return colourAt(f.body, {
      s,
      t,
      ds: axis.total,
      dt: ((w + h) / 2) * Math.PI,
      p,
    });
  };
  const paintLimb = (
    paint: Paint,
    s: number,
    t: number,
    length: number,
    radius: number,
    p: Vec3,
  ) => colourAt(paint, { s, t, ds: length, dt: radius * 3.14, p });

  // the shield and the tail, with rings closer together at the round face
  const bodyAt = (a: number) =>
    axis.a * (0.35 * a * a * (3 - 2 * a) + 0.65 * a ** 1.35);
  b.sheet(
    n(220),
    n(100),
    (a, q) => skin(bodyAt(a), q * 2 - 1),
    (a, q, p) => ({
      c: paintBody(bodyAt(a), q * 2 - 1, p),
      gloss: 0.7,
      move: bodyAt(a) > axis.c ? Move.tail : Move.still,
      weight: Math.max(0, (bodyAt(a) - axis.c) / (axis.a - axis.c)),
    }),
    (a, q) => {
      const [, up] = axis.sample(bodyAt(a)),
        g = (q * 2 - 1) * Math.PI;
      if (a < 0.002) return [1, 0, 0];
      return add(add([0, 0, 0], up, Math.cos(g)), [0, 0, 1], Math.sin(g));
    },
  );
  const limb = (
    joints: Vec3[],
    radius: number[],
    paint: Paint,
    move: Move,
    phase: number,
    flat = 1,
    ns = 12,
  ) => softLimb(b, joints, radius, paint, n(16), n(ns), { move, phase }, flat);
  /** How thick the legs are drawn. */
  const leg = Math.max(0.017, f.legs.radius * 1.5);

  /** A point under the body, at s, out to the side. */
  const under = (s: number, side: number): Vec3 => {
    const [w] = section(s);
    return add(skin(s, side * 0.8), [0, 0.008, -side * w * 0.15]);
  };

  // walking legs: knee up and out, foot on the ground
  const L = f.legs,
    pairs = f.claws.kind === "long" ? 2 : 3;
  for (let i = 0; i < pairs; i++)
    for (const side of [1, -1]) {
      const along = (i + (f.claws.kind === "long" ? 1.1 : 0)) / 3,
        s = axis.c * (0.45 + 0.5 * along),
        root = under(s, side),
        spread = 1 - along,
        out = L.reach * 0.85 * (0.85 + 0.15 * spread),
        foot: Vec3 = [
          root[0] + (spread - 0.45) * L.reach * 1.1,
          leg * 0.4,
          side * out,
        ],
        knee: Vec3 = [
          (root[0] + foot[0]) / 2 + (spread - 0.45) * 0.02,
          root[1] + 0.035,
          side * out * 0.66,
        ],
        ankle: Vec3 = [
          foot[0] - (spread - 0.45) * 0.03,
          knee[1] * 0.42,
          side * out * 0.9,
        ];
      limb(
        [root, knee, ankle, foot],
        [leg, leg, leg * 0.85, leg * 0.7],
        L.paint,
        Move.leg,
        i * 2.1 + (side > 0 ? 0 : 3.14),
      );
    }

  // claws
  const cl = f.claws,
    front = skin(axis.c * 0.2, 1);
  for (const side of [1, -1]) {
    const phase = side > 0 ? 0 : 2.4,
      mouth: Vec3 = [front[0] + 0.01, front[1] - 0.005, side * 0.022];
    if (cl.kind === "long") {
      const root = under(axis.c * 0.62, side),
        l = cl.length,
        elbow = add(root, [l * 0.24, 0.02, side * l * 0.34]),
        wrist = add(elbow, [l * 0.22, -0.01, -side * l * 0.04]),
        palm = add(wrist, [l * 0.28, -root[1] * 0.45, -side * l * 0.1]),
        r = Math.max(0.028, cl.size * 1.25);
      limb(
        [root, elbow, wrist, palm],
        [r * 0.7, r * 0.75, r * 0.9, r],
        cl.paint,
        Move.pick,
        phase,
        0.75,
        12,
      );
      // two fingers
      for (const open of [1, -1]) {
        const tip = add(palm, [
            l * 0.13,
            -0.006 + open * 0.01,
            -side * open * r * 0.5,
          ]),
          mid = add(lerp(palm, tip, 0.5), [0, 0, -open * side * r * 0.4]);
        limb(
          [palm, mid, tip],
          [r * 0.66, r * 0.6, r * 0.45],
          cl.paint,
          Move.pick,
          phase,
        );
      }
      // the small first legs, which end in tiny pincers
      for (const [j, reach] of [0.17, 0.13].entries()) {
        const from = under(axis.c * (0.32 + 0.12 * j), side),
          knee = add(from, [reach * 0.55, -0.02, side * 0.06]),
          end: Vec3 = [knee[0] + reach * 0.55, 0.01, side * (0.05 + j * 0.05)];
        limb(
          [from, knee, end],
          [leg * 0.8, leg * 0.75, leg * 0.65],
          L.paint,
          Move.pick,
          phase + j,
        );
      }
    } else if (cl.kind === "paddle") {
      const root = under(axis.c * 0.3, side),
        wrist: Vec3 = [root[0] + 0.09, root[1] + 0.005, side * 0.11],
        r = cl.size * 0.19;
      limb(
        [root, add(lerp(root, wrist, 0.5), [0, 0.03, side * 0.02]), wrist],
        [r, r, r * 1.2],
        cl.paint,
        Move.pick,
        phase,
      );
      // the shield-like hand: broad, stood on edge, turned a little outwards
      const tip: Vec3 = [
          wrist[0] + cl.length * 0.55,
          cl.size * 0.3,
          side * (0.11 + cl.length * 0.32),
        ],
        heel = add(wrist, [-0.02, -0.01, 0]),
        way = sub(tip, heel),
        across = norm(cross(way, [side * 0.45, 0.25, 0.85 * side * side])),
        upright: Vec3 =
          across[1] < 0 ? [-across[0], -across[1], -across[2]] : across;
      b.leaf(
        (t) =>
          add(lerp(heel, tip, t), [
            0,
            Math.sin(t * Math.PI) * cl.size * 0.14,
            0,
          ]),
        upright,
        (t) =>
          cl.size *
          0.62 *
          Math.sin(Math.PI * (0.07 + 0.85 * t)) ** 0.6 *
          (1 - 0.05 * Math.max(0, Math.sin(t * 21))),
        cl.size * 0.2,
        n(46),
        n(26),
        (t, a, p) => ({
          c: paintLimb(cl.paint, t, a, cl.length, cl.size * 0.2, p),
          gloss: 0.65,
          move: Move.pick,
          weight: 0.35 + 0.3 * t,
          phase,
        }),
      );
      // the two knobbed fingers at the end of each
      for (const q of [0.35, -0.2]) {
        const from = add(lerp(heel, tip, 0.93), upright, q * cl.size * 0.5),
          end = add(from, [0.04, -0.012 + q * 0.02, -side * 0.01]);
        limb(
          [from, end],
          [cl.size * 0.17, cl.size * 0.15],
          cl.paint,
          Move.pick,
          phase,
        );
      }
      // the small feeding pincers
      const knee = add(mouth, [0.06, -0.02, side * 0.03]),
        end: Vec3 = [knee[0] + 0.04, 0.012, side * 0.016];
      limb(
        [mouth, knee, end],
        [leg * 0.8, leg * 0.75, leg * 0.65],
        L.paint,
        Move.pick,
        phase + 1.7,
      );
    } else {
      const pinch = Math.max(0.024, cl.size),
        root = under(axis.c * 0.34, side),
        elbow = add(root, [cl.length * 0.42, -0.02, side * 0.07]),
        wrist: Vec3 = [
          elbow[0] + cl.length * 0.4,
          Math.max(0.03, elbow[1] * 0.45),
          side * 0.075,
        ],
        tip: Vec3 = [wrist[0] + cl.length * 0.25, 0.015, side * 0.055];
      limb(
        [root, elbow, wrist],
        [pinch * 0.75, pinch * 0.75, pinch * 0.9],
        cl.paint,
        Move.pick,
        phase,
      );
      for (const open of [1, -1])
        limb(
          [
            wrist,
            add(lerp(wrist, tip, 0.55), [0, open * pinch * 0.5, 0]),
            add(tip, [0, open * pinch * 0.35, 0]),
          ],
          [pinch * 0.8, pinch * 0.65, pinch * 0.5],
          cl.paint,
          Move.pick,
          phase,
        );
    }
    // mouthparts that never rest
    const end = add(mouth, [0.05, -0.04, side * 0.012]);
    limb(
      [mouth, add(mouth, [0.045, 0.002, side * 0.012]), end],
      [leg * 0.65, leg * 0.65, leg * 0.55],
      L.paint,
      Move.pick,
      phase * 2 + 1,
    );
  }

  // little swimming paddles under the tail
  for (let i = 0; i < 5; i++)
    for (const side of [1, -1]) {
      const s = axis.c + (axis.a - axis.c) * (0.08 + i * 0.13),
        from = under(s, side),
        [, up] = axis.sample(s),
        end = add(add(from, up, -0.065 + i * 0.004), [-0.022, 0, side * 0.008]);
      b.leaf(
        (t) => lerp(from, end, t),
        [1, 0, 0],
        (t) => 0.019 * Math.sin(Math.PI * (0.2 + 0.75 * t)) ** 0.6,
        0.007,
        hi ? 10 : 4,
        hi ? 8 : 3,
        (t, a, p) => ({
          c: paintLimb(L.paint, t * 0.7, a, 0.07, 0.01, p),
          gloss: 0.5,
          move: Move.pick,
          weight: 0.12 * t,
          phase: i * 1.1,
        }),
      );
    }

  // the fan: the telson and two blades on each side
  {
    const [root, up] = axis.sample(axis.a),
      [behind] = axis.sample(1),
      back = norm(sub(behind, root));
    for (const [spread, long, wide] of [
      [0, 0.9, 0.2],
      [0.5, 1, 0.24],
      [-0.5, 1, 0.24],
      [1, 0.82, 0.18],
      [-1, 0.82, 0.18],
    ] as const) {
      const a = spread * f.fan.spread,
        way = norm(
          add(add([0, 0, 0], back, Math.cos(a)), [0, 0, 1], Math.sin(a)),
        ),
        side = norm(cross(way, up)),
        l = f.fan.length * long,
        from = add(root, up, spread ? 0 : 0.008);
      b.leaf(
        (t) => add(add(from, way, l * t), up, -0.012 * t * t),
        side,
        (t) => l * wide * 1.15 * Math.sin(Math.PI * (0.18 + 0.8 * t)) ** 0.55,
        0.011,
        n(20),
        n(10),
        (t, q, p) => ({
          c: paintBody(axis.a + (1 - axis.a) * t, q * 0.35 + spread * 0.3, p),
          gloss: 0.6,
          move: Move.tail,
          weight: 1,
        }),
      );
    }
  }

  // the horn between the eyes, stout and round at its tip
  const [nose, noseUp] = axis.sample(axis.c * 0.2),
    horn = f.rostrum;
  {
    const from = add(nose, noseUp, section(axis.c * 0.2)[1] * 0.6),
      way = norm([
        Math.cos(horn.rise + f.tilt),
        Math.sin(horn.rise + f.tilt),
        0,
      ]),
      long = horn.length * 0.75 + 0.05,
      thick = Math.min(0.032, 0.016 + horn.length * 0.06);
    b.tube(
      (t) => add(from, way, long * t),
      (t) => thick * (1.15 - 0.6 * t) * rounded(0.5 + t / 2, 0.08),
      n(26),
      n(12),
      (t, q, p) => ({
        c: paintBody(0.02 + 0.05 * (1 - t), q * 0.5, p),
        gloss: 0.5,
      }),
    );
  }

  // big eyes on short stalks
  const E = f.eyes,
    big = E.radius * 1.15 + 0.006;
  for (const side of [1, -1]) {
    const root = skin(axis.c * 0.17, side * 0.3),
      centre = add(root, [
        E.stalk * 0.35,
        E.stalk * 0.35 + big * 0.35,
        side * (E.stalk * 0.35 + big * 0.35),
      ]);
    limb([root, centre], [big * 0.62, big * 0.62], L.paint, Move.eye, side);
    eyeball(
      b,
      centre,
      big,
      side,
      n(20),
      (facing, u) => {
        const dark = smooth(0.5, 0.64, facing),
          cap = Math.max(
            smooth(0.22, 0.34, facing) * (1 - dark),
            smooth(0.55, 0.68, u[1]) * (1 - dark),
          );
        return lerp(
          E.cap ? lerp(E.colour, E.cap, cap) : E.colour,
          [0.004, 0.004, 0.005],
          dark,
        );
      },
      1,
    );
  }

  // feelers
  const [head] = axis.sample(axis.c * 0.1);
  for (const [i, given] of f.antennae.entries())
    for (const side of [1, -1]) {
      const a = {
        ...given,
        length: given.length * 0.72,
        radius: Math.max(0.0065, given.radius * 1.5),
      };
      const from = add(head, [
          0.015,
          -0.01 - i * 0.006,
          side * (0.02 + i * 0.008),
        ]),
        way = norm([a.way[0], a.way[1], a.way[2] * side]),
        path = (t: number): Vec3 => {
          const p = add(from, way, a.length * t);
          p[1] -= a.droop * a.length * t * t;
          p[2] += Math.sin(t * 3.6 + i + side) * a.length * 0.03 * t;
          // it trails along the ground rather than into it
          p[1] = Math.max(0.006, p[1]);
          return p;
        };
      b.tube(
        path,
        (t) => a.radius * (1 - 0.35 * t) * rounded(t, 0.02),
        n(48),
        hi ? 7 : 4,
        (t, q, p) => ({
          c: paintLimb(a.paint, t, q, a.length, a.radius, p),
          gloss: 0.5,
          move: Move.antenna,
          weight: t,
          phase: i * 2.2 + side * 1.3,
          thin: a.radius < 0.008 ? a.radius * (1 - 0.35 * t) : 0,
        }),
      );
    }

  // the leaf-like feelers of a harlequin
  const fl = f.flags;
  if (fl)
    for (const side of [1, -1]) {
      const from = add(head, [0.01, 0.015, side * 0.018]),
        mid = add(from, [
          fl.length * 0.35,
          fl.length * 0.45,
          side * fl.length * 0.12,
        ]),
        tip = add(mid, [
          fl.length * 0.25,
          fl.length * 0.4,
          side * fl.length * 0.2,
        ]);
      limb([from, mid], [0.017, 0.015], fl.paint, Move.sway, side * 1.9);
      b.leaf(
        (t) => lerp(mid, tip, t),
        norm([0.75, -0.45, side * 0.5]),
        (t) => fl.width * Math.sin(Math.PI * (0.1 + 0.85 * t)) ** 0.6,
        0.016,
        n(20),
        n(14),
        (t, q, p) => ({
          c: paintLimb(fl.paint, 0.35 + 0.65 * t, q, fl.length, fl.width, p),
          gloss: 0.5,
          move: Move.sway,
          weight: 0.3 + 0.7 * t,
          phase: side * 1.9,
        }),
      );
    }

  return b.build();
}
