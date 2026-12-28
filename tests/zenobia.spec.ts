// MS Zenobia wreck site: 172 m port-lying ro-ro ferry, algae overgrowth, twin propellers, spilled lorries, open routes.
import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { siteEdits } from "../src/shaders/water";
import { createField } from "../src/terrain/field";
import { measure } from "../src/terrain/measure";
import { buildTerrain } from "../src/terrain/mesh";
import { root } from "./entries";
import { guard, openDive, swimRoutes, target } from "./helpers";

const zenobiaJson = () =>
  JSON.parse(readFileSync(resolve(root, "sites/zenobia.json"), "utf8"));
const url = `${target.split("?")[0]}?site=zenobia&view=first`;

test("zenobia schema accepts 42 m sand, algae growthKind, propellers, lorries and current", () => {
  const site = parseSite(zenobiaJson());
  const wreck = site.terrain.pieces.find((p) => p.type === "wreck")!;
  expect(site.terrain.sand.depth).toBe(42);
  expect(site.conditions?.current).toBeDefined();
  expect(wreck.growthKind).toBe("algae");
  expect(wreck.lean).toBe(-90);
  expect(wreck.length).toBeCloseTo(172.2, 1);
  expect(wreck.beam).toBe(28);
  const kinds = new Set(wreck.parts?.map((p) => p.kind));
  for (const k of [
    "propeller",
    "house",
    "funnel",
    "boat",
    "davit",
    "lorry",
    "railing",
  ])
    expect(kinds.has(k as never), `has part kind ${k}`).toBe(true);
});

test("propellers and spilled lorries generate solid geometry", () => {
  const site = parseSite(zenobiaJson());
  const field = createField(site);
  const ship = field.ships[0];
  for (const id of [
    "propeller-starboard",
    "propeller-port",
    "truck-sand-1",
    "truck-sand-2",
    "truck-hanging-1",
    "lifeboat-starboard",
  ]) {
    const part = site.terrain.pieces
      .find((p) => p.type === "wreck")!
      .parts!.find((p) => p.id === id)!;
    const p = ship.place(part.at);
    const [nearest, dist] = ship.nearest(p);
    expect(nearest, `${id} nearest part`).toBe(id);
    expect(dist, `${id} is solid near its placement point`).toBeLessThan(2.5);
  }
});

test("the built MS Zenobia matches real depth range and has clear swim-through routes", () => {
  const m = measure(buildTerrain(parseSite(zenobiaJson())));
  expect(m.deepest).toBeGreaterThanOrEqual(41);
  expect(m.deepest).toBeLessThanOrEqual(44);
  expect(m.parts["propeller-starboard"]).toBeDefined();
  expect(m.parts["propeller-port"]).toBeDefined();
  expect(m.parts["forward-superstructure"]).toBeDefined();
  expect(m.parts["lifeboat-starboard"]).toBeDefined();
  expect(m.parts["truck-sand-1"]).toBeDefined();
  for (const [name, width] of Object.entries(m.clearances))
    expect(width, `clearance of ${name}`).toBeGreaterThanOrEqual(2.5);
});

test("the MS Zenobia site loads with disclaimer and no errors", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page, url);
  await expect(page).toHaveTitle("MS Zenobia dive");
  await expect(page.locator("h1")).toHaveText("MS Zenobia, Cyprus");
  await expect(page.locator("#title h1 + p")).toHaveText(
    "Reconstruction. Not for navigation.",
  );
  await expect(page.locator("#notice")).toHaveClass(/off/);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("every shader edit for the site's water finds the text it replaces", () => {
  const dir = resolve(root, "src/shaders");
  const shaders = readdirSync(dir)
    .filter((file) => file !== "water.ts")
    .map((file) => readFileSync(resolve(dir, file), "utf8"))
    .join("\n");
  for (const [from] of siteEdits("levant", true))
    expect(shaders, from).toContain(from);
});

test("every route through MS Zenobia is swum both ways with real key presses", async ({
  page,
}) => {
  test.setTimeout(900_000);
  const ship = createField(parseSite(zenobiaJson())).ships[0];
  const g = guard(page);
  await openDive(page, url);
  expect(ship.routes.length, "ways through").toBeGreaterThanOrEqual(2);
  await swimRoutes(page, ship.routes);
  expect(g.problems, "page or GPU errors").toEqual([]);
});
