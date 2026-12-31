// The seahorse family, drawn smooth and chubby: soft rings from a long snout to a tail that curls round a stalk, a crown of knobs,
// big eyes and a fluttering fin. It stands upright: the stalk it holds is the y axis, and its size is its height.
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";
import { Builder, Move, type MacroMesh } from "./mesh";
import { lerp, painted, rounded, smooth } from "./parts";
import type { Shape } from "./shapes";

type Body = Shape<"seahorse">;

/** Catmull-Rom through the points, t from 0 to 1. */
function spline(points: Vec3[]) {
  return (t: number): Vec3 => {
    const x = Math.min(
        points.length - 1.0001,
        Math.max(0, t) * (points.length - 1),
      ),
      i = Math.floor(x),
      u = x - i,
      p = (k: number) => points[Math.min(points.length - 1, Math.max(0, k))];
    return [0, 1, 2].map((a) => {
      const p0 = p(i - 1)[a],
        p1 = p(i)[a],
        p2 = p(i + 1)[a],
        p3 = p(i + 2)[a];
      return (
        0.5 *
        (2 * p1 +
          (p2 - p0) * u +
          (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u +
          (3 * p1 - p0 - 3 * p2 + p3) * u * u * u)
      );
    }) as Vec3;
  };
}

export function buildSeahorse(f: Body, hi: boolean): MacroMesh {
  const b = new Builder(true),
    k = hi ? 1 : 0.45,
    n = (x: number) => Math.max(3, Math.round(x * k)),
    g = f.girth * 1.22;
  // the tail wraps a stalk at x = z = 0 one and a half times, then rises into the belly
  const points: Vec3[] = [];
  for (let i = 0; i <= 9; i++) {
    const u = i / 9,
      ang = -3.4 * Math.PI * (1 - u) + Math.PI * 0.1,
      r = 0.034 + 0.016 * u;
    points.push([
      Math.cos(ang) * r,
      0.055 + 0.13 * u ** 1.4,
      Math.sin(ang) * r,
    ]);
  }
  points.push(
    [0.085, 0.29, 0],
    [0.13, 0.41, 0],
    [0.14, 0.52, 0],
    [0.11, 0.63, 0],
    [0.055, 0.72, 0],
    [0.045, 0.8, 0],
    [0.09, 0.855, 0],
  );
  const path = spline(points),
    n0 = points.length - 1,
    at = (i: number) => i / n0;
  // half thickness along it: thin tail, deep belly, waisted neck, big head
  const stops: [number, number][] = [
    [0, 0.2],
    [at(9), 0.34],
    [at(10), 0.55],
    [at(11), 0.95],
    [at(12), 1],
    [at(13), 0.82],
    [at(14), 0.55],
    [at(15), 0.66],
    [1, 0.84],
  ];
  const radius = (s: number): number => {
    let i = 1;
    while (i < stops.length - 1 && stops[i][0] < s) i++;
    const [a, ra] = stops[i - 1],
      [c, rc] = stops[i],
      u = Math.min(1, Math.max(0, (s - a) / (c - a)));
    // the rings of its armour
    const ring =
      0.98 + 0.06 * Math.abs(Math.sin(s * 88)) ** 0.7 * smooth(0.97, 0.88, s);
    return g * (ra + (rc - ra) * u) * ring;
  };
  b.tube(
    path,
    radius,
    n(260),
    n(36),
    (s, a, p) => ({
      c: painted(f.body, s, a, 1.6, g, p),
      gloss: 0.35,
      move: Move.tail,
      weight: smooth(0.5, 1, s) * 0.25,
    }),
    0.82,
  );
  b.blob(
    path(1),
    [radius(1) * 0.95, radius(1), radius(1) * 0.82],
    n(18),
    (_, p) => ({
      c: painted(f.body, 1, 0.3, 1.6, g, p),
      gloss: 0.35,
    }),
  );

  // the snout, a tube that flares at the mouth
  const head = path(1),
    mouth = add(head, [f.snout * 0.92, -f.snout * 0.3, 0]);
  b.tube(
    (t) => lerp(add(head, [g * 0.2, -g * 0.1, 0]), mouth, t),
    (t) =>
      g *
      (0.46 - 0.16 * smooth(0, 0.4, t) + 0.09 * smooth(0.75, 0.95, t)) *
      rounded(0.5 + t / 2, 0.08),
    n(30),
    n(14),
    (t, a, p) => ({
      c: painted(f.body, 0.85 + 0.15 * t, a, 1.6, g, p),
      gloss: 0.35,
    }),
    0.85,
  );

  // knobs along the back, belly and tail, and the crown on the head
  const knob = (
    root: Vec3,
    way: Vec3,
    length: number,
    s: number,
    thick = g * 0.15 * (0.45 + 0.55 * smooth(0.25, 0.7, s)),
  ) =>
    b.tube(
      (t) => add(root, way, length * t - 0.004),
      (t) => thick * (1.15 - 0.3 * t) * rounded(0.5 + t / 2, 0.3),
      hi ? 9 : 4,
      hi ? 9 : 5,
      (t, a, p) => ({
        c: lerp(painted(f.body, s, a, 1.6, g, p), f.knobs.colour, t),
        gloss: 0.3,
      }),
    );
  const K = f.knobs;
  for (let i = 0; i < K.count; i++) {
    const s = 0.2 + (i / K.count) * 0.76,
      p = path(s),
      d = norm(sub(path(s + 0.008), path(s - 0.008))),
      back = norm(cross([0, 0, 1], d)),
      r = radius(s);
    for (const side of [1, -1]) {
      const out: Vec3 = norm([back[0], back[1], side * 0.7]),
        belly: Vec3 = norm([-back[0], -back[1], side * 0.8]);
      knob(add(p, out, r * 0.85), out, K.length * (i % 3 ? 0.55 : 1), s);
      if (i % 2) knob(add(p, belly, r * 0.82), belly, K.length * 0.45, s);
    }
  }
  const crown = add(head, [-g * 0.1, radius(1) * 0.85, 0]);
  for (const [dx, dz] of [
    [0, 0],
    [0.02, 0.012],
    [0.02, -0.012],
    [-0.018, 0.012],
    [-0.018, -0.012],
  ])
    knob(
      add(crown, [dx, -0.008, dz]),
      norm([dx * 8, 1, dz * 8]),
      f.coronet * 0.8,
      0.98,
      g * 0.16,
    );
  // and a spine above each eye
  for (const side of [1, -1])
    knob(
      add(head, [0.025, 0.04, side * g * 0.42]),
      norm([0.2, 0.9, side]),
      K.length,
      1,
    );

  // eyes, each a turret with a pale ring round the pupil
  const E = f.eye;
  const big = E.radius * 1.35;
  for (const side of [1, -1]) {
    const c: Vec3 = add(head, [0.03, 0.012, side * radius(1) * 0.66]);
    b.blob(c, [big, big, big * 0.85], n(20), (u) => {
      const face = u[2] * side + u[0] * 0.15,
        pupil = smooth(0.66, 0.74, face),
        ring = smooth(0.42, 0.55, face),
        light = smooth(
          0.93,
          0.965,
          u[2] * side * 0.8 + u[1] * 0.5 + u[0] * 0.33,
        );
      return {
        c: lerp(
          lerp(
            lerp(E.colour, [0.75, 0.62, 0.3], ring),
            [0.003, 0.003, 0.004],
            pupil,
          ),
          [0.9, 0.93, 0.95],
          light,
        ),
        gloss: 1,
        move: Move.eye,
        weight: 0.5,
        phase: side,
      };
    });
  }

  // the back fin, and a small one behind each cheek
  const root = path(at(11.3)),
    d = norm(sub(path(at(11.6)), path(at(11)))),
    back = norm(cross([0, 0, 1], d));
  for (let i = 0; i < 8; i++) {
    const ang = -0.75 + i * 0.21,
      from = add(add(root, back, radius(at(11.3)) * 0.8), d, (i - 3.5) * 0.008),
      way = norm(add(add([0, 0, 0], back, Math.cos(ang)), d, Math.sin(ang)));
    b.leaf(
      (t) => add(from, way, 0.085 * t),
      d,
      (t) => (0.006 + 0.014 * t) * rounded(0.5 + t / 2, 0.15),
      0.006,
      n(12),
      n(8),
      () => ({
        c: f.fin,
        gloss: 0.2,
        move: Move.pick,
        weight: 0.2,
        phase: i * 0.9,
      }),
    );
  }
  for (const side of [1, -1]) {
    const from = add(head, [-0.035, -0.01, side * radius(1) * 0.6]);
    b.leaf(
      (t) => add(from, [-0.035 * t, 0.004 * t, side * 0.03 * t]),
      [0, 1, 0],
      (t) => (0.012 + 0.018 * t) * rounded(0.5 + t / 2, 0.3),
      0.006,
      n(12),
      n(8),
      () => ({
        c: f.fin,
        gloss: 0.2,
        move: Move.sway,
        weight: 0.6,
        phase: side,
      }),
    );
  }
  return b.build();
}
