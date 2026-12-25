// SS Thistlegorm and general wreck extensions (dual-lean sections, reusable cargo parts).
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { createField } from "../src/terrain/field";
import { measure } from "../src/terrain/measure";
import { buildTerrain } from "../src/terrain/mesh";
import { root } from "./entries";
import { guard, openDive, target } from "./helpers";

const thistlegormJson = () =>
  JSON.parse(readFileSync(resolve(root, "sites/ss-thistlegorm.json"), "utf8"));
const url = `${target.split("?")[0]}?site=ss-thistlegorm&view=first`;

test("wreck schema accepts negative break lean and cargo part kinds", () => {
  const site = parseSite(thistlegormJson());
  const wreck = site.terrain.pieces.find((p) => p.type === "wreck")!;
  expect(wreck.breaks?.[0].lean).toBe(0);
  expect(wreck.lean).toBe(-82);
  const kinds = new Set(wreck.parts?.map((p) => p.kind));
  for (const k of ["truck", "motorcycle", "locomotive", "wagon", "crate"])
    expect(kinds.has(k as never), `has part kind ${k}`).toBe(true);
});

test("wreck schema rejects out-of-range negative break lean", () => {
  const bad = thistlegormJson();
  bad.terrain.pieces[0].breaks[0].lean = -160;
  expect(() => parseSite(bad)).toThrow();
});

test("cargo part kinds generate solid geometry that stops divers", () => {
  const site = parseSite(thistlegormJson());
  const field = createField(site);
  const ship = field.ships[0];
  for (const id of [
    "locomotive-port",
    "locomotive-starboard",
    "wagon-fore-port",
    "truck-h2-port-1",
    "bike-h2-1",
    "crate-h3-1",
  ]) {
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

test("the built SS Thistlegorm has dual-lean sections, blast gap and clear routes", () => {
  const m = measure(buildTerrain(parseSite(thistlegormJson())));
  expect(m.heading).toBeLessThanOrEqual(5);
  expect(m.beam).toBeGreaterThan(16);
  expect(m.beam).toBeLessThan(19);
  // Debris mounds sit across the 20 m structural break, so continuous open water is ~10.5 m.
  expect(m.gap).toBeGreaterThan(8);
  expect(m.gap).toBeLessThan(26);
  expect(m.deepest).toBeGreaterThanOrEqual(30);
  expect(m.deepest).toBeLessThanOrEqual(33.5);
  expect(m.parts["locomotive-port"]).toBeDefined();
  expect(m.parts["locomotive-starboard"]).toBeDefined();
  expect(m.parts["stern-gun-la"]).toBeDefined();
  expect(m.parts["bridge-house"]).toBeDefined();
  for (const [name, width] of Object.entries(m.clearances))
    expect(width, `clearance of ${name}`).toBeGreaterThanOrEqual(2.5);
});

test("the SS Thistlegorm site loads with disclaimer and no errors", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page, url);
  await expect(page).toHaveTitle("SS Thistlegorm dive");
  await expect(page.locator("h1")).toHaveText("SS Thistlegorm, Egypt");
  await expect(page.locator("#disclaimer")).toContainText(
    "approximate reconstruction",
  );
  await expect(page.locator("#disclaimer")).toContainText("Nine crew");
  await expect(page.locator("#notice")).toHaveClass(/off/);
  expect(g.problems, "page or GPU errors").toEqual([]);
});
