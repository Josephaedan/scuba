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
import { guard, openFast, swimRoutes, target } from "./helpers";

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
  // As the diver meets it, with the stand-ins of the thin parts, which are what stops them.
  const { field } = buildTerrain(site());
  for (const route of field.ships[0].routes)
    for (let leg = 1; leg < route.points.length; leg++) {
      const [from, to] = [route.points[leg - 1], route.points[leg]];
      for (let i = 0; i <= 40; i++) {
        const p = from.map((x, k) => x + (to[k] - x) * (i / 40)) as [
          number,
          number,
          number,
        ];
        expect(
          field.distance(p),
          `route ${route.id}, leg ${leg} at ${i}/40`,
        ).toBeGreaterThan(0.45);
      }
    }
});

test("the port side of the forward hold is a regular row of narrow upright slots", () => {
  const wreck = site().terrain.pieces.find((p) => p.type === "wreck")!;
  const frames = wreck.parts!.filter((p) => p.id.startsWith("port-frame-"));
  expect(frames.length).toBeGreaterThanOrEqual(10);
  const at = frames.map((p) => ("aft" in p.at ? p.at.aft : 0));
  for (let i = 1; i < at.length; i++) {
    // narrow, and much alike
    expect(at[i] - at[i - 1]).toBeGreaterThan(0.9);
    expect(at[i] - at[i - 1]).toBeLessThan(1.2);
  }
});

test("a gorgonian whose species the site does not list is refused by name", () => {
  const site = json("donator");
  site.corals = site.corals.filter(
    (c: { id: string }) => c.id !== "eunicella-cavolini",
  );
  expect(() => parseSite(site)).toThrow(/eunicella-cavolini.*corals/);
});

test("gorgonians stand on the Donator, with a bush at the mast head, and no tropical corals or barrel sponge", () => {
  const s = site(),
    T = buildTerrain(s);
  const wreck = placeWreckGrowth(T, s, [], []);
  const named = (id: string) =>
    wreck.filter((o) => SPECIES[speciesOf(o)].data.id === id);
  expect(named("paramuricea-clavata").length).toBeGreaterThan(500);
  expect(named("eunicella-cavolini").length).toBeGreaterThan(80);
  expect(named("xestospongia-testudinaria")).toEqual([]);
  expect(named("tube-sponge")).toEqual([]);
  const mast = s.terrain.pieces
    .find((p) => p.type === "wreck")!
    .gorgonians!.find((g) => g.near && g.near.depth < 38)!.near!;
  expect(
    named("paramuricea-clavata").filter(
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
        expect(piece.crustTone).toBeUndefined();
        expect(piece.moundTint).toBeUndefined();
        expect(piece.looseCorals).toBeUndefined();
        expect(piece.without).toBeUndefined();
      }
});

test("anthias gather in several places on the Donator", () => {
  const anthias = site().species!.find((s) => s.id === "anthias-anthias")!;
  expect(anthias.alsoAt!.length).toBeGreaterThanOrEqual(4);
});

test("the Donator site loads with its notice and no errors", async ({
  page,
}) => {
  const g = guard(page);
  await openFast(page, url);
  await expect(page).toHaveTitle("Donator dive");
  await expect(page.locator("h1")).toHaveText("Donator, France");
  await expect(page.locator("#title h1 + p")).toHaveText(
    "Reconstruction. Not for navigation.",
  );
  await expect(page.locator("#notice")).toHaveClass(/off/);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("every route through the Donator is swum both ways with real key presses", async ({
  page,
}) => {
  test.setTimeout(400_000);
  const ship = createField(site()).ships[0];
  expect(ship.routes.length, "ways through").toBeGreaterThanOrEqual(3);
  const g = guard(page);
  await openFast(page, url);
  await swimRoutes(page, ship.routes);
  expect(g.problems, "page or GPU errors").toEqual([]);
});
