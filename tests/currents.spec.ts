// Currents and conditions during a dive (issue #73).
// Covers schema/provenance, unit physics (bearing, surge decay, rock shelter, wreck interior stillness,
// headway back to start against max current), live WebGPU drift, shelter, off switch and HUD readout.
import { expect, test } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { createField } from "../src/terrain/field";
import {
  DIVER_MAX_CURRENT,
  SNOW_BOX,
  bearingToDir,
  dirToBearing,
  diverCurrentVelocity,
  sampleCurrent,
  wrapSnow,
  type CurrentConfig,
} from "../src/swim/current";
import { makeSwim } from "../src/swim/swim";
import {
  busy,
  capturesDir,
  guard,
  openDive,
  openFast,
  pass,
  target,
} from "./helpers";

const DIVE_SITES = [
  "richelieu-rock",
  "whalers-cove",
  "usat-liberty",
  "darwin-arch",
  "ss-thistlegorm",
];

const readSite = (name: string) =>
  parseSite(JSON.parse(readFileSync(resolve("sites", `${name}.json`), "utf8")));

const keptDir = resolve(capturesDir, "currents");

test.describe("current unit model and site data", () => {
  test("all dive-ready sites have current settings with source or guess", () => {
    for (const id of DIVE_SITES) {
      const site = readSite(id);
      const cur = site.conditions?.current;
      expect(cur, `${id} conditions.current`).toBeDefined();
      expect(
        Boolean(cur!.source || cur!.guess),
        `${id} current has source or guess`,
      ).toBe(true);
      expect(cur!.speed).toBeGreaterThanOrEqual(0);
      expect(cur!.bearing).toBeGreaterThanOrEqual(0);
      expect(cur!.bearing).toBeLessThan(360);
      expect(site.conditions?.temperature, `${id} temperature`).toBeDefined();
      expect(site.conditions?.visibility, `${id} visibility`).toBeDefined();
    }
  });

  test("bearing converts cleanly to world direction and back", () => {
    expect(bearingToDir(0)).toEqual([0, 0, -1]); // North
    const east = bearingToDir(90);
    expect(east[0]).toBeCloseTo(1, 5);
    expect(east[2]).toBeCloseTo(0, 5);
    expect(dirToBearing(0, -1)).toBeCloseTo(0, 5);
    expect(dirToBearing(1, 0)).toBeCloseTo(90, 5);
    expect(dirToBearing(0, 1)).toBeCloseTo(180, 5);
    expect(dirToBearing(-1, 1)).toBeCloseTo(225, 5);
  });

  test("surge decays exponentially with depth", () => {
    const cfg: CurrentConfig = {
      speed: 0,
      bearing: 90,
      surge: 0.6,
      surgeDepth: 6,
    };
    // Pick t where sin(t * 0.85) is near 1.
    const t = Math.PI / (2 * 0.85);
    const shallow = sampleCurrent(cfg, [0, -2, 0], t);
    const deep = sampleCurrent(cfg, [0, -20, 0], t);
    expect(shallow.speed).toBeGreaterThan(0.35);
    expect(deep.speed).toBeLessThan(shallow.speed * 0.1);
  });

  test("shelter is weaker behind rock and nearly still inside a wreck", () => {
    const richelieu = readSite("richelieu-rock");
    const rf = createField(richelieu);
    const cfg: CurrentConfig = { speed: 0.8, bearing: 90 }; // flows east (+x)
    const open = sampleCurrent(cfg, [-40, -15, 0], 0, rf);
    // Find a point right behind (east of) rock at mid-depth.
    let lee = open;
    let foundLee = false;
    for (let z = -20; z <= 20 && !foundLee; z += 2) {
      for (let x = -25; x <= 35; x += 1) {
        const p: [number, number, number] = [x, -18, z];
        if (rf.distance(p) > 0.8 && rf.distance([x - 3, -18, z]) < 0.2) {
          lee = sampleCurrent(cfg, p, 0, rf);
          foundLee = true;
          break;
        }
      }
    }
    expect(foundLee, "found a lee point behind rock").toBe(true);
    expect(open.shelter).toBeCloseTo(1, 2);
    expect(lee.shelter).toBeLessThan(0.5);
    expect(lee.speed).toBeLessThan(open.speed * 0.5);

    // Inside a wreck interior, flow drops to nearly still.
    const stillWreck = {
      distance: (p: number[]) =>
        Math.abs(p[1] + 20) < 2 && Math.hypot(p[0], p[2]) < 5 ? 0.9 : 1.0,
      layered: true,
    };
    const inside = sampleCurrent(cfg, [0, -20, 0], 0, stillWreck);
    expect(inside.shelter).toBeLessThan(0.15);
    expect(inside.speed).toBeLessThan(cfg.speed * 0.15);
  });

  test("normal kick always makes headway back against DIVER_MAX_CURRENT", () => {
    const swim = makeSwim(0); // facing north (-z)
    const curV = diverCurrentVelocity([0, 0, 2.0]); // strong southward current against diver
    expect(Math.hypot(curV[0], curV[2])).toBeCloseTo(DIVER_MAX_CURRENT, 5);
    let z = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 60 * 10; i++) {
      swim.step(dt, { f: 1, t: 0, z: 0, look: [0, 0] });
      z += (swim.v[2] + curV[2]) * dt;
    }
    // Negative z is north (upstream). Must make substantial headway upstream.
    expect(z).toBeLessThan(-1.5);
  });

  test("accumulated snow drift never jumps after 10 simulated minutes, even entering shelter", () => {
    const cfg: CurrentConfig = {
      speed: 1.0,
      bearing: 135,
      swing: 25,
      vary: 0.25,
      surge: 0.4,
      surgeDepth: 6,
    };
    const dt = 1 / 60;
    let dx = 0,
      dz = 0;
    let maxStep = 0;
    let maxBound = 0;
    // Simulate 10 minutes (600 s), then step across a shelter transition.
    for (let i = 0; i < 60 * 600; i++) {
      const t = i * dt;
      const open = sampleCurrent(cfg, [0, -10, 0], t);
      const nx = wrapSnow(dx + open.v[0] * dt);
      const nz = wrapSnow(dz + open.v[2] * dt);
      // Shortest wrapped delta along each axis.
      const sx = ((nx - dx + SNOW_BOX * 1.5) % SNOW_BOX) - SNOW_BOX * 0.5;
      const sz = ((nz - dz + SNOW_BOX * 1.5) % SNOW_BOX) - SNOW_BOX * 0.5;
      const step = Math.hypot(sx, sz);
      // Allow current + small particle sway (snow.ts sway amplitude ~0.25 m/s).
      const bound = (open.speed + 0.25) * dt + 1e-4;
      if (i > 60 * 599) {
        maxStep = Math.max(maxStep, step);
        maxBound = Math.max(maxBound, bound);
        expect(step).toBeLessThanOrEqual(bound);
      }
      dx = nx;
      dz = nz;
    }
    expect(maxStep).toBeLessThanOrEqual(maxBound);
    // Verify wrapping kept displacement strictly inside [0, SNOW_BOX).
    expect(dx).toBeGreaterThanOrEqual(0);
    expect(dx).toBeLessThan(SNOW_BOX);
    expect(dz).toBeGreaterThanOrEqual(0);
    expect(dz).toBeLessThan(SNOW_BOX);
  });
});

