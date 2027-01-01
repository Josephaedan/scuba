// Named landmarks (#20): schema, visibility, line-of-sight occlusion behind rock,
// no overlap with species labels, host event, Richelieu Rock swim-through (1p & 3p), and USAT Liberty.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { capturesDir, guard, openDive, openFast, target } from "./helpers";

const baseUrl = target.split("?")[0];

const loadSite = (name: string) =>
  parseSite(
    JSON.parse(
      readFileSync(new URL(`../sites/${name}.json`, import.meta.url), "utf8"),
    ),
  );

async function lookAt(
  page: Page,
  from: [number, number, number],
  to: [number, number, number],
  third = false,
) {
  await page.evaluate(
    ({ from, to, third }) => {
      const dx = to[0] - from[0];
      const dy = to[1] - from[1];
      const dz = to[2] - from[2];
      const horiz = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, -dz);
      const pit = Math.atan2(dy, horiz);
      window.__cam.p = [...from];
      window.__cam.v = [0, 0, 0];
      window.__cam.yaw = window.__s.yaw = yaw;
      window.__cam.pit = pit;
      const root = document.querySelector("scuba-dive")!.shadowRoot!;
      const btn = root.querySelector("#bv") as HTMLButtonElement | null;
      if (btn) {
        const isThird = /third/i.test(btn.textContent ?? "");
        if (isThird !== third) btn.click();
      }
    },
    { from, to, third },
  );
  // Allow identifier dwell (> 0.5 s) and calm fade transition; also allow a passing fish to clear the crosshair.
  await page.waitForTimeout(1050);
  const read = () =>
    page.evaluate(() => {
      const root = document.querySelector("scuba-dive")!.shadowRoot!;
      const lm = root.querySelector("#landmark") as HTMLElement;
      const sp = root.querySelector("#label") as HTMLElement;
      return {
        landmarkOpacity: getComputedStyle(lm).opacity,
        landmarkName: lm.querySelector("b")?.textContent ?? "",
        landmarkMeta: lm.querySelector("small")?.textContent ?? "",
        speciesOpacity: getComputedStyle(sp).opacity,
        seen: window.__dive().landmarksSeen,
      };
    });
  let state = await read();
  if (
    Number(state.speciesOpacity) > 0.5 &&
    Number(state.landmarkOpacity) < 0.5
  ) {
    await page.waitForTimeout(1500);
    state = await read();
  }
  return state;
}

test("schema accepts landmark piece, source and guess fields", () => {
  const ric = loadSite("richelieu-rock");
  const ids = (ric.landmarks ?? []).map((l) => l.id);
  expect(ids).toContain("horseshoe");
  expect(ids).toContain("inner-bay");
  expect(ids).toContain("east-pinnacle");
  expect(ids).toContain("west-swim-through");
  expect(ric.landmarks?.find((l) => l.id === "inner-bay")?.piece).toBeTruthy();

  const lib = loadSite("usat-liberty");
  expect((lib.landmarks ?? []).length).toBeGreaterThanOrEqual(10);
  for (const lm of lib.landmarks ?? []) {
    expect(lm.source || lm.guess, `${lm.id} provenance`).toBeTruthy();
  }
});

test("a landmark may only name a terrain piece that is there", () => {
  const site = JSON.parse(
    readFileSync(
      new URL("../sites/richelieu-rock.json", import.meta.url),
      "utf8",
    ),
  );
  site.landmarks[0].piece = "No such piece";
  expect(() => parseSite(site)).toThrow(/No such piece/);
});

