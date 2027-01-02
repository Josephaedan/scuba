// The clear, sunlit look: it must reach every shader it is written for, and one haze must serve everything.
import { expect, test } from "@playwright/test";
import { DEFAULT_SURFACES } from "../src/materials/presets";
import { CLARITY, sight } from "../src/lighting/sight";
import { COMMON } from "../src/shaders/common";
import { flesh } from "../src/shaders/flesh";
import { FINISH, FINISH_QUARTER } from "../src/shaders/finish";
import { SNOW } from "../src/shaders/snow";
import { surfaceWgsl } from "../src/shaders/surfaces";
import { terrainLayered } from "../src/shaders/terrain";
import { siteEdits } from "../src/shaders/water";
import { VEGETATION } from "../src/shaders/vegetation";

const WATERS = [
  "green",
  "blue",
  "kelp",
  "malta",
  "channel",
  "turquoise",
  "azure",
  "levant",
] as const;

test("sight follows the visibility the conditions give, and is longer", () => {
  expect(CLARITY).toBeGreaterThan(1);
  expect(sight({ visR: 20, clarity: CLARITY })).toBe(20 * CLARITY);
  expect(sight({ visR: 10, clarity: CLARITY })).toBeLessThan(
    sight({ visR: 20, clarity: CLARITY }),
  );
});

test("each change of light still finds the shader text it replaces, in every water", () => {
  const all = [
    COMMON,
    flesh(),
    FINISH,
    FINISH_QUARTER,
    SNOW,
    surfaceWgsl(DEFAULT_SURFACES),
    terrainLayered(DEFAULT_SURFACES, { overgrowth: 0.9, rust: 0.9 }),
    VEGETATION,
  ].join("\n");
  for (const water of WATERS) {
    const dark = siteEdits(water, false, false, false, false),
      light = siteEdits(water, false, false, false, true).slice(dark.length);
    expect(light.length).toBeGreaterThan(5);
    const placed = dark.reduce((t, [a, b]) => t.replaceAll(a, b), all);
    for (const [from] of light) {
      // Two waters set the strength of their own light shafts, which then stands.
      if (from === "*s*.060*" && !placed.includes(from))
        expect(["azure", "levant"]).toContain(water);
      else expect(placed, `${water}: ${from}`).toContain(from);
    }
  }
});

test("a wreck takes the same haze as everything else", () => {
  for (const look of [
    { overgrowth: 0.9, rust: 0.9 },
    { overgrowth: 0.9, rust: 0.9, growthKind: "algae" as const },
    {
      overgrowth: 0.9,
      rust: 0.9,
      growthKind: "algae" as const,
      softGrowth: true,
    },
    { overgrowth: 0.9, rust: 0.9, solid: true },
  ]) {
    const main = terrainLayered(DEFAULT_SURFACES, look).split(
      "@fragment fn fs(",
    )[1];
    expect(main).toContain("var col=fog(");
    expect(main).not.toContain("exp(-beam()*d)");
  }
});
