// The public interface, driven on the built demo page: events, month and time slot, closing, repeated
// loads, failures and the README's example.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Dive, DiveEvents, DiveOptions } from "../src/app/dive";
import type { DiveBundle } from "../src/species/bundle";
import { entryJson } from "./entries";
import { busy, guard, lookAtFish, openDive, openFast, target } from "./helpers";
import { held, installProbes, NOTHING } from "./probes";

const root = resolve(import.meta.dirname, "..");
const siteFile = (id: string): unknown =>
  JSON.parse(readFileSync(resolve(root, `sites/${id}.json`), "utf8"));
const rockSite = siteFile("richelieu-rock") as { species: { id: string }[] };
/** Richelieu Rock with every species it lists. */
const rock: DiveBundle = {
  site: rockSite,
  // a few species wear their family's look, and have no entry
  entries: rockSite.species.flatMap((s) =>
    "family" in s ? [] : [entryJson(s.id)],
  ),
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
    __prevented?: boolean;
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
  await openFast(page);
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

test("a listener that sets another time slot leaves no one with the old one", async ({
  page,
}) => {
  await openFast(page);
  const got = await page.evaluate(() => {
    const element = document.createElement("div");
    const dive = window.__demo!.createDive(element);
    const second: string[] = [];
    dive.on("timeSlot", (e) => {
      if (e.timeSlot === "night") dive.setTimeSlot("earlyMorning");
    });
    dive.on("timeSlot", (e) => second.push(e.timeSlot));
    dive.setTimeSlot("night");
    const slot = dive.timeSlot;
    dive.close();
    return { second, slot };
  });
  expect(got).toEqual({ second: ["earlyMorning"], slot: "earlyMorning" });
});

test("the host switches month and time slot", async ({ page }) => {
  const g = guard(page);
  await openFast(page);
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
  await page.locator("#menu-btn").click();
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
  await openFast(page);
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
  expect(before.pointerLock, "pointer lock after the click").toBe(true);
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

test("a close while the ground is being painted leaves nothing behind", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page);
  const got = await page.evaluate(async (bundle) => {
    const demo = window.__demo!;
    demo.dive?.close();
    // Holds the painting back until told.
    const compile = GPUDevice.prototype.createComputePipelineAsync;
    let go = () => {};
    const held = new Promise<void>((r) => (go = r));
    GPUDevice.prototype.createComputePipelineAsync = async function (d) {
      await held;
      return compile.call(this, d);
    };
    const element = document.getElementById("dive")!;
    const dive = demo.createDive(element);
    let ended = 0;
    dive.on("ended", () => ended++);
    let settled = false;
    const loading = dive.load(bundle).then((site) => {
      settled = true;
      return site;
    });
    while (!window.__surfaces) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 200));
    const waited = !settled;
    dive.close();
    go();
    const site = await loading;
    await new Promise((r) => setTimeout(r, 300));
    GPUDevice.prototype.createComputePipelineAsync = compile;
    return {
      waited,
      site,
      ended,
      children: element.childElementCount,
      hooks: "__surfaces" in window,
    };
  }, minimal);
  expect(got).toEqual({
    waited: true,
    site: null,
    ended: 0,
    children: 0,
    hooks: false,
  });
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("six loads and closes leave memory steady", async ({ page }) => {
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
  const counts: { nodes: number; jsEventListeners: number }[] = [];
  const heaps: number[] = [];
  /** The probe keeps every device for other tests to destroy. Here that would keep each one's listeners. */
  const forgetDevices = () =>
    page.evaluate(() => {
      window.__probe.devices.length = 0;
      window.__probe.destroyedDevices = 0;
    });
  for (let i = 0; i < 6; i++) {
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
    await forgetDevices();
    // A collection can come a moment late. A dive that is really kept never drops below this.
    // What stays is the page itself, its code and species entries, which grow with what the sites list.
    let mb = 0;
    await expect
      .poll(async () => (mb = await heap()), {
        message: `cycle ${i + 1}: MB after closing`,
        timeout: 20_000,
      })
      .toBeLessThan(20);
    heaps.push(mb);
    // The DOM nodes and listeners the browser still has, after the collection above.
    const { nodes, jsEventListeners } = await cdp.send("Memory.getDOMCounters");
    counts.push({ nodes, jsEventListeners });
    console.log(
      `cycle ${i + 1}: ${nodes} DOM nodes, ${jsEventListeners} listeners`,
    );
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
  // And no DOM node or listener is left from any cycle.
  for (const c of counts.slice(2)) expect(c).toEqual(counts[1]);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("loading one site after another into a dive keeps nothing of the old ones", async ({
  page,
}) => {
  // Without a close in between, as a page that switches sites does. A removed dive's part of the page can be
  // held by the browser for a while, and must then hold nothing of the dive.
  await openFast(page);
  await embed(page, minimal);
  const cdp = await page.context().newCDPSession(page);
  const heap = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    const h = await cdp.send("Runtime.getHeapUsage");
    const { backingStorageSize = 0 } = h as { backingStorageSize?: number };
    return (h.usedSize + backingStorageSize) / 1e6;
  };
  const again = async () => {
    await page.evaluate(async (bundle) => {
      await window.__dives[0].load(bundle);
      window.__dives[0].start();
      await new Promise((r) => setTimeout(r, 500));
    }, minimal);
  };
  await again();
  const first = await heap();
  for (let i = 0; i < 3; i++) await again();
  // a kept minimal dive is over 200 MB
  await expect
    .poll(async () => (await heap()) - first, {
      message: "MB more after three more loads",
      timeout: 20_000,
    })
    .toBeLessThan(50);
});

test("a closed dive that had lost the graphics device keeps nothing, though the page keeps its error", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const request = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...a) {
      const dev = await request.apply(this, a);
      (window as unknown as { __lose: () => void }).__lose = () =>
        dev.destroy();
      return dev;
    };
  });
  await openFast(page);
  await embed(page, rock);
  const cdp = await page.context().newCDPSession(page);
  const heap = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    const h = await cdp.send("Runtime.getHeapUsage");
    const { backingStorageSize = 0 } = h as { backingStorageSize?: number };
    return (h.usedSize + backingStorageSize) / 1e6;
  };
  expect(await heap(), "MB while open").toBeGreaterThan(100);
  await page.evaluate(() => {
    const w = window as unknown as { __lose?: () => void };
    w.__lose!();
    delete w.__lose;
  });
  await expect
    .poll(() =>
      page.evaluate(() => window.__heard.some((h) => h.type === "error")),
    )
    .toBe(true);
  // until then its message and its buttons are still on the page
  await page.evaluate(() => window.__dives[0].close());
  await expect
    .poll(heap, { message: "MB after closing", timeout: 20_000 })
    .toBeLessThan(40);
});

