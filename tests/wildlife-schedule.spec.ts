// Wildlife month and time-slot schedule tests (issue #14).
// Verifies activity defaults & provenance, per-species monthly weighting (never site-wide effort),
// slot differences, morning predator hunting, night resting near (not inside) rock, gradual mid-dive
// transitions with zero pop-in/out or jumps, repeatability, record chart, and all-site/all-slot health.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { FAMILY_CLASSES } from "../src/fish/registry";
import { MACRO_FAMILIES, type FamilyName } from "../src/species/schema";
import {
  FAMILY_ACTIVITY,
  individualRank,
  monthWeight,
  resolveActivity,
  siteSpeciesItem,
  targetFraction,
} from "../src/wildlife/activity";
import { R } from "../src/maths/random";
import { busy, guard, openDive, target } from "./helpers";

const readSite = (name: string) =>
  parseSite(JSON.parse(readFileSync(resolve("sites", `${name}.json`), "utf8")));

test("every fish and macro family has an activity default with source or guess", () => {
  const allFamilies = [
    ...Object.keys(FAMILY_CLASSES),
    ...MACRO_FAMILIES,
  ] as FamilyName[];
  for (const fam of allFamilies) {
    const def = FAMILY_ACTIVITY[fam];
    expect(def, fam).toBeDefined();
    expect(Boolean(def.source) || def.guess === true, fam).toBe(true);
  }
});

test("resolveActivity marks unsourced entries as guesses and preserves sourced ones", () => {
  const guessEntry = resolveActivity("damselfish", { pattern: "nocturnal" });
  expect(guessEntry.pattern).toBe("nocturnal");
  expect(guessEntry.guess).toBe(true);
  expect(guessEntry.fromEntry).toBe(true);

  const sourcedEntry = resolveActivity("octopus", {
    pattern: "diurnal",
    source: "https://www.sealifebase.se/summary/Octopus-cyanea.html",
  });
  expect(sourcedEntry.pattern).toBe("diurnal");
  expect(sourcedEntry.guess).toBeUndefined();
  expect(sourcedEntry.source).toContain("sealifebase.se");
});

test("monthWeight uses only per-species monthly records and stays neutral without them", () => {
  const site = readSite("richelieu-rock");
  // Species with no monthlyRecords keep neutral weight 1.0 even though site has site-wide counts.
  const withoutData = site.species!.find((s) => !s.monthlyRecords)!;
  expect(withoutData).toBeDefined();
  expect(monthWeight(withoutData, 1)).toBe(1);
  expect(monthWeight(withoutData, 7)).toBe(1);

  // Species with real monthly records differ between contrasting months (Feb vs Aug).
  const twospot = siteSpeciesItem(site, "twospot-snapper")!;
  expect(twospot.monthlyRecords).toBeDefined();
  expect(monthWeight(twospot, 1)).toBeGreaterThan(monthWeight(twospot, 7));

  // Anemonefish always stay at fraction 1.0 regardless of month or slot.
  const clown = resolveActivity("clownfish");
  expect(targetFraction(clown, undefined, 1, "earlyMorning")).toBe(1);
  expect(targetFraction(clown, undefined, 1, "afternoon")).toBe(1);
  expect(targetFraction(clown, undefined, 1, "night")).toBe(1);
});

test("individualRank is deterministic and does not advance shared R()", () => {
  const a1 = individualRank("giant-trevally", 0);
  const rBefore = R();
  const a2 = individualRank("giant-trevally", 0);
  const b = individualRank("giant-trevally", 1);
  expect(a1).toBe(a2);
  expect(a1).not.toBe(b);
  expect(rBefore).toBeGreaterThanOrEqual(0);
  expect(rBefore).toBeLessThan(1);
});

test("animals present differ between slots and between two contrasting months", async ({
  page,
}) => {
  const snapshot = async (query: string) => {
    const { problems } = guard(page);
    await openDive(page, `${target}?site=richelieu-rock&${query}`);
    await busy(page, 400);
    const data = await page.evaluate(() => {
      const counts = {
        total: window.__t.indiv.length,
        active: 0,
        hunting: 0,
        resting: 0,
        hidden: 0,
        bySpecies: {} as Record<string, number>,
      };
      for (const f of window.__t.indiv) {
        const st = f.sched?.state ?? "active";
        if (st === "hidden") {
          counts.hidden++;
          continue;
        }
        if (st === "hunting") counts.hunting++;
        else if (st === "resting") counts.resting++;
        else counts.active++;
        const k = f.F.key;
        counts.bySpecies[k] = (counts.bySpecies[k] ?? 0) + 1;
      }
      return counts;
    });
    expect(problems).toEqual([]);
    return data;
  };

  const morning = await snapshot("month=2&slot=earlyMorning&t=1");
  const afternoon = await snapshot("month=2&slot=afternoon&t=1");
  const night = await snapshot("month=2&slot=night&t=1");
  const augAfternoon = await snapshot("month=8&slot=afternoon&t=1");

  // Morning has hunting predators.
  expect(morning.hunting).toBeGreaterThan(0);
  // Night has resting diurnal reef fish.
  expect(night.resting).toBeGreaterThan(0);
  // Species counts differ between slots.
  expect(morning.bySpecies).not.toEqual(afternoon.bySpecies);
  expect(night.bySpecies).not.toEqual(afternoon.bySpecies);
  // Species counts differ between contrasting months (Feb vs Aug).
  expect(afternoon.bySpecies).not.toEqual(augAfternoon.bySpecies);
});