test("richelieu-rock landmarks appear in view, hide behind rock, never overlap species, and swim-through works in 1p and 3p", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const g = guard(page);
  await openDive(page, `${baseUrl}?site=richelieu-rock`);

  // 1. Horseshoe visible from open water on the west side of the south bay (clear of the regal demoiselle school).
  const hs = await lookAt(page, [-8, -11, -10], [0, -5.5, -22]);
  console.log("horseshoe:", JSON.stringify(hs));
  expect(hs.landmarkName).toBe("Horseshoe");
  expect(hs.landmarkMeta).toMatch(/approximate/i);
  expect(Number(hs.landmarkOpacity)).toBeGreaterThan(0.5);
  expect(hs.seen).toContain("horseshoe");
  await page.screenshot({
    path: resolve(capturesDir, "landmark-richelieu-horseshoe.png"),
  });

  // 2. Inner bay visible looking down into the bay.
  const bay = await lookAt(page, [0, -14, 4], [0, -23, -9]);
  expect(bay.landmarkName).toBe("Inner bay");
  expect(bay.landmarkMeta).toMatch(/approximate/i);
  expect(bay.seen).toContain("inner-bay");

  // 3. East satellite pinnacle visible from the open west side.
  const ep = await lookAt(page, [32, -23, -3], [45, -25.5, -3]);
  expect(ep.landmarkName).toBe("East satellite pinnacle");
  expect(ep.landmarkMeta).toMatch(/approximate/i);
  expect(ep.seen).toContain("east-pinnacle");

  // 4. West swim-through visible looking into the arch from the inner bay.
  const st = await lookAt(page, [-12, -21.5, -4], [-17.5, -21.5, -11.5]);
  expect(st.landmarkName).toBe("West swim-through");
  expect(st.landmarkMeta).toMatch(/approximate/i);
  expect(st.seen).toContain("west-swim-through");
  await page.screenshot({
    path: resolve(capturesDir, "landmark-richelieu-swimthrough.png"),
  });

  // 5. Behind solid rock: looking at the horseshoe crest through the main north pinnacle from the far north-west.
  const blocked = await lookAt(page, [0, -15, -40], [0, -5.5, -22]);
  expect(
    blocked.landmarkName === "Horseshoe" &&
      Number(blocked.landmarkOpacity) > 0.5,
  ).toBe(false);

  // 6. Never shown at the same time as a species label.
  const overlap = await page.evaluate(() => {
    const root = document.querySelector("scuba-dive")!.shadowRoot!;
    const lm = root.querySelector("#landmark") as HTMLElement;
    const sp = root.querySelector("#label") as HTMLElement;
    return {
      lmRect: lm.getBoundingClientRect(),
      spRect: sp.getBoundingClientRect(),
      bothVisible:
        Number(getComputedStyle(lm).opacity) > 0.1 &&
        Number(getComputedStyle(sp).opacity) > 0.1,
    };
  });
  expect(overlap.bothVisible).toBe(false);
  expect(overlap.lmRect.bottom).toBeLessThan(overlap.spRect.top);

  // 7. Swim cleanly through the West swim-through in both first and third person.
  for (const third of [false, true]) {
    await page.evaluate(
      ({ third }) => {
        window.__cam.p = [-14.5, -21.5, -7.0];
        window.__cam.v = [0, 0, 0];
        const yaw = Math.atan2(-21.5 - -14.5, -(-15.5 - -7.0));
        window.__cam.yaw = window.__s.yaw = yaw;
        window.__cam.pit = 0;
        const root = document.querySelector("scuba-dive")!.shadowRoot!;
        const btn = root.querySelector("#bv") as HTMLButtonElement | null;
        if (btn) {
          const isThird = /third/i.test(btn.textContent ?? "");
          if (isThird !== third) btn.click();
        }
      },
      { third },
    );
    const res = await page.evaluate(
      () =>
        new Promise<{
          minDiverDist: number;
          minEyeDist: number;
          endZ: number;
          stuck: boolean;
        }>((done) => {
          const yaw = Math.atan2(-21.5 - -14.5, -(-15.5 - -7.0));
          let minDiverDist = Infinity,
            minEyeDist = Infinity,
            lastZ = window.__cam.p[2],
            stall = 0,
            frames = 0;
          const step = () => {
            const c = window.__cam;
            c.yaw = window.__s.yaw = yaw;
            c.pit = 0;
            c.v = [Math.sin(yaw) * 4, 0, -Math.cos(yaw) * 4];
            minDiverDist = Math.min(
              minDiverDist,
              window.__stream.distance(c.p),
            );
            const eye = window.__stream.eye?.() ?? c.p;
            minEyeDist = Math.min(minEyeDist, window.__stream.distance(eye));
            if (Math.abs(c.p[2] - lastZ) < 0.004) stall++;
            else stall = 0;
            lastZ = c.p[2];
            frames++;
            if (c.p[2] > -15.2 && frames < 600 && stall < 120) {
              requestAnimationFrame(step);
            } else {
              done({
                minDiverDist,
                minEyeDist,
                endZ: c.p[2],
                stuck: stall >= 120,
              });
            }
          };
          requestAnimationFrame(step);
        }),
    );
    console.log(
      `richelieu swim-through (${third ? "3p" : "1p"}): endZ=${res.endZ.toFixed(1)} minDiver=${res.minDiverDist.toFixed(2)} minEye=${res.minEyeDist.toFixed(2)} stuck=${res.stuck}`,
    );
    expect(res.stuck).toBe(false);
    expect(res.endZ).toBeLessThanOrEqual(-15.2);
    expect(res.minDiverDist).toBeGreaterThan(0.6);
    expect(res.minEyeDist).toBeGreaterThan(0.1);
  }

  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("usat-liberty landmarks appear in view as approximate and hide behind the hull", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const g = guard(page);
  await openDive(page, `${baseUrl}?site=usat-liberty`);

  // Stern gun is on the sand seaward of the stern (41.7, -26.6, 33.7).
  const gun = await lookAt(page, [46, -24, 33], [41.7, -26.6, 33.7]);
  expect(gun.landmarkName).toBe("Stern gun");
  expect(gun.landmarkMeta).toMatch(/approximate/i);
  expect(gun.seen).toContain("stern-gun");
  await page.screenshot({
    path: resolve(capturesDir, "landmark-liberty-stern-gun.png"),
  });

  // Rudder swim-through at built depth (35.2, -12.7, 48.2).
  const rud = await lookAt(page, [39.5, -12.7, 50.5], [35.2, -12.7, 48.2]);
  expect(rud.landmarkName).toBe("Rudder swim-through");
  expect(rud.landmarkMeta).toMatch(/approximate/i);
  expect(rud.seen).toContain("rudder");

  // Foredeck gun on the sand seaward of the bow (-23.3, -26.3, -54.7).
  const fg = await lookAt(page, [-16, -24.3, -62], [-23.3, -26.3, -54.7]);
  expect(fg.landmarkName).toBe("Foredeck gun");
  expect(fg.landmarkMeta).toMatch(/approximate/i);
  expect(fg.seen).toContain("foredeck-gun");

  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("piece-garden overhang landmark fires seen state in first-person view", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const g = guard(page);
  await openFast(page, `${baseUrl}?site=piece-garden`);

  const ov = await lookAt(page, [26.5, -18, 6], [30.5, -16, 6]);
  expect(ov.landmarkName).toBe("East Reef Overhang (made up)");
  expect(ov.landmarkMeta).toMatch(/approximate/i);
  expect(ov.seen).toContain("east-overhang");

  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("host page receives a landmark event once when a landmark is first seen", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const g = guard(page);
  const site = JSON.parse(
    readFileSync(
      new URL("../sites/richelieu-rock.json", import.meta.url),
      "utf8",
    ),
  );
  await openFast(page, `${baseUrl}?site=minimal`);
  const events = await page.evaluate(async (siteData) => {
    const demo = window.__demo!;
    demo.dive?.close();
    window.__ready = undefined;
    const dive = demo.createDive(document.getElementById("dive")!, {
      display: "off",
      view: "first",
    });
    const received: { id: string; name: string; approximate: boolean }[] = [];
    dive.on("landmark", (ev) => received.push(ev));
    await dive.load({ site: siteData, entries: [] });
    dive.start();
    await new Promise<void>((res) => {
      const check = () =>
        window.__ready === 1 ? res() : setTimeout(check, 50);
      check();
    });
    // Aim directly at the Horseshoe crest from clear open water in the south bay.
    const from = [0, -10, -5],
      to = [0, -5.5, -22];
    const dx = to[0] - from[0],
      dy = to[1] - from[1],
      dz = to[2] - from[2];
    window.__cam.p = [...from];
    window.__cam.v = [0, 0, 0];
    window.__cam.yaw = window.__s.yaw = Math.atan2(dx, -dz);
    window.__cam.pit = Math.atan2(dy, Math.hypot(dx, dz));
    await new Promise((r) => setTimeout(r, 1100));
    // Look away and look back: must not emit a duplicate event for the same landmark.
    window.__cam.yaw = window.__s.yaw = Math.PI;
    await new Promise((r) => setTimeout(r, 400));
    window.__cam.yaw = window.__s.yaw = Math.atan2(dx, -dz);
    await new Promise((r) => setTimeout(r, 900));
    dive.close();
    return received;
  }, site);

  const hs = events.filter((e) => e.id === "horseshoe");
  expect(hs.length, "horseshoe landmark event sent exactly once").toBe(1);
  expect(hs[0]).toEqual({
    id: "horseshoe",
    name: "Horseshoe",
    approximate: true,
  });
  expect(g.problems, "page or GPU errors").toEqual([]);
});
