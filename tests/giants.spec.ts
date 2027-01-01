// The big ocean animals: at Darwin's Arch they are all there, the hammerheads school, and each keeps out of
// rock, surface and diver, comes up to breathe, rests or grazes; rare visitors never appear in view.
import { expect, test, type Page } from "@playwright/test";
import { busy, guard, openDive, openFast, pass, target } from "./helpers";

const base = target.split("?")[0];
const at = (query = "") =>
  `${base}?site=darwin-arch&month=6&slot=afternoon${query}`;

const HERE = [
  "scalloped-hammerhead",
  "green-turtle",
  "hawksbill-turtle",
  "marine-iguana",
  "whale-shark",
  "common-bottlenose-dolphin",
  "oceanic-manta-ray",
  "caranx-melampygus",
  "aetobatus-ocellatus",
];
const VISITORS = [
  "hawksbill-turtle",
  "whale-shark",
  "common-bottlenose-dolphin",
  "oceanic-manta-ray",
];

/** Every animal that swims on its own: where it is, what it is doing, and the room round its middle. */
const animals = (page: Page) =>
  page.evaluate(() =>
    window.__t.indiv
      .filter((f) => f.F.giant)
      .map((f) => ({
        id: f.F.key,
        p: [...f.p],
        size: f.z,
        state: window.__giants.state(f)!,
        hidden: f.sched?.state === "hidden",
        room: window.__t.smp(f.p),
        eye: Math.hypot(...f.p.map((x, i) => x - window.__cam.p[i])),
      })),
  );

const direct = (
  page: Page,
  id: string,
  order: "visit" | "breathe" | "settle",
) =>
  page.evaluate(
    ([id, order]) => {
      for (const f of window.__t.indiv)
        if (f.F.key === id)
          window.__giants.direct(f, order as "visit" | "breathe" | "settle");
    },
    [id, order],
  );

/** Looks at the animals every second until `done`, or fails after `seconds`. */
async function watch(
  page: Page,
  seconds: number,
  done: (seen: Awaited<ReturnType<typeof animals>>) => boolean,
) {
  for (let s = 0; s < seconds; s++) {
    await pass(page, 1000);
    const seen = await animals(page);
    for (const a of seen) {
      if (a.hidden) continue;
      expect(a.p[1], `${a.id} is under the surface`).toBeLessThan(0);
      expect(a.room, `${a.id} is out of the rock`).toBeGreaterThan(
        a.size * 0.03,
      );
      expect(a.eye, `${a.id} is clear of the diver`).toBeGreaterThan(0.4);
    }
    if (done(seen)) return seen;
  }
  throw new Error(`not seen within ${seconds} s`);
}

test("Darwin's Arch loads in every time slot with its big animals", async ({
  page,
}) => {
  const { problems } = guard(page);
  for (const slot of ["earlyMorning", "afternoon", "night"]) {
    await openFast(page, `${base}?site=darwin-arch&slot=${slot}&month=6`);
    const zoo = await page.evaluate(() => window.__zoo.map((f) => f.key));
    expect(zoo.sort()).toEqual([...HERE].sort());
  }
  expect(problems).toEqual([]);
});

/** Lets the page's storage buffers be read back. Call before opening the dive. */
async function readableBuffers(page: Page) {
  await page.addInitScript(() => {
    const create = GPUDevice.prototype.createBuffer;
    GPUDevice.prototype.createBuffer = function (d) {
      (window as unknown as { __dev: GPUDevice }).__dev = this;
      return create.call(
        this,
        d.usage & GPUBufferUsage.STORAGE
          ? { ...d, usage: d.usage | GPUBufferUsage.COPY_SRC }
          : d,
      );
    };
  });
}

/** Where every hammerhead of the school is, its way, size and room. */
const hammerheads = (page: Page) =>
  page.evaluate(async () => {
    const dev = (window as unknown as { __dev: GPUDevice }).__dev;
    const school = window.__t.sch[0],
      out: { p: number[]; d: number[]; room: number; size: number }[] = [];
    const to = dev.createBuffer({
        size: school.bufs[0].size,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      }),
      code = dev.createCommandEncoder();
    code.copyBufferToBuffer(school.bufs[0], 0, to, 0, to.size);
    dev.queue.submit([code.finish()]);
    await to.mapAsync(GPUMapMode.READ);
    const d = new Float32Array(to.getMappedRange());
    for (let i = 0; i < d.length; i += 16) {
      const p = [d[i], d[i + 1], d[i + 2]];
      out.push({
        p,
        d: [d[i + 4], d[i + 5], d[i + 6]],
        size: d[i + 3],
        room: window.__t.smp(p),
      });
    }
    to.destroy();
    return out;
  });

