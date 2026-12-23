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
