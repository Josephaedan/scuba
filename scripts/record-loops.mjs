// Records 6 s looping WebM videos of our own 3D animal models from dist/dive.html.
// Always run through gpu.sh 1 so only one GPU slot is used at a time.
// Usage: node scripts/record-loops.mjs [--ids=id1,id2,...] [--skip-existing] [--limit=N] [--offset=N]
import { chromium } from "@playwright/test";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const root = process.cwd();
const distDir = path.join(root, "dist");
const outDir = path.join(root, "public", "atlas-data", "loops");
fs.mkdirSync(outDir, { recursive: true });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".webm": "video/webm",
  ".svg": "image/svg+xml",
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  const filePath = path.join(distDir, urlPath === "/" ? "index.html" : urlPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end();
    return;
  }
  const ext = path.extname(filePath);
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
  });
  fs.createReadStream(filePath).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const diveHref = `http://127.0.0.1:${server.address().port}/dive.html`;
const entryIds = new Set(
  fs
    .readdirSync(path.join(root, "species"))
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/, "")),
);

// Build ordered target list: Emperor Angelfish & Whale Shark first, then every species with its own entry at the 3 sites by sightings.
function buildTargets() {
  const seen = new Set();
  const list = [];
  const add = (id, site, camQuery) => {
    if (seen.has(id) || !entryIds.has(id)) return;
    seen.add(id);
    list.push({ id, site, camQuery });
  };
  const libertyCam = "cam=22,-10,-14,-1.9,0&vis=30";
  add("emperor-angelfish", "usat-liberty", libertyCam);
  add("whale-shark", "darwin-arch", "vis=30");

  const combined = [];
  for (const site of ["usat-liberty", "richelieu-rock", "darwin-arch"]) {
    const data = JSON.parse(
      fs.readFileSync(
        path.join(root, "public", "atlas-data", "sites", `${site}.json`),
        "utf8",
      ),
    );
    for (const sp of data.species) {
      if (sp.group === "coral-anemone") continue;
      if (!entryIds.has(sp.id)) continue;
      combined.push({
        id: sp.id,
        site,
        records: sp.records ?? 0,
        camQuery: site === "usat-liberty" ? libertyCam : "vis=30",
      });
    }
  }
  combined.sort((a, b) => b.records - a.records || a.id.localeCompare(b.id));
  for (const item of combined) add(item.id, item.site, item.camQuery);
  return list;
}

const args = process.argv.slice(2);
const idsArg = args.find((a) => a.startsWith("--ids="));
const skipExisting = args.includes("--skip-existing");
const limitArg = args.find((a) => a.startsWith("--limit="));
const offsetArg = args.find((a) => a.startsWith("--offset="));
const filterIds = idsArg ? new Set(idsArg.slice(6).split(",")) : null;

let targets = buildTargets();
if (filterIds) targets = targets.filter((t) => filterIds.has(t.id));
if (skipExisting) {
  targets = targets.filter(
    (t) => !fs.existsSync(path.join(outDir, `${t.id}.webm`)),
  );
}
const offset = offsetArg ? Number(offsetArg.slice(8)) : 0;
const limit = limitArg ? Number(limitArg.slice(8)) : targets.length;
targets = targets.slice(offset, offset + limit);

// 6 s loop at 24 fps = 144 frames (+ 10 crossfade overlap frames)
const FRAMES = 154;
const CROSSFADE = 10;
const MAX_TOTAL_BYTES = 40 * 1024 * 1024;

function totalLoopBytes() {
  let sum = 0;
  for (const f of fs.readdirSync(outDir)) {
    if (f.endsWith(".webm")) sum += fs.statSync(path.join(outDir, f)).size;
  }
  return sum;
}

console.log(`Recording ${targets.length} animal loops…`);
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--enable-unsafe-webgpu", "--force-high-performance-gpu"],
});

