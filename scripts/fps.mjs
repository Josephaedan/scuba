// Frame rate at 2560x1440: the prototype against the build. Not part of `npm test`.
//
//   npm run fps [-- --original <file>] [--query <page options>]
//
// --original compares the build with another build instead of the prototype.
// --query sets the view, such as "cam=0,-2,20,0,-0.3&t=1".
//
// Run it with nothing else using the GPU. The order is prototype, build, build, prototype, so that a machine
// that is warming up or slowing down affects both alike. The wreck site has no prototype to compare with, and
// is measured from its start point.
import { chromium } from "@playwright/test";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { startDistServer } from "./serve-dist.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distSrv = await startDistServer(resolve(root, "dist"));
const url = (file) => pathToFileURL(resolve(root, file)).href;
const option = (name) =>
  process.argv.includes(name)
    ? process.argv[process.argv.indexOf(name) + 1]
    : undefined;
const query = option("--query");
const original = {
  name: "original",
  url: url(option("--original") ?? "richelieu-rock.html"),
};
const candidate = { name: "candidate", url: `${distSrv.url}/dive.html` };

const wreck = { name: "liberty", url: `${candidate.url}?site=usat-liberty` };

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--enable-unsafe-webgpu", "--force-high-performance-gpu"],
});
for (const t of [original, candidate, candidate, original, wreck, wreck]) {
  const context = await browser.newContext({
    viewport: { width: 2560, height: 1440 },
    deviceScaleFactor: 1,
  });
  // The prototype's first frame can take a step of about -10 s, which throws its camera into open water, where
  // there is little to draw. Passing the current time to every frame keeps both pages on the same view.
  await context.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => raf(() => f(performance.now()));
  });
  const page = await context.newPage();
  await page.goto(
    // full quality throughout, so that a slow run is measured and not answered with less detail
    t.url +
      (t.url.includes("?") ? "&" : "?") +
      ["quality=full", "loading=off", query].filter(Boolean).join("&"),
  );
  await page.waitForFunction(() => window.__ready === 1, null, {
    timeout: 90_000,
  });
  // Counts frames for 4.5 s after a 1.5 s warm-up.
  const r = await page.evaluate(
    () =>
      new Promise((done) => {
        const start = performance.now(),
          times = [];
        const tick = () => {
          const now = performance.now();
          if (now - start > 1500) times.push(now);
          if (now - start < 6000) requestAnimationFrame(tick);
          else
            done({
              fps: (1000 * (times.length - 1)) / (times.at(-1) - times[0]),
              width: (
                document.querySelector("canvas") ??
                document
                  .querySelector("scuba-dive")
                  .shadowRoot.querySelector("canvas")
              ).width,
              at: window.__cam.p.map((x) => +x.toFixed(1)),
            });
        };
        tick();
      }),
  );
  console.log(
    `${t.name.padEnd(9)} ${r.fps.toFixed(1)} fps, ${r.width} px wide, camera at ${r.at}`,
  );
  await context.close();
}
await browser.close();
distSrv.close();
