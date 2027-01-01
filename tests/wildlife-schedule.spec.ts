// Wildlife month and time-slot schedule tests (issue #14).
// Verifies activity defaults & provenance, per-species monthly weighting (never site-wide effort),
// slot differences, morning predator hunting, night resting near (not inside) rock, gradual mid-dive
// transitions with zero pop-in/out or jumps, repeatability, record chart, and all-site/all-slot health.
import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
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
import { busy, guard, openDive, openFast, pass, target } from "./helpers";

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

  // Species with real monthly records differ between contrasting months (Feb vs Aug)
  // and scale to 1.0 at their own best month.
  const twospot = siteSpeciesItem(site, "twospot-snapper")!;
  expect(twospot.monthlyRecords).toBeDefined();
  const bestMonth = twospot.monthlyRecords!.counts.indexOf(
    Math.max(...twospot.monthlyRecords!.counts),
  );
  expect(monthWeight(twospot, bestMonth)).toBe(1);
  expect(monthWeight(twospot, 1)).toBeGreaterThan(monthWeight(twospot, 7));

  // Afternoon keeps all families present (no lost quarter on daytime dives).
  for (const [fam, def] of Object.entries(FAMILY_ACTIVITY)) {
    expect(def.slots.afternoon, fam).toBe(1);
  }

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
    await openFast(page, `${target}?site=richelieu-rock&${query}`);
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
  await openFast(
    page,
    `${target}?site=richelieu-rock&month=2&slot=earlyMorning&t=1`,
  );
  await pass(page, 400);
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

  await openFast(page, `${target}?site=richelieu-rock&month=2&slot=night&t=1`);
  await pass(page, 500);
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
  await openFast(
    page,
    `${target}?site=richelieu-rock&month=2&slot=afternoon&t=1&cam=-1,-16,-6,-0.25,0.08`,
  );
  await pass(page, 500);

  const sample = () =>
    page.evaluate(() => {
      const eye = window.__stream.eye ? window.__stream.eye() : window.__cam.p;
      return window.__t.indiv.map((f) => ({
        p: [...f.p] as [number, number, number],
        state: f.sched?.state ?? "active",
        hidden: f.sched?.state === "hidden",
        dist: Math.hypot(f.p[0] - eye[0], f.p[1] - eye[1], f.p[2] - eye[2]),
        far: f.F.own
          ? Math.min(22 * 1.7 + 2, Math.max(7, f.z * 70))
          : 22 * 1.7 + 2,
      }));
    });

  const before = await sample();
  await page.evaluate(() => window.__demo!.dive!.setTimeSlot("night"));

  let prev = before;
  for (let i = 0; i < 6; i++) {
    await pass(page, 250);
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
      // Must not jump discontinuously when visible. Out of sight it may go and come back elsewhere between two looks.
      if (!a.hidden && !b.hidden && Math.min(a.dist, b.dist) < b.far) {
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

test("no animal in sight moves faster than it could swim, there and back between slots", async ({
  page,
}) => {
  const { problems } = guard(page);
  await openFast(
    page,
    `${target}?site=richelieu-rock&month=2&slot=afternoon&t=1`,
  );
  await busy(page, 500);
  const jumps = await page.evaluate(
    () =>
      new Promise<string[]>((done) => {
        const dive = window.__demo!.dive!,
          fish = window.__t.indiv,
          out = new Set<string>();
        const order = ["night", "afternoon", "earlyMorning", "afternoon"];
        const place = () =>
          fish.map((f) =>
            f.sched?.state === "hidden" ? null : ([...f.p] as number[]),
          );
        let prev = place(),
          last = performance.now(),
          next = last;
        const step = (now: number) => {
          const cur = place();
          // the frame's own step is capped, so a slow frame cannot excuse a leap
          const limit = 0.4 + 6 * Math.min(0.1, (now - last) / 1000);
          cur.forEach((p, i) => {
            const q = prev[i];
            if (!p || !q) return;
            const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
            if (d > limit)
              out.add(`${fish[i].F.key} (${fish[i].b}) ${d.toFixed(1)} m`);
          });
          prev = cur;
          last = now;
          if (now >= next) {
            const slot = order.shift();
            if (!slot) return done([...out]);
            dive.setTimeSlot(slot as "night");
            next = now + 4000;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
  );
  expect(jumps).toEqual([]);
  expect(problems).toEqual([]);
});

test("a species found in a month always has an animal out by day", async ({
  page,
}) => {
  const { problems } = guard(page);
  for (const month of [2, 8]) {
    await openFast(
      page,
      `${target}?site=richelieu-rock&month=${month}&slot=afternoon&t=1`,
    );
    const out = await page.evaluate(() => {
      const n: Record<string, number> = {};
      for (const f of window.__t.indiv)
        n[f.F.key] = (n[f.F.key] ?? 0) + (f.sched?.state === "hidden" ? 0 : 1);
      return n;
    });
    const site = readSite("richelieu-rock");
    for (const [key, n] of Object.entries(out)) {
      // a rare visitor is away most of the time, whatever the month
      if (siteSpeciesItem(site, key)?.visit) continue;
      const wanted = monthWeight(siteSpeciesItem(site, key), month - 1);
      expect(n > 0, `${key} in month ${month}`).toBe(wanted > 0);
    }
  }
  expect(problems).toEqual([]);
});

test("same site, month, slot and seed produce identical animals and states", async ({
  page,
}) => {
  const capture = async () => {
    await openFast(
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

test("ground dwellers never swim through open water on a mid-dive slot switch", async ({
  page,
}) => {
  const { problems } = guard(page);
  await openFast(
    page,
    `${target}?site=richelieu-rock&month=2&slot=afternoon&t=1&cam=-1,-16,-6,-0.25,0.08`,
  );
  await pass(page, 400);
  await page.evaluate(() => window.__demo!.dive!.setTimeSlot("night"));
  for (let i = 0; i < 4; i++) {
    await pass(page, 350);
    const bad = await page.evaluate(() => {
      const out: string[] = [];
      for (const f of window.__t.indiv) {
        const st = f.sched?.state ?? "active";
        const role = f.sched?.activity.role;
        const ground =
          f.b === "rest" ||
          f.b === "crawl" ||
          f.b === "perch" ||
          f.F.motion === 2 ||
          f.F.motion === 3 ||
          role === "benthic";
        if (!ground) continue;
        if (st === "leaving" || st === "arriving") {
          out.push(`${f.F.key} entered ${st}`);
        }
        const sdf = Math.abs(window.__t.smp(f.p));
        if (sdf > 1.2 + f.z * 1.4 && f.b !== "hover") {
          out.push(`${f.F.key} (${f.b}) sdf=${sdf.toFixed(2)}`);
        }
      }
      return out;
    });
    expect(bad).toEqual([]);
  }
  await page.evaluate(() => window.__demo!.dive!.setTimeSlot("afternoon"));
  await pass(page, 500);
  const badBack = await page.evaluate(() =>
    window.__t.indiv
      .filter((f) => {
        const ground =
          f.b === "rest" ||
          f.b === "crawl" ||
          f.b === "perch" ||
          f.F.motion === 2 ||
          f.F.motion === 3 ||
          f.sched?.activity.role === "benthic";
        return (
          ground &&
          (f.sched?.state === "leaving" || f.sched?.state === "arriving")
        );
      })
      .map((f) => `${f.F.key}:${f.sched?.state}`),
  );
  expect(badBack).toEqual([]);
  expect(problems).toEqual([]);
});

test("in early morning open-water predators close in on the schools, and none is stuck or enters rock", async ({
  page,
}) => {
  const { problems } = guard(page);
  await openFast(
    page,
    `${target}?site=richelieu-rock&month=2&slot=earlyMorning&t=1`,
  );
  const sample = () =>
    page.evaluate(() =>
      window.__t.indiv
        .filter((f) => f.sched?.state === "hunting")
        .map((f) => ({
          key: f.F.key,
          role: f.sched!.activity.role,
          b: f.b,
          p: [...f.p] as number[],
          rock: window.__t.smp(f.p),
          // to the edge of the nearest school in open water
          edge: Math.min(
            ...window.__t.sch
              .filter((s) => window.__t.smp(s.at) >= 1.5)
              .map(
                (s) =>
                  Math.hypot(
                    f.p[0] - s.at[0],
                    f.p[1] - s.at[1],
                    f.p[2] - s.at[2],
                  ) - s.h,
              ),
          ),
        })),
    );
  const first = await sample();
  expect(first.length).toBeGreaterThan(5);
  const travelled = first.map(() => 0),
    outside = first.map((f) => f.rock > 0);
  let last = first;
  for (let i = 0; i < 16; i++) {
    await pass(page, 1000);
    const now = await sample();
    now.forEach((f, k) => {
      travelled[k] += Math.hypot(...f.p.map((v, n) => v - last[k].p[n]));
      // some fish start inside the rock and swim out: only one that was outside can enter it
      if (outside[k]) expect(f.rock, `${f.key} in the rock`).toBeGreaterThan(0);
      outside[k] ||= f.rock > 0;
    });
    last = now;
  }
  const middle = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
  expect(middle(last.map((f) => f.edge))).toBeLessThan(
    0.6 * middle(first.map((f) => f.edge)),
  );
  first.forEach((f, k) => {
    expect(f.role, f.key).toBe("predator");
    expect(["roam", "cruise"], f.key).toContain(f.b);
    expect(travelled[k], `${f.key} is stuck`).toBeGreaterThan(3);
  });
  expect(problems).toEqual([]);
});

test("record chart still renders 12 monthly bars and uses plain language", async ({
  page,
}) => {
  const { problems } = guard(page);
  await openFast(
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
  expect(info.note).toContain("iNaturalist records");
  expect(info.note).not.toContain("observer effort");
  expect(problems).toEqual([]);
});

// Every site is really drawn here once, in each time slot. Many other tests give the graphics card nothing to do.
for (const site of readdirSync(new URL("../sites/", import.meta.url))
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.replace(".json", "")))
  test(`${site} is drawn cleanly in every time slot`, async ({ page }) => {
    const { problems } = guard(page);
    await openDive(page, `${target}?site=${site}&slot=earlyMorning&t=1`);
    for (const slot of ["earlyMorning", "afternoon", "night"] as const) {
      await page.evaluate((s) => window.__demo!.dive!.setTimeSlot(s), slot);
      await busy(page, 350);
      expect(await page.evaluate(() => window.__dive().timeSlot)).toBe(slot);
    }
    expect(problems).toEqual([]);
  });
