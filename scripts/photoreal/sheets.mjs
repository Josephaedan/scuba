// PROTOTYPE (issue #134): puts the renders side by side and saves them compressed.
//   node scripts/photoreal/sheets.mjs <renders dir> <out dir>
// The renders are what shoot.mjs wrote: <reef|wreck>-{cur,all,graphic,water,best}.png and <fish|coral>-{cur,all}.png.
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const [from, out] = process.argv.slice(2);
mkdirSync(`${out}/renders`, { recursive: true });
const data = (n) =>
  `data:image/png;base64,${readFileSync(`${from}/${n}.png`).toString("base64")}`;
const PHOTOS = {
  reef: "commons.wikimedia.org/wiki/File:Fan_(121297623).jpg",
  wreck: "commons.wikimedia.org/wiki/File:Liberty-wreck1.JPG",
  fish: "commons.wikimedia.org/wiki/File:Cierva_coral_(Cephalopholis_miniata),_mar_Rojo,_Egipto,_2023-04-15,_DD_04.jpg (Red Sea)",
  coral:
    "commons.wikimedia.org/wiki/File:A_strikingly_pretty_red_Dendronephthya_at_Elphinstone_Reef,_Red_Sea,_Egypt_SCUBA.jpg (Red Sea)",
};
const img = (n) => `<img src="${data(n)}" style="width:100%;display:block">`;
// A piece of a 2560 x 1440 render, shown `w` pixels wide.
const crop = (n, [x, y, cw, ch], w) => {
  const k = w / cw;
  return `<div style="width:${w}px;height:${ch * k}px;overflow:hidden"><img src="${data(n)}" style="display:block;width:${2560 * k}px;max-width:none;margin:${-y * k}px 0 0 ${-x * k}px"></div>`;
};
const cell = (title, body) =>
  `<figure><figcaption>${title}</figcaption>${body}</figure>`;
const sheet = (title, name, cells) => `<style>
body{margin:0;background:#111;color:#eee;font:17px system-ui,sans-serif;width:1928px}
h1{font-size:24px;margin:10px 8px}p{margin:6px 8px 12px;color:#aaa;font-size:15px}
main{display:grid;grid-template-columns:960px 960px;gap:8px}figure{margin:0}figcaption{padding:6px 8px}
</style><h1>${title}</h1><p>Real engine in Chrome, quality full, fixed clock, same camera in every cell. Photo to compare with (not copied here): ${PHOTOS[name]}</p><main>${cells.join("")}</main>`;

const world = (s, label) =>
  sheet(label, s, [
    cell("Current look", img(`${s}-cur`)),
    cell("1. Photorealistic everything (photoreal=all)", img(`${s}-all`)),
    cell(
      "2. Photorealistic world, graphic animals (water, light, surface, camera)",
      img(`${s}-graphic`),
    ),
    cell(
      "3. A setting offering both: left half current, right half photoreal (composite)",
      `<div style="position:relative">${img(`${s}-cur`)}<div style="position:absolute;inset:0;clip-path:inset(0 0 0 50%)">${img(`${s}-all`)}</div><div style="position:absolute;top:0;bottom:0;left:50%;width:2px;background:#fff"></div></div>`,
    ),
    cell(
      "4. Current look plus the best part: the new water only (photoreal=water)",
      img(`${s}-water`),
    ),
    cell(
      "Also tried for 4, rejected: shadows, occlusion and particles without the new water (photoreal=best)",
      img(`${s}-best`),
    ),
  ]);
const pair = (s, label, box) =>
  sheet(label, s, [
    cell("Current look (crop)", crop(`${s}-cur`, box, 960)),
    cell(
      "Photorealistic attempt (photoreal=all, crop)",
      crop(`${s}-all`, box, 960),
    ),
  ]);

const sheets = {
  reef: world("reef", "Reef: Richelieu Rock"),
  wreck: world("wreck", "Wreck: USAT Liberty"),
  fish: pair("fish", "Close-up fish: coral grouper", [990, 770, 730, 440]),
  coral: pair("coral", "Close-up coral: Dendronephthya", [950, 300, 810, 1080]),
};

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1928, height: 900 } });
for (const [name, html] of Object.entries(sheets)) {
  await page.setContent(html, { waitUntil: "load" });
  await page.screenshot({
    path: `${out}/${name}-sheet.jpg`,
    type: "jpeg",
    quality: 86,
    fullPage: true,
  });
}
// Each render on its own, compressed.
for (const name of Object.keys(sheets))
  for (const kind of name === "reef" || name === "wreck"
    ? ["cur", "all", "graphic", "water", "best"]
    : ["cur", "all"]) {
    const url = await page.evaluate(
      async (src) => {
        const i = new Image();
        i.src = src;
        await i.decode();
        const c = document.createElement("canvas");
        c.width = i.width;
        c.height = i.height;
        c.getContext("2d").drawImage(i, 0, 0);
        return c.toDataURL("image/jpeg", 0.86);
      },
      data(`${name}-${kind}`),
    );
    writeFileSync(
      `${out}/renders/${name}-${kind}.jpg`,
      Buffer.from(url.split(",")[1], "base64"),
    );
  }
await browser.close();
