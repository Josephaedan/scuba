import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import {
  createQualityController,
  edgeFade,
  growthFade,
  growthKeep,
  QUALITY_PRESETS,
  type QualityLevel,
} from "../src/app/quality";
import {
  expectNoExtraRequests,
  guard,
  openDive,
  openFast,
  target,
} from "./helpers";

const base = target.split("?")[0];
const captureDir = resolve("test-output/captures/quality");
mkdirSync(captureDir, { recursive: true });

function feed(
  ctrl: ReturnType<typeof createQualityController>,
  seconds: number,
  ms: number,
  source: "gpu" | "frame",
  extra: { hidden?: boolean; loading?: boolean } = {},
): number {
  const dt = 1 / 60;
  const steps = Math.round(seconds / dt);
  let changes = 0;
  for (let i = 0; i < steps; i++) {
    if (ctrl.update({ ms, source, dt, ...extra })) changes++;
  }
  return changes;
}

test.describe("quality controller (pure logic)", () => {
  test("slow GPU steps down through every level to low", () => {
    const seen: QualityLevel[] = [];
    const ctrl = createQualityController({
      initialMode: "auto",
      onChange: (_m, lvl) => seen.push(lvl),
    });
    expect(ctrl.level).toBe("full");
    // Warmup ignores initial slow frames.
    feed(ctrl, 1.5, 40, "gpu");
    expect(ctrl.level).toBe("full");
    // Sustained slow frames step down one level at a time after hold + settle.
    feed(ctrl, 20, 40, "gpu");
    expect(ctrl.level).toBe("low");
    expect(seen).toEqual(["high", "medium", "low"]);
  });

  test("fast machine stays at full", () => {
    const ctrl = createQualityController({ initialMode: "auto" });
    const changes = feed(ctrl, 30, 6, "gpu");
    expect(changes).toBe(0);
    expect(ctrl.level).toBe("full");
  });

  test("borderline frame times in the dead band do not oscillate", () => {
    const ctrl = createQualityController({ initialMode: "auto" });
    // GPU dead band is [11, 22] ms.
    const changesGpu = feed(ctrl, 30, 16.5, "gpu");
    expect(changesGpu).toBe(0);
    expect(ctrl.level).toBe("full");

    // Frame-interval dead band is [18, 26] ms.
    const ctrlFrame = createQualityController({ initialMode: "auto" });
    const changesFrame = feed(ctrlFrame, 30, 22, "frame");
    expect(changesFrame).toBe(0);
    expect(ctrlFrame.level).toBe("full");
  });

  test("ignores hidden tab, loading, bogus pauses, and single hitches", () => {
    const ctrl = createQualityController({ initialMode: "auto" });
    // Hidden tab and loading are completely ignored.
    expect(feed(ctrl, 10, 60, "gpu", { hidden: true })).toBe(0);
    expect(feed(ctrl, 10, 60, "gpu", { loading: true })).toBe(0);
    expect(ctrl.level).toBe("full");

    // Past warmup on a fast machine, inject single hitches and bogus >250ms pauses.
    feed(ctrl, 4, 8, "gpu");
    for (let i = 0; i < 6; i++) {
      ctrl.update({ ms: 180, source: "gpu", dt: 1 / 60 });
      ctrl.update({ ms: 5000, source: "gpu", dt: 1 / 60 });
      feed(ctrl, 2, 8, "gpu");
    }
    expect(ctrl.level).toBe("full");
  });

  test("limits re-raising a level that already failed twice", () => {
    const ctrl = createQualityController({
      initialMode: "auto",
      warmupS: 0.5,
      settleS: 0.5,
      downHoldS: 0.5,
      upHoldGpuS: 1.0,
      retryCooldownS: 2.0,
      maxRaiseFailures: 2,
    });
    // Fail #1 on full (warmup 0.5s + downHold 0.5s = 1.0s; stop before medium drops).
    feed(ctrl, 1.2, 35, "gpu");
    expect(ctrl.level).toBe("high");
    // Fast after cooldown -> tries full once.
    feed(ctrl, 5.0, 6, "gpu");
    expect(ctrl.level).toBe("full");
    // Fail #2 on full -> locked out!
    feed(ctrl, 1.2, 35, "gpu");
    expect(ctrl.level).toBe("high");
    expect(ctrl.snapshot().locked).toContain("full");
    // Even long sustained fast frames must NOT re-raise to full.
    feed(ctrl, 30, 5, "gpu");
    expect(ctrl.level).toBe("high");
  });

  test("vsync-capped 16.67ms frame intervals can cautiously recover, noisy ones cannot", () => {
    const ctrl = createQualityController({
      initialMode: "auto",
      warmupS: 0.5,
      settleS: 0.5,
      downHoldS: 0.5,
      upHoldFrameS: 2.0,
      retryCooldownS: 1.0,
    });
    // Drop to high on slow frame intervals (warmup 0.5s + downHold 0.5s = 1.0s).
    feed(ctrl, 1.2, 35, "frame");
    expect(ctrl.level).toBe("high");
    // Noisy 16.67/23ms frames stay at high.
    for (let i = 0; i < 120; i++) {
      ctrl.update({
        ms: i % 10 === 0 ? 23 : 16.67,
        source: "frame",
        dt: 1 / 60,
      });
    }
    expect(ctrl.level).toBe("high");
    // Solidly locked 16.67ms vsync frames cautiously recover to full.
    feed(ctrl, 5.0, 16.67, "frame");
    expect(ctrl.level).toBe("full");
  });

  test("fixed mode holds regardless of frame times and eases continuous values", () => {
    const ctrl = createQualityController({
      initialMode: "medium",
      easeS: 0.5,
    });
    expect(feed(ctrl, 10, 60, "gpu")).toBe(0);
    expect(ctrl.level).toBe("medium");
    expect(feed(ctrl, 10, 2, "gpu")).toBe(0);
    expect(ctrl.level).toBe("medium");

    const before = ctrl.state.growthDensity;
    ctrl.setMode("low", false);
    ctrl.update({ ms: 10, source: "gpu", dt: 1 / 60 });
    // Continuous density eases gradually rather than snapping in one frame.
    expect(ctrl.state.growthDensity).toBeLessThan(before);
    expect(ctrl.state.growthDensity).toBeGreaterThan(
      QUALITY_PRESETS.low.growthDensity,
    );
    feed(ctrl, 3.0, 10, "gpu");
    expect(ctrl.state.growthDensity).toBe(QUALITY_PRESETS.low.growthDensity);
  });

  /** Feeds samples with a quick GPU and frames of the length the level gives. */
  const play = (
    ctrl: ReturnType<typeof createQualityController>,
    seconds: number,
    frame: (level: QualityLevel) => number,
  ) => {
    for (let i = 0; i < seconds * 60; i++)
      ctrl.update({
        ms: 5,
        source: "gpu",
        frameMs: frame(ctrl.level),
        dt: 1 / 60,
      });
  };

  test("a slow processor lowers the level though the GPU is idle", () => {
    const ctrl = createQualityController({ initialMode: "auto" });
    const cost = { full: 45, high: 36, medium: 24, low: 16 };
    play(ctrl, 60, (level) => cost[level]);
    expect(ctrl.level).toBe("medium");
  });

  test("a screen or battery saver that holds frames to 30 a second costs no quality", () => {
    const seen: QualityLevel[] = [];
    const ctrl = createQualityController({
      initialMode: "auto",
      onChange: (_m, level) => seen.push(level),
    });
    play(ctrl, 60, () => 33.3);
    expect(ctrl.level).toBe("full");
    // one try is what it takes to tell
    expect(seen).toEqual(["high", "full"]);
  });

  test("growth thins out toward a shortened drawing distance, and never at full quality", () => {
    expect(edgeFade(10, 20, 0.55)).toBe(1);
    expect(edgeFade(18, 20, 0.55)).toBeCloseTo(0.5);
    expect(edgeFade(20, 20, 0.55)).toBe(0);
    expect(edgeFade(19.9, 20, 1)).toBe(1);
  });

  test("growthKeep is deterministic and growthFade is 1 at full density", () => {
    const p = [1.23, -14.5, 8.91];
    expect(growthKeep(p)).toBe(growthKeep(p));
    expect(growthKeep(p)).toBeGreaterThanOrEqual(0);
    expect(growthKeep(p)).toBeLessThan(1);
    expect(growthFade(0.99, 1)).toBe(1);
    expect(growthFade(0.5, 0.35)).toBe(0);
    expect(growthFade(0.3, 0.35)).toBeGreaterThan(0);
    expect(growthFade(0.3, 0.35)).toBeLessThan(1);
  });
});

