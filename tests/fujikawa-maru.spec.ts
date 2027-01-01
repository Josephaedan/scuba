// Fujikawa Maru wreck site: upright cargo ship, torpedo hole, Zero fighter aircraft in Hold 2, and open routes.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { placeWreckGrowth } from "../src/growth/wreck";
import { SPECIES } from "../src/growth/zoo";
import { createField } from "../src/terrain/field";
import { measure } from "../src/terrain/measure";
import { buildTerrain } from "../src/terrain/mesh";
import { root } from "./entries";
import { guard, openFast, target } from "./helpers";

const fujikawaJson = () =>
  JSON.parse(readFileSync(resolve(root, "sites/fujikawa-maru.json"), "utf8"));
const url = `${target.split("?")[0]}?site=fujikawa-maru&view=first`;

test("fujikawa-maru schema accepts aircraft cargo parts and upright hull", () => {
  const site = parseSite(fujikawaJson());
  const wreck = site.terrain.pieces.find((p) => p.type === "wreck")!;
  expect(wreck.lean).toBe(0);
  expect(wreck.breaks).toBeUndefined();
  const kinds = new Set(wreck.parts?.map((p) => p.kind));
  expect(kinds.has("fuselage")).toBe(true);
  expect(kinds.has("wing")).toBe(true);
  expect(kinds.has("tailplane")).toBe(true);
  expect(kinds.has("gun")).toBe(true);
  expect(kinds.has("house")).toBe(true);
  expect(kinds.has("funnel")).toBe(true);
});

test("aircraft pieces in Hold 2 are drawn thin and still stop a diver", () => {
  const ship = createField(parseSite(fujikawaJson())).ships[0];
  for (const id of ["zero-fuselage-1", "zero-wing-1", "zero-tail-1"]) {
    const stops = ship.stops.filter((t) => t.id === id);
    expect(stops.length, `${id} has a stand-in`).toBeGreaterThan(0);
  }
  // thousands of sheet and rod triangles of their own, apart from the coarse skin
  expect(ship.crisp.length / 7).toBeGreaterThan(50_000);
});

test("large corals cover the Fujikawa Maru's foredeck, and no other wreck's", () => {
  const covered = (id: string) => {
    const site = parseSite(
      JSON.parse(readFileSync(resolve(root, `sites/${id}.json`), "utf8")),
    );
    const T = buildTerrain(site);
    return placeWreckGrowth(T, site, [], []).filter((o) =>
      ["gardineroseris-planulata", "acropora-staghorn"].includes(
        SPECIES[o.sp!].data.id,
      ),
    ).length;
  };
  expect(covered("fujikawa-maru")).toBeGreaterThan(200);
  expect(covered("usat-liberty")).toBe(0);
});

test("the built Fujikawa Maru matches researched dimensions and has clear swim-through routes", () => {
  const m = measure(buildTerrain(parseSite(fujikawaJson())));
  expect(m.beam).toBeGreaterThan(16.5);
  expect(m.beam).toBeLessThan(19.5);
  expect(m.hullLength).toBeGreaterThan(128);
  expect(m.hullLength).toBeLessThan(138);
  expect(m.lean).toBeLessThan(2);
  expect(m.deepest).toBeGreaterThanOrEqual(30);
  expect(m.deepest).toBeLessThanOrEqual(37);
  expect(m.shallowest).toBeGreaterThanOrEqual(4.5);
  expect(m.shallowest).toBeLessThanOrEqual(9.5);
  expect(m.parts["bow-gun"]).toBeDefined();
  expect(m.parts["bridge-house"]).toBeDefined();
  expect(m.parts["stern-gun"]).toBeDefined();
  for (const [name, width] of Object.entries(m.clearances))
    expect(width, `clearance of ${name}`).toBeGreaterThanOrEqual(2.5);
});

test("every configured Fujikawa Maru route stays clear along its straight legs", () => {
  const site = parseSite(fujikawaJson());
  const field = createField(site);
  const ship = field.ships[0];
  for (const route of ship.openings) {
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p: [number, number, number] = [
        route.from[0] + (route.to[0] - route.from[0]) * t,
        route.from[1] + (route.to[1] - route.from[1]) * t,
        route.from[2] + (route.to[2] - route.from[2]) * t,
      ];
      const clear = field.distance(p);
      expect(
        clear,
        `route ${route.id} at t=${t.toFixed(2)} is clear (not stuck)`,
      ).toBeGreaterThan(0.5);
    }
  }
});

test("the Fujikawa Maru site loads with disclaimer and no errors", async ({
  page,
}) => {
  const g = guard(page);
  await openFast(page, url);
  await expect(page).toHaveTitle("Fujikawa Maru dive");
  await expect(page.locator("h1")).toHaveText(
    "Fujikawa Maru, Federated States of Micronesia",
  );
  await expect(page.locator("#title h1 + p")).toHaveText(
    "Reconstruction. Not for navigation.",
  );
  await expect(page.locator("#notice")).toHaveClass(/off/);
  expect(g.problems, "page or GPU errors").toEqual([]);
});
