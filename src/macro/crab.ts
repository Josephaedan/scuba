// The crab family, drawn smooth and chubby: a domed shield, two plump claws, four pairs of soft legs, big eyes on
// short stalks and short feelers. A porcelain crab waves two fans, a spider crab has a long horn and a hermit carries a snail's shell.
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";
import { vn } from "../maths/noise";
import type { Paint } from "../species/macro";
import { Builder, Move, type MacroMesh } from "./mesh";
import { eyeball, lerp, limb, painted, rounded, smooth, thread } from "./parts";
import type { Shape } from "./shapes";

type Body = Shape<"crab">;

/**
 * The snail's shell a hermit carries, coiled about `axis` from the tip of its spire to the mouth, softly
 * lumpy.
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
  const turns = 3,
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
        0.05 * Math.max(0, Math.sin(u * 95) * Math.sin(g * 2)) +
        0.1 * (vn(u * 40, round * 9, 4) - 0.5);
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
  const b = new Builder(true),
    k = hi ? 1 : 0.45,
    n = (x: number) => Math.max(3, Math.round(x * k)),
    c = f.carapace,
    L = f.legs,
    shell = f.shell,
    tall = c.height * 1.35,
    // a hermit's body pokes out ahead of its shell; the rest sit centred
    mid = shell ? 0.16 : 0,
    ride = shell ? 0.12 : 0.075 + tall * 0.5,
    front = mid + c.length / 2,
    middle = Math.min(0.75, Math.max(0.25, c.widest));

  /** How far round from front (0) to back (1) u is, with the widest place at a half. */
  const round = (u: number) =>
    u < middle ? (0.5 * u) / middle : 0.5 + (0.5 * (u - middle)) / (1 - middle);
  /** Half width of the shield, u from the front (0) to the back (1). */
  const halfWidth = (u: number): number =>
    (c.width / 2) * Math.sin(Math.PI * round(u)) ** 0.62;
  const skin = (u: number, t: number): Vec3 => {
    const g = t * Math.PI,
      cs = Math.cos(g),
      sn = Math.sin(g),
      dome = tall * Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 0.5,
      // the teeth of its edge are a row of soft scallops
      edge = c.teeth
        ? 0.045 *
          Math.abs(sn) ** 6 *
          smooth(1, 0.8, u / middle) *
          Math.abs(Math.sin((Math.PI * c.teeth * u) / middle)) ** 0.7
        : 0;
    return [
      front - u * c.length,
      ride + cs * dome * (cs < 0 ? 0.55 : 1),
      sn * (halfWidth(u) + Math.min(1, halfWidth(u) * 9) * edge),
    ];
  };
  // the rings lie closer together at both ends, which close round
  const ring = (a: number) => 0.5 - 0.5 * Math.cos(Math.PI * a);
  b.sheet(
    n(110),
    n(90),
    (a, v) => skin(ring(a), v * 2 - 1),
    (a, v, p) => ({
      c: painted(c.paint, ring(a), v * 2 - 1, c.length, c.width / 2, p),
      gloss: 0.55,
    }),
    (a, v) => {
      const g = (v * 2 - 1) * Math.PI;
      return a < 0.02
        ? [1, 0.1, 0]
        : a > 0.98
          ? [-1, 0.1, 0]
          : [0, Math.cos(g), Math.sin(g)];
    },
  );
  // round knobs over the back
  for (let i = 0; i < (c.knobs ?? 0); i++) {
    const u = 0.14 + (0.76 * (i + 0.5)) / (c.knobs ?? 1),
      t = (((i * 0.618034) % 1) * 2 - 1) * 0.46,
      r = 0.021 + 0.007 * Math.sin(i * 2.4);
    b.blob(skin(u, t), [r, r * 1.15, r], n(9), (_, p) => ({
      c: painted(c.paint, u, t, c.length, c.width / 2, p),
      gloss: 0.5,
    }));
  }
  if (f.rostrum > 0) {
    const root: Vec3 = [front - c.length * 0.2, ride + tall * 0.2, 0],
      tip: Vec3 = [front + f.rostrum * 0.8, ride + tall * 0.3, 0],
      thick = Math.max(0.03, halfWidth(0.1) * 0.5);
    b.tube(
      (t) => lerp(root, tip, t),
      (t) => thick * (1 - 0.55 * t) * rounded(t, 0.16),
      n(24),
      n(14),
      (t, a, p) => ({
        c: painted(c.paint, 0.12 * (1 - t), a, c.length, c.width / 2, p),
        gloss: 0.55,
      }),
    );
  }

  // walking legs, out to the sides and arched
  for (let i = 0; i < 4; i++)
    for (const side of [1, -1]) {
      const thick = Math.max(0.03, L.radius * 1.45),
        u = 0.34 + i * 0.16,
        root: Vec3 = [
          front - u * c.length,
          ride - tall * 0.12,
          side * halfWidth(u) * 0.75,
        ],
        // fanned forward to back
        way = 0.95 - i * 0.68 - (shell ? 0.2 : 0),
        reach =
          Math.min(L.reach * 0.88, 0.26 + L.reach * 0.35) *
          (1 - 0.06 * Math.abs(i - 1)),
        out: Vec3 = [Math.sin(way) * 0.75, 0, side * Math.cos(way * 0.55)],
        knee = add(add(root, out, reach * 0.5), [0, reach * 0.24, 0]),
        ankle = add(add(root, out, reach * 0.88), [0, reach * 0.02, 0]),
        foot: Vec3 = [
          ankle[0] + out[0] * reach * 0.12,
          thick * 0.4,
          ankle[2] + out[2] * reach * 0.12,
        ];
      // a hermit's last pair is small and hidden in the shell
      if (shell && i > 2) continue;
      limb(
        b,
        [root, knee, ankle, foot],
        [thick, thick, thick * 0.8, thick * 0.6],
        L.paint,
        n(14),
        n(12),
        { move: Move.leg, phase: i * 2.1 + (side > 0 ? 0 : 3.14) },
        0.85,
      );
    }

  // claws: an arm out to the side, a forearm forward and a plump hand with two fingers, like a mitten
  const C = f.claws,
    hand = C.size * 0.9 + 0.012;
  for (const side of [1, -1]) {
    const phase = side > 0 ? 0 : 2.4,
      move = { move: Move.pick, phase, weight: 0.18 },
      root: Vec3 = [
        front - c.length * 0.25,
        ride - tall * 0.2,
        side * halfWidth(0.25) * 0.7,
      ],
      elbow = add(root, [C.length * 0.14, 0.02, side * C.length * 0.36]),
      wrist = add(elbow, [C.length * 0.3, 0, -side * C.length * 0.05]),
      palm = add(wrist, [C.length * 0.25, -0.01, -side * C.length * 0.14]),
      along = norm(sub(palm, wrist)),
      across = norm(cross(along, [0, 1, 0]));
    limb(
      b,
      [root, elbow, wrist, lerp(wrist, palm, 0.4)],
      [hand * 0.42, hand * 0.5, hand * 0.5, hand * 0.5],
      C.paint,
      n(14),
      n(14),
      move,
      0.9,
    );
    const heel = add(wrist, along, -hand * 0.35),
      end = add(palm, along, hand * 0.45);
    b.tube(
      (t) => lerp(heel, end, 0.5 - 0.5 * Math.cos(Math.PI * t)),
      (t) => {
        const x = 0.5 - 0.5 * Math.cos(Math.PI * t);
        return hand * (0.88 + 0.16 * x) * rounded(x, 0.5);
      },
      n(26),
      n(22),
      (t, a, p) => ({
        c: painted(C.paint, 0.55 + 0.3 * t, a, C.length, hand, p),
        gloss: 0.55,
        ...move,
      }),
      0.95,
    );
    for (const open of [1, -1]) {
      const from = add(add(palm, across, open * hand * 0.42), along, -0.01),
        tip = add(
          add(palm, along, hand * 0.45 + C.length * 0.2),
          across,
          open * hand * 0.2,
        ),
        bend = add(lerp(from, tip, 0.6), across, open * hand * 0.42);
      const fingers = C.fingers;
      b.tube(
        (t) => lerp(lerp(from, bend, t), lerp(bend, tip, t), t),
        (t) => hand * (0.46 - 0.18 * t) * rounded(0.5 + t / 2, 0.16),
        n(20),
        n(12),
        (t, a, p) => ({
          c: fingers
            ? lerp(
                painted(C.paint, 0.86, a, C.length, hand, p),
                fingers,
                smooth(0.3, 0.6, t),
              )
            : painted(C.paint, 0.88 + 0.12 * t, a, C.length, hand, p),
          gloss: 0.55,
          ...move,
        }),
      );
    }
  }

  // big eyes on short stalks
  const E = f.eyes,
    big = Math.max(0.034, E.radius * 1.25);
  for (const side of [1, -1]) {
    const root = add(skin(0.12, side * 0.2), [0, -0.01, 0]),
      centre = add(root, [
        E.stalk * 0.45 + big * 0.35,
        E.stalk * 0.5 + big * 0.75,
        side * (E.stalk * 0.3 + big * 0.2),
      ]);
    limb(b, [root, centre], [big * 0.62, big * 0.62], c.paint, n(10), n(10), {
      move: Move.eye,
      weight: 0.6,
      phase: side,
    });
    eyeball(b, centre, big, side, n(18), (facing) =>
      lerp(E.colour, E.cap, smooth(0.45, 0.6, facing)),
    );
  }

  // feelers
  const A = f.antennae;
  for (const side of [1, -1])
    thread(
      b,
      [front - 0.03, ride, side * 0.035],
      norm([0.75, 0.5, side * 0.45]),
      A.length * 0.75,
      Math.max(0.007, A.radius * 1.7),
      0.45,
      () => ({ c: A.colour, gloss: 0.5, phase: side * 1.3 }),
      n(28),
    );

  // a porcelain crab's fans, waved to catch food
  const F = f.fans;
  if (F)
    for (const side of [1, -1]) {
      const from: Vec3 = [front - 0.03, ride - 0.02, side * 0.05],
        hub = add(from, [0.12, 0.13, side * 0.08]);
      limb(b, [from, hub], [0.022, 0.018], c.paint, n(10), n(10), {
        move: Move.sway,
        weight: 1,
        phase: side * 2,
      });
      const count = hi ? 13 : 7;
      for (let i = 0; i < count; i++) {
        const ang = -0.6 + (i / (count - 1)) * 2.7,
          way = norm([Math.cos(ang) * 0.45, Math.sin(ang), side * 0.65]);
        thread(
          b,
          hub,
          way,
          F.length * 0.85 * (0.75 + 0.25 * Math.sin(ang + 0.6)),
          0.0075,
          0.2,
          () => ({
            c: F.colour,
            gloss: 0.3,
            move: Move.sway,
            weight: 1,
            phase: side * 2,
          }),
          hi ? 9 : 5,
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