test("a dive closed while its rock scans are still arriving keeps none of them", async ({
  page,
}) => {
  await installProbes(page);
  await openFast(page);
  await page.evaluate(() => {
    window.__demo!.dive?.close();
    window.__dives?.forEach((d) => d.close());
  });
  expect(await held(page)).toEqual(NOTHING);
  // The pictures are held back until the dive is closed, and the last one for good: what came before it must not
  // wait for it.
  let asked = 0,
    send = () => {};
  const closed = new Promise<void>((r) => (send = r));
  await page.route(/-(shade|height)[^/]*\.webp/, async (route) => {
    if (++asked === 12) return;
    await closed;
    await route.continue();
  });
  await page.evaluate((bundle) => {
    const dive = window.__demo!.createDive(document.getElementById("dive")!);
    window.__dives = [dive];
    void dive.load(bundle);
  }, rock);
  await expect.poll(() => asked, { timeout: 20_000 }).toBe(12);
  await page.evaluate(() => {
    window.__dives[0].close();
    const w = window as unknown as { __late: number };
    w.__late = 0;
    const copy = GPUQueue.prototype.copyExternalImageToTexture;
    GPUQueue.prototype.copyExternalImageToTexture = function (...a) {
      w.__late++;
      copy.apply(this, a);
    };
  });
  send();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __late: number }).__late),
    )
    .toBe(11);
  expect(await held(page)).toEqual(NOTHING);
});