test.describe("quality levels (browser)", () => {
  test("each level measurably reduces all four areas and captures comparisons", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const g = guard(page);
    await page.setViewportSize({ width: 1440, height: 810 });

    const levels: QualityLevel[] = ["low", "medium", "high", "full"];
    const stats: Record<
      QualityLevel,
      Awaited<ReturnType<typeof readQuality>>
    > = {} as never;
    const readQuality = () => page.evaluate(() => window.__quality());

    for (const level of levels) {
      await openDive(
        page,
        `${base}?quality=${level}&cam=-1,-21,3,-0.35,0.24&t=0`,
      );
      await page.waitForTimeout(900);
      const q = await readQuality();
      stats[level] = q;
      expect(q.mode, `${level} mode`).toBe(level);
      expect(q.level, `${level} level`).toBe(level);
      await page.screenshot({
        path: resolve(captureDir, `richelieu-${level}.png`),
      });
    }

    // 1. Resolution strictly increases low < medium < high < full.
    expect(stats.low.resolution.width).toBeLessThan(
      stats.medium.resolution.width,
    );
    expect(stats.medium.resolution.width).toBeLessThan(
      stats.high.resolution.width,
    );
    expect(stats.high.resolution.width).toBeLessThan(
      stats.full.resolution.width,
    );

    // 2. Terrain detail. Its reach is the same at every level, so that its end is never seen.
    // Reef chunks at low never use 4x/2x splits; full can use 4x/2x.
    expect(stats.low.reefChunks![0]).toBe(0);
    expect(stats.low.reefChunks![1]).toBe(0);
    expect(stats.high.reefChunks![0]).toBe(0);

    // 3. Growth drawn strictly increases low < medium < high < full.
    expect(stats.low.growthDrawn.total).toBeLessThan(
      stats.medium.growthDrawn.total,
    );
    expect(stats.medium.growthDrawn.total).toBeLessThan(
      stats.high.growthDrawn.total,
    );
    expect(stats.high.growthDrawn.total).toBeLessThan(
      stats.full.growthDrawn.total,
    );

    // 4. Fish detail reduces (schoolLoOnly true on low/medium, false on high/full; hi decreases or stays 0).
    expect(stats.low.fishDrawn.schoolLoOnly).toBe(true);
    expect(stats.medium.fishDrawn.schoolLoOnly).toBe(true);
    expect(stats.high.fishDrawn.schoolLoOnly).toBe(false);
    expect(stats.full.fishDrawn.schoolLoOnly).toBe(false);
    expect(stats.low.fishDrawn.hi).toBe(0);
    expect(stats.low.fishDrawn.hi).toBeLessThanOrEqual(stats.full.fishDrawn.hi);

    // Also capture USAT Liberty comparison screenshots.
    for (const level of levels) {
      await openDive(page, `${base}?site=usat-liberty&quality=${level}&t=0`);
      await page.waitForTimeout(900);
      await page.screenshot({
        path: resolve(captureDir, `liberty-${level}.png`),
      });
    }

    console.log(
      "Quality stats (Richelieu Rock):",
      JSON.stringify(stats, null, 2),
    );
    expect(g.problems, "page or GPU errors").toEqual([]);
    expectNoExtraRequests(g.requests);
  });

  test("default is auto; HUD and API switch quality with no errors or hitch", async ({
    page,
  }) => {
    const g = guard(page);
    await openDive(page, `${base}?quality=&cam=-1,-21,3,-0.35,0.24&t=0`);

    // Default mode is auto.
    const initial = await page.evaluate(() => window.__dive());
    expect(initial.quality).toBe("auto");
    await expect(
      page.locator('#quality button[data-q="auto"]'),
    ).toHaveAttribute("aria-pressed", "true");

    // HUD control switches to low.
    await page.locator("#menu-btn").click();
    await page.locator('#quality button[data-q="low"]').click();
    await expect(page.locator('#quality button[data-q="low"]')).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(await page.evaluate(() => window.__dive().qualityLevel)).toBe("low");

    // Host API switches to high and emits the "quality" event.
    const emitted = await page.evaluate(() => {
      const dive = window.__demo!.dive!;
      const events: { mode: string; level: string }[] = [];
      const off = dive.on("quality", (e) => events.push(e));
      dive.setQuality("high");
      off();
      return { events, mode: dive.quality, level: dive.qualityLevel };
    });
    expect(emitted.mode).toBe("high");
    expect(emitted.level).toBe("high");
    expect(emitted.events).toContainEqual({ mode: "high", level: "high" });
    await expect(
      page.locator('#quality button[data-q="high"]'),
    ).toHaveAttribute("aria-pressed", "true");

    // Switch levels during a forward swim and verify no big frame hitch or errors.
    const maxFrameMs = await page.evaluate(
      () =>
        new Promise<number>((done) => {
          const dive = window.__demo!.dive!;
          window.__K.KeyW = 1;
          let maxMs = 0;
          let prev = performance.now();
          let fr = 0;
          const step = () => {
            const now = performance.now();
            const dt = now - prev;
            prev = now;
            if (fr > 2 && dt > maxMs) maxMs = dt;
            if (fr === 15) dive.setQuality("low");
            if (fr === 35) dive.setQuality("medium");
            if (fr === 55) dive.setQuality("full");
            if (++fr < 75) requestAnimationFrame(step);
            else {
              window.__K.KeyW = 0;
              done(maxMs);
            }
          };
          requestAnimationFrame(step);
        }),
    );
    console.log(
      `Max frame interval during mid-swim quality switches: ${maxFrameMs.toFixed(1)} ms`,
    );
    // GitHub's machines are too slow to judge this by
    if (!process.env.CI) expect(maxFrameMs).toBeLessThan(250);
    expect(g.problems, "page or GPU errors").toEqual([]);
    expectNoExtraRequests(g.requests);
  });

  test("collision and swimming match between low and full quality", async ({
    page,
  }) => {
    const g = guard(page);
    const swimPos = async (level: QualityLevel) => {
      await openFast(
        page,
        `${base}?quality=${level}&cam=-6,-14,-14,0.9,-0.12&t=0`,
      );
      return page.evaluate(
        () =>
          new Promise<number[]>((done) => {
            window.__K.KeyW = 1;
            let n = 0;
            const step = () => {
              if (++n >= 40) {
                window.__K.KeyW = 0;
                done([...window.__cam.p]);
              } else requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
          }),
      );
    };
    const lowPos = await swimPos("low");
    const fullPos = await swimPos("full");
    // Same terrain collision query -> diver ends up in the same place (small timing tolerance for rAF delta).
    const dist = Math.hypot(
      lowPos[0] - fullPos[0],
      lowPos[1] - fullPos[1],
      lowPos[2] - fullPos[2],
    );
    console.log(`Swim position delta low vs full: ${dist.toFixed(3)} m`, {
      lowPos,
      fullPos,
    });
    expect(dist).toBeLessThan(1.5);
    expect(g.problems, "page or GPU errors").toEqual([]);
  });
});
