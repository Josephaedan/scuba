// Donator wreck site: a small cargo ship upright at 50 m, bow broken off, grown over with gorgonians.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { placeGrowth } from "../src/growth/place";
import { placeWreckGrowth } from "../src/growth/wreck";
import { SPECIES, speciesOf } from "../src/growth/zoo";
import { createField } from "../src/terrain/field";
import { measure } from "../src/terrain/measure";
import { buildTerrain } from "../src/terrain/mesh";
import { root } from "./entries";
import { guard, openDive, target } from "./helpers";

const json = (id: string) =>
  JSON.parse(readFileSync(resolve(root, `sites/${id}.json`), "utf8"));
const site = () => parseSite(json("donator"));
const url = `${target.split("?")[0]}?site=donator&view=first`;

test("the built Donator has the recorded size, depth and upright lie", () => {
  const m = measure(buildTerrain(site()));
  expect(m.lean).toBeLessThan(2);
  expect(m.beam).toBeGreaterThan(11);
  expect(m.beam).toBeLessThan(14.5);
  // 78 m long as built; the broken bow lies at an angle to the rest
  expect(m.hullLength).toBeGreaterThan(70);
  expect(m.hullLength).toBeLessThan(84);
  expect(m.deepest).toBeGreaterThanOrEqual(48);
  expect(m.deepest).toBeLessThanOrEqual(52.5);
  expect(m.shallowest).toBeGreaterThanOrEqual(35);
  expect(m.shallowest).toBeLessThanOrEqual(39);
  for (const part of ["propeller", "spare-propeller", "wheel-hub", "mainmast"])
    expect(m.parts[part], part).toBeDefined();
});

test("every Donator route stays clear along its straight legs", () => {
  const field = createField(site());
  for (const route of field.ships[0].openings)
    for (let i = 0; i <= 16; i++) {
      const p = route.from.map(
        (from, k) => from + (route.to[k] - from) * (i / 16),
      ) as [number, number, number];
      expect(field.distance(p), `route ${route.id} at ${i}/16`).toBeGreaterThan(
        0.5,
      );
    }
});

test("the port side of the forward hold is pierced by openings of differing size", () => {
  const wreck = site().terrain.pieces.find((p) => p.type === "wreck")!;
  const slots = wreck.holes!.filter(
    (h) => h.at.starboard < 0 && h.at.above < 4 && h.at.aft < 30,
  );
  expect(slots.length).toBeGreaterThanOrEqual(6);
  expect(new Set(slots.map((h) => `${h.size}`)).size).toBe(slots.length);
});

test("a gorgonian whose species the site does not list is refused by name", () => {
  const site = json("donator");
  site.corals = site.corals.filter(
    (c: { id: string }) => c.id !== "acanthogorgia",
  );
  expect(() => parseSite(site)).toThrow(/acanthogorgia.*corals/);
});

test("gorgonians stand on the Donator, with a bush at the mast head, and no tropical corals or barrel sponge", () => {
  const s = site(),
    T = buildTerrain(s);
  const wreck = placeWreckGrowth(T, s, [], []);
  const named = (id: string) =>
    wreck.filter((o) => SPECIES[speciesOf(o)].data.id === id);
  expect(named("annella-mollis").length).toBeGreaterThan(200);
  expect(named("acanthogorgia").length).toBeGreaterThan(100);
  expect(named("xestospongia-testudinaria")).toEqual([]);
  expect(named("tube-sponge")).toEqual([]);
  const mast = s.terrain.pieces.find((p) => p.type === "wreck")!.gorgonians![0]
    .near!;
  expect(
    named("annella-mollis").filter(
      (o) =>
        Math.hypot(o.p[0] - mast.x, o.p[1] + mast.depth, o.p[2] - mast.z) <
        mast.radius + 0.4,
    ).length,
  ).toBeGreaterThan(3);
  const loose = placeGrowth(T, s).inst.filter((o) => o.k === 3);
  expect(loose).toEqual([]);
});

test("gorgonian bushes and mound tint are opt-in: other wrecks have neither", () => {
  for (const id of ["usat-liberty", "um-el-faroud", "fujikawa-maru"])
    for (const piece of parseSite(json(id)).terrain.pieces)
      if (piece.type === "wreck") {
        expect(piece.gorgonians).toBeUndefined();
        expect(piece.moundTint).toBeUndefined();
        expect(piece.looseCorals).toBeUndefined();
        expect(piece.without).toBeUndefined();
      }
});

test("the Donator site loads with its notice and no errors", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page, url);
  await expect(page).toHaveTitle("Donator dive");
  await expect(page.locator("h1")).toHaveText("Donator, France");
  await expect(page.locator("#title h1 + p")).toHaveText(
    "Reconstruction. Not for navigation.",
  );
  await expect(page.locator("#notice")).toHaveClass(/off/);
  expect(g.problems, "page or GPU errors").toEqual([]);
});
