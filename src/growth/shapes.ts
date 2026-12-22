// Growth shapes: soft coral, sea fans, anemones, hard coral, turf and sun coral.
import type { Vec, Vec3 } from "../maths/types";
import { mesh } from "./mesh";
import { R } from "../maths/random";
import { rr } from "../maths/util";
import { add, cross, norm } from "../maths/vec";

export function softCoral(br: number, tips: number, r: number, round?: number) {
  const m = mesh();
  m.tube([0, -0.12, 0], [0, 0.38, 0], 0.1, 0.07, 0, 0.25, 7);
  for (let i = 0; i < br; i++) {
    const a = i * 2.4 + rr(-0.3, 0.3),
      y = 0.14 + 0.3 * (i / br),
      e = [
        Math.cos(a) * rr(0.22, 0.4) * (1.1 - (i / br) * 0.6),
        y + rr(0.12, 0.34),
        Math.sin(a) * rr(0.22, 0.4) * (1.1 - (i / br) * 0.6),
      ];
    m.tube([0, y, 0], e, 0.045, 0.022, 0.15, 0.5, 5);
    for (let j = 0; j < tips; j++) {
      const d = norm([rr(-1, 1), rr(-0.5, 1), rr(-1, 1)]);
      m[round ? "ball" : "blob"](
        add(e, d, rr(0.05, 0.14)),
        r * rr(0.7, 1.3),
        rr(0.75, 1),
      );
    }
  }
  return m;
}
export function fan() {
  const m = mesh();
  const go = (p: Vec, a: number, l: number, w: number, d: number) => {
    const e = [
      p[0] + Math.sin(a) * l,
      p[1] + Math.cos(a) * l,
      p[2] + rr(-0.015, 0.015),
    ];
    m.tube(p, e, w, w * 0.75, d > 4 ? 0.3 : 0.9, d > 3 ? 0.5 : 1, 3);
    if (d > 0) {
      go(e, a + rr(0.18, 0.5), l * rr(0.74, 0.92), w * 0.72, d - 1);
      go(e, a - rr(0.18, 0.5), l * rr(0.74, 0.92), w * 0.72, d - 1);
      if (d < 4 && R() < 0.35)
        go(e, a + rr(-0.1, 0.1), l * 0.7, w * 0.6, d - 1);
    }
  };
  go([0, -0.08, 0], 0, 0.2, 0.024, 6);
  return m;
}
export function anemone() {
  const m = mesh();
  m.tube([0, -0.15, 0], [0, 0.12, 0], 0.2, 0.33, 0, 0.05, 12);
  for (let i = 0; i < 150; i++) {
    const r = Math.sqrt(i / 150) * 0.34,
      a = i * 2.4,
      b = [Math.cos(a) * r, 0.12 - 0.08 * r, Math.sin(a) * r],
      o = [Math.cos(a), 0, Math.sin(a)],
      c = add(add(b, [0, rr(0.1, 0.16), 0]), o, r * 0.35),
      e = add(add(c, [0, rr(0.04, 0.12), 0]), o, r * 0.5);
    m.tube(b, c, 0.017, 0.016, 0.3, 0.6, 4);
    m.tube(c, e, 0.016, 0.013, 0.6, 1, 4);
  }
  return m;
}
export function hard() {
  const m = mesh(),
    U = 16,
    W = 8,
    p = (i: number, j: number) => {
      const a = (i / U) * 6.2832,
        b = (j / W) * 1.75,
        k =
          1 +
          0.16 * Math.sin(a * 3 + 1) * Math.sin(b * 2) +
          0.09 * Math.sin(a * 7 + b * 5);
      return [
        Math.cos(a) * Math.sin(b) * 0.5 * k,
        Math.cos(b) * 0.36 * k,
        Math.sin(a) * Math.sin(b) * 0.5 * k,
      ];
    };
  for (let i = 0; i < U; i++)
    for (let j = 0; j < W; j++) {
      const a = p(i, j),
        b = p(i, j + 1),
        c = p(i + 1, j + 1),
        d = p(i + 1, j);
      for (const q of [
        [a, c, b],
        [a, d, c],
      ])
        for (const x of q) {
          const n = norm(x);
          m.v.push(...x, ...n, j / W, 0);
        }
    }
  return m;
}
// low bushy growth that covers most of a living reef
export function turf() {
  const m = mesh();
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4,
      o = [
        Math.cos(a) * 0.3 * Math.sqrt(i / 26),
        -0.05,
        Math.sin(a) * 0.3 * Math.sqrt(i / 26),
      ],
      d = norm([
        o[0] * 2.2 + rr(-0.4, 0.4),
        rr(0.5, 1.1),
        o[2] * 2.2 + rr(-0.4, 0.4),
      ]),
      l = rr(0.14, 0.34),
      w = rr(0.035, 0.075),
      q = norm(cross(d, [rr(-1, 1), rr(-1, 1), rr(-1, 1)])),
      e = add(o, d, l),
      k = add(o, d, l * 0.6);
    const n = norm(cross(d, q)),
      P = (p: Vec, t: number) =>
        m.v.push(
          ...p,
          ...norm(
            add([n[0] * 0.5, n[1] * 0.5, n[2] * 0.5], norm([p[0], 0.45, p[2]])),
          ),
          t,
          Math.max(p[1], 0),
        );
    const pts: [Vec3, number][] = [
      [add(o, q, -w * 0.4), 0],
      [add(o, q, w * 0.4), 0],
      [add(k, q, w), 0.6],
      [add(o, q, -w * 0.4), 0],
      [add(k, q, w), 0.6],
      [add(k, q, -w), 0.6],
      [add(k, q, -w), 0.6],
      [add(k, q, w), 0.6],
      [e, 1],
    ];
    for (const [x, t] of pts) P(x, t);
  }
  return m;
}
export function sunCoral() {
  const m = mesh();
  const go = (p: Vec, d: Vec, l: number, w: number, k: number) => {
    const e = add(p, d, l);
    m.tube(p, e, w, w * 0.7, 0.2, 0.6, 4);
    for (let i = 0; i < 3; i++)
      m.blob(
        add(
          add(p, d, l * rr(0.2, 1)),
          norm([rr(-1, 1), rr(-1, 1), rr(-1, 1)]),
          w * 1.5,
        ),
        0.017,
        1,
      );
    if (k)
      for (let i = 0; i < 3; i++)
        go(
          e,
          norm(add(d, [rr(-0.8, 0.8), rr(-0.2, 0.6), rr(-0.8, 0.8)])),
          l * 0.75,
          w * 0.7,
          k - 1,
        );
  };
  go([0, -0.08, 0], [0, 1, 0], 0.26, 0.04, 3);
  return m;
}

/**
 * The six shape families, built in this order. The order matters: several draw from the random stream.
 * Each entry is a list of variants for one kind.
 */
export function growthKinds() {
  return [
    [softCoral(17, 13, 0.031, 1), softCoral(10, 4, 0.07)],
    [fan()],
    [anemone()],
    [hard()],
    [sunCoral()],
    [turf()],
  ];
}
