import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { createField } from "../src/terrain/field";
import { measure } from "../src/terrain/measure";
import { buildTerrain } from "../src/terrain/mesh";
import { root } from "./entries";
import { guard, openDive, target } from "./helpers";

const yongala = JSON.parse(
  readFileSync(resolve(root, "sites/ss-yongala.json"), "utf8"),
);
const url = `${target.split("?")[0]}?site=ss-yongala&view=first`;

test("SS Yongala site configuration is valid and stays exterior-only", () => {
  const parsed = parseSite(yongala);
  expect(parsed.id).toBe("ss-yongala");
  const wreck = parsed.terrain.pieces.find((p) => p.type === "wreck");
  expect(wreck).toBeDefined();
  expect(wreck!.heading).toBe(347);
  expect(wreck!.lean).toBe(65);
  expect(wreck!.overgrowth).toBe(1);
  // Protected grave under the Underwater Cultural Heritage Act 2018: no penetration routes.
  expect(wreck!.routes ?? []).toHaveLength(0);
  expect(parsed.disclaimer).toMatch(/Underwater Cultural Heritage Act 2018/);
  expect(parsed.disclaimer).toMatch(/outside/i);
});

test("SS Yongala rests firmly in the sand along her full length (gap <= 0.2 m)", () => {
  const parsed = parseSite(yongala);
  const field = createField(parsed);
  const ship = field.ships[0];
  const rad = (347 * Math.PI) / 180;
  const fx = Math.sin(rad),
    fz = -Math.cos(rad);
  const rx = -fz,
    rz = fx;
  for (let s = -48; s <= 48; s += 4) {
    const cx = -fx * s,
      cz = -fz * s;
    let localMinY = Infinity;
    let localFloor = -31;
    for (let u = -8; u <= 8; u += 0.5) {
      const x = cx + rx * u,
        z = cz + rz * u;
      for (let y = -36; y <= -10; y += 0.25) {
        if (ship.distance(x, y, z) < 0.05 && y < localMinY) {
          localMinY = y;
          localFloor = field.floorHeight(x, z);
        }
      }
    }
    expect(localMinY, `hull present at station s=${s}m`).toBeLessThan(900);
    expect(
      localMinY - localFloor,
      `gap between lowest hull point and sand at s=${s}m`,
    ).toBeLessThanOrEqual(0.2);
  }
});

test("built SS Yongala matches researched length, heading, starboard lean and depths", () => {
  const parsed = parseSite(yongala);
  const m = measure(buildTerrain(parsed));
  expect(m.hullLength).toBeGreaterThanOrEqual(102);
  expect(m.hullLength).toBeLessThanOrEqual(116);
  expect(m.beam).toBeGreaterThanOrEqual(12.5);
  expect(m.beam).toBeLessThanOrEqual(16);
  expect(m.deepest).toBeGreaterThanOrEqual(30);
  expect(m.deepest).toBeLessThanOrEqual(33);
  expect(m.shallowest).toBeGreaterThanOrEqual(12);
  expect(m.shallowest).toBeLessThanOrEqual(20);
  expect(m.parts["stern-rudder"]).toBeDefined();
});

test("SS Yongala loads cleanly in WebGPU with disclaimer and no errors", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page, url);
  await expect(page.locator("#title h1")).toHaveText("SS Yongala, Australia");
  await expect(page.locator("#title h1 + p")).toContainText(
    "Reconstruction. Not for navigation.",
  );
  expect(g.problems).toEqual([]);
});
