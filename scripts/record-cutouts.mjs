// Records transparent animated WebP cut-out loops (+ still first-frame WebP for reduced motion)
// and one still background picture per 3D site (no animals, divers or HUD).
// Enforces automatic quality checks before writing any loop.
// Always run through gpu.sh 1.
// Usage:
//   node scripts/record-cutouts.mjs --bg
//   node scripts/record-cutouts.mjs --bg=whalers-cove
//   node scripts/record-cutouts.mjs --ids=emperor-angelfish,whale-shark,white-eyed-moray
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { startDistServer } from "./serve-dist.mjs";
import { muxAnimatedWebp } from "./webp-mux.mjs";

const root = process.cwd();
const distDir = path.join(root, "dist");
const loopsDir = path.join(root, "public", "atlas-data", "loops");
const bgDir = path.join(root, "public", "atlas-data", "bg");
fs.mkdirSync(loopsDir, { recursive: true });
fs.mkdirSync(bgDir, { recursive: true });

const args = process.argv.slice(2);
const bgArg = args.find((a) => a.startsWith("--bg="));
const bgOnly = bgArg?.slice(5).split(",").filter(Boolean);
const wantBg = args.includes("--bg") || Boolean(bgArg);
const idsArg = args.find((a) => a.startsWith("--ids="));
const ids = idsArg ? idsArg.slice(6).split(",").filter(Boolean) : [];

const FPS = 12;
const FRAMES = 72; // exact 6.0 s loop, whole swim cycles, no cross-fade blur
const FRAME_MS = Math.round(1000 / FPS);
const OUT_W = 520;
const OUT_H = 314;
const FILL_RATIO = 0.75; // longest side fills ~75% of panel width (or height for tall animals)

// Pick a 3D site that contains each species (fallback richelieu-rock)
const SITE_LIST = [
  "usat-liberty",
  "ss-thistlegorm",
  "um-el-faroud",
  "uss-spiegel-grove",
  "james-eagan-layne",
  "fujikawa-maru",
  "zenobia",
  "richelieu-rock",
  "darwin-arch",
  "whalers-cove",
];
const speciesSite = new Map();
for (const siteId of SITE_LIST) {
  const sp = path.join(root, "sites", `${siteId}.json`);
  if (!fs.existsSync(sp)) continue;
  const sj = JSON.parse(fs.readFileSync(sp, "utf8"));
  for (const s of sj.species ?? []) {
    if (!speciesSite.has(s.id)) speciesSite.set(s.id, siteId);
  }
}

const distSrv = await startDistServer(distDir);
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--enable-unsafe-webgpu", "--force-high-performance-gpu"],
});

const watchdog = setTimeout(
  async () => {
    console.error("record-cutouts watchdog timeout; closing browser");
    await browser.close().catch(() => {});
    distSrv.close();
    process.exit(124);
  },
  10 * 60 * 1000,
);
watchdog.unref?.();