try {
  for (const { id, site, camQuery } of targets) {
    if (totalLoopBytes() >= MAX_TOTAL_BYTES) {
      console.log("Reached 40 MB budget; stopping.");
      break;
    }
    const outPath = path.join(outDir, `${id}.webm`);
    const page = await browser.newPage({
      viewport: { width: 1040, height: 620 },
    });
    page.on("pageerror", (e) => console.log(`[${id}] pageerror:`, e.message));
    page.on("console", (m) => {
      if (m.type() === "error") console.log(`[${id}] console.error:`, m.text());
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
        `${diveHref}?site=${site}&fish=${id}&hud=0&view=first&quality=full&schedule=off&t=20&${camQuery}`,
        { waitUntil: "domcontentloaded" },
      );
      await page.waitForFunction(() => window.__ready === 1, null, {
        timeout: 75_000,
      });
      const hasShow = await page.evaluate(() => {
        if (!window.__show) return false;
        window.__show.ang = 0; // face RIGHT
        return true;
      });
      if (!hasShow) {
        console.log("skipped (no __show)", id);
        continue;
      }
      console.log(`[${id}] loaded, capturing ${FRAMES} frames…`);
      await page.waitForTimeout(1600);

      // Capture directly from the WebGPU canvas inside the page (much faster than 154 Playwright screenshots).
      const b64 = await page.evaluate(
        async ([framesCount, K]) => {
          const src =
            document
              .querySelector("scuba-dive")
              ?.shadowRoot?.querySelector("canvas") ??
            document.querySelector("canvas");
          if (!src) throw new Error("No WebGPU canvas found");
          const cx = 255,
            cy = 140,
            cw = 520,
            ch = 330;
          const out = document.createElement("canvas");
          out.width = cw;
          out.height = ch;
          const ctx = out.getContext("2d");

          // Grab cropped ImageBitmaps using a held clock stepped 1/24 s per frame
          window.__hold = true;
          const imgs = [];
          for (let i = 0; i < framesCount; i++) {
            window.__show.ang =
              0.08 * Math.sin((2 * Math.PI * i) / framesCount);
            window.__step(1000 / 24);
            // Draw immediately after stepping so WebGPU frame is still current
            const scaleX = src.width / 1040;
            const scaleY = src.height / 620;
            ctx.drawImage(
              src,
              cx * scaleX,
              cy * scaleY,
              cw * scaleX,
              ch * scaleY,
              0,
              0,
              cw,
              ch,
            );
            imgs.push(await createImageBitmap(out));
          }
          window.__hold = false;

          const N = imgs.length - K;
          ctx.drawImage(imgs[K], 0, 0);
          const rec = new MediaRecorder(out.captureStream(24), {
            mimeType: "video/webm;codecs=vp9",
            videoBitsPerSecond: 600_000,
          });
          const chunks = [];
          rec.ondataavailable = (e) => chunks.push(e.data);
          const done = new Promise((res) => (rec.onstop = res));
          rec.start();
          const t0 = performance.now();
          for (let i = 0; i < N; i++) {
            ctx.globalAlpha = 1;
            ctx.drawImage(imgs[i + K], 0, 0);
            const a = i - (N - K);
            if (a >= 0) {
              ctx.globalAlpha = (a + 1) / (K + 1);
              ctx.drawImage(imgs[a], 0, 0);
            }
            while (performance.now() - t0 < ((i + 1) * 1000) / 24) {
              await new Promise(requestAnimationFrame);
            }
          }
          rec.stop();
          await done;
          for (const im of imgs) im.close();
          const u = new Uint8Array(await new Blob(chunks).arrayBuffer());
          let s = "";
          for (let i = 0; i < u.length; i += 8192) {
            s += String.fromCharCode(...u.subarray(i, i + 8192));
          }
          return btoa(s);
        },
        [FRAMES, CROSSFADE],
      );
      fs.writeFileSync(outPath, Buffer.from(b64, "base64"));
      console.log(
        "recorded",
        `${id}.webm`,
        `${(fs.statSync(outPath).size / 1024).toFixed(0)} KB`,
        `(total ${(totalLoopBytes() / (1024 * 1024)).toFixed(2)} MB)`,
      );
    } catch (e) {
      console.log("skipped", id, e.message);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
