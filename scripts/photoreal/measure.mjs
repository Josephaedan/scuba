// PROTOTYPE (issue #134): frame time and load time of each technique alone and together, at each quality level,
// with the current look measured before, between and after so that a busy machine affects both alike.
//   node scripts/photoreal/measure.mjs <reef|wreck> <levels, such as low,medium> <out.json> [sets, "current;water;..."]
// Frames are uncapped (no vsync), at 2560 x 1440, one at a time: the next starts when the card has finished the
// last, so that a frame's time is its own. Another program using the card only ever adds to it, so the 10th
// percentile is taken as the cost and the median is kept beside it.
// GPU=low measures on the machine's low-power (integrated) card instead; each row names the card that was used.
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { startDistServer } from "../serve-dist.mjs";

const VIEWS = {
  reef: ["richelieu-rock", [-24, -19, 18, 0.9, -0.1]],
  wreck: ["usat-liberty", [26, -13, -6, -2.3, 0]],
};
const ORDER = [
  "",
  "water",
  "light",
  "surface",
  "",
  "animals",
  "camera",
  "all",
  "best",
  "",
];
const [name, levels, out, only] = process.argv.slice(2);
const [site, view] = VIEWS[name];
const low = process.env.GPU === "low";
const SAMPLE = low ? 12_000 : 7000;
const server = await startDistServer();
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--enable-unsafe-webgpu",
    low ? "--force_low_power_gpu" : "--force_high_performance_gpu",
    "--disable-frame-rate-limit",
    "--disable-gpu-vsync",
  ],
});
const rows = [];
for (const level of levels.split(","))
  for (const flags of only
    ? only.split(";").map((f) => (f === "current" ? "" : f))
    : ORDER) {
    const context = await browser.newContext({
      viewport: { width: 2560, height: 1440 },
      deviceScaleFactor: 1,
    });
    await context.addInitScript(() => {
      const ask = GPUAdapter.prototype.requestDevice;
      let device,
        last = Promise.resolve();
      GPUAdapter.prototype.requestDevice = async function (d) {
        window.__card = `${this.info?.vendor} ${this.info?.architecture}`;
        return (device = await ask.call(this, d));
      };
      const raf = window.requestAnimationFrame.bind(window);
      window.__times = [];
      window.requestAnimationFrame = (f) =>
        raf(async () => {
          await last;
          const start = performance.now();
          if (window.__hold) window.__hold();
          f(start);
          last = device
            ? device.queue.onSubmittedWorkDone().then(() => {
                if (window.__ready === 1)
                  window.__times.push([start, performance.now() - start]);
              })
            : Promise.resolve();
        });
    });
    const page = await context.newPage();
    const problems = [];
    page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
    const row = { site: name, level, flags: flags || "current" };
    try {
      const start = Date.now();
      await page.goto(
        `${server.url}/dive.html?site=${site}&quality=${level}&loading=off&hud=0&dive=0&view=first&current=off&cam=${view}&photoreal=${flags}`,
      );
      await page.waitForFunction(() => window.__ready === 1, null, {
        timeout: 180_000,
        polling: 50,
      });
      row.loadMs = Date.now() - start;
      await page.evaluate((v) => {
        window.__hold = () => {
          window.__cam.p = v.slice(0, 3);
          window.__cam.v = window.__s.v = [0, 0, 0];
          window.__cam.yaw = window.__s.yaw = v[3];
          window.__cam.pit = window.__s.pit = v[4];
        };
      }, view);
      await page.waitForTimeout(2000);
      await page.evaluate(() => (window.__times = []));
      await page.waitForTimeout(SAMPLE);
      row.card = await page.evaluate(() => window.__card);
      const times = await page.evaluate(() =>
        window.__times.map((t) => t[1]).sort((a, b) => a - b),
      );
      const at = (q) => +times[Math.floor(q * (times.length - 1))].toFixed(2);
      row.frames = times.length;
      row.ms = at(0.1);
      row.median = at(0.5);
      row.width = await page.evaluate(
        () => document.querySelector("canvas")?.width,
      );
    } catch (e) {
      row.error = String(e).slice(0, 200);
    }
    if (problems.length) row.problem = problems[0].slice(0, 200);
    rows.push(row);
    console.log(JSON.stringify(row));
    writeFileSync(out, JSON.stringify(rows, null, 1));
    await context.close();
  }
await browser.close();
server.close();