test("the first frame waits for the card to have met each shader, and closing meanwhile keeps nothing", async ({
  page,
}) => {
  const g = guard(page);
  await installProbes(page);
  await openFast(page);
  // The card is made to take its time from the start of the dive.
  const start = () =>
    page.evaluate(() => {
      const w = window as unknown as { __done: () => void; __waits: number };
      const real = GPUQueue.prototype.onSubmittedWorkDone;
      w.__waits = 0;
      const held = new Promise<void>((r) => (w.__done = r));
      GPUQueue.prototype.onSubmittedWorkDone = async function () {
        w.__waits++;
        await held;
        GPUQueue.prototype.onSubmittedWorkDone = real;
        return undefined;
      };
      window.__ready = undefined;
      window.__dives[0].start();
    });
  const waits = () =>
    page.evaluate(() => (window as unknown as { __waits: number }).__waits);
  const done = () =>
    page.evaluate(() => (window as unknown as { __done: () => void }).__done());

  await embed(page, rock, {}, false);
  await start();
  await expect.poll(waits).toBe(1);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__ready)).toBeUndefined();
  await done();
  await expect.poll(() => page.evaluate(() => window.__ready)).toBe(1);

  await embed(page, rock, {}, false);
  await start();
  await expect.poll(waits).toBe(1);
  await page.evaluate(() => window.__dives[0].close());
  await done();
  await page.waitForTimeout(300);
  expect(await held(page)).toEqual(NOTHING);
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
        small: window.__macro.animals.map((a) => [a.n, a.z, a.home]),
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
  // the small animals are kept apart from the fish
  const small = new Set(second.small.map(([n]) => n));
  expect(small.size).toBe(31);
  expect(second.species).toHaveLength(rockSite.species.length - small.size);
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
  await openFast(page);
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
  await openFast(page);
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

  // Lost while compiling, so that a compile fails too: the lost device is still what load() names.
  const compiling = await page.evaluate(async (c) => {
    const real = GPUDevice.prototype.createRenderPipelineAsync;
    GPUDevice.prototype.createRenderPipelineAsync = async function () {
      this.destroy();
      await this.lost;
      await new Promise((r) => setTimeout(r, 50));
      throw new Error("compile failed");
    };
    const out = await window.__dives[0].load(c).then(
      () => "loaded",
      (e: { code: string }) => e.code,
    );
    GPUDevice.prototype.createRenderPipelineAsync = real;
    return out;
  }, minimal);
  expect(compiling).toBe("device-lost");
  expect(g.problems.filter((p) => !p.includes("was lost"))).toEqual([]);
});

test("slow frames do not bring depth events closer together", async ({
  page,
}) => {
  await openDive(page);
  await embed(page, minimal, { display: "off" }, false);
  // Runs before the dive in each frame, and holds up those in which a depth event falls due.
  await page.evaluate(() => {
    const hold = () => {
      requestAnimationFrame(hold);
      const last = window.__heard.findLast((h) => h.type === "depth"),
        start = performance.now();
      if (last && start - last.at > 440)
        while (performance.now() - start < 330);
    };
    requestAnimationFrame(hold);
    window.__dives[0].start();
  });
  await page.keyboard.down("Space");
  await busy(page, 6000);
  await page.keyboard.up("Space");
  const depths = await heard(page, "depth");
  expect(depths.length).toBeGreaterThan(3);
  depths
    .slice(1)
    .forEach((d, i) =>
      expect(d.at - depths[i].at, "ms between depth events").toBeGreaterThan(
        450,
      ),
    );
});

