// The crab family: a shield over the back, two claws, four pairs of jointed legs, eyes on stalks and short
// feelers. A porcelain crab waves two fans, a spider crab has a long horn and a hermit carries a snail's shell.
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";
import { vn } from "../maths/noise";
import type { Paint } from "../species/macro";
import { Builder, Move, type MacroMesh } from "./mesh";
import { lerp, limb, painted, smooth, thread } from "./parts";
import type { Shape } from "./shapes";

type Body = Shape<"crab">;

/**
 * The snail's shell a hermit carries, coiled about `axis` from the tip of its spire to the mouth, knobbed and
 * crusted over.
 */
function coil(
  b: Builder,
  o: {
    mouth: Vec3;
    axis: Vec3;
    radius: number;
    /** How far up the spire reaches, in radii. */
    spire: number;
    paint: Paint;
  },
  hi: boolean,
): void {
  const turns = 3.6,
    axis = norm(o.axis),
    X = norm(cross(axis, Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1])),
    Z = cross(X, axis);
  const grow = (u: number) => 0.07 + 0.93 * u ** 1.9;
  const up = (u: number) =>
    add(o.mouth, axis, o.radius * o.spire * (1 - grow(u)));
  const centre = (u: number): Vec3 => {
    const ang = turns * 6.28318 * u,
      r = o.radius * grow(u) * 0.55;
    return add(add(up(u), X, Math.cos(ang) * r), Z, Math.sin(ang) * r);
  };
  const point = (u: number, round: number): [Vec3, Vec3] => {
    const c = centre(u),
      g = round * 6.28318,
      n = norm(
        add(
          add([0, 0, 0], axis, Math.cos(g)),
          norm(sub(c, up(u))),
          Math.sin(g),
        ),
      ),
      knobs =
        1 +
        0.13 * Math.max(0, Math.sin(u * 190) * Math.sin(g * 2)) +
        0.14 * (vn(u * 90, round * 23, 4) - 0.5);
    return [add(c, n, o.radius * grow(u) * 0.66 * knobs), n];
  };
  b.sheet(
    hi ? 170 : 60,
    hi ? 34 : 14,
    (u, v) => point(u, v)[0],
    (u, v, p) => ({
      c: painted(o.paint, u, v * 2 - 1, 3, o.radius, p),
      gloss: 0.25,
    }),
    (u, v) => point(u, v)[1],
  );
  // the mouth is closed off
  b.blob(
    centre(1),
    [o.radius * 0.55, o.radius * 0.55, o.radius * 0.55],
    6,
    (_, p) => ({
      c: painted(o.paint, 1, 0, 1, o.radius, p),
      gloss: 0.25,
    }),
  );
}

