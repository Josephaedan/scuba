// The shrimp family: a shield over head and chest with its horn, a segmented tail bent under, a tail fan,
// walking legs, claws (flat paddles, long arms or small pincers), feelers and eyes on stalks.
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";
import type { Paint } from "../species/macro";
import type { Shape } from "./shapes";
import { Builder, Move, type MacroMesh } from "./mesh";
import { colourAt } from "./paint";

type Body = Shape<"shrimp">;

const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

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

/** Half width and half height of the body at s. */
function sectionOf(f: Body, c: number, a: number) {
  const { width, height } = f.carapace;
  return (s: number): [number, number] => {
    if (s <= c) {
      const u = s / c,
        // narrow at the eyes, full over the chest, drawn in a little at the neck of the tail
        k = 0.42 + 0.58 * Math.sin(Math.PI * (0.06 + 0.64 * u)) ** 0.7,
        nose = smooth(0, 0.08, u) * 0.55 + 0.45;
      return [width * k * nose, height * k * nose];
    }
    const u = Math.min(1, (s - c) / (a - c)),
      seg = u * 6,
      // each ring of the tail overlaps the one behind it
      ring = 1 + 0.09 * (1 - (seg % 1)) ** 1.5 - 0.05,
      thin = f.abdomen.width * (1 - 0.6 * u ** 1.2) * (u >= 1 ? 1 : ring),
      join = smooth(0, 0.12, u),
      w = width * 0.9 * (1 - join) + thin * join,
      h = height * 0.9 * (1 - join) + thin * 1.12 * join;
    return [w, h];
  };
}

