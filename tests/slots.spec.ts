// Time-of-day slots: early morning, afternoon and night.
// Checks configuration, clarity resolution, host API, HUD switching, brightness ordering,
// torch lighting at night, and sun-direction shadows on terrain.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { createField, SUN } from "../src/terrain/field";
import {
  clearestMonth,
  resolveVisibility,
  SLOT_LIGHTING,
  underwaterLightDir,
} from "../src/lighting/slots";
import { busy, guard, openDive, openFast, target } from "./helpers";

const readSite = (name: string) =>
  parseSite(JSON.parse(readFileSync(resolve("sites", `${name}.json`), "utf8")));

/** Mean luminance of the whole screenshot and a central rectangle (0..255). */
async function measureBrightness(
  page: Page,
): Promise<{ mean: number; center: number }> {
  const buf = await page.screenshot();
  const uri = "data:image/png;base64," + buf.toString("base64");
  return page.evaluate(async (src) => {
    const im = new Image();
    await new Promise((res, rej) => {
      im.onload = res;
      im.onerror = rej;
      im.src = src;
    });
    const c = document.createElement("canvas");
    c.width = im.width;
    c.height = im.height;
    const x = c.getContext("2d")!;
    x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, im.width, im.height).data;
    let sum = 0,
      center = 0,
      cn = 0;
    for (let y = 0; y < im.height; y++) {
      for (let px = 0; px < im.width; px++) {
        const i = (y * im.width + px) * 4;
        const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        sum += l;
        if (
          Math.abs(px - im.width / 2) < 180 &&
          Math.abs(y - im.height / 2) < 140
        ) {
          center += l;
          cn++;
        }
      }
    }
    return {
      mean: sum / (im.width * im.height),
      center: center / cn,
    };
  }, uri);
}