test("two dives on one page keep apart", async ({ page }) => {
  const g = guard(page);
  await openFast(page);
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
  await openFast(page);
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

test("a listener that throws, closes or loads again", async ({ page }) => {
  const g = guard(page);
  await openFast(page);
  await embed(page, minimal, { display: "off" }, false);

  // A fault in one listener leaves the others and the dive alone.
  const after = await page.evaluate(() => {
    const dive = window.__dives[0];
    let heard = "";
    dive.on("timeSlot", () => {
      throw new Error("listener fault");
    });
    dive.on("timeSlot", ({ timeSlot }) => (heard = timeSlot));
    dive.setTimeSlot("night");
    return heard;
  });
  expect(after).toBe("night");
  await expect.poll(() => g.problems).toEqual(["pageerror: listener fault"]);
  g.problems.length = 0;

  // A listener removed by an earlier one, alone or with all the rest by close(), is not called.
  const skipped = await page.evaluate(() => {
    const dive = window.__dives[0];
    const order: string[] = [];
    let off = () => {};
    const first = dive.on("timeSlot", () => {
      order.push("removes one");
      off();
    });
    off = dive.on("timeSlot", () => order.push("removed"));
    dive.setTimeSlot("afternoon");
    first();
    dive.on("timeSlot", () => {
      order.push("closes");
      dive.close();
    });
    dive.on("timeSlot", () => order.push("after close"));
    dive.setTimeSlot("night");
    return order;
  });
  expect(skipped).toEqual(["removes one", "closes"]);
  g.problems.length = 0; // the listener that throws was still listening

  /** Two depth listeners, the first of which does `act`. Returns everything heard, in order. */
  const interrupt = (act: "close" | "load") =>
    page.evaluate(
      async ([bundle, act]) => {
        window.__dives.forEach((d) => d.close());
        const dive = window.__demo!.createDive(
          document.getElementById("dive")!,
          { display: "off" },
        );
        window.__dives = [dive];
        const order: string[] = [];
        let acted = false;
        dive.on("depth", () => {
          order.push("first depth");
          if (acted) return;
          acted = true;
          if (act === "close") dive.close();
          else void dive.load(bundle as DiveBundle);
        });
        dive.on("depth", () => order.push("second depth"));
        dive.on("ended", ({ reason }) => order.push(reason));
        await dive.load(bundle as DiveBundle);
        dive.start();
        const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
        for (let i = 0; i < 500 && !/closed|replaced/.test(order.join()); i++)
          await sleep(20);
        await sleep(1000); // anything that should not follow has had time to

        return order;
      },
      [minimal, act] as const,
    );
  expect(await interrupt("close")).toEqual(["first depth", "closed"]);
  expect(await interrupt("load")).toEqual(["first depth", "replaced"]);

  // Closing in answer to the end of a dive does not keep that end from the others.
  const ends = await page.evaluate(
    async ([bundle]) => {
      const dive = window.__demo!.createDive(document.getElementById("dive")!);
      window.__dives.push(dive);
      const order: string[] = [];
      dive.on("ended", () => {
        order.push("first");
        dive.close();
      });
      dive.on("ended", () => order.push("second"));
      await dive.load(bundle);
      const site = await dive.load(bundle);
      return { order, site };
    },
    [minimal] as const,
  );
  expect(ends).toEqual({ order: ["first", "second"], site: null });
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("after a lost device, the error listener may close or load again", async ({
  page,
}) => {
  const g = guard(page);
  await installProbes(page);
  await openDive(page);
  for (const act of ["close", "load"] as const) {
    await embed(page, minimal, {}, false);
    const order = await page.evaluate(
      async ([bundle, act]) => {
        const dive = window.__dives[0];
        const order: string[] = [];
        dive.on("ended", ({ reason }) => order.push("ended " + reason));
        dive.on("error", () => {
          order.push("error");
          if (act === "close") dive.close();
          else
            void dive
              .load(bundle as DiveBundle)
              .then((site) => order.push("loaded " + site?.id));
        });
        window.__probe.devices.at(-1)!.destroy();
        const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
        for (let i = 0; i < 500 && order.length < (act === "load" ? 3 : 2); i++)
          await sleep(20);
        await sleep(500); // anything that should not follow has had time to
        return order;
      },
      [minimal, act] as const,
    );
    expect(order, act).toEqual([
      "ended device-lost",
      "error",
      ...(act === "load" ? ["loaded minimal"] : []),
    ]);
  }
  expect(g.problems.filter((p) => !p.includes("was lost"))).toEqual([]);
});

test("the lost message stays when the device goes as the dive starts", async ({
  page,
}) => {
  await installProbes(page);
  await openDive(page);
  await embed(page, minimal, {}, false);
  // As soon as the first frames are out, while the "Ready" message is still fading.
  await page.evaluate(async () => {
    window.__dives[0].start();
    while (window.__ready !== 1) await new Promise((r) => setTimeout(r, 5));
    window.__probe.devices.at(-1)!.destroy();
  });
  await busy(page, 900);
  await expect(page.locator("#msg")).toBeVisible();
  await expect(page.locator("#msg")).toContainText("lost");
});

test("a frame that throws ends the dive and says why", async ({ page }) => {
  const g = guard(page);
  await installProbes(page);
  await openFast(page);
  await embed(page, minimal);
  await page.evaluate(() =>
    // Every frame reads the page's zoom.
    Object.defineProperty(window, "__zoom", {
      configurable: true,
      get: () => {
        throw new Error("broken frame");
      },
    }),
  );
  await expect
    .poll(async () => (await busy(page, 200), heard(page, "ended")))
    .toHaveLength(1);
  expect((await heard(page, "ended")).map((e) => e.reason)).toEqual(["failed"]);
  expect(
    await page.evaluate(() =>
      window.__heard.flatMap((h) =>
        h.type === "error"
          ? [[(h.event as DiveEvents["error"]).error.code]]
          : [],
      ),
    ),
  ).toEqual([["failed"]]);
  await expect(page.locator("#msg")).toHaveText(
    "The dive stopped: broken frame",
  );
  await expect(page.locator("#msg")).toBeVisible();
  expect(await held(page)).toEqual(NOTHING);
  expect(g.problems).toEqual(["console.error: The dive stopped: broken frame"]);

  // The same dive can load and run again.
  await page.evaluate(async (bundle) => {
    Reflect.deleteProperty(window, "__zoom");
    window.__ready = undefined;
    await window.__dives[0].load(bundle);
    window.__dives[0].start();
  }, minimal);
  await page.waitForFunction(() => window.__ready === 1);
});

test("a failure part way through loading leaves nothing behind", async ({
  page,
}) => {
  await installProbes(page);
  await openDive(page);
  await page.evaluate(() => window.__demo!.dive!.close());

  // The device exists, but the canvas cannot be set up for it.
  for (const how of ["no context", "configure throws"] as const) {
    const code = await page.evaluate(
      async ([bundle, how]) => {
        const canvas = HTMLCanvasElement.prototype;
        const get = canvas.getContext;
        const configure = GPUCanvasContext.prototype.configure;
        if (how === "no context")
          canvas.getContext = (() => null) as typeof get;
        else
          GPUCanvasContext.prototype.configure = () => {
            throw new Error("cannot configure");
          };
        const dive = window.__demo!.createDive(
          document.getElementById("dive")!,
        );
        window.__dives = [dive];
        try {
          await dive.load(bundle as DiveBundle);
          return "loaded";
        } catch (e) {
          return (e as { code: string }).code;
        } finally {
          canvas.getContext = get;
          GPUCanvasContext.prototype.configure = configure;
        }
      },
      [minimal, how] as const,
    );
    expect(code, how).toBe("failed");
    expect(await page.evaluate(() => window.__probe.devices.length)).toBe(
      how === "no context" ? 2 : 3,
    );
    expect(await held(page), how).toEqual(NOTHING);
    await page.evaluate(() => window.__dives[0].close());
  }

  // Late in the build, when the reef, the fish and the schools are already on the device.
  const late = await page.evaluate(
    async ([bundle]) => {
      const matchMedia = window.matchMedia;
      let buffers = 0;
      window.matchMedia = () => {
        buffers = window.__probe.buffers.size;
        throw new Error("late failure");
      };
      const dive = window.__demo!.createDive(document.getElementById("dive")!);
      window.__dives = [dive];
      const message = await dive.load(bundle).then(
        () => "loaded",
        (e: Error) => e.message,
      );
      window.matchMedia = matchMedia;
      return { buffers, message };
    },
    [rock] as const,
  );
  expect(late.message).toBe("late failure");
  expect(late.buffers).toBeGreaterThan(100);
  expect(await held(page)).toEqual(NOTHING);
  expect(await page.evaluate(() => "__zoo" in window)).toBe(false);
  await expect(page.locator("#msg")).toHaveText(
    "Could not start: late failure",
  );
});

test("values the dive does not know are refused, and nothing changes after close", async ({
  page,
}) => {
  await openFast(page);
  const got = await page.evaluate(() => {
    const element = document.getElementById("dive")!;
    const thrown = (f: () => unknown) => {
      try {
        f();
        return "nothing";
      } catch (e) {
        return (e as Error).name + ": " + (e as Error).message;
      }
    };
    const noon = "noon" as "night";
    const dive = window.__demo!.createDive(element);
    let events = 0;
    dive.on("timeSlot", () => events++);
    const open = [
      thrown(() => window.__demo!.createDive(element, { timeSlot: noon })),
      thrown(() => dive.setTimeSlot(noon)),
      thrown(() => dive.start()),
    ];
    const state = () => [dive.month, dive.timeSlot, events];
    const before = state();
    dive.close();
    const closed = [
      thrown(() => dive.setMonth(7)),
      thrown(() => dive.setMonth(13)),
      thrown(() => dive.setTimeSlot("night")),
      thrown(() => dive.setTimeSlot(noon)),
      thrown(() => dive.start()),
    ];
    return { open, before, closed, after: state() };
  });
  expect(got.open[0]).toContain("RangeError: timeSlot must be one of");
  expect(got.open[1]).toContain("RangeError: timeSlot must be one of");
  expect(got.open[2]).toContain("No site is loaded.");
  expect(got.before).toEqual([2, "afternoon", 0]);
  expect(got.closed.slice(0, 4)).toEqual(Array(4).fill("nothing"));
  expect(got.closed[4]).toContain("No site is loaded.");
  expect(got.after).toEqual(got.before);
});

/**
 * Makes the demo page an ordinary scrolling page: the dive in a focusable wrapper, then a text field, a
 * <summary> and plenty of space below.
 */
const hostPage = (page: Page) =>
  page.evaluate(() => {
    const style = document.createElement("style");
    style.textContent =
      "html,body{height:auto!important;overflow:auto!important}#dive{height:400px!important}";
    document.head.append(style);
    const element = document.getElementById("dive")!;
    const wrapper = document.createElement("main");
    wrapper.tabIndex = -1;
    element.before(wrapper);
    wrapper.append(element);
    document.body.insertAdjacentHTML(
      "beforeend",
      '<input id="field"><details><summary>More</summary>text</details><div style="height:3000px"></div>',
    );
  });

/** Presses a key and says whether the dive took it, and whether the page was left to act on it. */
async function press(page: Page, key: string) {
  await page.evaluate(() => {
    window.__K.Space = window.__K.KeyW = window.__K.KeyS = 0;
    addEventListener(
      "keydown",
      (e) => (window.__prevented = e.defaultPrevented),
      { once: true },
    );
  });
  await page.keyboard.down(key);
  const result = await page.evaluate(
    (key) => ({ dive: !!window.__K[key], prevented: !!window.__prevented }),
    key,
  );
  await page.keyboard.up(key);
  return result;
}

test("a host page keeps its keyboard until the dive is clicked", async ({
  page,
}) => {
  const g = guard(page);
  await openFast(page);
  await hostPage(page);
  await embed(page, minimal);
  // Chrome scrolls what it last drew: a key pressed before the changed page is on screen moves nothing.
  await page.evaluate(
    () =>
      new Promise((drawn) =>
        requestAnimationFrame(() => requestAnimationFrame(drawn)),
      ),
  );
  const pageTop = () => page.evaluate(() => scrollY);
  const toTop = () => page.evaluate(() => scrollTo(0, 0));

  // Nothing focused: the keys reach the dive, and Space still scrolls.
  expect(await press(page, "Space")).toEqual({ dive: true, prevented: false });
  await expect.poll(pageTop).toBeGreaterThan(0);
  await toTop();

  // A control of the page has the keys to itself.
  await page.locator("summary").focus();
  expect(await press(page, "Space")).toEqual({ dive: false, prevented: false });
  await expect(page.locator("details")).toHaveAttribute("open", "");
  await page.locator("#field").focus();
  await page.keyboard.type("wasd v");
  await expect(page.locator("#field")).toHaveValue("wasd v");
  expect(await press(page, "KeyW")).toEqual({ dive: false, prevented: false });
  await expect(page.locator("#bv")).toHaveText("Third person");

  /** Clicks the dive, then gives back the mouse and the screen the click took. */
  const clickDive = async () => {
    await toTop();
    await page.mouse.click(700, 200);
    await busy(page, 500);
    await page.evaluate(async () => {
      document.exitPointerLock();
      if (document.fullscreenElement) await document.exitFullscreen();
    });
    await busy(page, 300);
    await toTop();
  };

  // Clicked, though the click focuses the page's wrapper: the keys are the diver's.
  await clickDive();
  expect(await press(page, "Space")).toEqual({ dive: true, prevented: true });
  await busy(page, 300);
  expect(await pageTop()).toBe(0);

  // Focus elsewhere gives them back, and they stay given back with nothing focused.
  await page.locator("#field").focus();
  expect(await press(page, "KeyW")).toEqual({ dive: false, prevented: false });
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  expect(await press(page, "Space")).toEqual({ dive: false, prevented: false });

  // So does a click elsewhere.
  await clickDive();
  await page.mouse.click(700, 700);
  expect(await press(page, "Space")).toEqual({ dive: false, prevented: false });
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("a dive inside a closed shadow tree takes the keys when clicked", async ({
  page,
}) => {
  const g = guard(page);
  await openFast(page);
  await page.evaluate(async (bundle) => {
    const demo = window.__demo!;
    demo.dive?.close();
    const host = document.getElementById("dive")!;
    const inner = document.createElement("div");
    inner.style.cssText = "position:absolute;inset:0";
    host.attachShadow({ mode: "closed" }).append(inner);
    const dive = demo.createDive(inner, { display: "off" });
    window.__dives = [dive];
    await dive.load(bundle);
    dive.start();
  }, minimal);
  await page.waitForFunction(() => window.__K && window.__ready === 1);
  await page.mouse.click(300, 300);
  expect(await press(page, "KeyW")).toMatchObject({ dive: true });
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("Ctrl is kept from the browser only while the dive fills the screen", async ({
  page,
}) => {
  await openFast(page);
  await hostPage(page);
  await embed(page, minimal);
  await page.mouse.click(700, 200);
  await expect
    .poll(() => page.evaluate(() => !!document.fullscreenElement))
    .toBe(true);
  const ctrlS = async () => {
    await page.keyboard.down("Control");
    const result = await press(page, "KeyS");
    await page.keyboard.up("Control");
    return result;
  };
  expect(await ctrlS()).toEqual({ dive: true, prevented: true });
  // The host's own element takes the screen instead.
  await page.evaluate(() => document.exitFullscreen());
  await expect
    .poll(() =>
      page.evaluate(() => {
        document.exitPointerLock();
        return !!document.pointerLockElement;
      }),
    )
    .toBe(false);
  await page.evaluate(() =>
    document.querySelector("details")!.requestFullscreen(),
  );
  await busy(page, 300);
  expect(await page.evaluate(() => document.fullscreenElement?.tagName)).toBe(
    "DETAILS",
  );
  // A lock the click asked for can still arrive late, and a locked dive rightly keeps Ctrl.
  await expect
    .poll(async () => {
      await page.evaluate(() => document.exitPointerLock());
      return ctrlS();
    })
    .toEqual({ dive: true, prevented: false });
});

test("the dive follows its host's size, down to nothing", async ({ page }) => {
  const g = guard(page);
  await installProbes(page);
  await openDive(page);
  await embed(page, minimal);
  const size = (width: number, height: number) =>
    page.evaluate(
      ([width, height]) => {
        const style = document.getElementById("dive")!.style;
        style.width = width + "px";
        style.height = height + "px";
      },
      [width, height],
    );
  const drawn = () =>
    page.evaluate(() => {
      const c = document.querySelector("scuba-dive")!.shadowRoot!;
      const canvas = c.querySelector("canvas")!;
      return [canvas.width, canvas.height];
    });
  for (const [width, height, pixels] of [
    [600, 300, [600, 300]],
    [0, 0, [2, 2]],
    [800, 500, [800, 500]],
  ] as const) {
    await size(width, height);
    // Frames come unevenly in headless Chrome, so wait for one rather than for a time.
    await expect
      .poll(async () => (await busy(page, 200), drawn()), {
        message: `drawn at ${width} x ${height}`,
        timeout: 30_000,
      })
      .toEqual(pixels);
    // Still running: the dive's clock moves on.
    const clock = () => page.evaluate(() => window.__dive().time);
    const then = await clock();
    await expect
      .poll(async () => (await busy(page, 200), clock()), {
        message: `frames at ${width} x ${height}`,
        timeout: 30_000,
      })
      .toBeGreaterThan(then);
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});
