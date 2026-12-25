// Generates a contact sheet of the first frame of every recorded loop in public/atlas-data/loops/.
// Outputs test-output/compare/loops-contact.jpg
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const loopsDir = path.join(root, "public", "atlas-data", "loops");
const outDir = path.join(root, "test-output", "compare");
fs.mkdirSync(outDir, { recursive: true });

const stills = fs
  .readdirSync(loopsDir)
  .filter((f) => f.endsWith(".still.webp"))
  .sort();

const cells = stills
  .map((f) => {
    const id = f.replace(/\.still\.webp$/, "");
    const animPath = path.join(loopsDir, `${id}.webp`);
    const kb = fs.existsSync(animPath)
      ? Math.round(fs.statSync(animPath).size / 1024)
      : 0;
    const uri = `data:image/webp;base64,${fs.readFileSync(path.join(loopsDir, f)).toString("base64")}`;
    return `<div class="cell"><img src="${uri}" /><div class="lbl">${id} (${kb} KB)</div></div>`;
  })
  .join("");

const html = `<!doctype html><html><head><meta charset="utf-8" /><style>
  * { box-sizing: border-box; margin: 0; }
  body { background: #15244a; color: #f7e3da; font: 700 13px/1.3 system-ui, sans-serif; padding: 16px; width: 1600px; }
  h1 { font-size: 20px; margin-bottom: 12px; }
  .grid { display: grid; grid-template-columns: repeat(5, 306px); gap: 10px; }
  .cell { position: relative; width: 306px; height: 185px; background: repeating-conic-gradient(#5b7888 0% 25%, #6e8d9e 0% 50%) 50% / 16px 16px; border: 1px solid rgba(255,255,255,0.2); display: grid; place-items: center; overflow: hidden; }
  .cell img { width: 100%; height: 100%; object-fit: contain; }
  .lbl { position: absolute; left: 6px; bottom: 5px; background: rgba(21,36,74,0.85); color: #fff; padding: 2px 6px; font-size: 11px; }
</style></head><body><h1>All ${stills.length} recorded transparent WebP loops (first frame)</h1><div class="grid">${cells}</div></body></html>`;

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
  await page.setContent(html, { waitUntil: "load" });
  await page.waitForTimeout(200);
  const out = path.join(outDir, "loops-contact.jpg");
  await page.screenshot({ path: out, type: "jpeg", quality: 88, fullPage: true });
  console.log("saved", out, `${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
} finally {
  await browser.close();
}