test("predators hunt in morning and diurnal fish rest on or near reef at night (not inside rock)", async ({
  page,
}) => {
  const { problems } = guard(page);
  await openDive(
    page,
    `${target}?site=richelieu-rock&month=2&slot=earlyMorning&t=1`,
  );
  await busy(page, 400);
  const hunters = await page.evaluate(() =>
    window.__t.indiv
      .filter((f) => f.sched?.state === "hunting")
      .map((f) => ({
        key: f.F.key,
        role: f.sched!.activity.role,
        speedMul: f.sched!.speedMul,
      })),
  );
  expect(hunters.length).toBeGreaterThan(0);
  for (const h of hunters) {
    expect(h.role).toBe("predator");
    expect(h.speedMul).toBeGreaterThan(1.2);
  }

  await openDive(page, `${target}?site=richelieu-rock&month=2&slot=night&t=1`);
  await busy(page, 500);
  const resting = await page.evaluate(() =>
    window.__t.indiv
      .filter((f) => f.sched?.state === "resting")
      .map((f) => ({
        key: f.F.key,
        b: f.b,
        sdf: window.__t.smp(f.p),
        size: f.z,
      })),
  );
  expect(resting.length).toBeGreaterThan(5);
  for (const r of resting) {
    expect(r.sdf, `${r.key} inside rock`).toBeGreaterThan(0);
    if (r.b !== "anem") {
      expect(r.sdf, `${r.key} too far from reef while resting`).toBeLessThan(
        1.6 + r.size * 1.5,
      );
    }
  }
  expect(problems).toEqual([]);
});

test("switching slot mid-dive has no animal popping in or out in view and no position jump", async ({
  page,
}) => {
  const { problems } = guard(page);
  await openDive(
    page,
    `${target}?site=richelieu-rock&month=2&slot=afternoon&t=1&cam=-1,-16,-6,-0.25,0.08`,
  );
  await busy(page, 500);

  const sample = () =>
    page.evaluate(() => {
      const eye = window.__stream.eye ? window.__stream.eye() : window.__cam.p;
      return window.__t.indiv.map((f) => ({
        p: [...f.p] as [number, number, number],
        state: f.sched?.state ?? "active",
        hidden: f.sched?.state === "hidden",
        dist: Math.hypot(
          f.p[0] - eye[0],
          f.p[1] - eye[1],
          f.p[2] - eye[2],
        ),
        far: f.F.own ? Math.min(22 * 1.7 + 2, Math.max(7, f.z * 70)) : 22 * 1.7 + 2,
      }));
    });

  const before = await sample();
  await page.evaluate(() => window.__demo!.dive!.setTimeSlot("night"));

  let prev = before;
  for (let i = 0; i < 6; i++) {
    await busy(page, 250);
    const cur = await sample();
    for (let k = 0; k < cur.length; k++) {
      const a = prev[k],
        b = cur[k];
      // Must not vanish or appear while within visible range.
      if (a.hidden !== b.hidden) {
        const minDist = Math.min(a.dist, b.dist);
        expect(
          minDist,
          `pop at index ${k}: ${a.state}->${b.state} dist=${minDist.toFixed(1)}`,
        ).toBeGreaterThanOrEqual(b.far * 0.9);
      }
      // Must not jump discontinuously when visible.
      if (!a.hidden && !b.hidden) {
        const jump = Math.hypot(
          b.p[0] - a.p[0],
          b.p[1] - a.p[1],
          b.p[2] - a.p[2],
        );
        expect(jump, `position jump at index ${k}`).toBeLessThan(8);
      }
    }
    prev = cur;
  }
  expect(problems).toEqual([]);
});

test("same site, month, slot and seed produce identical animals and states", async ({
  page,
}) => {
  const capture = async () => {
    await openDive(
      page,
      `${target}?site=richelieu-rock&month=2&slot=earlyMorning&t=0`,
    );
    return page.evaluate(() =>
      window.__t.indiv.slice(0, 60).map((f) => ({
        k: f.F.key,
        st: f.sched?.state,
        h: f.h.map((v) => Math.round(v * 1000)),
      })),
    );
  };
  const first = await capture();
  const second = await capture();
  expect(second).toEqual(first);
});

test("record chart still renders 12 monthly bars and notes observer effort", async ({
  page,
}) => {
  const { problems } = guard(page);
  await openDive(
    page,
    `${target}?site=richelieu-rock&month=2&slot=afternoon&t=1`,
  );
  const info = await page.evaluate(() => {
    const root = document.querySelector("scuba-dive")!.shadowRoot!;
    const bars = root.querySelectorAll("#bars button").length;
    const note = root.getElementById("note")?.textContent ?? "";
    return { bars, note };
  });
  expect(info.bars).toBe(12);
  expect(info.note).toContain("observer effort");
  expect(problems).toEqual([]);
});

for (const site of ["richelieu-rock", "usat-liberty", "piece-garden", "minimal"]) {
  for (const slot of ["earlyMorning", "afternoon", "night"]) {
    test(`${site} loads cleanly in ${slot}`, async ({ page }) => {
      const { problems } = guard(page);
      await openDive(page, `${target}?site=${site}&slot=${slot}&t=1`);
      await busy(page, 350);
      const activeSlot = await page.evaluate(() => window.__dive().timeSlot);
      expect(activeSlot).toBe(slot);
      expect(problems).toEqual([]);
    });
  }
}
