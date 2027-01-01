// PROTOTYPE (issue #134): renders from the real engine with a fixed clock, so that every variant of a view shows
// the same fish in the same places.
//   node scripts/photoreal/shoot.mjs <shots.json> <out dir> [dist dir]
// shots.json: [{ "name": "reef", "query": "site=richelieu-rock&cam=...", "frames": 150, "hold": true }]
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { startDistServer } from "../serve-dist.mjs";

const [list, out, dist = "dist"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const server = await startDistServer(resolve(dist), 0);
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--enable-unsafe-webgpu", "--force-high-performance-gpu"],
});
for (const shot of JSON.parse(readFileSync(list, "utf8"))) {
  const context = await browser.newContext({
    viewport: { width: shot.width ?? 1600, height: shot.height ?? 900 },
    deviceScaleFactor: 1,
  });
  await context.addInitScript(
    ([frames, hold, zoom]) => {
      window.__zoom = zoom;
      let now = 1000,
        left = frames,
        queue = [];
      performance.now = () => now;
      window.requestAnimationFrame = (f) => queue.push(f);
      window.cancelAnimationFrame = () => {};
      const cam = new URLSearchParams(location.search).get("cam");
      window.__view = cam?.split(",").map(Number);
      window.__more = (view, n) => {
        window.__view = view;
        left = n;
        window.__done = false;
        setTimeout(pump, 4);
      };
      const pump = () => {
        if (window.__ready === 1) {
          if (left <= 0) {
            window.__done = true;
            return;
          }
          left--;
          const v = window.__view;
          if (hold && v && window.__cam) {
            window.__cam.p = v.slice(0, 3);
            window.__cam.v = window.__s.v = [0, 0, 0];
            window.__cam.yaw = window.__s.yaw = v[3];
            window.__cam.pit = window.__s.pit = v[4];
          }
        }
        now += 1000 / 60;
        const q = queue;
        queue = [];
        for (const f of q) f(now);
        setTimeout(pump, 4);
      };
      setTimeout(pump, 4);
    },
    [shot.frames ?? 150, shot.hold !== false, shot.zoom ?? 1],
  );
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error" || /GPU|WGSL|shader/i.test(m.text()))
      problems.push(m.text().slice(0, 600));
  });
  await page.goto(
    `${server.url}/dive.html?quality=full&loading=off&hud=0&dive=0&view=first&current=off&${shot.query}`,
  );
  await page
    .waitForFunction(() => window.__done === true, null, {
      timeout: 60_000,
      polling: 250,
    })
    .catch(() => problems.push("never finished"));
  const state = await page.evaluate(() => ({
    ready: window.__ready,
    done: window.__done,
    t: window.__dive?.().time,
    msg: document.querySelector("#msg")?.textContent,
  }));
  if (problems.length) console.log(shot.name, "state", JSON.stringify(state));
  for (const [i, view] of (shot.views ?? [{ name: shot.name }]).entries()) {
    if (i) {
      await page.evaluate(([c, n]) => window.__more(c, n), [view.cam, shot.frames ?? 40]);
      await page.waitForFunction(() => window.__done === true, null, { timeout: 60_000, polling: 100 });
    }
    await page.screenshot({ path: `${out}/${view.name}.png` });
  }
  console.log(shot.name, problems.length ? problems.slice(0, 5) : "ok");
  await context.close();
}
await browser.close();
server.close();
