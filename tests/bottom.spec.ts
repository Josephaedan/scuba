// Rays, brittle stars, the spiny lobster and jellies recorded at Whalers Cove and the USAT Liberty: they are in the
// water, each where such an animal is found, and the anemones recorded there grow. Issue #23.
import { expect, test, type Page } from "@playwright/test";
import { guard, openFast, pass, target } from "./helpers";

const base = target.split("?")[0];

const SITES = {
  "whalers-cove": {
    ray: ["caliraja-stellulata", "platyrhinoidis-triseriata"],
    "brittle-star": [
      "ophioplocus-esmarki",
      "ophiothrix-spiculata",
      "ophiopteris-papillosa",
      "amphiodia-occidentalis",
    ],
    lobster: ["panulirus-interruptus"],
    jellyfish: ["mitrocoma-cellularia", "annatiara-affinis"],
    anemones: [
      "epiactis-prolifera",
      "corynactis-californica",
      "urtibrina-rimicola",
      "urticina-grebelnyi",
      "anthopleura-artemisia",
      "anthopleura-sola",
      "metridium-farcimen",
    ],
  },
  "usat-liberty": {
    ray: [
      "neotrygon-caeruleopunctata",
      "taeniura-lymma",
      "pateobatis-jenkinsii",
    ],
    "brittle-star": ["ophiothrix-purpurea"],
    lobster: [],
    jellyfish: [],
    anemones: [
      "heteractis-aurora",
      "radianthus-doreensis",
      "amplexidiscus-fenestrafer",
    ],
  },
};

/** Where each animal of the new families was put, and what is under and around it. */
const found = (page: Page) =>
  page.evaluate(() => {
    const { floorHeight, distance } = window.__stream;
    return window.__t.indiv
      .filter((f) =>
        ["ray", "brittle-star", "lobster", "jellyfish"].includes(f.F.family),
      )
      .map((f) => {
        const [x, y, z] = f.h as number[],
          e = 0.3,
          slope = [
            (floorHeight(x + e, z) - floorHeight(x - e, z)) / (2 * e),
            (floorHeight(x, z + e) - floorHeight(x, z - e)) / (2 * e),
          ],
          normal = [-slope[0], 1, -slope[1]],
          up = (f.up ?? [0, 1, 0]) as number[];
        return {
          id: f.F.key as string,
          speed: (f.sp ?? 0) as number,
          family: f.F.family as string,
          overSand: y - floorHeight(x, z),
          rock: distance([x, y, z]),
          level:
            up.reduce((s, v, i) => s + v * normal[i], 0) /
            Math.hypot(...normal),
        };
      });
  });

for (const [site, want] of Object.entries(SITES))
  test(`the bottom animals and anemones of ${site} are there, each in its place`, async ({
    page,
    context,
  }) => {
    const g = guard(page);
    await openFast(page, `${base}?site=${site}`);
    await pass(page, 500);
    const animals = await found(page);
    for (const family of [
      "ray",
      "brittle-star",
      "lobster",
      "jellyfish",
    ] as const)
      expect(
        [
          ...new Set(
            animals.filter((a) => a.family === family).map((a) => a.id),
          ),
        ].sort(),
        family,
      ).toEqual([...want[family]].sort());
    for (const a of animals) {
      const say = `${a.id} ${JSON.stringify(a)}`;
      if (a.family === "ray") {
        // lying still when the dive begins, not already swimming off
        expect(a.speed, say).toBe(0);
        // on the sand, lying along it: neither floating nor sunk
        expect(a.overSand, say).toBeGreaterThan(-0.02);
        expect(a.overSand, say).toBeLessThan(0.06);
        expect(a.level, say).toBeGreaterThan(0.98);
      } else if (a.family === "jellyfish")
        expect(a.rock, say).toBeGreaterThan(0.4);
      else expect(a.rock, say).toBeLessThan(0.15);
    }
    const grown = await page.evaluate(() => [
      ...new Set(window.__reef.added.map((o) => window.__reef.species(o))),
    ]);
    expect(want.anemones.filter((id) => !grown.includes(id))).toEqual([]);
    expect(g.problems).toEqual([]);
  });