test("a hundred hammerheads and more swim one way, clear of rock, surface and diver", async ({
  page,
}) => {
  await readableBuffers(page);
  await openDive(page, at("&cam=0,-18,22,0,0.4"));
  for (let look = 0; look < 6; look++) {
    await busy(page, 3000);
    const fish = await hammerheads(page);
    const diver = await page.evaluate(() => [...window.__cam.p]);
    expect(fish.length).toBeGreaterThanOrEqual(100);
    const sum = [0, 1, 2].map((k) => fish.reduce((a, f) => a + f.d[k], 0));
    expect(Math.hypot(...sum) / fish.length, "roughly one way").toBeGreaterThan(
      0.75,
    );
    for (const f of fish) {
      expect(f.p[1]).toBeLessThan(-f.size * 0.2);
      expect(f.room).toBeGreaterThan(f.size * 0.15);
      expect(Math.hypot(...f.p.map((x, i) => x - diver[i]))).toBeGreaterThan(
        0.6,
      );
    }
  }
});

test("the hammerheads pass at 15 to 20 m within sight of the start", async ({
  page,
}) => {
  await readableBuffers(page);
  await openDive(page, at());
  const start = await page.evaluate(() => [...window.__cam.p]);
  for (let look = 0; look < 3; look++) {
    await busy(page, 4000);
    const fish = await hammerheads(page),
      near = fish.filter(
        (f) => Math.hypot(...f.p.map((x, i) => x - start[i])) < 20,
      );
    expect(near.length, "within the 20 m one can see").toBeGreaterThan(25);
    const depths = fish.map((f) => -f.p[1]).sort((a, b) => a - b),
      middle = depths[depths.length >> 1];
    console.log(
      `hammerheads: ${near.length} of ${fish.length} near, depth ${depths[0].toFixed(1)} to ${depths.at(-1)!.toFixed(1)}, middle ${middle.toFixed(1)}`,
    );
    expect(middle, "the school's depth").toBeGreaterThan(15);
    expect(middle, "the school's depth").toBeLessThan(20);
  }
});

test("rare visitors come from beyond sight, and nothing appears in view", async ({
  page,
}) => {
  await openFast(page, at());
  const before = await animals(page);
  for (const a of before.filter((a) => VISITORS.includes(a.id)))
    expect(a.hidden, `${a.id} is not about at first`).toBe(true);
  for (const id of VISITORS) await direct(page, id, "visit");
  await watch(page, 20, (seen) =>
    VISITORS.every((id) => seen.some((a) => a.id === id && !a.hidden)),
  ).then((seen) => {
    for (const a of seen.filter((a) => VISITORS.includes(a.id)))
      expect(a.eye, `${a.id} arrives from far off`).toBeGreaterThan(25);
  });
});

test("dolphins and turtles come up to breathe, turtles rest, iguanas graze and swim", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await openFast(page, at("&cam=0,-16,26,0,0"));
  const first = await animals(page);
  expect(
    first.filter((a) => a.id === "marine-iguana" && a.state === "grazing")
      .length,
    "iguanas start on the rock",
  ).toBeGreaterThan(0);
  await direct(page, "common-bottlenose-dolphin", "visit");
  await watch(page, 30, (seen) =>
    seen.some((a) => a.id === "common-bottlenose-dolphin" && !a.hidden),
  );
  await direct(page, "common-bottlenose-dolphin", "breathe");
  await direct(page, "green-turtle", "breathe");
  await direct(page, "marine-iguana", "breathe");
  const up = new Set<string>();
  await watch(page, 150, (seen) => {
    for (const a of seen)
      if (a.state === "breathing" && a.p[1] > -a.size * 0.35) up.add(a.id);
    return ["common-bottlenose-dolphin", "green-turtle", "marine-iguana"].every(
      (id) => up.has(id),
    );
  });
  await direct(page, "green-turtle", "settle");
  await watch(page, 120, (seen) =>
    seen.some(
      (a) =>
        a.id === "green-turtle" &&
        a.state === "resting" &&
        a.room < a.size * 0.15,
    ),
  );
});