export function buildCrab(f: Body, hi: boolean): MacroMesh {
  const b = new Builder(),
    k = hi ? 1 : 0.45,
    n = (x: number) => Math.max(3, Math.round(x * k)),
    c = f.carapace,
    L = f.legs,
    shell = f.shell,
    // a hermit's body pokes out ahead of its shell; the rest sit centred
    mid = shell ? 0.16 : 0,
    ride = shell ? 0.11 : 0.085 + c.height * 0.3,
    front = mid + c.length / 2;

  /** Half width of the shield, u from the front (0) to the back (1). */
  const halfWidth = (u: number): number => {
    const w = c.width / 2,
      near =
        u < c.widest
          ? smooth(-0.55, 1, u / Math.max(c.widest, 0.001))
          : 1 - 0.55 * smooth(0, 1, (u - c.widest) / (1 - c.widest));
    return w * near * Math.min(1, 0.35 + 4 * Math.min(u, 1 - u));
  };
  const skin = (u: number, t: number): Vec3 => {
    const g = t * Math.PI,
      cs = Math.cos(g),
      w = halfWidth(u),
      dome = c.height * (0.35 + 0.65 * Math.sin(Math.PI * (0.08 + 0.84 * u)));
    // flat on top and sharp at the sides
    return [
      front - u * c.length,
      ride +
        Math.sign(cs) * Math.abs(cs) ** 0.7 * dome * (cs < 0 ? 0.6 : 1) +
        // lumps, gentle
        (cs > 0 ? 0.008 * Math.sin(u * 17) * Math.sin(t * 23) : 0),
      Math.sin(g) * w,
    ];
  };
  b.sheet(
    n(110),
    n(90),
    (u, v) => skin(u, v * 2 - 1),
    (u, v, p) => ({
      c: painted(c.paint, u, v * 2 - 1, c.length, c.width / 2, p),
      gloss: 0.75,
    }),
    (u, v) => {
      const g = (v * 2 - 1) * Math.PI;
      return [u < 0.01 ? 1 : u > 0.99 ? -1 : 0, Math.cos(g), Math.sin(g)];
    },
  );
  b.blob(
    [front - 0.006, ride, 0],
    [0.012, c.height * 0.4, halfWidth(0.02) * 0.95],
    5,
    (_, p) => ({
      c: painted(c.paint, 0.01, 0.3, c.length, c.width / 2, p),
      gloss: 0.7,
    }),
  );
  b.blob(
    [front - c.length + 0.006, ride, 0],
    [0.012, c.height * 0.3, halfWidth(0.98) * 0.95],
    5,
    (_, p) => ({
      c: painted(c.paint, 0.99, 0.3, c.length, c.width / 2, p),
      gloss: 0.7,
    }),
  );
  // teeth along the front edge and sides
  for (let i = 0; i < c.teeth; i++)
    for (const side of [1, -1]) {
      const u = (i / Math.max(c.teeth, 1)) * c.widest,
        root = skin(u, side * 0.5),
        out = norm([0.8 - u, 0.05, side * (0.35 + u)]);
      b.tube(
        (t) => add(root, out, t * 0.038 - 0.006),
        (t) => 0.012 * (1 - t),
        3,
        6,
        (_, __, p) => ({
          c: painted(c.paint, u, side * 0.5, c.length, c.width / 2, p),
          gloss: 0.7,
        }),
      );
    }
  if (f.rostrum > 0) {
    const root: Vec3 = [front - 0.04, ride + c.height * 0.25, 0],
      tip: Vec3 = [front + f.rostrum, ride + c.height * 0.4, 0];
    b.tube(
      (t) => lerp(root, tip, t),
      (t) => halfWidth(0.05) * 0.55 * (1 - t) ** 0.7 + 0.004,
      n(18),
      n(10),
      (t, a, p) => ({
        c: painted(c.paint, 0.08 * (1 - t), a, c.length, c.width / 2, p),
        gloss: 0.7,
      }),
    );
  }

  // walking legs, out to the sides and arched
  for (let i = 0; i < 4; i++)
    for (const side of [1, -1]) {
      const u = 0.34 + i * 0.19,
        root: Vec3 = [
          front - u * c.length,
          ride - c.height * 0.15,
          side * halfWidth(u) * 0.8,
        ],
        // fanned forward to back
        way = 0.95 - i * 0.68 - (shell ? 0.2 : 0),
        reach = L.reach * (1 - 0.06 * Math.abs(i - 1)),
        out: Vec3 = [Math.sin(way) * 0.75, 0, side * Math.cos(way * 0.55)],
        knee = add(add(root, out, reach * 0.5), [0, reach * 0.24, 0]),
        ankle = add(add(root, out, reach * 0.86), [0, reach * 0.02, 0]),
        foot: Vec3 = [
          ankle[0] + out[0] * reach * 0.16,
          0.004,
          ankle[2] + out[2] * reach * 0.16,
        ];
      // a hermit's last pair is small and hidden in the shell
      if (shell && i > 2) continue;
      limb(
        b,
        [root, knee, ankle, foot],
        [L.radius, L.radius * 0.95, L.radius * 0.62, L.radius * 0.2],
        L.paint,
        n(10),
        n(10),
        { move: Move.leg, phase: i * 2.1 + (side > 0 ? 0 : 3.14) },
        0.75,
      );
    }

  // claws: an arm out to the side, a forearm forward and a broad hand with two fingers
  const C = f.claws,
    hand = C.size;
  for (const side of [1, -1]) {
    const phase = side > 0 ? 0 : 2.4,
      move = { move: Move.pick, phase, weight: 0.18 },
      root: Vec3 = [
        front - c.length * 0.2,
        ride - c.height * 0.35,
        side * halfWidth(0.2) * 0.7,
      ],
      elbow = add(root, [C.length * 0.14, 0.03, side * C.length * 0.42]),
      wrist = add(elbow, [C.length * 0.33, -0.01, -side * C.length * 0.06]),
      palm = add(wrist, [C.length * 0.27, -0.015, -side * C.length * 0.16]);
    limb(
      b,
      [root, elbow, wrist],
      [hand * 0.36, hand * 0.48, hand * 0.5],
      C.paint,
      n(14),
      n(12),
      move,
      0.75,
    );
    // the hand: flat, and broad at the fingers' roots
    b.tube(
      (t) => lerp(wrist, palm, t),
      (t) => hand * (0.36 + 0.68 * Math.sin(Math.PI * (0.08 + 0.8 * t))),
      n(16),
      n(16),
      (t, a, p) => ({
        c: painted(C.paint, 0.55 + 0.3 * t, a, C.length, hand, p),
        gloss: 0.7,
        ...move,
      }),
      0.55,
    );
    const along = norm(sub(palm, wrist)),
      across = norm(cross(along, [0, 1, 0]));
    for (const open of [1, -1]) {
      const from = add(add(palm, across, open * hand * 0.34), along, -0.01),
        tip = add(
          add(palm, along, C.length * 0.28),
          across,
          open * hand * 0.06,
        ),
        bend = add(lerp(from, tip, 0.55), across, open * hand * 0.32);
      const fingers = C.fingers;
      b.tube(
        (t) => lerp(lerp(from, bend, t), lerp(bend, tip, t), t),
        (t) => hand * 0.3 * (1 - t) + 0.004,
        n(12),
        n(8),
        (t, a, p) => ({
          c: fingers
            ? lerp(
                painted(C.paint, 0.9, a, C.length, hand, p),
                fingers,
                smooth(0.15, 0.4, t),
              )
            : painted(C.paint, 0.88 + 0.12 * t, a, C.length, hand, p),
          gloss: 0.7,
          ...move,
        }),
      );
    }
  }

  // eyes on short stalks
  const E = f.eyes;
  for (const side of [1, -1]) {
    const root: Vec3 = [
        front - 0.02,
        ride + c.height * 0.25,
        side * halfWidth(0.04) * 0.7,
      ],
      centre = add(root, [
        E.stalk * 0.6,
        E.stalk * 0.55,
        side * E.stalk * 0.35,
      ]);
    limb(
      b,
      [root, centre],
      [E.radius * 0.6, E.radius * 0.65],
      c.paint,
      n(6),
      n(10),
      { move: Move.eye, weight: 0.6, phase: side },
    );
    b.blob(centre, [E.radius, E.radius, E.radius], n(16), (u) => ({
      c: lerp(
        E.colour,
        E.cap,
        smooth(0.45, 0.7, u[0] * 0.8 + u[1] * 0.5 + u[2] * side * 0.3),
      ),
      gloss: 1,
      move: Move.eye,
      weight: 0.6,
      phase: side,
    }));
  }

  // feelers
  const A = f.antennae;
  for (const side of [1, -1])
    thread(
      b,
      [front - 0.01, ride, side * 0.035],
      norm([0.75, 0.5, side * 0.45]),
      A.length,
      A.radius,
      0.45,
      () => ({ c: A.colour, gloss: 0.5, phase: side * 1.3 }),
      n(24),
    );

  // a porcelain crab's fans, waved to catch food
  const F = f.fans;
  if (F)
    for (const side of [1, -1]) {
      const from: Vec3 = [front - 0.015, ride - 0.02, side * 0.05],
        hub = add(from, [0.11, 0.13, side * 0.09]);
      limb(b, [from, hub], [0.022, 0.014], c.paint, n(8), n(8), {
        move: Move.sway,
        weight: 1,
        phase: side * 2,
      });
      for (let i = 0; i < (hi ? 26 : 9); i++) {
        const ang = -0.7 + (i / (hi ? 25 : 8)) * 2.9,
          way = norm([Math.cos(ang) * 0.45, Math.sin(ang), side * 0.65]);
        thread(
          b,
          hub,
          way,
          F.length * (0.7 + 0.3 * Math.sin(ang + 0.6)),
          0.0032,
          0.2,
          () => ({
            c: F.colour,
            gloss: 0.3,
            move: Move.sway,
            weight: 1,
            phase: side * 2,
          }),
          5,
        );
      }
    }

  // a hermit's shell, resting on the rock behind it
  if (shell) {
    coil(
      b,
      {
        mouth: [mid - c.length * 0.55, shell.height, 0],
        axis: [-0.8, 0.45, 0.25],
        radius: shell.size,
        spire: shell.spire,
        paint: shell.paint,
      },
      hi,
    );
  }
  return b.build();
}
