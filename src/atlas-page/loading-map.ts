// The atlas's loading screen: the outlines of the land, with the sea filling the chart. It is put into index.html
// when the site is built, so it shows before any script or data has arrived. Used by vite.config.ts only.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";

type Point = [number, number];

/** Leaves out points that lie within `off` of the line between their neighbours. */
function simplify(points: Point[], off: number): Point[] {
  const a = points[0]!;
  const b = points[points.length - 1]!;
  if (points.length < 3) return points;
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const long = Math.hypot(dx, dy);
  let far = 0;
  let at = 0;
  points.forEach((p, i) => {
    const [x, y] = [p[0] - a[0], p[1] - a[1]];
    const d = long ? Math.abs(x * dy - y * dx) / long : Math.hypot(x, y);
    if (d > far) [far, at] = [d, i];
  });
  if (far <= off) return [a, b];
  return [
    ...simplify(points.slice(0, at + 1), off).slice(0, -1),
    ...simplify(points.slice(at), off),
  ];
}

/** An outline drawn with fewer points, without shapes smaller than `least`. Reads M, L and Z only. */
function coarse(path: string, off: number, least: number): string {
  let out = "";
  for (const ring of path.split("M").filter(Boolean)) {
    const points = ring
      .replace(/Z/g, "")
      .split("L")
      .map((p) => p.trim().split(/[ ,]+/).map(Number) as Point);
    let area = 0;
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length]!;
      area += (p[0] * q[1] - q[0] * p[1]) / 2;
    });
    const kept = simplify(points, off);
    if (Math.abs(area) < least || kept.length < 4) continue;
    out += `M${kept.map((p) => p.map(Math.round).join(" ")).join("L")}Z`;
  }
  return out;
}

/** The top of the water, as a strip of waves twice as wide as it moves. */
function waves(id: string, high: number): string {
  let d = "M0 20";
  for (let i = 0; i < 12; i++) d += `q60 ${-high * 2} 120 0t120 0`;
  return `<svg class="${id}" viewBox="0 0 2880 24"><path d="${d}V24H0Z" fill="#5AA595"/></svg>`;
}

const CSS = `
.sea-loading{position:absolute;inset:0;z-index:50;overflow:hidden;pointer-events:none;background:#F7E3DA;transition:opacity .35s}
.sea-loading.out{opacity:0}
.sea-loading .bar{height:72px;background:#15244A;color:#F7E3DA;font:800 27px/72px "Bricolage Grotesque Variable","Segoe UI",system-ui,sans-serif;letter-spacing:-.03em;padding:0 32px}
.sea-loading .chart{position:relative;aspect-ratio:1440/828;overflow:hidden;clip-path:inset(1.93% 1.11%)}
.sea-loading .chart>svg,.sea-loading .bed svg{position:absolute;inset:0;width:100%;height:100%}
.sea-loading .water,.sea-loading .bed{position:absolute;inset:0;will-change:transform}
.sea-loading .cut{position:absolute;inset:0;overflow:hidden}
.sea-loading .water{animation:sea-up 2.6s cubic-bezier(.2,.6,.35,1) both}
.sea-loading .bed{animation:sea-down 2.6s cubic-bezier(.2,.6,.35,1) both}
.sea-loading .w1,.sea-loading .w2{position:absolute;left:0;bottom:calc(100% - 1px);width:200%;will-change:transform;animation:sea-roll 5s linear infinite}
.sea-loading .w2{opacity:.5;animation-duration:8s}
@keyframes sea-up{from{transform:translateY(97%)}to{transform:translateY(7%)}}
@keyframes sea-down{from{transform:translateY(-97%)}to{transform:translateY(-7%)}}
@keyframes sea-roll{to{transform:translateX(-50%)}}
@media(max-width:960px){.sea-loading .bar{height:auto;font-size:22px;line-height:1.35;padding:12px 16px}}
@media(prefers-reduced-motion:reduce){.sea-loading *{animation:none!important}.sea-loading{transition:none}}
`.replace(/\n/g, "");

export function atlasLoading(): Plugin {
  return {
    name: "atlas-loading",
    transformIndexHtml: {
      order: "post",
      handler(html, { filename }) {
        if (!filename.endsWith("index.html")) return;
        const world = JSON.parse(
          readFileSync(
            resolve(import.meta.dirname, "../../public/atlas-data/world.json"),
            "utf8",
          ),
        ) as { landPath: string; bands: { color: string; path: string }[] };
        const land = coarse(world.landPath, 1.1, 20);
        const bands = world.bands
          .map((b) =>
            b.path
              ? `<path d="${coarse(b.path, 2.5, 120)}" fill="${b.color}"/>`
              : `<path d="M0 0H1440V828H0Z" fill="${b.color}"/>`,
          )
          .join("");
        const svg = (inner: string, fill = "none") =>
          `<svg viewBox="0 0 1440 828" fill="${fill}">${inner}</svg>`;
        const screen =
          `<div class="sea-loading" role="status" aria-label="Loading the dive atlas"><div class="bar">Dive atlas</div><div class="chart">` +
          svg(
            `<path id="sl" d="${land}" stroke="#15244A" stroke-width="1.4"/>`,
          ) +
          `<div class="water">${waves("w2", 9)}${waves("w1", 6)}<div class="cut"><div class="bed">${svg(bands)}</div></div></div>` +
          svg(`<use href="#sl"/>`, "#F7E3DA") +
          `</div></div>`;
        const early = ["sites", "world", "animals"]
          .map(
            (f) =>
              `<link rel="preload" as="fetch" href="./atlas-data/${f}.json" crossorigin>`,
          )
          .join("");
        // The page's own styles would hold up everything after them, so they come after the loading screen.
        let styles = "";
        const rest = html.replace(
          /\s*<link rel="stylesheet"[^>]*>/g,
          (link) => ((styles += link), ""),
        );
        return rest
          .replace("</head>", `${early}<style>${CSS}</style></head>`)
          .replace(
            '<div id="atlas"></div>',
            `<div id="atlas"></div>${screen}${styles}`,
          );
      },
    },
  };
}