/** Wait a few animation frames so uniforms and pixels settle. */
const settleFrames = (page: Page, n = 4) =>
  page.evaluate(
    (count) =>
      new Promise<void>((done) => {
        let left = count;
        const step = () => {
          if (--left <= 0) done();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    n,
  );

test("slot presets mark unsourced values as guesses, obey Snell's law, and afternoon matches baseline sun", () => {
  expect(SLOT_LIGHTING.afternoon.sunDir).toEqual(SUN);
  expect(SLOT_LIGHTING.afternoon.sunCol).toEqual([1, 1, 1]);
  expect(SLOT_LIGHTING.afternoon.torchPower).toBe(1);
  expect(SLOT_LIGHTING.earlyMorning.guess).toBe(true);
  expect(SLOT_LIGHTING.night.guess).toBe(true);
  expect(SLOT_LIGHTING.night.torchPower).toBeGreaterThan(2);
  // Underwater elevation must obey Snell's law (never below ~41.7 deg above horizontal).
  const elev = (d: number[]) => (Math.asin(d[1]) * 180) / Math.PI;
  expect(elev(SLOT_LIGHTING.earlyMorning.sunDir)).toBeGreaterThan(42);
  expect(elev(SLOT_LIGHTING.earlyMorning.sunDir)).toBeLessThan(48);
  expect(elev(SLOT_LIGHTING.earlyMorning.sunDir)).toBeLessThan(
    elev(SLOT_LIGHTING.afternoon.sunDir),
  );
  expect(elev(underwaterLightDir(0, 0))).toBeGreaterThan(41.5);
  expect(elev(SLOT_LIGHTING.night.sunDir)).toBeGreaterThan(45);
});

test("water clarity follows month, slot multiplier, and site overrides", () => {
  const liberty = readSite("usat-liberty");
  // February (index 1) has 10 m monthly visibility; September (index 8) has 20 m.
  expect(resolveVisibility(liberty, 1, "afternoon")).toBe(10);
  expect(resolveVisibility(liberty, 8, "afternoon")).toBe(20);
  expect(resolveVisibility(liberty, 8, "earlyMorning")).toBe(22);
  expect(resolveVisibility(liberty, 8, "night")).toBe(16);

  // Absolute slot override wins over month and factor.
  const withAbs = {
    ...liberty,
    timeSlots: { night: { visibilityM: 9, guess: true as const } },
  };
  expect(resolveVisibility(withAbs, 8, "night")).toBe(9);

  // Factor override replaces the default slot multiplier.
  const withFactor = {
    ...liberty,
    timeSlots: {
      earlyMorning: { visibilityFactor: 0.5, guess: true as const },
    },
  };
  expect(resolveVisibility(withFactor, 8, "earlyMorning")).toBe(10);
});

test("a dive opens in the month with the clearest water, or February if that is not known", () => {
  expect(clearestMonth(readSite("usat-liberty"))).toBe(8);
  expect(clearestMonth(readSite("richelieu-rock"))).toBe(1);
});

test("terrain shadows depend on sun direction rather than staying fixed", () => {
  const site = readSite("richelieu-rock");
  const field = createField(site);
  const samplePoints = [
    [-8, -14, -18],
    [8, -14, -18],
    [-4, -16, -24],
    [4, -16, -24],
    [12, -16, -17],
    [-12, -16, -17],
  ];
  let differences = 0;
  for (const p of samplePoints) {
    const shMorning = field.shadowAt(p, SLOT_LIGHTING.earlyMorning.sunDir);
    const shAfternoon = field.shadowAt(p, SLOT_LIGHTING.afternoon.sunDir);
    if (Math.abs(shMorning - shAfternoon) > 0.05) differences++;
  }
  expect(differences).toBeGreaterThan(0);
});

test("measured brightness differs between slots and torch lights the reef at Richelieu Rock", async ({
  page,
}) => {
  const cam = "cam=-1,-16,-6,-0.25,0.08&t=1";
  const capture = async (slot: string, torch: 0 | 1) => {
    const { problems } = guard(page);
    await openDive(
      page,
      `${target}?site=richelieu-rock&slot=${slot}&torch=${torch}&${cam}`,
    );
    await busy(page, 850);
    await settleFrames(page, 4);
    const b = await measureBrightness(page);
    const active = await page.evaluate(() => window.__dive().timeSlot);
    expect(active).toBe(slot);
    expect(problems).toEqual([]);
    return b;
  };

  const morning = await capture("earlyMorning", 0);
  const afternoon = await capture("afternoon", 0);
  const nightOff = await capture("night", 0);
  const nightOn = await capture("night", 1);

  expect(afternoon.mean).toBeGreaterThan(morning.mean * 1.15);
  expect(morning.mean).toBeGreaterThan(nightOff.mean * 2.0);
  expect(nightOn.center).toBeGreaterThan(nightOff.center * 1.8);
});

test("measured brightness differs between slots and torch lights the wreck at USAT Liberty", async ({
  page,
}) => {
  const cam = "month=9&cam=14,-11,-8,-2.0,-0.08&t=1";
  const capture = async (slot: string, torch: 0 | 1) => {
    const { problems } = guard(page);
    await openDive(
      page,
      `${target}?site=usat-liberty&slot=${slot}&torch=${torch}&${cam}`,
    );
    await busy(page, 850);
    await settleFrames(page, 4);
    const b = await measureBrightness(page);
    const active = await page.evaluate(() => window.__dive().timeSlot);
    expect(active).toBe(slot);
    expect(problems).toEqual([]);
    return b;
  };

  const morning = await capture("earlyMorning", 0);
  const afternoon = await capture("afternoon", 0);
  const nightOff = await capture("night", 0);
  const nightOn = await capture("night", 1);

  expect(afternoon.mean).toBeGreaterThan(morning.mean * 1.08);
  expect(morning.mean).toBeGreaterThan(nightOff.mean * 2.0);
  expect(nightOn.center).toBeGreaterThan(nightOff.center * 1.8);
});

test("host API and HUD buttons switch slot mid-dive with smooth fade and no errors", async ({
  page,
}) => {
  const { problems } = guard(page);
  await openDive(
    page,
    `${target}?site=richelieu-rock&torch=0&t=1&cam=-1,-16,-6,-0.25,0.08`,
  );
  await busy(page, 850);
  await settleFrames(page, 4);
  const before = await measureBrightness(page);

  // Switch via host API and confirm event + state + monotonic smooth fade.
  const emitted = await page.evaluate(() => {
    const seen: string[] = [];
    const dive = window.__demo!.dive!;
    const off = dive.on("timeSlot", (e) => seen.push(e.timeSlot));
    dive.setTimeSlot("night");
    off();
    return { seen, current: dive.timeSlot, hook: window.__dive().timeSlot };
  });
  expect(emitted.seen).toEqual(["night"]);
  expect(emitted.current).toBe("night");
  expect(emitted.hook).toBe("night");

  // Sample brightness during the 0.6 s fade and check monotonic decrease without stalls.
  const samples: number[] = [before.mean];
  const starts = Date.now();
  for (let i = 0; i < 4; i++) {
    await busy(page, 180);
    samples.push((await measureBrightness(page)).mean);
  }
  await busy(page, 300);
  await settleFrames(page, 4);
  const afterNight = await measureBrightness(page);
  samples.push(afterNight.mean);
  for (let i = 1; i < samples.length; i++) {
    expect(
      samples[i],
      `fade step ${i}: ${samples.map((x) => x.toFixed(1)).join(" -> ")}`,
    ).toBeLessThanOrEqual(samples[i - 1] + 2.0);
  }
  expect(afterNight.mean).toBeLessThan(before.mean * 0.4);
  expect(Date.now() - starts).toBeLessThan(15_000);

  // Switch via built-in HUD button back to early morning.
  await page.evaluate(() => {
    const root = document.querySelector("scuba-dive")!.shadowRoot!;
    (
      root.querySelector(
        '#slots button[data-slot="earlyMorning"]',
      ) as HTMLElement
    ).click();
  });
  const afterClick = await page.evaluate(() => ({
    api: window.__demo!.dive!.timeSlot,
    hook: window.__dive().timeSlot,
    vis: document
      .querySelector("scuba-dive")!
      .shadowRoot!.getElementById("viso")!.textContent,
  }));
  expect(afterClick.api).toBe("earlyMorning");
  expect(afterClick.hook).toBe("earlyMorning");
  // February's 28 m at Richelieu Rock, times the early morning's 1.08
  expect(afterClick.vis).toBe("30 m");
  expect(problems).toEqual([]);
});

test("starting in earlyMorning computes visible coral shadows before the first frame is shown", async ({
  page,
}) => {
  const { problems } = guard(page);
  await openFast(
    page,
    `${target}?site=richelieu-rock&slot=earlyMorning&torch=0&t=1&cam=-1,-16,-6,-0.25,0.08`,
  );
  const stats = await page.evaluate(() => window.__reef.shadowStats());
  expect(stats.total).toBeGreaterThan(0);
  expect(stats.pending).toBe(0);
  expect(problems).toEqual([]);
});
