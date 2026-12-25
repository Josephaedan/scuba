// SS James Eagan Layne: Liberty ship dimensions, upright forward hull with open ribbed holds,
// port-rolled stern section, cold green Channel water, swimmable hold routes, and live load check.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { createField } from "../src/terrain/field";
import { measure } from "../src/terrain/measure";
import { buildTerrain } from "../src/terrain/mesh";
import { root } from "./entries";
import { guard, openDive, target } from "./helpers";

const siteJson = () =>
  JSON.parse(
    readFileSync(resolve(root, "sites/james-eagan-layne.json"), "utf8"),
  );
const url = `${target.split("?")[0]}?site=james-eagan-layne&view=first`;

type V = [number, number, number];
const along = (a: V, b: V, t: number): V => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

test("SS James Eagan Layne schema has Channel water, upright forward hull, rolled stern and no tropical corals", () => {
  const site = parseSite(siteJson());
  expect(site.waterColour).toBe("channel");
  expect(site.growth?.["sun-coral"]).toBe(0);
  expect(site.growth?.["black-coral"]).toBe(0);
  expect(site.growth?.["whip-coral"]).toBe(0);
  const wreck = site.terrain.pieces.find((p) => p.type === "wreck")!;
  expect(wreck.heading).toBe(42);
  expect(wreck.lean).toBe(-90);
  expect(wreck.breaks?.[0].lean).toBe(0);
  expect(wreck.overgrowth).toBeGreaterThanOrEqual(0.85);
  expect(wreck.rust).toBeGreaterThanOrEqual(0.85);
  expect(wreck.growthKind).toBe("algae");
});

test("the built SS James Eagan Layne matches researched size, heading, depth and routes", () => {
  const m = measure(buildTerrain(parseSite(siteJson())));
  expect(Math.abs(m.heading - 42), `heading ${m.heading}`).toBeLessThanOrEqual(
    6,
  );
  expect(m.beam).toBeGreaterThan(16);
  expect(m.beam).toBeLessThan(19);
  expect(m.deepest).toBeGreaterThanOrEqual(20);
  expect(m.deepest).toBeLessThanOrEqual(26.5);
  expect(m.gap).toBeGreaterThan(8);
  expect(m.gap).toBeLessThan(26);
  expect(m.parts["boiler-port"]).toBeDefined();
  expect(m.parts["boiler-stbd"]).toBeDefined();
  expect(m.parts["stern-house"]).toBeDefined();
  expect(m.parts["rudder"]).toBeDefined();
  for (const [name, width] of Object.entries(m.clearances))
    expect(width, `clearance of ${name}`).toBeGreaterThanOrEqual(2.5);
});

test("diver can swim the open holds and engine room route without sticking", () => {
  const site = parseSite(siteJson());
  const field = createField(site);
  const ship = field.ships[0];
  const wreck = site.terrain.pieces.find((p) => p.type === "wreck")!;
  for (const route of wreck.routes ?? []) {
    for (let i = 0; i < route.points.length - 1; i++) {
      const a = ship.place(route.points[i]) as V;
      const b = ship.place(route.points[i + 1]) as V;
      for (let s = 0; s <= 12; s++) {
        const p = along(a, b, s / 12);
        const d = field.distance(p);
        expect(
          d,
          `route ${route.id} segment ${i} step ${s} clearance`,
        ).toBeGreaterThanOrEqual(0.5);
      }
    }
  }
});

test("the SS James Eagan Layne site loads with notice and no errors", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page, url);
  await expect(page).toHaveTitle("SS James Eagan Layne dive");
  await expect(page.locator("h1")).toHaveText(
    "SS James Eagan Layne, United Kingdom",
  );
  await expect(page.locator("#title h1 + p")).toHaveText(
    "Reconstruction. Not for navigation.",
  );
  await expect(page.locator("#notice")).toHaveClass(/off/);
  expect(g.problems, "page or GPU errors").toEqual([]);
});
