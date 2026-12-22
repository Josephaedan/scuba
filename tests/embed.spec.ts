// The public interface, driven on the built demo page: events, month and time slot, closing, repeated
// loads, failures and the README's example.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Dive, DiveEvents, DiveOptions } from "../src/app/dive";
import type { DiveBundle } from "../src/species/bundle";
import { entryJson } from "./entries";
import { busy, guard, lookAtFish, openDive, target } from "./helpers";
import { held, installProbes, NOTHING } from "./probes";

const root = resolve(import.meta.dirname, "..");
const siteFile = (id: string): unknown =>
  JSON.parse(readFileSync(resolve(root, `sites/${id}.json`), "utf8"));
const rockSite = siteFile("richelieu-rock") as { species: { id: string }[] };
/** Richelieu Rock with every species it lists. */
const rock: DiveBundle = {
  site: rockSite,
  entries: rockSite.species.map((s) => entryJson(s.id)),
};
/** The smallest site, which has no species. */
const minimal: DiveBundle = { site: siteFile("minimal"), entries: [] };
/** A species with no entry, which wears its family's look. */
const family: DiveBundle = {
  site: {
    ...(minimal.site as object),
    name: "Family reef",
    species: [
      {
        id: "peacock-grouper",
        name: "Peacock Grouper",
        scientificName: "Cephalopholis argus",
        family: "grouper",
      },
    ],
  },
  entries: [],
};

type Heard = {
  [K in keyof DiveEvents]: { type: K; event: DiveEvents[K]; at: number };
}[keyof DiveEvents];

declare global {
  interface Window {
    __dives: Dive[];
    __heard: Heard[];
  }
}

/**
 * Closes the demo's own dive, then loads a new one in the same element and starts it.
 * Every event it sends is kept in window.__heard.
 */
async function embed(
  page: Page,
  bundle: DiveBundle,
  options: DiveOptions = {},
  start = true,
): Promise<void> {
  await page.evaluate(
    async ([bundle, options, start]) => {
      const demo = window.__demo!;
      demo.dive?.close();
      window.__dives?.forEach((d) => d.close());
      window.__ready = undefined;
      const dive = demo.createDive(
        document.getElementById("dive")!,
        options as DiveOptions,
      );
      window.__dives = [dive];
      window.__heard = [];
      const hear = <K extends keyof DiveEvents>(type: K) =>
        dive.on(type, (event) =>
          window.__heard.push({ type, event, at: performance.now() } as Heard),
        );
      (
        ["species", "depth", "timeSlot", "notice", "ended", "error"] as const
      ).forEach(hear);
      await dive.load(bundle as DiveBundle);
      if (start) dive.start();
    },
    [bundle, options, start] as const,
  );
  if (start) await page.waitForFunction(() => window.__ready === 1);
}

const heard = async <K extends keyof DiveEvents>(page: Page, type: K) =>
  (await page.evaluate(() => window.__heard))
    .filter((h) => h.type === type)
    .map((h) => ({ at: h.at, ...(h.event as DiveEvents[K]) }));

