// MV Um El Faroud (Wied iz-Zurrieq, Malta): split upright tanker, West Reef, and clear swim-through routes.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { measure } from "../src/terrain/measure";
import { buildTerrain } from "../src/terrain/mesh";
import { root } from "./entries";
import { guard, openDive, target } from "./helpers";

const faroudJson = () =>
  JSON.parse(readFileSync(resolve(root, "sites/um-el-faroud.json"), "utf8"));
const url = `${target.split("?")[0]}?site=um-el-faroud&view=first`;

test("um-el-faroud schema validates upright split tanker and West Reef", () => {
  const site = parseSite(faroudJson());
  const wreck = site.terrain.pieces.find((p) => p.type === "wreck")!;
  const wall = site.terrain.pieces.find((p) => p.type === "wall")!;
  expect(wreck.lean).toBe(0);
  expect(wreck.length).toBe(110);
  expect(wreck.beam).toBe(15.5);
  expect(wreck.breaks?.length).toBe(1);
  expect(wreck.breaks?.[0].gap).toBeGreaterThan(2);
  expect(wreck.breaks?.[0].shift).toBeGreaterThan(8);
  expect(wall.name).toBe("West Reef");
});

test("the built MV Um El Faroud has expected dimensions, break, parts and clear routes", () => {
  const m = measure(buildTerrain(parseSite(faroudJson())));
  expect(m.lean).toBeLessThanOrEqual(2);
  expect(m.beam).toBeGreaterThanOrEqual(14.5);
  expect(m.beam).toBeLessThanOrEqual(17.5);
  expect(m.deepest).toBeGreaterThanOrEqual(33);
  expect(m.deepest).toBeLessThanOrEqual(37.5);
  expect(m.shallowest).toBeGreaterThanOrEqual(11);
  expect(m.shallowest).toBeLessThanOrEqual(18);
  for (const partId of [
    "bridge-house",
    "funnel",
    "rudder",
    "fore-winch",
    "anchor-port",
    "anchor-starboard",
    "propeller",
    "capstan-aft",
    "bridge-stairs-port",
    "bridge-stairs-stbd",
    "hold-ladder-1",
  ]) {
    expect(m.parts[partId], `part ${partId}`).toBeDefined();
  }
  expect(Object.keys(m.clearances).length).toBeGreaterThanOrEqual(4);
  for (const [name, width] of Object.entries(m.clearances)) {
    if (name === "rudder") continue; // rudder blade is attached directly to the stern post
    expect(width, `clearance of ${name}`).toBeGreaterThanOrEqual(2.5);
  }
});

test("the MV Um El Faroud site loads with disclaimer and no errors", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page, url);
  await expect(page).toHaveTitle("MV Um El Faroud dive");
  await expect(page.locator("h1")).toHaveText("MV Um El Faroud, Malta");
  await expect(page.locator("#title h1 + p")).toHaveText(
    "Reconstruction. Not for navigation.",
  );
  await expect(page.locator("#notice")).toHaveClass(/off/);
  expect(g.problems, "page or GPU errors").toEqual([]);
});
