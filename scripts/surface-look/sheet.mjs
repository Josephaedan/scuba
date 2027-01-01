// Lays pictures out in a grid: node sheet.mjs <out.jpg> <columns> <cell width> <label=file>...
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
const [out, cols, w, ...cells] = process.argv.slice(2);
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--disable-gpu"] });
const p = await b.newPage({ viewport: { width: cols * w, height: 400 } });
await p.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(${cols},${w}px);font:600 15px sans-serif;color:#fff}
div{position:relative;line-height:0}img{width:100%}b{position:absolute;left:8px;top:8px;line-height:1.2;background:#0009;padding:3px 8px;border-radius:4px}</style>` +
  cells.map((c) => { const i = c.indexOf("="), f = c.slice(i + 1);
    return `<div><img src="data:image/${f.endsWith("png") ? "png" : "jpeg"};base64,${readFileSync(f).toString("base64")}">${i > 0 ? `<b>${c.slice(0, i)}</b>` : ""}</div>`; }).join(""));
await p.screenshot({ path: out, fullPage: true, type: "jpeg", quality: 88 });
await b.close();
