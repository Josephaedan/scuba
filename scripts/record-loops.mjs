// Records short looping WebM videos of our own 3D animal models from dist/dive.html.
// Always run through gpu.sh so only one GPU job runs at a time.
// Usage: node scripts/record-loops.mjs [--ids id1,id2,...]
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const outDir = path.join(root, "public", "atlas-data", "loops");
fs.mkdirSync(outDir, { recursive: true });

// Default set: most-seen iconic animals with their own 3D entries across the three dive sites.
const DEFAULT_TARGETS = [
  ["emperor-angelfish", "usat-liberty", "emperor-angelfish"],
  ["plectorhinchus-vittatus", "usat-liberty", "plectorhinchus-vittatus"],
  ["coral-grouper", "usat-liberty", "coral-grouper"],
  ["amphiprion-clarkii", "usat-liberty", "amphiprion-clarkii"],
  ["ocellaris-anemonefish", "usat-liberty", "ocellaris-anemonefish"],
  ["moorish-idol", "usat-liberty", "moorish-idol"],
  ["blackspotted-puffer", "usat-liberty", "blackspotted-puffer"],
  ["giant-trevally", "richelieu-rock", "giant-trevally"],
  ["indian-lionfish", "richelieu-rock", "indian-lionfish"],
  ["longfin-batfish", "richelieu-rock", "longfin-batfish"],
  ["bigeye-trevally", "darwin-arch", "bigeye-trevally"],
  ["scarus-rubroviolaceus", "darwin-arch", "scarus-rubroviolaceus"],
];

const FRAMES = 72; // 3 s at 24 fps (or 6 s at 12 fps -> crisp 24 fps with crossfade loop)
const CROSSFADE = 10;
const diveHref = pathToFileURL(path.join(root, "dist", "dive.html")).href;

const idsArg = process.argv.find((a) => a.startsWith("--ids="));
const filterIds = idsArg ? new Set(idsArg.slice(6).split(",")) : null;
const targets = filterIds
  ? DEFAULT_TARGETS.filter(([id]) => filterIds.has(id))
  : DEFAULT_TARGETS;

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--enable-unsafe-webgpu", "--force-high-performance-gpu"],
});

try {
  for (const [id, site, fishQuery] of targets) {
    const outPath = path.join(outDir, `${id}.webm`);
    const page = await browser.newPage({
      viewport: { width: 1040, height: 620 },
    });
    try {
      await page.addInitScript(() => {
        const raf = requestAnimationFrame.bind(window);
        let q = [];
        window.__hold = false;
        let t0 = 0;
        window.requestAnimationFrame = (f) =>
          window.__hold
            ? q.push(f)
            : raf((t) => {
                t0 = t;
                f(t);
              });
        window.__step = (ms) => {
          t0 += ms;
          const l = q;
          q = [];
          l.forEach((f) => f(t0));
        };
      });
      await page.goto(
        `${diveHref}?site=${site}&fish=${fishQuery}&hud=0&view=first&quality=full&schedule=off&t=20`,
        { waitUntil: "domcontentloaded" },
      );
      await page.waitForFunction(() => window.__ready === 1, null, {
        timeout: 60_000,
      });
      await page.evaluate(() => {
        if (window.__show) {
          window.__show.ang = 0; // face RIGHT
        }
      });
      await page.waitForTimeout(1800);
      await page.evaluate(() => {
        window.__hold = true;
      });
      await page.waitForTimeout(150);

      const frames = [];
      for (let i = 0; i < FRAMES; i++) {
        await page.evaluate(
          ([i, n]) => {
            if (window.__show) {
              window.__show.ang = 0.08 * Math.sin((2 * Math.PI * i) / n);
            }
            window.__step(1000 / 24);
          },
          [i, FRAMES],
        );
        const buf = await page.screenshot({
          clip: { x: 255, y: 140, width: 520, height: 330 },
          type: "jpeg",
          quality: 84,
        });
        frames.push("data:image/jpeg;base64," + buf.toString("base64"));
      }

      const b64 = await page.evaluate(
        async ([F, K]) => {
          const im = await Promise.all(
            F.map(async (u) =>
              createImageBitmap(await (await fetch(u)).blob()),
            ),
          );
          const c = document.createElement("canvas");
          c.width = im[0].width;
          c.height = im[0].height;
          const x = c.getContext("2d");
          const N = im.length - K;
          x.drawImage(im[K], 0, 0);
          const r = new MediaRecorder(c.captureStream(24), {
            mimeType: "video/webm;codecs=vp9",
            videoBitsPerSecond: 1_200_000,
          });
          const q = [];
          r.ondataavailable = (e) => q.push(e.data);
          const done = new Promise((z) => (r.onstop = z));
          r.start();
          const t0 = performance.now();
          for (let i = 0; i < N; i++) {
            x.globalAlpha = 1;
            x.drawImage(im[i + K], 0, 0);
            const a = i - (N - K);
            if (a >= 0) {
              x.globalAlpha = (a + 1) / (K + 1);
              x.drawImage(im[a], 0, 0);
            }
            while (performance.now() - t0 < ((i + 1) * 1000) / 24) {
              await new Promise(requestAnimationFrame);
            }
          }
          r.stop();
          await done;
          const u = new Uint8Array(await new Blob(q).arrayBuffer());
          let s = "";
          for (let i = 0; i < u.length; i += 8192) {
            s += String.fromCharCode(...u.subarray(i, i + 8192));
          }
          return btoa(s);
        },
        [frames, CROSSFADE],
      );
      fs.writeFileSync(outPath, Buffer.from(b64, "base64"));
      console.log(
        "recorded",
        `${id}.webm`,
        `${(fs.statSync(outPath).size / 1024).toFixed(0)} KB`,
      );
    } catch (e) {
      console.log("skipped", id, e.message);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
