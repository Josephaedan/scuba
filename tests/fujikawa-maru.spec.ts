// Fujikawa Maru wreck site: upright cargo ship, torpedo hole, Zero fighter aircraft in Hold 2, and open routes.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { createField } from "../src/terrain/field";
import { measure } from "../src/terrain/measure";
import { buildTerrain } from "../src/terrain/mesh";
import { root } from "./entries";
import { guard, openDive, target } from "./helpers";

const fujikawaJson = () =>
  JSON.parse(readFileSync(resolve(root, "sites/fujikawa-maru.json"), "utf8"));
const url = `${target.split("?")[0]}?site=fujikawa-maru&view=first`;

test("fujikawa-maru schema accepts aircraft cargo parts and upright hull", () => {
  const site = parseSite(fujikawaJson());
  const wreck = site.terrain.pieces.find((p) => p.type === "wreck")!;
  expect(wreck.lean).toBe(0);
  expect(wreck.breaks).toBeUndefined();
  const kinds = new Set(wreck.parts?.map((p) => p.kind));
  expect(kinds.has("aircraft")).toBe(true);
  expect(kinds.has("gun")).toBe(true);
  expect(kinds.has("house")).toBe(true);
  expect(kinds.has("funnel")).toBe(true);
});

test("aircraft parts in Hold 2 generate solid geometry", () => {
  const site = parseSite(fujikawaJson());
  const field = createField(site);
  const ship = field.ships[0];
  for (const id of ["zero-h2-port", "zero-h2-stbd"]) {
    const part = site.terrain.pieces
      .find((p) => p.type === "wreck")!
      .parts!.find((p) => p.id === id)!;
    const p = ship.place(part.at);
    const probe: [number, number, number] = [p[0], p[1] + 0.9, p[2]];
    const [nearest, dist] = ship.nearest(probe);
    expect(nearest, `${id} nearest part`).toBe(id);
    expect(dist, `${id} is solid near its centre`).toBeLessThan(1.2);
  }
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
  expect(m.parts["zero-h2-port"]).toBeDefined();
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
  await openDive(page, url);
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