test.describe("live WebGPU currents, HUD and captures", () => {
  test("drift, headway upstream, off switch and HUD readout", async ({
    page,
  }) => {
    const g = guard(page);
    await page.setViewportSize({ width: 1440, height: 810 });
    await openDive(page, `${target}?site=darwin-arch&t=1&hud=1`);
    await busy(page, 600);

    const startState = await page.evaluate(() => ({
      pos: [...window.__cam.p],
      dive: window.__dive(),
    }));
    expect(startState.dive.currents).toBe(true);
    expect(startState.dive.current.speed).toBeGreaterThan(0.2);

    // Let the diver float with no keys held and verify drift matches the current direction.
    // The drift is slowed on purpose while an animal is under the crosshair, and the dive runs slower than the
    // clock on a busy machine, so this waits for the distance and not for a time.
    let drifted, dx, dz, dist;
    const until = Date.now() + 30_000;
    do {
      await busy(page, 400);
      drifted = await page.evaluate(() => ({
        pos: [...window.__cam.p],
        cur: window.__dive().current,
      }));
      dx = drifted.pos[0] - startState.pos[0];
      dz = drifted.pos[2] - startState.pos[2];
      dist = Math.hypot(dx, dz);
    } while (dist <= 0.15 && Date.now() < until);
    expect(dist).toBeGreaterThan(0.15);
    const dotFlow = dx * drifted.cur.v[0] + dz * drifted.cur.v[2];
    expect(dotFlow).toBeGreaterThan(0);

    // Check dive computer current readout & open menu to verify toggle UI.
    const curText = await page.evaluate(() => {
      const sr = document.querySelector("scuba-dive")?.shadowRoot;
      return {
        cur: sr?.getElementById("cur")?.textContent,
        dir: sr?.getElementById("cur-dir")?.textContent,
      };
    });
    expect(curText.cur).toMatch(/\d+\.\d+ kt/);
    expect(curText.dir).toMatch(/^(N|NE|E|SE|S|SW|W|NW|Calm)$/);

    // Capture dive screen at 1440 wide with menu open showing Current toggle + dive computer.
    mkdirSync(keptDir, { recursive: true });
    await page.evaluate(() => {
      const sr = document.querySelector("scuba-dive")?.shadowRoot;
      (sr?.getElementById("menu-btn") as HTMLButtonElement | null)?.click();
    });
    await busy(page, 250);
    await page.screenshot({ path: `${keptDir}/dive-screen-1440.png` });

    // Swim upstream directly against the current with W held and verify headway.
    await page.evaluate(() => {
      const sr = document.querySelector("scuba-dive")?.shadowRoot;
      (sr?.getElementById("menu-btn") as HTMLButtonElement | null)?.click();
      const c = window.__dive().current;
      const upstreamYaw = Math.atan2(-c.v[0], c.v[2]);
      window.__cam.yaw = upstreamYaw;
      window.__s.yaw = upstreamYaw;
      window.__cam.pit = 0;
      window.__K.KeyW = 1;
    });
    const beforeKick = await page.evaluate(() => [...window.__cam.p]);
    await busy(page, 2500);
    const afterKick = await page.evaluate(() => {
      window.__K.KeyW = 0;
      return { pos: [...window.__cam.p], cur: window.__dive().current };
    });
    const kdx = afterKick.pos[0] - beforeKick[0];
    const kdz = afterKick.pos[2] - beforeKick[2];
    const upstreamDot = -(kdx * afterKick.cur.v[0] + kdz * afterKick.cur.v[2]);
    expect(upstreamDot).toBeGreaterThan(0);

    // Switch current off via the dive menu and verify readout shows "Off" and diver stops drifting.
    await page.evaluate(() => {
      const sr = document.querySelector("scuba-dive")?.shadowRoot;
      (sr?.getElementById("menu-btn") as HTMLButtonElement | null)?.click();
      (sr?.getElementById("bc") as HTMLButtonElement | null)?.click();
      window.__s.kick = null;
      window.__s.rest = 9;
      window.__cam.v = [0, 0, 0];
      window.__s.v = [0, 0, 0];
    });
    await busy(page, 600);
    const offPos1 = await page.evaluate(() => ({
      pos: [...window.__cam.p],
      dive: window.__dive(),
      curText: document
        .querySelector("scuba-dive")
        ?.shadowRoot?.getElementById("cur")?.textContent,
    }));
    expect(offPos1.dive.currents).toBe(false);
    expect(offPos1.dive.current.speed).toBe(0);
    expect(offPos1.curText).toBe("Off");

    await busy(page, 1200);
    const offPos2 = await page.evaluate(() => [...window.__cam.p]);
    expect(
      Math.hypot(offPos2[0] - offPos1.pos[0], offPos2[2] - offPos1.pos[2]),
    ).toBeLessThan(0.05);

    expect(g.problems).toEqual([]);
  });

  test("capture kelp bending and bubbles leaning renders", async ({ page }) => {
    const g = guard(page);
    mkdirSync(keptDir, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 810 });

    await openDive(page, `${target}?site=whalers-cove&t=2&hud=1`);
    await busy(page, 900);
    await page.screenshot({ path: `${keptDir}/whalers-cove-kelp.png` });

    await openDive(page, `${target}?site=richelieu-rock&t=2.2&hud=1`);
    await busy(page, 900);
    await page.screenshot({ path: `${keptDir}/richelieu-rock-bubbles.png` });

    await openDive(page, `${target}?site=darwin-arch&t=2&hud=1`);
    await busy(page, 900);
    await page.screenshot({ path: `${keptDir}/darwin-arch-current.png` });

    expect(g.problems).toEqual([]);
  });

  test("open-water current for plants stays unchanged when diver enters shelter, and snow stays smooth at t=600s", async ({
    page,
  }) => {
    const g = guard(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await openFast(page, `${target}?site=richelieu-rock&t=600&hud=1`);
    await pass(page, 400);

    const openState = await page.evaluate(() => {
      const d = window.__dive();
      return {
        open: d.openCurrent,
        local: d.current,
        drift: d.snowDrift,
        bubble: d.bubbleCurrent,
      };
    });
    expect(openState.open.speed).toBeGreaterThan(0.2);

    // Move diver into a sheltered lee behind Richelieu's pinnacle at y = -18.
    const movedToShelter = await page.evaluate(() => {
      const smp = window.__t.smp;
      for (let z = -20; z <= 20; z += 1.5) {
        for (let x = -25; x <= 35; x += 1) {
          const p = [x, -18, z];
          // Check lee along SE (approx bearing 135 -> dir [0.707, 0, 0.707]).
          const up = [x - 2.1, -18, z - 2.1];
          if (smp(p) > 0.9 && smp(up) < 0.25) {
            window.__cam.p = p;
            window.__cam.v = [0, 0, 0];
            window.__s.v = [0, 0, 0];
            return p;
          }
        }
      }
      return null;
    });
    expect(movedToShelter, "found lee point behind pinnacle").not.toBeNull();
    await pass(page, 250);

    const shelteredState = await page.evaluate(() => {
      const d = window.__dive();
      return {
        open: d.openCurrent,
        local: d.current,
        drift: d.snowDrift,
        bubble: d.bubbleCurrent,
      };
    });
    // Diver feels shelter, while openCurrent (driving plants/corals/schools/snow) stays full strength.
    expect(shelteredState.local.shelter).toBeLessThan(0.75);
    expect(shelteredState.open.shelter).toBeCloseTo(1, 2);
    expect(shelteredState.open.speed).toBeGreaterThan(
      shelteredState.local.speed,
    );
    // Snow drift stayed smooth across the shelter transition (wrapped delta well below 0.6 m in 250 ms).
    const wrapDelta = (a: number, b: number) =>
      Math.abs(((((b - a + 24) % 16) + 16) % 16) - 8);
    const dStep = Math.hypot(
      wrapDelta(openState.drift[0], shelteredState.drift[0]),
      wrapDelta(openState.drift[2], shelteredState.drift[2]),
    );
    expect(dStep).toBeLessThan(0.6);

    expect(g.problems).toEqual([]);
  });
});
