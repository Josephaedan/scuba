// The detail levels of a shape are the same shape. They are crossfaded, so a level that draws its random numbers
// differently shows two layouts at once. No browser: this builds the meshes themselves.
import { expect, test } from "@playwright/test";
import { PART, STRIDE } from "../src/growth/geometry";
import { SoftCoral } from "../src/growth/softcoral";
import { SOFT, SPECIES } from "../src/growth/zoo";
import type { ReefFamily } from "../src/growth/family";

for (const family of SPECIES.slice(SOFT.length) as ReefFamily[]) {
  test(`${family.data.id}: the coarser levels lay out as level 0 does`, () => {
    let found = 0;
    for (let v = 0; v < family.data.variants; v++) {
      const near = family.mesh(v, 0).marks;
      for (const level of [1, 2] as const) {
        const far = family.mesh(v, level).marks,
          strays = far.filter(
            (p) =>
              !near.some(
                (q) =>
                  Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.003,
              ),
          );
        found += far.length;
        expect(
          strays.length,
          `variant ${v}, level ${level}: points that level 0 has not`,
        ).toBe(0);
      }
    }
    // A family with nothing to compare would pass for no reason. The barrel and tube
    // sponges are open surfaces only, and draw nothing that depends on the level.
    if (!["barrel", "tube"].includes(family.family))
      expect(found).toBeGreaterThan(0);
  });
}

// Soft corals' bundles sit at the same places at every level. Each must be as bright at every level too.
for (const coral of SOFT.filter((f) => f instanceof SoftCoral)) {
  test(`${coral.data.id}: a bundle is as bright at every level`, () => {
    for (let v = 0; v < coral.data.variants; v++) {
      const shades = ([0, 1, 2] as const).map((level) => {
        const m = coral.mesh(v, level).v,
          set = new Set<string>();
        for (let i = 0; i < m.length; i += STRIDE)
          if (m[i + 8] === PART.cluster) set.add(m[i + 9].toFixed(5));
        return set;
      });
      for (const level of [1, 2])
        expect(
          [...shades[level]].filter((s) => !shades[0].has(s)),
          `variant ${v}, level ${level}`,
        ).toEqual([]);
    }
  });
}

/** The middles of the polyp cards of a soft coral mesh: six vertices each. */
function cards(v: number[]): number[][] {
  const at: number[][] = [];
  for (let i = 0; i < v.length;) {
    if (v[i + 8] !== PART.cluster) {
      i += STRIDE;
      continue;
    }
    // Vertices 0 and 2 are opposite corners.
    at.push([0, 1, 2].map((k) => (v[i + k] + v[i + 2 * STRIDE + k]) / 2));
    i += 6 * STRIDE;
  }
  return at;
}

// A soft coral's outline is its tufts of polyps on their branches. A coarser level that puts them elsewhere,
// or leaves branches out, changes shape in front of the diver.
for (const coral of SOFT.filter((f) => f instanceof SoftCoral)) {
  test(`${coral.data.id}: the coarser levels keep the tufts of level 0`, () => {
    for (let v = 0; v < coral.data.variants; v++) {
      const near = cards(coral.mesh(v, 0).v);
      for (const level of [1, 2] as const) {
        const far = cards(coral.mesh(v, level).v);
        expect(
          far.filter(
            (p) =>
              !near.some(
                (q) => Math.hypot(...p.map((x, k) => x - q[k])) < 0.003,
              ),
          ).length,
          `variant ${v}, level ${level}: tufts that level 0 has not`,
        ).toBe(0);
        // It reaches as far as level 0 does, from any side.
        for (let a = 0; a < 8; a++) {
          const reach = (all: number[][]) =>
            Math.max(
              ...all.map(
                (p) => p[0] * Math.cos(a * 0.785) + p[2] * Math.sin(a * 0.785),
              ),
            );
          expect(
            reach(near) - reach(far),
            `variant ${v}, level ${level}, side ${a}`,
          ).toBeLessThan(0.04);
        }
      }
    }
  });
}

type P = number[];
const minus = (a: P, b: P) => a.map((x, k) => x - b[k]);
const times = (a: P, b: P) => a.reduce((s, x, k) => s + x * b[k], 0);

/** How far p is from the triangle abc: from the nearest of its face and its three sides. */
function fromTriangle(p: P, a: P, b: P, c: P): number {
  const u = minus(b, a),
    v = minus(c, a),
    w = minus(p, a),
    uu = times(u, u),
    uv = times(u, v),
    vv = times(v, v),
    wu = times(w, u),
    wv = times(w, v),
    d = uu * vv - uv * uv,
    s = (vv * wu - uv * wv) / d,
    t = (uu * wv - uv * wu) / d;
  const at = (q: P) => Math.hypot(...minus(p, q));
  if (d > 1e-14 && s >= 0 && t >= 0 && s + t <= 1)
    return at(a.map((x, k) => x + s * u[k] + t * v[k]));
  return Math.min(
    ...[
      [a, b],
      [b, c],
      [c, a],
    ].map(([from, to]) => {
      const e = minus(to, from),
        f = Math.min(
          1,
          Math.max(0, times(minus(p, from), e) / (times(e, e) || 1)),
        );
      return at(from.map((x, k) => x + f * e[k]));
    }),
  );
}

// A tuft that touches no limb hangs in the water.
for (const coral of SOFT.filter((f) => f instanceof SoftCoral)) {
  test(`${coral.data.id}: every tuft sits on a limb, at every level`, () => {
    for (let v = 0; v < coral.data.variants; v++)
      for (const level of [0, 1, 2] as const) {
        const m = coral.mesh(v, level).v,
          point = (i: number) => [m[i], m[i + 1], m[i + 2]],
          skin: P[][] = [];
        for (let i = 0; i < m.length; i += 3 * STRIDE)
          if (m[i + 8] === PART.skin)
            skin.push([0, 1, 2].map((k) => point(i + k * STRIDE)));
        let loose = 0;
        for (let i = 0; i < m.length;) {
          if (m[i + 8] !== PART.cluster) {
            i += STRIDE;
            continue;
          }
          const middle = point(i).map(
              (x, k) => (x + m[i + 2 * STRIDE + k]) / 2,
            ),
            // half the card's width: a limb nearer than this shows behind its polyps
            half = Math.hypot(...minus(point(i + STRIDE), point(i))) / 2;
          if (
            !skin.some(
              ([a, b, c]) => fromTriangle(middle, a, b, c) < 0.8 * half,
            )
          )
            loose++;
          i += 6 * STRIDE;
        }
        expect(loose, `variant ${v}, level ${level}: loose tufts`).toBe(0);
      }
  });
}