test("events arrive with the display off", async ({ page }) => {
  const g = guard(page);
  await openDive(page);
  await embed(page, rock, { display: "off" });
  await expect(page.locator("#ui")).toHaveCount(0);
  await busy(page, 1500);

  // Depth: rising on real key presses, and never more than one event every half second.
  const before = await heard(page, "depth");
  expect(before.length).toBeGreaterThan(0);
  await page.keyboard.down("Space");
  await busy(page, 5000);
  await page.keyboard.up("Space");
  await busy(page, 1000);
  await page.keyboard.press("KeyH"); // nothing to show, and nothing breaks
  const depths = await heard(page, "depth");
  expect(depths.length - before.length).toBeGreaterThan(1);
  expect(depths.at(-1)!.depth).toBeLessThan(before.at(-1)!.depth);
  depths.slice(1).forEach((d, i) => {
    expect(d.at - depths[i].at, "ms between depth events").toBeGreaterThan(450);
    expect(d.depth).not.toBe(depths[i].depth);
  });

  // A species is reported once, when it is first identified.
  await page.keyboard.press("KeyV"); // first person, to look straight at it
  const fish = await lookAtFish(page);
  await busy(page, 2000);
  const species = await heard(page, "species");
  expect(species.map((s) => s.name)).toContain(fish.name);
  expect(species.find((s) => s.name === fish.name)!.scientificName).toMatch(
    /^[A-Z]/,
  );
  expect(new Set(species.map((s) => s.name)).size).toBe(species.length);

  await page.evaluate(() => {
    window.__dives[0].setTimeSlot("night");
    window.__dives[0].setTimeSlot("night");
  });
  expect((await heard(page, "timeSlot")).map((s) => s.timeSlot)).toEqual([
    "night",
  ]);

  // The end is reported with its reason, and nothing follows it.
  await page.evaluate(() => window.__dives[0].close());
  const count = await page.evaluate(() => window.__heard.length);
  await page.keyboard.down("Space");
  await busy(page, 1200);
  await page.keyboard.up("Space");
  expect(await page.evaluate(() => window.__heard.length)).toBe(count);
  expect((await heard(page, "ended")).map((e) => e.reason)).toEqual(["closed"]);
  expect(await heard(page, "error")).toEqual([]);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("the host switches month and time slot", async ({ page }) => {
  const g = guard(page);
  await openDive(page);
  await embed(page, rock, { month: 6, timeSlot: "earlyMorning" });
  const state = () =>
    page.evaluate(() => [window.__dives[0].month, window.__dives[0].timeSlot]);
  expect(await state()).toEqual([6, "earlyMorning"]);
  await expect(page.locator("#note")).toContainText("June:");

  await page.evaluate(() => {
    window.__dives[0].setMonth(2);
    window.__dives[0].setTimeSlot("night");
  });
  expect(await state()).toEqual([2, "night"]);
  await expect(page.locator("#note")).toContainText("February:");
  await expect(page.locator("#tmp")).toHaveText("29.0°C");
  await expect(page.locator('#bars button[data-m="1"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // The diver's own choice on the panel is reported back.
  await page.locator('#bars button[data-m="10"]').click();
  expect(await state()).toEqual([11, "night"]);

  const refused = await page.evaluate(() =>
    [0, 13, 1.5].map((m) => {
      try {
        window.__dives[0].setMonth(m);
        return "accepted";
      } catch (e) {
        return (e as Error).name;
      }
    }),
  );
  expect(refused).toEqual(["RangeError", "RangeError", "RangeError"]);

  // Loading another site keeps the month and slot.
  await page.evaluate((c) => window.__dives[0].load(c), minimal);
  expect(await state()).toEqual([11, "night"]);
  await expect(page.locator("#note")).toHaveText(
    "November: no sighting records.",
  );
  expect((await heard(page, "ended")).map((e) => e.reason)).toEqual([
    "replaced",
  ]);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("close releases everything and is safe to repeat", async ({ page }) => {
  const g = guard(page);
  await installProbes(page);
  await openDive(page);
  // A click takes the mouse and the screen, and M starts the sound.
  await page.mouse.click(720, 405);
  await busy(page, 500);
  await page.keyboard.press("KeyM");
  await busy(page, 300);
  const taken = () =>
    page.evaluate(() => ({
      fullscreen: !!document.fullscreenElement,
      pointerLock: !!document.pointerLockElement,
      elements: document.getElementById("dive")!.childElementCount,
      hooks: Object.keys(window).filter(
        (k) =>
          k.startsWith("__") &&
          !["__probe", "__demo"].includes(k) &&
          !/^__(pw|playwright|zod)/.test(k),
      ),
    }));
  const open = await held(page);
  expect(open.devices).toBe(1);
  expect(open.buffers).toBeGreaterThan(50);
  expect(open.textures).toBeGreaterThan(5);
  // The terrain query's own texture is among them.
  expect(
    await page.evaluate(() =>
      [...window.__probe.textures.keys()].some((t) => t.dimension === "3d"),
    ),
  ).toBe(true);
  expect(open.listeners).toBeGreaterThan(8);
  expect(open.openAudio).toBe(1);
  const before = await taken();
  expect(before.fullscreen, "full screen after the click").toBe(true);
  expect(before.elements).toBe(1);
  expect(before.hooks).toContain("__dive");

  await page.evaluate(() => window.__demo!.dive!.close());
  await busy(page, 500);
  expect(await held(page)).toEqual(NOTHING);
  expect(await taken()).toEqual({
    fullscreen: false,
    pointerLock: false,
    elements: 0,
    hooks: [],
  });
  const frames = await page.evaluate(() => window.__probe.frames);
  await busy(page, 600);
  expect(await page.evaluate(() => window.__probe.frames)).toBe(frames);

  // Twice is safe, keys do nothing, and a closed dive stays closed.
  const code = await page.evaluate(async (c) => {
    const dive = window.__demo!.dive!;
    dive.close();
    return dive.load(c).then(
      () => "loaded",
      (e: { code: string }) => e.code,
    );
  }, minimal);
  expect(code).toBe("closed");
  await page.keyboard.press("KeyW");
  await page.keyboard.press("KeyM");
  expect(await held(page)).toEqual(NOTHING);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("a later load or a close overtakes a load still running", async ({
  page,
}) => {
  const g = guard(page);
  await installProbes(page);
  await openDive(page);
  await embed(page, minimal, {}, false);

  // Two loads at once: only the second builds.
  const two = await page.evaluate(
    async ([a, b]) => {
      const dive = window.__dives[0];
      const done = await Promise.all([dive.load(a), dive.load(b)]);
      return done.map((site) => site?.id ?? null);
    },
    [rock, minimal] as const,
  );
  expect(two).toEqual([null, "minimal"]);
  expect((await held(page)).devices).toBe(1);
  await expect(page.locator("canvas")).toHaveCount(1);

  // Close before the device arrives, and again once it has.
  for (const waitForDevice of [false, true]) {
    await embed(page, minimal, {}, false);
    const result = await page.evaluate(
      async ([config, waitForDevice]) => {
        const dive = window.__dives[0];
        const devices = window.__probe.devices.length;
        const loading = dive.load(config);
        if (waitForDevice)
          while (window.__probe.devices.length === devices)
            await new Promise((r) => setTimeout(r));
        dive.close();
        dive.close();
        return await loading;
      },
      [rock, waitForDevice] as const,
    );
    expect(result).toBeNull();
    await busy(page, 500);
    expect(await held(page), `close, device ${waitForDevice}`).toEqual(NOTHING);
    await expect(page.locator("scuba-dive")).toHaveCount(0);
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("ten loads and closes leave memory steady", async ({ page }) => {
  test.setTimeout(300_000);
  const g = guard(page);
  await installProbes(page);
  await openDive(page);
  await page.evaluate(() => window.__demo!.dive!.close());
  const cdp = await page.context().newCDPSession(page);
  // JavaScript heap in MB, typed arrays included, after everything unreachable is gone. Taking a heap
  // snapshot collects more thoroughly than collectGarbage, which can leave a dive's arrays for later.
  const heap = async () => {
    await cdp.send("HeapProfiler.takeHeapSnapshot");
    await cdp.send("HeapProfiler.collectGarbage");
    const h = await cdp.send("Runtime.getHeapUsage");
    const { backingStorageSize = 0 } = h as { backingStorageSize?: number };
    return (h.usedSize + backingStorageSize) / 1e6;
  };

  const loaded: Record<string, unknown> = {};
  const heaps: number[] = [];
  for (let i = 0; i < 10; i++) {
    const [id, bundle] = (
      [
        ["rock", rock],
        ["minimal", minimal],
        ["family", family],
      ] as const
    )[i % 3];
    await embed(page, bundle);
    await page.keyboard.press("KeyM");
    await busy(page, 300);
    const open = await held(page);
    // The same site takes the same memory every time.
    loaded[id] ??= open;
    expect(open, `cycle ${i + 1}, ${id}, loaded`).toEqual(loaded[id]);
    await page.evaluate(() => window.__dives[0].close());
    await busy(page, 100);
    expect(await held(page), `cycle ${i + 1}, closed`).toEqual(NOTHING);
    // A collection can come a moment late. A dive that is really kept never drops below this.
    let mb = 0;
    await expect
      .poll(async () => (mb = await heap()), {
        message: `cycle ${i + 1}: MB after closing`,
        timeout: 20_000,
      })
      .toBeLessThan(15);
    heaps.push(mb);
    console.log(
      `cycle ${i + 1} ${id}: loaded ${open.buffers} buffers ${(open.bufferBytes / 1e6).toFixed(1)} MB, ` +
        `${open.textures} textures ${(open.textureBytes / 1e6).toFixed(1)} MB; closed 0 and 0; ` +
        `heap ${heaps[i].toFixed(1)} MB`,
    );
  }
  // Nothing of a closed dive stays (an open one holds over 60 MB), and nothing piles up.
  expect(Math.max(...heaps.slice(2)) - heaps[1], "MB of growth").toBeLessThan(
    2,
  );
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("a second load gives the same reef as the first", async ({ page }) => {
  const g = guard(page);
  await installProbes(page);
  await openDive(page);
  await embed(page, minimal, {}, false);
  /** Loads without starting, and returns what was built. */
  const build = (bundle = rock) =>
    page.evaluate(async (config) => {
      window.__probe.hash = 0x811c9dc5;
      window.__probe.bytes = 0;
      await window.__dives[0].load(config);
      return {
        species: window.__zoo.map((f) => f.name),
        uploads: window.__probe.hash,
        bytes: window.__probe.bytes,
        fish: window.__t.indiv.map((f) => [f.n, f.z, f.p]),
      };
    }, bundle);
  const first = await build();
  const stats = () =>
    g.logs
      .filter((l) => l.startsWith("built in"))
      .at(-1)!
      .replace(/in \d+ ms/, "");
  const firstStats = stats();
  expect(firstStats).toContain("286678 reef triangles");

  // Swim for a while, which draws more random numbers.
  await page.evaluate(() => window.__dives[0].start());
  await page.keyboard.down("KeyW");
  await busy(page, 3000);
  await page.keyboard.up("KeyW");

  // Other sites in between leave nothing behind.
  expect((await build(minimal)).species).toEqual([]);
  expect((await build(family)).species).toEqual(["Peacock Grouper"]);
  const second = await build();
  expect(second.species).toHaveLength(22);
  expect(second.bytes).toBeGreaterThan(1e7);
  expect(second).toEqual(first);
  expect(stats()).toBe(firstStats);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

/** Loads in the demo's element and returns how it failed. */
const failure = (page: Page, bundle: unknown) =>
  page.evaluate(async (bundle) => {
    const demo = window.__demo!;
    demo.dive?.close();
    const dive = demo.createDive(document.getElementById("dive")!);
    window.__dives = [dive];
    return dive.load(bundle as DiveBundle).then(
      () => null,
      (e: { name: string; code: string; message: string }) => ({
        name: e.name,
        code: e.code,
        message: e.message,
      }),
    );
  }, bundle);

for (const [name, remove] of [
  ["no WebGPU", "gpu"],
  ["no graphics adapter", "adapter"],
] as const)
  test(`${name}: a typed error and a readable message`, async ({ page }) => {
    await page.addInitScript((remove) => {
      if (remove === "adapter") {
        navigator.gpu.requestAdapter = async () => null;
        return;
      }
      // As in a browser that has never heard of WebGPU.
      Object.defineProperty(Navigator.prototype, "gpu", {
        get: () => undefined,
      });
      for (const k of Object.getOwnPropertyNames(window))
        if (k.startsWith("GPU")) Reflect.deleteProperty(window, k);
    }, remove);
    const g = guard(page);
    await page.goto(target);
    const shown = page.locator("#msg");
    await expect(shown).toContainText(/WebGPU/);
    expect(await failure(page, minimal)).toMatchObject({
      name: "DiveError",
      code: "no-webgpu",
    });
    await expect(shown).toBeVisible();
    await expect(shown).toContainText(/WebGPU/);
    // The failures are logged, and nothing else goes wrong.
    expect(g.problems.filter((p) => !/WebGPU/.test(p))).toEqual([]);
  });

test("an invalid site: a typed error that names the field", async ({
  page,
}) => {
  await installProbes(page);
  await openDive(page);
  const bad = structuredClone(minimal.site) as {
    terrain: { sand: { depth: number } };
  };
  bad.terrain.sand.depth = 900;
  const error = await failure(page, { site: bad, entries: [] });
  expect(error).toMatchObject({ name: "DiveError", code: "invalid-site" });
  expect(error!.message).toContain("terrain.sand.depth");
  await expect(page.locator("#msg")).toBeVisible();
  await expect(page.locator("#msg")).toHaveText(
    "Could not start: " + error!.message,
  );
  expect(await held(page)).toEqual(NOTHING);
  // Not a bundle at all, no site, and a fault only found while the reef is built.
  for (const not of [null, minimal.site, { site: minimal.site }])
    expect(await failure(page, not)).toMatchObject({ code: "invalid-bundle" });
  expect(await failure(page, { site: null, entries: [] })).toMatchObject({
    code: "invalid-site",
  });
  const buried = {
    ...(minimal.site as object),
    start: { x: 0, z: 0, depth: 12, yaw: 0, pitch: 0 },
  };
  expect(await failure(page, { site: buried, entries: [] })).toMatchObject({
    code: "invalid-site",
    message: expect.stringContaining("start: is inside the rock"),
  });
  expect(await held(page)).toEqual(NOTHING);
});

test("the host is told of species the dive cannot use", async ({ page }) => {
  const g = guard(page);
  await openDive(page);
  const broken = entryJson("black-marlin");
  delete broken.size;
  const bundle: DiveBundle = {
    site: {
      ...(minimal.site as object),
      species: [{ id: "black-marlin" }, { id: "nameless" }],
    },
    entries: [broken],
  };
  for (const display of ["off", "shown", "hidden"] as const) {
    await embed(page, bundle, { display });
    const notices = await heard(page, "notice");
    expect(notices.map((n) => n.code)).toEqual([
      "invalid-species",
      "species",
      "species",
    ]);
    expect(notices[0].message).toContain('"black-marlin" is invalid. size');
    expect(notices[2].message).toContain("nameless");
    if (display === "off") await expect(page.locator("#notice")).toBeHidden();
    else
      await expect(page.locator("#notice")).toContainText(notices[0].message);
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("a lost graphics device: a typed error and a readable message", async ({
  page,
}) => {
  const g = guard(page);
  await installProbes(page);
  await openDive(page);
  await embed(page, minimal);

  await page.evaluate(() => window.__probe.devices.at(-1)!.destroy());
  await busy(page, 500);
  const errors = await heard(page, "error");
  expect(errors).toHaveLength(1);
  expect(
    await page.evaluate(() => {
      const h = window.__heard.find((h) => h.type === "error")!;
      const { error } = h.event as DiveEvents["error"];
      return [error.name, error.code];
    }),
  ).toEqual(["DiveError", "device-lost"]);
  expect((await heard(page, "ended")).map((e) => e.reason)).toEqual([
    "device-lost",
  ]);
  await expect(page.locator("#msg")).toBeVisible();
  await expect(page.locator("#msg")).toHaveText(
    "The graphics device was lost. Reload to continue.",
  );
  expect(await held(page)).toEqual({ ...NOTHING, devices: 0 });

  // The same dive can load again.
  await page.evaluate((c) => window.__dives[0].load(c), minimal);
  await expect(page.locator("scuba-dive")).toHaveCount(1);

  // Lost while still loading: load() rejects.
  const code = await page.evaluate(async (c) => {
    window.__probe.loseNext = true;
    return window.__dives[0].load(c).then(
      () => "loaded",
      (e: { code: string }) => e.code,
    );
  }, minimal);
  expect(code).toBe("device-lost");
  await expect(page.locator("#msg")).toContainText("lost");
  expect(g.problems.filter((p) => !p.includes("was lost"))).toEqual([]);
});

test("two dives on one page keep apart", async ({ page }) => {
  const g = guard(page);
  await openDive(page);
  await page.evaluate(
    async (bundles) => {
      const demo = window.__demo!;
      demo.dive!.close();
      window.__dives = [];
      for (const [i, id] of ["left", "right"].entries()) {
        const element = document.createElement("div");
        element.id = id;
        element.style.cssText = `position:absolute;top:0;${id}:0;width:50%;height:100%`;
        document.body.append(element);
        const dive = demo.createDive(element, { view: "first" });
        window.__dives.push(dive);
        await dive.load(bundles[i]);
        dive.start();
      }
    },
    [rock, family],
  );
  await busy(page, 1000);
  const heading = async (side: string) =>
    parseFloat((await page.locator(`#${side} #hdg`).textContent())!);
  await expect.poll(() => heading("left")).toBeGreaterThanOrEqual(0);
  /** Degrees between two headings. */
  const turned = (a: number, b: number) =>
    Math.abs(((a - b + 540) % 360) - 180);

  /** Waits until neither dive is still swinging round from an earlier turn. */
  const settle = async () => {
    await expect
      .poll(
        async () => {
          const before = [await heading("left"), await heading("right")];
          await busy(page, 2000);
          return Math.max(
            turned(await heading("left"), before[0]),
            turned(await heading("right"), before[1]),
          );
        },
        { timeout: 40_000 },
      )
      .toBeLessThan(2);
  };

  // D turns only the dive clicked last.
  const turn = async (clicked: string, other: string, x: number) => {
    await page.mouse.click(x, 405);
    await busy(page, 500);
    // The click took the mouse and filled the screen with that dive. Give both back.
    await page.evaluate(async () => {
      document.exitPointerLock();
      if (document.fullscreenElement) await document.exitFullscreen();
    });
    await settle();
    const before = [await heading(clicked), await heading(other)];
    await page.keyboard.down("KeyD");
    await expect
      .poll(
        async () => {
          await busy(page, 200);
          return turned(await heading(clicked), before[0]);
        },
        { message: clicked, timeout: 30_000 },
      )
      .toBeGreaterThan(20);
    await page.keyboard.up("KeyD");
    expect(turned(await heading(other), before[1]), other).toBeLessThan(4);
  };
  await turn("left", "right", 360);
  await turn("right", "left", 1080);
  // Each keeps its own site and roster.
  await expect(page.locator("#left h1")).toHaveText("Richelieu Rock, Thailand");
  await expect(page.locator("#right h1")).toHaveText("Family reef");

  await page.evaluate(() => window.__dives[0].setMonth(5));
  await expect(page.locator("#left #note")).toContainText("May:");
  await expect(page.locator("#right #note")).toContainText("February:");
  // Closing one leaves the other running.
  await page.evaluate(() => window.__dives[0].close());
  await expect(page.locator("#left scuba-dive")).toHaveCount(0);
  const time = await page.locator("#right #tim").textContent();
  await busy(page, 2000);
  expect(await page.locator("#right #tim").textContent()).not.toBe(time);
  expect(await page.evaluate(() => !!window.__dive)).toBe(true);
  // The closed side can take another site while the other dives on.
  await page.evaluate(async (bundle) => {
    const dive = window.__demo!.createDive(document.getElementById("left")!);
    window.__dives[0] = dive;
    await dive.load(bundle);
    dive.start();
  }, minimal);
  await expect(page.locator("#left h1")).toHaveText("Minimal reef");
  await expect(page.locator("#right h1")).toHaveText("Family reef");
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("the README's example runs as written", async ({ page }) => {
  const readme = readFileSync(resolve(root, "README.md"), "utf8");
  const code = /<!-- example -->\s*```js\r?\n([\s\S]*?)```/.exec(readme)?.[1];
  expect(code, "the example in README.md").toBeTruthy();
  const g = guard(page);
  await openDive(page);
  await page.evaluate(
    async ([code, siteJson, speciesJson]) => {
      window.__demo!.dive!.close();
      window.__ready = undefined;
      const element = document.getElementById("dive")!;
      element.replaceChildren();
      element.id = "reef";
      const run = new Function(
        "createDive",
        "siteJson",
        "speciesJson",
        `return (async () => {\n${code as string}\nreturn dive;\n})();`,
      );
      window.__dives = [
        await run(window.__demo!.createDive, siteJson, speciesJson),
      ];
    },
    [code, rock.site, rock.entries] as const,
  );
  await page.waitForFunction(() => window.__ready === 1);
  await busy(page, 1500);
  expect(g.logs.some((l) => /^Depth \d+(\.\d)? m$/.test(l))).toBe(true);
  await page.evaluate(() => window.__dives[0].close());
  expect(g.logs).toContain("Dive ended: closed");
  expect(g.problems, "page or GPU errors").toEqual([]);
});