try {
  // 1. Capture one clean, slightly soft background picture per 3D site (no animals, divers or HUD)
  if (wantBg) {
    const bgTargets = [
      [
        "usat-liberty",
        "cam=22,-10,-14,-1.9,-0.08&vis=34&month=11&slot=earlyMorning",
      ],
      [
        "richelieu-rock",
        "cam=-1,-14,13,-0.15,-0.14&vis=34&month=3&slot=afternoon",
      ],
      ["darwin-arch", "cam=0,-12,20,0,-0.14&vis=34&month=4&slot=afternoon"],
      ["whalers-cove", "cam=-2.2,-9,9.5,0.28,0.1"],
      [
        "ss-thistlegorm",
        "cam=22,-13,-12,-1.95,-0.12&vis=34&month=10&slot=afternoon",
      ],
      [
        "um-el-faroud",
        "cam=48,-20,-16,-1.176,-0.1&vis=34&month=8&slot=afternoon",
      ],
      [
        "uss-spiegel-grove",
        "cam=34.14,-18.30,-34.29,-2.57,-0.11&vis=30&month=7&slot=afternoon",
      ],
      [
        "james-eagan-layne",
        "cam=48,-12,-44,3.85,-0.16&vis=16&month=7&slot=afternoon",
      ],
      [
        "fujikawa-maru",
        "cam=-25.337,-14.300,-48.563,0.596,0.056&vis=24&month=4&slot=afternoon",
      ],
      ["zenobia", "cam=-26,-13,-52,2.45,-0.22&vis=32&month=7&slot=afternoon"],
    ].filter(([site]) => !bgOnly || bgOnly.includes(site));
    for (const [site, cam] of bgTargets) {
      const page = await browser.newPage({
        viewport: { width: 1040, height: 628 },
      });
      try {
        await page.goto(
          `${distSrv.url}/dive.html?loading=off&site=${site}&bg=1&hud=0&view=first&quality=full&t=20&${cam}`,
          { waitUntil: "domcontentloaded" },
        );
        await page.waitForFunction(() => window.__ready === 1, null, {
          timeout: 75_000,
        });
        await page.waitForTimeout(1000);
        const outPath = path.join(bgDir, `${site}.jpg`);
        await page.screenshot({
          path: outPath,
          type: "jpeg",
          quality: 86,
          animations: "disabled",
          timeout: 20_000,
        });
        console.log(
          "bg saved",
          outPath,
          `${(fs.statSync(outPath).size / 1024).toFixed(0)} KB`,
        );
      } finally {
        await page.close();
      }
    }
  }

  // 2. Capture transparent animated WebP cut-out loops with automatic framing & validation
  if (ids.length > 0) {
    for (const id of ids) {
      const site = speciesSite.get(id) ?? "richelieu-rock";
      const page = await browser.newPage({
        viewport: { width: 900, height: 560 },
      });
      page.on("pageerror", (e) => console.log(`[${id}] pageerror:`, e.message));
      page.on("console", (m) => {
        if (m.type() === "error")
          console.log(`[${id}] console.error:`, m.text());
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
          `${distSrv.url}/dive.html?loading=off&site=${site}&fish=${id}&cutout=1&hud=0&view=first&quality=full&schedule=off&vis=500&t=20`,
          { waitUntil: "domcontentloaded" },
        );
        await page.waitForFunction(() => window.__ready === 1, null, {
          timeout: 75_000,
        });
        await page.evaluate(() => {
          document.documentElement.style.background = "transparent";
          document.body.style.background = "transparent";
          const dive = document.getElementById("dive");
          if (dive) dive.style.background = "transparent";
          const sd = document.querySelector("scuba-dive");
          if (sd) {
            sd.style.background = "transparent";
            const box = sd.shadowRoot?.querySelector(".box");
            if (box) box.style.background = "transparent";
          }
        });
        const meta = await page.evaluate(() => {
          if (!window.__show) return null;
          window.__show.ang = 0;
          // Slightly wider distance so fins/tails never touch viewport edges before auto-crop
          window.__show.d = Math.max(window.__show.d ?? 1.4, 1.55);
          return {
            fam: window.__t?.indiv?.find((f) => f.b === "show")?.F?.motion ?? 0,
            z: window.__t?.indiv?.find((f) => f.b === "show")?.z ?? 0.5,
          };
        });
        if (!meta) {
          console.log(`skipped (no __show) ${id}`);
          continue;
        }
        // Check if this is an eel/moray or shark to show a clear 3/4 swimming wave
        const isElongated =
          /moray|eel|shark|barracuda|trumpetfish|cornetfish|pipefish|remora/i.test(
            id,
          );
        const baseAng = isElongated ? 0.26 : 0.04;
        if (isElongated) {
          await page.evaluate(() => {
            if (window.__cam) window.__cam.pit = -0.34;
          });
        }
        await page.waitForTimeout(1000);
        await page.evaluate(() => {
          window.__hold = true;
        });

        // Pass 1: capture all 72 raw PNG frames with real alpha and store in page memory for fast union-box crop + validation
        const rawPngs = [];
        for (let i = 0; i < FRAMES; i++) {
          await page.evaluate(
            ([i, n, ms, baseAng]) => {
              // Gentle turn around baseAng (facing RIGHT) synced to exact loop length
              window.__show.ang =
                baseAng + 0.06 * Math.sin((2 * Math.PI * i) / n);
              window.__step(ms);
            },
            [i, FRAMES, FRAME_MS, baseAng],
          );
          const pngBuf = await page.screenshot({
            omitBackground: true,
            type: "png",
            animations: "disabled",
            timeout: 15_000,
          });
          rawPngs.push(pngBuf.toString("base64"));
          if ((i + 1) % 24 === 0)
            console.log(`[${id}] captured ${i + 1}/${FRAMES}`);
        }

        // Pass 2 (in-page canvas): compute union alpha box across all frames, verify single shape & corners,
        // rescale uniformly so longest side fills ~75% of OUT_W (or OUT_H), dead-centre, encode WebP frames.
        const processed = await page.evaluate(
          async ([pngList, outW, outH, fillRatio]) => {
            const bitmaps = [];
            for (const b64 of pngList) {
              const bin = atob(b64);
              const arr = new Uint8Array(bin.length);
              for (let k = 0; k < bin.length; k++) arr[k] = bin.charCodeAt(k);
              bitmaps.push(
                await createImageBitmap(new Blob([arr], { type: "image/png" })),
              );
            }
            const rw = bitmaps[0].width;
            const rh = bitmaps[0].height;
            const work = document.createElement("canvas");
            work.width = rw;
            work.height = rh;
            const wctx = work.getContext("2d", { willReadFrequently: true });

            let uMinX = rw,
              uMinY = rh,
              uMaxX = -1,
              uMaxY = -1;
            let rawCornersOk = true;
            let rawComponentsMax = 0;

            function countComponents(px, w, h, thresh = 16) {
              const seen = new Uint8Array(w * h);
              const qx = new Int32Array(w * h);
              const qy = new Int32Array(w * h);
              let count = 0;
              let largest = 0;
              for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) {
                  const idx = y * w + x;
                  if (seen[idx] || px[idx * 4 + 3] <= thresh) continue;
                  let head = 0,
                    tail = 0;
                  qx[tail] = x;
                  qy[tail] = y;
                  tail++;
                  seen[idx] = 1;
                  while (head < tail) {
                    const cx = qx[head],
                      cy = qy[head];
                    head++;
                    for (let dy = -1; dy <= 1; dy++) {
                      const ny = cy + dy;
                      if (ny < 0 || ny >= h) continue;
                      for (let dx = -1; dx <= 1; dx++) {
                        const nx = cx + dx;
                        if (nx < 0 || nx >= w) continue;
                        const nIdx = ny * w + nx;
                        if (!seen[nIdx] && px[nIdx * 4 + 3] > thresh) {
                          seen[nIdx] = 1;
                          qx[tail] = nx;
                          qy[tail] = ny;
                          tail++;
                        }
                      }
                    }
                  }
                  if (tail >= 8) {
                    count++;
                    if (tail > largest) largest = tail;
                  }
                }
              }
              return { count, largest };
            }

            for (let i = 0; i < bitmaps.length; i++) {
              wctx.clearRect(0, 0, rw, rh);
              wctx.drawImage(bitmaps[i], 0, 0);
              const px = wctx.getImageData(0, 0, rw, rh).data;
              const corners = [
                px[3],
                px[(rw - 1) * 4 + 3],
                px[(rh - 1) * rw * 4 + 3],
                px[(rh * rw - 1) * 4 + 3],
              ];
              if (corners.some((a) => a !== 0)) rawCornersOk = false;
              for (let y = 0; y < rh; y++) {
                for (let x = 0; x < rw; x++) {
                  if (px[(y * rw + x) * 4 + 3] > 8) {
                    if (x < uMinX) uMinX = x;
                    if (x > uMaxX) uMaxX = x;
                    if (y < uMinY) uMinY = y;
                    if (y > uMaxY) uMaxY = y;
                  }
                }
              }
              if (
                i === 0 ||
                i === Math.floor(bitmaps.length / 2) ||
                i === bitmaps.length - 1
              ) {
                const { count } = countComponents(px, rw, rh, 16);
                if (count > rawComponentsMax) rawComponentsMax = count;
              }
            }

            if (uMaxX < uMinX || uMaxY < uMinY) {
              return { ok: false, reason: "empty alpha mask" };
            }

            const boxW = uMaxX - uMinX + 1;
            const boxH = uMaxY - uMinY + 1;
            const cx = (uMinX + uMaxX + 1) / 2;
            const cy = (uMinY + uMaxY + 1) / 2;
            // Scale longest side to fill ~75% of panel width or height while keeping whole animal in frame
            const scale = Math.min(
              (outW * fillRatio) / boxW,
              (outH * fillRatio) / boxH,
            );
            const dw = boxW * scale;
            const dh = boxH * scale;
            const dx = (outW - dw) / 2;
            const dy = (outH - dh) / 2;

            const out = document.createElement("canvas");
            out.width = outW;
            out.height = outH;
            const octx = out.getContext("2d", { willReadFrequently: true });

            const webpB64s = [];
            let oMinX = outW,
              oMinY = outH,
              oMaxX = -1,
              oMaxY = -1;
            let cornersOk = rawCornersOk;
            let covSum = 0;
            let maxComps = 0;

            for (let i = 0; i < bitmaps.length; i++) {
              octx.clearRect(0, 0, outW, outH);
              octx.imageSmoothingEnabled = true;
              octx.imageSmoothingQuality = "high";
              octx.drawImage(
                bitmaps[i],
                uMinX,
                uMinY,
                boxW,
                boxH,
                dx,
                dy,
                dw,
                dh,
              );
              const px = octx.getImageData(0, 0, outW, outH).data;
              const corners = [
                px[3],
                px[(outW - 1) * 4 + 3],
                px[(outH - 1) * outW * 4 + 3],
                px[(outH * outW - 1) * 4 + 3],
              ];
              if (corners.some((a) => a !== 0)) cornersOk = false;

              let nz = 0;
              for (let y = 0; y < outH; y++) {
                for (let x = 0; x < outW; x++) {
                  if (px[(y * outW + x) * 4 + 3] > 8) {
                    nz++;
                    if (x < oMinX) oMinX = x;
                    if (x > oMaxX) oMaxX = x;
                    if (y < oMinY) oMinY = y;
                    if (y > oMaxY) oMaxY = y;
                  }
                }
              }
              covSum += nz / (outW * outH);
              if (
                i === 0 ||
                i === Math.floor(bitmaps.length / 2) ||
                i === bitmaps.length - 1
              ) {
                const { count } = countComponents(px, outW, outH, 16);
                if (count > maxComps) maxComps = count;
              }

              const blob = await new Promise((r) =>
                out.toBlob(r, "image/webp", 0.78),
              );
              const u = new Uint8Array(await blob.arrayBuffer());
              let s = "";
              for (let k = 0; k < u.length; k += 8192) {
                s += String.fromCharCode(...u.subarray(k, k + 8192));
              }
              webpB64s.push(btoa(s));
            }
            for (const b of bitmaps) b.close();

            const outCx = (oMinX + oMaxX + 1) / 2;
            const outCy = (oMinY + oMaxY + 1) / 2;
            const offX = Math.abs(outCx - outW / 2) / outW;
            const offY = Math.abs(outCy - outH / 2) / outH;
            const avgCov = covSum / bitmaps.length;

            return {
              ok: true,
              webpB64s,
              cornersOk,
              rawComponentsMax,
              maxComps,
              avgCov,
              offX,
              offY,
              boxW,
              boxH,
              dw: Math.round(dw),
              dh: Math.round(dh),
              cx: Math.round(cx),
              cy: Math.round(cy),
            };
          },
          [rawPngs, OUT_W, OUT_H, FILL_RATIO],
        );

        if (!processed.ok) {
          console.error(`FAILED [${id}]: ${processed.reason}`);
          continue;
        }
        const covPct = (processed.avgCov * 100).toFixed(1);
        const oxPct = (processed.offX * 100).toFixed(2);
        const oyPct = (processed.offY * 100).toFixed(2);
        const problems = [];
        if (!processed.cornersOk) problems.push("corner alpha != 0");
        if (processed.offX > 0.03 || processed.offY > 0.03)
          problems.push(`centre offset (${oxPct}%, ${oyPct}%) > 3%`);
        if (processed.maxComps !== 1)
          problems.push(
            `connected shapes = ${processed.maxComps} (expected 1)`,
          );
        if (processed.avgCov < 0.04 || processed.avgCov > 0.6)
          problems.push(`coverage ${covPct}% out of range`);

        if (problems.length > 0) {
          console.error(
            `REFUSED [${id}]: ${problems.join("; ")} (rawComps=${processed.rawComponentsMax}, cov=${covPct}%, off=${oxPct}%,${oyPct}%, scaled=${processed.dw}x${processed.dh})`,
          );
          continue;
        }

        const frameBufs = processed.webpB64s.map((b) =>
          Buffer.from(b, "base64"),
        );
        fs.writeFileSync(path.join(loopsDir, `${id}.still.webp`), frameBufs[0]);
        if (id === "whale-shark" || id === "white-eyed-moray") {
          const mDir = path.join(root, "test-output", "compare", "moments");
          fs.mkdirSync(mDir, { recursive: true });
          const picks = [
            0,
            Math.floor(FRAMES * 0.25),
            Math.floor(FRAMES * 0.5),
            Math.floor(FRAMES * 0.75),
          ];
          picks.forEach((fi, mi) => {
            fs.writeFileSync(
              path.join(mDir, `${id}-${mi}.webp`),
              frameBufs[fi],
            );
          });
        }
        const anim = muxAnimatedWebp(frameBufs, FRAME_MS);
        const outPath = path.join(loopsDir, `${id}.webp`);
        fs.writeFileSync(outPath, anim);
        console.log(
          `recorded cutout ${id}.webp ${(anim.length / 1024).toFixed(0)} KB (still ${(frameBufs[0].length / 1024).toFixed(0)} KB) | cov=${covPct}% off=(${oxPct}%,${oyPct}%) shapes=${processed.maxComps} size=${processed.dw}x${processed.dh}`,
        );
      } catch (e) {
        console.log("skipped", id, e.message);
      } finally {
        await page.close();
      }
    }
  }
} finally {
  clearTimeout(watchdog);
  await browser.close();
  distSrv.close();
}
