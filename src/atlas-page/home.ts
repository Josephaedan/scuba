// Atlas home page: nautical world chart with heavily smoothed GMRT ocean depth bands and all catalogue sites.
import {
  PALETTE,
  renderChartFrame,
  renderCompass,
  renderReadyMarker,
  type Atlas,
  type AtlasSiteSummary,
} from "../atlas/index";
import { startSea } from "./sea-motion";
import { dotIcon, esc, fmtCount, fmtDepth, shipIcon } from "./shared";
import { zoomInto } from "./zoom";

const AW = 1440;
const AH = 828;
const PAD = 16;
const SC = (AW - PAD * 2) / 720;
const merc = (lat: number) =>
  114.592 * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const Y0 = merc(77);

function projectLatLon(lat: number, lon: number): [number, number] {
  const x = (lon + 180) * 2;
  const px = ((x - 20 + 720) % 720) * SC + PAD;
  const py = (Y0 - merc(Math.max(-80, Math.min(77, lat)))) * SC + PAD;
  return [px, py];
}

// Curated calm labels to match the approved chart without crowding.
const QUIET_LABELS: readonly [
  string,
  string,
  number,
  number,
  "start" | "end",
][] = [
  ["silfra", "Silfra", 10, -6, "start"],
  ["ss-thistlegorm", "SS Thistlegorm", -13, 4, "end"],
  ["ss-yongala", "SS Yongala", 13, 8, "start"],
  ["sas-pietermaritzburg", "SAS Pietermaritzburg", -14, 12, "end"],
  ["tiputa-pass", "Tiputa Pass", 11, 5, "start"],
  ["poor-knights", "Poor Knights Islands", -12, 5, "end"],
  ["scapa-flow", "Scapa Flow", 12, -5, "start"],
  ["fujikawa-maru", "Fujikawa Maru", 13, 5, "start"],
  ["roca-partida", "Roca Partida", -11, 5, "end"],
  ["monterey-breakwater", "Monterey Breakwater", -11, 3, "end"],
  ["1000-steps", "1000 Steps", 11, 1, "start"],
  ["zenobia", "Zenobia", 13, -3, "start"],
];