export function buildShrimp(f: Body, hi: boolean): MacroMesh {
  const b = new Builder(),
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

  // the shield and the tail
  b.sheet(
    n(220),
    n(100),
    (a, q) => skin(a * axis.a, q * 2 - 1),
    (a, q, p) => ({
      c: paintBody(a * axis.a, q * 2 - 1, p),
      gloss: 0.7,
      move: a * axis.a > axis.c ? Move.tail : Move.still,
      weight: Math.max(0, (a * axis.a - axis.c) / (axis.a - axis.c)),
    }),
    (a, q) => {
      const [, up] = axis.sample(a * axis.a),
        g = (q * 2 - 1) * Math.PI;
      if (a < 0.002) return [1, 0, 0];
      return add(add([0, 0, 0], up, Math.cos(g)), [0, 0, 1], Math.sin(g));
    },
  );
  // closed in front
  b.blob(skin(0.012, 0), [0.012, 0.012, 0.012], 4, (_, p) => ({
    c: paintBody(0.01, 0.3, p),
    gloss: 0.7,
  }));

  /** A limb of jointed pieces through these points, tapering, with its colours along all of it. */
  const limb = (
    joints: Vec3[],
    radius: number[],
    paint: Paint,
    move: Move,
    phase: number,
    flat = 1,
    ns = 10,
  ) => {
    const lengths = joints
        .slice(1)
        .map((p, i) => Math.hypot(...sub(p, joints[i]))),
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
        // swollen in the middle of a piece, waisted at its joints
        (t) =>
          (r0 + (r1 - r0) * t) *
          (0.72 + 0.4 * Math.sin(Math.PI * (0.08 + 0.84 * t)) ** 0.7),
        n(20),
        n(ns),
        (t, a, p) => {
          const s = start + share * t;
          return {
            c: paintLimb(paint, s, a, total, (r0 + r1) / 2, p),
            gloss: 0.65,
            move,
            weight: s,
            phase,
            thin: Math.max(r0, r1) < 0.008 ? Math.max(r0, r1) : 0,
          };
        },
        flat,
      );
      before += lengths[i];
    }
  };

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
        out = L.reach * (0.85 + 0.15 * spread),
        foot: Vec3 = [
          root[0] + (spread - 0.45) * L.reach * 1.1,
          0.004,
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
        [L.radius, L.radius * 0.82, L.radius * 0.6, L.radius * 0.28],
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
        r = cl.size;
      limb(
        [root, elbow, wrist, palm],
        [r * 0.45, r * 0.6, r * 0.75, r],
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
            -0.012 + open * 0.008,
            -side * open * 0.012,
          ]),
          mid = add(lerp(palm, tip, 0.5), [0, 0, open * side * 0.012]);
        limb(
          [palm, mid, tip],
          [r * 0.6, r * 0.35, r * 0.08],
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
          [L.radius * 0.7, L.radius * 0.55, L.radius * 0.3],
          L.paint,
          Move.pick,
          phase + j,
        );
      }
    } else if (cl.kind === "paddle") {
      const root = under(axis.c * 0.3, side),
        wrist: Vec3 = [root[0] + 0.09, root[1] + 0.005, side * 0.11],
        r = cl.size * 0.16;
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
          (1 - 0.12 * Math.max(0, Math.sin(t * 21))),
        cl.size * 0.11,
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
          [cl.size * 0.13, cl.size * 0.09],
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
        [L.radius * 0.8, L.radius * 0.6, L.radius * 0.3],
        L.paint,
        Move.pick,
        phase + 1.7,
      );
    } else {
      const root = under(axis.c * 0.34, side),
        elbow = add(root, [cl.length * 0.42, -0.02, side * 0.07]),
        wrist: Vec3 = [
          elbow[0] + cl.length * 0.4,
          Math.max(0.03, elbow[1] * 0.45),
          side * 0.075,
        ],
        tip: Vec3 = [wrist[0] + cl.length * 0.25, 0.015, side * 0.055];
      limb(
        [root, elbow, wrist],
        [cl.size * 0.6, cl.size * 0.55, cl.size * 0.7],
        cl.paint,
        Move.pick,
        phase,
      );
      for (const open of [1, -1])
        limb(
          [wrist, add(lerp(wrist, tip, 0.55), [0, open * 0.008, 0]), tip],
          [cl.size * 0.75, cl.size * 0.4, cl.size * 0.1],
          cl.paint,
          Move.pick,
          phase,
        );
    }
    // mouthparts that never rest
    const end = add(mouth, [0.05, -0.04, side * 0.012]);
    limb(
      [mouth, add(mouth, [0.045, 0.002, side * 0.012]), end],
      [L.radius * 0.5, L.radius * 0.45, L.radius * 0.22],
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
        (t) => 0.011 * Math.sin(Math.PI * (0.15 + 0.8 * t)),
        0.002,
        hi ? 5 : 3,
        2,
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
        (t) => l * wide * Math.sin(Math.PI * (0.12 + 0.82 * t)) ** 0.8,
        0.004,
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

  // the horn between the eyes: a thin blade with a toothed back
  const [nose, noseUp] = axis.sample(0.02),
    horn = f.rostrum;
  {
    const from = add(nose, noseUp, section(0.05)[1] * 0.6),
      way = norm([
        Math.cos(horn.rise + f.tilt),
        Math.sin(horn.rise + f.tilt),
        0,
      ]),
      tip = add(from, way, horn.length),
      up: Vec3 = [-way[1], way[0], 0];
    b.leaf(
      (t) => lerp(add(from, way, -0.06), tip, t),
      up,
      (t) =>
        section(0.08)[1] *
          0.42 *
          (1 - t) ** 0.8 *
          (1 + 0.3 * Math.max(0, Math.sin(t * 40)) * smooth(0.2, 0.4, t)) +
        0.0015,
      0.006,
      n(50),
      n(6),
      (t, q, p) => ({
        c: paintBody(0.02 + 0.05 * (1 - t), q * 0.5, p),
        gloss: 0.7,
      }),
    );
  }

  // eyes on stalks
  const E = f.eyes;
  for (const side of [1, -1]) {
    const root = skin(axis.c * 0.16, side * 0.28),
      centre = add(root, [
        E.stalk * 0.5,
        E.stalk * 0.45,
        side * E.stalk * 0.75,
      ]);
    limb(
      [root, centre],
      [E.radius * 0.62, E.radius * 0.62],
      L.paint,
      Move.eye,
      side,
    );
    const look = norm([0.55, 0.3, side * 0.8]);
    b.blob(centre, [E.radius, E.radius, E.radius], n(18), (u) => {
      const facing = u[0] * look[0] + u[1] * look[1] + u[2] * look[2],
        dark = smooth(0.55, 0.8, facing),
        speck = smooth(
          0.985,
          0.999,
          u[0] * 0.2 + u[1] * 0.75 + u[2] * side * 0.63,
        );
      const cap = E.cap
        ? Math.max(
            smooth(0.3, 0.42, facing) * (1 - smooth(0.62, 0.7, facing)),
            smooth(0.55, 0.68, u[1]),
          )
        : 0;
      return {
        c: [0, 1, 2].map((i) => {
          const own = E.colour[i] * (1 - dark) + 0.004 * dark;
          return own + ((E.cap?.[i] ?? own) - own) * cap + speck * 0.8;
        }) as Vec3,
        gloss: 1,
        move: Move.eye,
        weight: 1,
        phase: side,
      };
    });
  }

  // feelers
  const [head] = axis.sample(0.03);
  for (const [i, a] of f.antennae.entries())
    for (const side of [1, -1]) {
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
        (t) => a.radius * (1 - 0.6 * t),
        n(48),
        hi ? 6 : 4,
        (t, q, p) => ({
          c: paintLimb(a.paint, t, q, a.length, a.radius, p),
          gloss: 0.5,
          move: Move.antenna,
          weight: t,
          phase: i * 2.2 + side * 1.3,
          thin: a.radius * (1 - 0.6 * t),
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
      limb([from, mid], [0.012, 0.009], fl.paint, Move.sway, side * 1.9);
      b.leaf(
        (t) => lerp(mid, tip, t),
        norm([0.75, -0.45, side * 0.5]),
        (t) => fl.width * Math.sin(Math.PI * (0.1 + 0.8 * t)) ** 0.7,
        0.004,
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
