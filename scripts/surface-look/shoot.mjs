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
  // single corals: the camera goes to the largest few of each kind, straight out from where they stand
  for (const id of shot.specimens ?? []) {
    const cams = await page.evaluate((id) => {
      const all = window.__stands.filter((o) => o.id === id && o.p[1] < -3 && o.l[1] > 0.5).sort((a, b) => b.s - a.s).filter((o) => {
        // nothing large between the camera and the coral
        const h = Math.hypot(o.u[0], o.u[2]) || 1, far = o.s * 1.5 + 0.35, w = [(o.u[0] / h) * 0.95, 0.3, (o.u[2] / h) * 0.95];
        return !window.__stands.some((b) => b !== o && [0.6, 0.8, 1, 1.2].some((t) => {
          const c = o.p.map((x, i) => x + o.u[i] * o.s * 0.4 + w[i] * far * t);
          return Math.hypot(b.p[0] + b.u[0] * b.s * 0.5 - c[0], b.p[1] + b.u[1] * b.s * 0.5 - c[1], b.p[2] + b.u[2] * b.s * 0.5 - c[2]) < b.s * 0.75 + 0.1;
        }));
      });
      return [0.05, 0.2, 0.45].map((q) => all[Math.floor(all.length * q)]).filter(Boolean).map((o) => {
        const h = Math.hypot(o.u[0], o.u[2]) || 1, far = o.s * 1.5 + 0.35,
          w = [(o.u[0] / h) * 0.95, 0.3, (o.u[2] / h) * 0.95],
          mid = o.p.map((x, i) => x + o.u[i] * o.s * 0.4),
          p = mid.map((x, i) => x + w[i] * far), to = mid.map((x, i) => x - p[i]), R = Math.hypot(...to);
        return [...p, Math.atan2(to[0], -to[2]), Math.asin(to[1] / R)];
      });
    }, id);
    for (const [i, cam] of cams.entries()) {
      await page.evaluate(([c, n]) => window.__more(c, n), [cam, 25]);
      await page.waitForFunction(() => window.__done === true, null, { timeout: 60_000, polling: 100 });
      await page.screenshot({ path: `${out}/${shot.name}-${id}-${i}.png` });
    }
  }
  console.log(shot.name, problems.length ? problems.slice(0, 5) : "ok");
  await context.close();
}
await browser.close();
server.close();