export function renderHomePage(
  atlas: Atlas,
  container: HTMLElement,
  initialSelectId: string | null,
  onNavigate: (hash: string) => void,
): void {
  const { world, sites } = atlas;
  const stage = document.createElement("main");
  stage.className = "world-stage";

  let bandsSvg = "";
  for (let i = 0; i < world.bands.length; i++) {
    const b = world.bands[i];
    if (i === 0) {
      bandsSvg += `<rect width="${AW}" height="${AH}" fill="${b.color}"/>`;
    } else if (b.path) {
      bandsSvg += `<path d="${b.path}" fill="${b.color}"/>`;
    }
  }

  let graticule = "";
  let degLabels = "";
  for (let lon = -150; lon <= 180; lon += 30) {
    const [x] = projectLatLon(0, lon);
    graticule += `<path d="M${x.toFixed(1)} ${PAD}V${AH - PAD}"/>`;
    if (lon <= 150) {
      degLabels += `<text class="deg" x="${(x + 5).toFixed(1)}" y="33">${Math.abs(lon)}°${lon < 0 ? "W" : lon ? "E" : ""}</text>`;
    }
  }
  for (let lat = -30; lat <= 60; lat += 30) {
    const [, y] = projectLatLon(lat, 0);
    graticule += `<path d="M${PAD} ${y.toFixed(1)}H${AW - PAD}"/>`;
    degLabels += `<text class="deg" x="22" y="${(y - 5).toFixed(1)}">${Math.abs(lat)}°${lat < 0 ? "S" : lat ? "N" : ""}</text>`;
  }

  const oceans = [
    ["South Pacific Ocean", 252, 700],
    ["Atlantic Ocean", 530, 412],
    ["Pacific Ocean", 1335, 420],
  ]
    .map(
      ([name, x, y]) =>
        `<text class="sea" x="${x}" y="${y}" text-anchor="middle">${name}</text>`,
    )
    .join("");

  let pinsSvg = "";
  let labelsSvg = "";
  let pulsesSvg = "";
  const liveSites: AtlasSiteSummary[] = [];

  for (const s of sites) {
    const [x, y] = projectLatLon(s.latitude, s.longitude);
    if (s.hasDive) {
      liveSites.push(s);
      continue;
    }
    const marker = s.isWreck ? shipIcon(x, y, 1.15) : dotIcon(x, y, 4.6);
    pinsSvg += `<g class="site-pin" data-site="${esc(s.id)}" role="button" tabindex="0" aria-label="${esc(s.name)} — no dive yet"><circle class="hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12" fill="transparent"/>${marker}</g>`;
  }

  for (const [id, label, dx, dy, anchor] of QUIET_LABELS) {
    const s = sites.find((x) => x.id === id);
    if (!s || s.hasDive) continue;
    const [x, y] = projectLatLon(s.latitude, s.longitude);
    // A site next to a dive you can start would have its name under that dive's own.
    const crowded = liveSites.some((l) => {
      const [lx, ly] = projectLatLon(l.latitude, l.longitude);
      return Math.hypot(lx - x, ly - y) < 24;
    });
    if (crowded) continue;
    labelsSvg += `<text class="pl" x="${(x + dx).toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${anchor}">${esc(label)}</text>`;
  }

  // Draw dive-ready sites prominently on top with coral beacons
  let pulse = 0;
  for (const s of liveSites) {
    const [x, y] = projectLatLon(s.latitude, s.longitude);
    pulsesSvg += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="18" style="animation-delay:${(-0.85 * (pulse++ % 6)).toFixed(2)}s"/>`;
    const wreckOverlay = s.isWreck
      ? shipIcon(x, y + 1, 1.15, PALETTE.ink, "none")
      : "";
    pinsSvg += `<g class="site-pin" data-site="${esc(s.id)}" role="button" tabindex="0" aria-label="${esc(s.name)} — dive now">${renderReadyMarker(x, y, 13)}${wreckOverlay}</g>`;
    const dy =
      (
        { "darwin-arch": 20, "usat-liberty": -1, "um-el-faroud": -9 } as Record<
          string,
          number
        >
      )[s.id] ?? 2;
    const sub =
      s.id === "usat-liberty"
        ? ""
        : s.depthM != null && s.id === "richelieu-rock"
          ? `Dive now, ${Math.round(s.depthM)} m`
          : "Dive now";
    // Yongala's name stands east of it, clear of the card that opens beside Bali.
    const east = s.id === "ss-yongala";
    const dx = east ? 26 : s.id === "darwin-arch" ? -20 : -26;
    const anchor = east ? "start" : "end";
    labelsSvg += `<g class="big-lbl"><text x="${(x + dx).toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${anchor}">${esc(s.name)}</text>${sub ? `<text class="sub" x="${(x + dx).toFixed(1)}" y="${(y + dy + 19).toFixed(1)}" text-anchor="${anchor}">${esc(sub)}</text>` : ""}</g>`;
  }

  const swatches = [...world.bands]
    .reverse()
    .map((b) => `<i style="background:${b.color}"></i>`)
    .join("");

  stage.innerHTML = `
    <svg class="world-sea-svg" viewBox="0 0 ${AW} ${AH}" aria-hidden="true">
      <defs><clipPath id="atlas-sea-clip"><rect x="${PAD}" y="${PAD}" width="${AW - PAD * 2}" height="${AH - PAD * 2}"/></clipPath></defs>
      <g clip-path="url(#atlas-sea-clip)">
        ${bandsSvg}
        <g stroke="${PALETTE.ink}" stroke-opacity=".22" stroke-width="1">${graticule}</g>
      </g>
    </svg>
    <canvas class="world-sea" aria-hidden="true"></canvas>
    <svg class="world-map-svg" viewBox="0 0 ${AW} ${AH}" role="img" aria-label="World nautical chart of dive sites">
      <defs>
        <clipPath id="atlas-clip"><rect x="${PAD}" y="${PAD}" width="${AW - PAD * 2}" height="${AH - PAD * 2}"/></clipPath>
        <g id="atlas-land"><path d="${world.landPath}"/><path d="${world.landPath}" transform="translate(${(720 * SC).toFixed(1)} 0)"/></g>
      </defs>
      <g clip-path="url(#atlas-clip)">
        <use href="#atlas-land" fill="${PALETTE.shell}" stroke="${PALETTE.ink}" stroke-width="1.1" stroke-linejoin="round"/>
        ${degLabels}
        ${oceans}
        <g class="site-pulses">${pulsesSvg}</g>
        ${pinsSvg}
        ${labelsSvg}
      </g>
      ${renderCompass(92, 690, 34, 0)}
      ${renderChartFrame(AW, AH, PAD, 44)}
    </svg>

    <div class="atlas-legend-box">
      <h2>${sites.length} dive sites</h2>
      <p class="atlas-legend-key"><svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">${renderReadyMarker(15, 15, 7)}</svg>Dive now</p>
      <p class="atlas-legend-key"><svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">${shipIcon(15, 15, 1.2)}</svg>Wreck</p>
      <p class="atlas-legend-key"><svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">${dotIcon(15, 15, 5)}</svg>Reef, rock or cave</p>
    </div>

    <div class="atlas-depth-box" aria-label="Ocean depth key">
      <div class="atlas-depth-swatches">${swatches}</div>
      <p class="atlas-depth-labels"><span>0 m</span><span>1,800</span><span>3,800+</span></p>
    </div>
  `;

  const cardSlot = document.createElement("div");
  stage.appendChild(cardSlot);

  const credit = document.createElement("footer");
  credit.className = "atlas-credit";
  credit.textContent = `${world.credit} ${world.landCredit}`;

  function showCard(site: AtlasSiteSummary): void {
    const place = [site.region, site.country].filter(Boolean).join(", ") || "–";
    const depthText =
      site.depthM != null ? `${fmtDepth(site.depthM)} deep` : "Depth –";
    const speciesText =
      site.speciesCount != null
        ? `${fmtCount(site.speciesCount, site.speciesMore)} species`
        : "Species –";

    const [px, py] = projectLatLon(site.latitude, site.longitude);
    const leftPct =
      site.id === "usat-liberty"
        ? 60.3
        : Math.max(2, Math.min(79, (px / AW) * 100 - 15));
    const topPct =
      site.id === "usat-liberty"
        ? 64.9
        : Math.max(10, Math.min(62, (py / AH) * 100 + 2));

    cardSlot.innerHTML = `
      <aside class="atlas-card" style="left:${leftPct.toFixed(1)}%;top:${topPct.toFixed(1)}%" aria-label="${esc(site.name)}">
        <button type="button" class="atlas-card-close" aria-label="Close card">×</button>
        ${site.previewSvg ? `<svg class="atlas-card-preview" viewBox="0 0 262 112" aria-hidden="true">${site.previewSvg}</svg>` : ""}
        <div class="atlas-card-body">
          <h2>${esc(site.name)}</h2>
          <p>${esc(place)}</p>
          <p>${esc(depthText)}, ${esc(speciesText)}</p>
          ${
            site.hasDive
              ? `<a class="atlas-btn" href="#/site/${encodeURIComponent(site.id)}">Open site</a>`
              : `<span class="atlas-no-dive">No dive yet</span>`
          }
        </div>
      </aside>
    `;
    cardSlot
      .querySelector(".atlas-card-close")
      ?.addEventListener("click", () => {
        cardSlot.innerHTML = "";
      });
    cardSlot.querySelector(".atlas-btn")?.addEventListener("click", (e) => {
      e.preventDefault();
      const hash = `#/site/${encodeURIComponent(site.id)}`;
      zoomInto(stage, px / AW, py / AH, hash, onNavigate);
    });
  }

  for (const pin of stage.querySelectorAll<SVGGElement>(".site-pin")) {
    const id = pin.dataset.site!;
    const site = sites.find((s) => s.id === id);
    if (!site) continue;
    pin.addEventListener("click", () => showCard(site));
    pin.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        showCard(site);
      }
    });
  }

  // Open the card for ?select=<id> or default to USAT Liberty on first visit? Match approved picture cleanly:
  if (initialSelectId) {
    const target = sites.find((s) => s.id === initialSelectId);
    if (target) showCard(target);
  } else {
    const liberty = sites.find((s) => s.id === "usat-liberty");
    if (liberty) showCard(liberty);
  }

  container.replaceChildren(stage, credit);
  startSea(stage, stage.querySelector<HTMLCanvasElement>(".world-sea")!, {
    width: AW,
    height: AH,
    landPath: world.landPath,
    landRepeat: 720 * SC,
    project: projectLatLon,
  });
}
