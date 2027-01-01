import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { placeWreckGrowth } from "../src/growth/wreck";
import { parseSite } from "../src/config/parse";
import { measure } from "../src/terrain/measure";
import { buildTerrain } from "../src/terrain/mesh";
import { boidShader } from "../src/shaders/boids";
import { COMMON } from "../src/shaders/common";
import { siteEdits } from "../src/shaders/water";
import { root } from "./entries";
import { busy, guard, openDive, openFast, target } from "./helpers";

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

test("no sightline passes under the drawn hull of SS Yongala", () => {
  const { V, I, field } = buildTerrain(parseSite(yongala));
  const rad = (347 * Math.PI) / 180;
  const fwd = [Math.sin(rad), -Math.cos(rad)],
    stbd = [-fwd[1], fwd[0]];
  // each corner as metres forward, height and metres to starboard
  const corner = (i: number) => {
    const [x, y, z] = V.subarray(i * 8, i * 8 + 3);
    return [x * fwd[0] + z * fwd[1], y, x * stbd[0] + z * stbd[1]];
  };
  const triangles: number[][][] = [];
  for (let i = 0; i < I.length; i += 3)
    triangles.push([corner(I[i]), corner(I[i + 1]), corner(I[i + 2])]);
  /** Does a level line across the ship, `s` m forward of midships at height y, meet the mesh? */
  const blocked = (s: number, y: number) =>
    triangles.some(([a, b, c]) => {
      const d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(d) < 1e-9) return false;
      const u = ((s - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / d,
        v = ((b[0] - a[0]) * (y - a[1]) - (s - a[0]) * (b[1] - a[1])) / d;
      if (u < 0 || v < 0 || u + v > 1) return false;
      const t = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]);
      return t > -10 && t < 12;
    });
  for (let s = -50; s <= 50; s += 4) {
    // the sand just off the keel side, where one looks under the hull from
    const floor = field.floorHeight(
      fwd[0] * s - stbd[0] * 3,
      fwd[1] * s - stbd[1] * 3,
    );
    for (let above = 0; above < 2.5; above += 0.1)
      expect(
        blocked(s, floor + above),
        `open ${above.toFixed(1)} m over the sand, ${s} m forward`,
      ).toBe(true);
  }
});

test("the rolled bottom of SS Yongala is lit, not left to vanish into the water", () => {
  /** The mean sky light of the plating that faces down and to port, over the middle of the ship. */
  const light = (solidShading: boolean) => {
    const site = structuredClone(yongala);
    site.terrain.pieces[0].solidShading = solidShading;
    const { V, field } = buildTerrain(parseSite(site));
    let sum = 0,
      all = 0;
    for (let i = 0; i < V.length / 8; i++) {
      const [x, y, z, nx, ny, nz, sky] = V.subarray(i * 8, i * 8 + 7);
      const m = Math.hypot(nx, ny, nz);
      // (the inner face of the deck side faces the same way: h picks the outer)
      const h = field.ships[0].coords([x, y, z])[2];
      if (m < 2.5 || Math.abs(z) > 30 || h > 1 || ny / m > -0.3) continue;
      sum += sky;
      all++;
    }
    expect(all).toBeGreaterThan(500);
    return sum / all;
  };
  const solid = light(true),
    plain = light(false);
  console.log(`bottom light: ${solid.toFixed(3)} solid, ${plain.toFixed(3)}`);
  expect(solid).toBeGreaterThan(plain + 0.05);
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
  await openFast(page, url);
  await expect(page.locator("#title h1")).toHaveText("SS Yongala, Australia");
  await expect(page.locator("#title h1 + p")).toContainText(
    "Reconstruction. Not for navigation.",
  );
  expect(g.problems).toEqual([]);
});

test("underGrowth carries the growth down the hull and dresses the ridge", () => {
  const grown = (underGrowth: boolean) => {
    const site = structuredClone(yongala);
    site.terrain.pieces[0].underGrowth = underGrowth;
    const parsed = parseSite(site);
    return placeWreckGrowth(buildTerrain(parsed), parsed, [], []);
  };
  const on = grown(true),
    off = grown(false),
    below = (all: typeof on) => all.filter((o) => o.u[1] < -0.4).length;
  expect(below(on)).toBeGreaterThan(below(off) + 500);
  expect(on.filter((o) => o.tint).length).toBeGreaterThan(on.length / 2);
});

test("closeSchools and the sunlit light edit the shader text they are meant for", () => {
  // A replacement that no longer matches would silently do nothing.
  const [close, sunlit] = siteEdits("green", false, false, true, true);
  expect(boidShader).toContain(close[0]);
  expect(COMMON).toContain(sunlit[0]);
  expect(siteEdits("green", false, false, false, false)).toEqual([]);
});

test("the crimson snapper is shown red, not as the family's pale striped look", async ({
  page,
}) => {
  await openDive(page, `${url}&fish=crimson-snapper&t=-1.7&hud=0`);
  await busy(page, 1500);
  const shot = await page.screenshot();
  // the specimen, seen from the side, fills the middle of the upper picture
  const red = await page.evaluate(
    async (data) => {
      const image = await createImageBitmap(await (await fetch(data)).blob());
      const c = new OffscreenCanvas(image.width, image.height).getContext(
        "2d",
      )!;
      c.drawImage(image, 0, 0);
      const x = image.width * 0.4,
        y = image.height * 0.23;
      const d = c.getImageData(x, y, image.width * 0.2, image.height * 0.12);
      let n = 0;
      for (let i = 0; i < d.data.length; i += 4)
        if (d.data[i] > d.data[i + 1] * 1.15) n++;
      return (n * 4) / d.data.length;
    },
    `data:image/png;base64,${shot.toString("base64")}`,
  );
  expect(red).toBeGreaterThan(0.4);
});
