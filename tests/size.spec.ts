// How long each animal is: a bell curve round its species' usual length, and what the display says of the one
// animal under the crosshair.
import { expect, test } from "@playwright/test";
import {
  CUT,
  SPREAD,
  below,
  deviation,
  lengthFrom,
  lengthText,
  smallerShare,
} from "../src/wildlife/size";
import { namedStream } from "../src/maths/random";
import { busy, guard, openDive, openFast, pass, target } from "./helpers";

const base = target.split("?")[0];

test("lengths follow a normal distribution, cut off at both ends", () => {
  const rng = namedStream("sizes"),
    N = 20000,
    z = Array.from(
      { length: N },
      () => (lengthFrom(rng(), 2.5) / 2.5 - 1) / SPREAD,
    );
  const mean = z.reduce((a, b) => a + b) / N,
    sd = Math.sqrt(z.reduce((a, b) => a + (b - mean) ** 2, 0) / N);
  expect(mean).toBeCloseTo(0, 1);
  // cutting the ends off takes a little from the spread
  expect(sd).toBeGreaterThan(0.93);
  expect(sd).toBeLessThan(0.98);
  expect(Math.max(...z.map(Math.abs))).toBeLessThanOrEqual(CUT + 1e-6);
  for (const at of [-1.5, -0.5, 0, 0.5, 1.5])
    expect(z.filter((x) => x < at).length / N).toBeCloseTo(below(at), 1);
});

test("a length knows its place among its kind", () => {
  for (const u of [0.02, 0.3, 0.5, 0.9]) {
    const size = { length: lengthFrom(u, 0.2), usual: 0.2 };
    expect(smallerShare(size)).toBeCloseTo(u, 3);
  }
  expect(deviation({ length: 2.5, usual: 2.5 })).toBe(0);
  expect([2.714, 0.182, 0.0423, 0.0042].map(lengthText)).toEqual([
    "2.71 m",
    "18 cm",
    "4.2 cm",
    "4.2 mm",
  ]);
});

test("looking at one fish of a school shows its own size, and looking away takes it down", async ({
  page,
}) => {
  const { problems } = guard(page);
  await openDive(page, `${base}?site=darwin-arch&month=6&slot=afternoon`);
  await busy(page, 1500);
  // keeps the crosshair on the nearest hammerhead the diver can see, as someone following it would
  await page.evaluate(() => {
    const w = window as unknown as { __follow: boolean };
    w.__follow = true;
    const turn = () => {
      if (!w.__follow) return;
      const eye = window.__cam.p,
        far = (p: number[]) => Math.hypot(...p.map((x, i) => x - eye[i])),
        at = window
          .__schoolFish("scalloped-hammerhead")
          .map((f) => f.p)
          .filter((p) => far(p) > 2)
          .sort((a, b) => far(a) - far(b))[0];
      if (at) {
        const d = at.map((x, i) => x - window.__cam.p[i]);
        window.__cam.yaw = Math.atan2(d[0], -d[2]);
        window.__cam.pit = Math.atan2(d[1], Math.hypot(d[0], d[2]));
      }
      requestAnimationFrame(turn);
    };
    turn();
  });
  await expect(page.locator("#label b")).toHaveText("Scalloped Hammerhead", {
    timeout: 15_000,
  });
  await expect(page.locator("#size")).toBeVisible();
  await expect(page.locator("#size-length")).toHaveText(/^[1-3]\.\d\d m$/);
  await expect(page.locator("#size-share")).toHaveText(
    /^bigger than \d+% of its kind$/,
  );
  await expect(page.locator("#size-usual")).toHaveText("2.50 m");
  await page.screenshot({ path: "test-results/size-school.png" });
  await page.evaluate(() => {
    (window as unknown as { __follow: boolean }).__follow = false;
    window.__cam.pit = 0.99;
  });
  await expect(page.locator("#size")).toBeHidden();
  expect(problems).toEqual([]);
});

test("a fish on its own and a small animal show theirs, coral shows none", async ({
  page,
}) => {
  const { problems } = guard(page);
  await openFast(page, `${base}?site=richelieu-rock&fish=giant-trevally`);
  await pass(page, 1000);
  await expect(page.locator("#size-share")).toHaveText(
    "bigger than 50% of its kind",
  );
  const sizes = await page.evaluate(() =>
    window.__t.indiv
      .filter((f) => f.b !== "show")
      .map((f) => f.z / f.F.life.size),
  );
  expect(new Set(sizes).size).toBeGreaterThan(sizes.length * 0.9);
  for (const s of sizes)
    expect(Math.abs(s - 1)).toBeLessThan(CUT * SPREAD + 1e-6);
  await openFast(page, `${base}?site=richelieu-rock&coral=gorgonian`);
  await pass(page, 1000);
  await expect(page.locator("#size")).toBeHidden();
  expect(problems).toEqual([]);
});

test("the display knows where each fish of a school is, however slow the frames", async ({
  page,
}) => {
  const { problems } = guard(page);
  await page.addInitScript(() => {
    const create = GPUDevice.prototype.createBuffer;
    GPUDevice.prototype.createBuffer = function (d) {
      (window as unknown as { __dev: GPUDevice }).__dev = this;
      return create.call(this, d);
    };
    // four frames a second: the fish then swim slower than the wall clock
    const raf = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) =>
      raf(() =>
        window.__ready
          ? setTimeout(() => f(performance.now()), 250)
          : f(performance.now()),
      );
  });
  await openDive(page, `${base}?site=darwin-arch&month=6&slot=afternoon`);
  await expect
    .poll(
      () =>
        page.evaluate(() => window.__schoolFish("scalloped-hammerhead").length),
      { timeout: 20_000 },
    )
    .toBeGreaterThan(100);
  const off = await page.evaluate(async () => {
    const dev = (window as unknown as { __dev: GPUDevice }).__dev,
      told = window.__schoolFish("scalloped-hammerhead"),
      from = window.__t.sch.find((s) => s.fish.key === "scalloped-hammerhead")!
        .bufs[0],
      to = dev.createBuffer({
        size: from.size,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      }),
      en = dev.createCommandEncoder();
    en.copyBufferToBuffer(from, 0, to, 0, from.size);
    dev.queue.submit([en.finish()]);
    await to.mapAsync(GPUMapMode.READ);
    const d = new Float32Array(to.getMappedRange());
    return Math.max(
      ...told.map(({ p }, i) =>
        Math.hypot(...p.map((x, k) => x - d[i * 16 + k])),
      ),
    );
  });
  // a fish is 2.5 m long
  expect(off).toBeLessThan(0.5);
  expect(problems).toEqual([]);
});
