// Composites the 3 test transparent animated WebP cut-outs over all 3 site background stills
// plus zoomed edge crops around fins/body to inspect for white/black fringes.
// Outputs test-output/compare/cutouts.jpg
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const bgDir = path.join(root, "public", "atlas-data", "bg");
const loopsDir = path.join(root, "public", "atlas-data", "loops");
const outDir = path.join(root, "test-output", "compare");
fs.mkdirSync(outDir, { recursive: true });

const animals = ["emperor-angelfish", "whale-shark", "white-eyed-moray"];
const sites = [
  {
    id: "usat-liberty",
    label: "USAT Liberty",
    tint: "linear-gradient(180deg, rgba(20,82,86,0.08), rgba(12,54,62,0.12))",
    fgFilter: "saturate(0.96) hue-rotate(2deg)",
  },
  {
    id: "richelieu-rock",
    label: "Richelieu Rock",
    tint: "linear-gradient(180deg, rgba(16,86,104,0.06), rgba(12,58,76,0.12))",
    fgFilter: "saturate(0.98)",
  },
  {
    id: "darwin-arch",
    label: "Darwin's Arch",
    tint: "linear-gradient(180deg, rgba(16,62,108,0.08), rgba(10,40,80,0.12))",
    fgFilter: "saturate(0.94) brightness(0.96)",
  },
];

const toDataUri = (p, mime) =>
  `data:${mime};base64,${fs.readFileSync(p).toString("base64")}`;

const bgUris = Object.fromEntries(
  sites.map((s) => [
    s.id,
    toDataUri(path.join(bgDir, `${s.id}.jpg`), "image/jpeg"),
  ]),
);
const fgUris = Object.fromEntries(
  animals.map((a) => [
    a,
    toDataUri(path.join(loopsDir, `${a}.still.webp`), "image/webp"),
  ]),
);

const cellsHtml = animals
  .map((a) =>
    sites
      .map(
        (s) => `
      <div class="cell">
        <div class="stage">
          <img class="bg" src="${bgUris[s.id]}" />
          <div class="tint" style="background:${s.tint}"></div>
          <img class="fg" style="filter:${s.fgFilter}" src="${fgUris[a]}" />
          <div class="lbl">${a} on ${s.label}</div>
        </div>
      </div>`,
      )
      .join(""),
  )
  .join("");

const zoomHtml = animals
  .map(
    (a) => `
  <div class="zcell checker">
    <img src="${fgUris[a]}" />
    <div class="lbl">${a} (checkerboard)</div>
  </div>
  <div class="zcell white">
    <img src="${fgUris[a]}" />
    <div class="lbl">${a} (white fringe check)</div>
  </div>
  <div class="zcell black">
    <img src="${fgUris[a]}" />
    <div class="lbl">${a} (black fringe check)</div>
  </div>`,
  )
  .join("");

const mDir = path.join(outDir, "moments");
const momentAnimals = ["white-eyed-moray", "whale-shark"].filter((a) =>
  fs.existsSync(path.join(mDir, `${a}-0.webp`)),
);
const momentsHtml = momentAnimals
  .map(
    (a) =>
      `<h2>4 moments across the loop — ${a}</h2><div class="mgrid">${[
        0, 1, 2, 3,
      ]
        .map(
          (mi) =>
            `<div class="mcell checker"><img src="${toDataUri(path.join(mDir, `${a}-${mi}.webp`), "image/webp")}" /><div class="lbl">${mi * 25}%</div></div>`,
        )
        .join("")}</div>`,
  )
  .join("");

const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; }
  body { background: #15244a; color: #f7e3da; font: 700 14px/1.3 system-ui, sans-serif; padding: 20px; width: 1620px; }
  h1 { font-size: 22px; margin-bottom: 12px; }
  h2 { font-size: 16px; margin: 18px 0 8px; }
  .grid { display: grid; grid-template-columns: repeat(3, 520px); gap: 10px; }
  .mgrid { display: grid; grid-template-columns: repeat(4, 388px); gap: 10px; }
  .stage { position: relative; width: 520px; height: 314px; overflow: hidden; border: 1px solid rgba(255,255,255,0.2); background: #11455c; }
  .bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; filter: blur(0.6px) saturate(1.02); transform: scale(1.02); }
  .tint { position: absolute; inset: 0; }
  .fg { position: relative; z-index: 2; width: 100%; height: 100%; object-fit: contain; display: block; }
  .lbl { position: absolute; left: 8px; bottom: 6px; z-index: 5; background: rgba(21,36,74,0.82); color: #fff; padding: 3px 8px; font-size: 12px; }
  .zcell { position: relative; width: 520px; height: 300px; overflow: hidden; border: 1px solid rgba(255,255,255,0.25); display: grid; place-items: center; }
  .zcell img { width: 100%; height: 100%; object-fit: contain; transform: scale(1.35); }
  .mcell { position: relative; width: 388px; height: 234px; overflow: hidden; border: 1px solid rgba(255,255,255,0.25); display: grid; place-items: center; }
  .mcell img { width: 100%; height: 100%; object-fit: contain; }
  .checker { background: repeating-conic-gradient(#888 0% 25%, #ccc 0% 50%) 50% / 20px 20px; }
  .white { background: #ffffff; }
  .black { background: #000000; }
</style>
</head>
<body>
  <h1>Transparent animated WebP cut-outs — 3 test animals × 3 site backgrounds</h1>
  <div class="grid">${cellsHtml}</div>
  ${momentsHtml}
  <h2>Edge / fringe inspection (1.35× zoom on checkerboard, pure white, pure black)</h2>
  <div class="grid">${zoomHtml}</div>
</body>
</html>`;

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1620, height: 2020 },
  });
  await page.setContent(html, { waitUntil: "load" });
  await page.waitForTimeout(300);
  const out = path.join(outDir, "cutouts.jpg");
  await page.screenshot({
    path: out,
    type: "jpeg",
    quality: 90,
    fullPage: true,
  });
  console.log("saved", out, `${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
} finally {
  await browser.close();
}
