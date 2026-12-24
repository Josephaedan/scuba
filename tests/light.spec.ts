// Light decides where soft corals and sea fans grow, along with depth, slope and the site's list. No browser.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseSite } from "../src/config/parse";
import { placeExtras } from "../src/growth/extras";
import { placeGrowth, type Growth } from "../src/growth/place";
import { speciesOf, SPECIES } from "../src/growth/zoo";
import { buildTerrain } from "../src/terrain/mesh";

const load = (id: string) =>
  parseSite(
    JSON.parse(
      readFileSync(new URL(`../sites/${id}.json`, import.meta.url), "utf8"),
    ),
  );

/** The share of pieces that stand where the sun reaches all the way. */
const inSun = (all: Growth[]) =>
  all.filter((o) => o.l[1] > 0.8).length / all.length;

test("soft corals and sea fans choose the shade, and keep their numbers", () => {
  const site = load("piece-garden"),
    T = buildTerrain(site);
  // It lists its fan by a short id, so it grows none: list the giant fan by its own.
  site.corals!.find((c) => c.id === "annella")!.id = "annella-mollis";
  const by = placeGrowth(T, site).inst,
    without = placeGrowth(T, { ...site, growthLight: false }).inst;
  for (const k of [0, 1]) {
    const chosen = by.filter((o) => o.k === k),
      any = without.filter((o) => o.k === k);
    expect(chosen.length).toBe(any.length);
    expect(inSun(chosen)).toBeLessThan(inSun(any) * 0.8);
  }
});

test("Richelieu Rock keeps the prototype's places; the pieces added since follow the light", () => {
  const site = load("richelieu-rock");
  expect(site.growthLight).toBe(false);
  const T = buildTerrain(site),
    { inst } = placeGrowth(T, site),
    added = placeExtras(T, site, inst, []);
  const of = (id: string) =>
    added.filter((o) => SPECIES[speciesOf(o)].data.id === id);
  // Black coral and the blue sea fan keep to shade; the barrel sponge, which lives partly by light, to the sun.
  const shade = [...of("antipathes"), ...of("anthogorgia-caerulea")],
    sun = of("xestospongia-testudinaria");
  expect(shade.length).toBe(145);
  expect(inSun(shade)).toBeLessThan(inSun(sun) * 0.8);
});
