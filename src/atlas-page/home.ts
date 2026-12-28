// Atlas home page: nautical world chart with heavily smoothed GMRT ocean depth bands and all catalogue sites.
import {
  PALETTE,
  renderChartFrame,
  renderCompass,
  renderReadyMarker,
  type Atlas,
  type AtlasSiteSummary,
} from "../atlas/index";
import { attachPinTooltip } from "./pin-tooltip";
import { startSea } from "./sea-motion";
import { dotIcon, esc, prefersReducedMotion, shipIcon } from "./shared";
import { renderSiteCards } from "./site-cards";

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

interface PlacedPin {
  site: AtlasSiteSummary;
  /** True geographic chart position. */
  ax: number;
  ay: number;
  /** Rendered marker position after gentle overlap separation. */
  x: number;
  y: number;
  r: number;
}

/**
 * Separates nearby pins just enough that none overlap on the world chart.
 * Live dive sites stay tightly anchored; displaced pins get a subtle leader tick back to their true spot.
 */
function layoutPins(sites: readonly AtlasSiteSummary[]): PlacedPin[] {
  const items: PlacedPin[] = sites.map((site) => {
    const [ax, ay] = projectLatLon(site.latitude, site.longitude);
    const r = site.hasDive ? 9.5 : site.isWreck ? 5.6 : 3.6;
    return { site, ax, ay, x: ax, y: ay, r };
  });
  const gap = 2.0;

  for (let iter = 0; iter < 160; iter++) {
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        const min = a.r + b.r + gap;
        if (d < min) {
          if (d < 1e-3) {
            const ang = (i + j) * 2.39996;
            dx = Math.cos(ang);
            dy = Math.sin(ang);
            d = 1;
          }
          const push = (min - d) / d;
          const wa = a.site.hasDive ? 0.12 : 0.88;
          const wb = b.site.hasDive ? 0.12 : 0.88;
          const w = wa + wb;
          a.x -= dx * push * (wa / w);
          a.y -= dy * push * (wa / w);
          b.x += dx * push * (wb / w);
          b.y += dy * push * (wb / w);
        }
      }
    }
    const pull = iter < 120;
    for (const a of items) {
      if (pull) {
        const k = a.site.hasDive ? 0.12 : 0.03;
        a.x += (a.ax - a.x) * k;
        a.y += (a.ay - a.y) * k;
      }
      a.x = Math.max(PAD + a.r + 3, Math.min(AW - PAD - a.r - 3, a.x));
      a.y = Math.max(PAD + a.r + 3, Math.min(AH - PAD - a.r - 3, a.y));
    }
  }
  return items;
}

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

  // No names on the chart: a site's name is in the tooltip of its pin.
  const placed = layoutPins(sites);
  const positions = new Map<string, readonly [number, number]>();
  let leadersSvg = "";
  let pinsSvg = "";
  let pulsesSvg = "";
  const livePins: PlacedPin[] = [];

  for (const p of placed) {
    const { site: s, ax, ay, x, y } = p;
    positions.set(s.id, [x, y]);
    if (Math.hypot(x - ax, y - ay) > 2.5) {
      leadersSvg += `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/><circle cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="1.6"/>`;
    }
    if (s.hasDive) {
      livePins.push(p);
      continue;
    }
    const marker = s.isWreck ? shipIcon(x, y, 0.72) : dotIcon(x, y, 2.8, 1.3);
    pinsSvg += `<g class="site-pin" data-site="${esc(s.id)}" role="button" tabindex="0" aria-label="${esc(s.name)} — no dive yet"><circle class="hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7" fill="transparent"/>${marker}</g>`;
  }

  // Draw dive-ready sites on top with compact double-ring coral beacons
  let pulse = 0;
  for (const { site: s, x, y } of livePins) {
    pulsesSvg += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="9.5" style="animation-delay:${(-0.85 * (pulse++ % 6)).toFixed(2)}s"/>`;
    const wreckOverlay = s.isWreck
      ? shipIcon(x, y + 0.6, 0.58, PALETTE.ink, "none")
      : "";
    pinsSvg += `<g class="site-pin" data-site="${esc(s.id)}" role="button" tabindex="0" aria-label="${esc(s.name)} — dive now"><circle class="hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="10" fill="transparent"/>${renderReadyMarker(x, y, 5.5, 3, 1.8, 1.6)}${wreckOverlay}</g>`;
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
        <g class="site-leaders">${leadersSvg}</g>
        <g class="site-pulses">${pulsesSvg}</g>
        ${pinsSvg}
        <circle class="pin-ring" r="0"/>
      </g>
      ${renderCompass(92, 690, 34, 0)}
      ${renderChartFrame(AW, AH, PAD, 44)}
    </svg>

    <div class="atlas-legend-box">
      <h2>${sites.length} dive sites</h2>
      <p class="atlas-legend-key"><svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">${renderReadyMarker(15, 15, 6, 3, 1.8, 1.6)}</svg>Dive now</p>
      <p class="atlas-legend-key"><svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">${shipIcon(15, 15, 0.9)}</svg>Wreck</p>
      <p class="atlas-legend-key"><svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">${dotIcon(15, 15, 3.6, 1.5)}</svg>Reef, rock or cave</p>
    </div>

    <div class="atlas-depth-box" aria-label="Ocean depth key">
      <div class="atlas-depth-swatches">${swatches}</div>
      <p class="atlas-depth-labels"><span>0 m</span><span>1,800</span><span>3,800+</span></p>
    </div>

    <a class="atlas-jump-sites" href="#atlas-sites">Browse all ${sites.length} sites ↓</a>
  `;

  const credit = document.createElement("footer");
  credit.className = "atlas-credit";
  credit.textContent = `${world.credit} ${world.landCredit}`;

  container.replaceChildren(stage, credit);
  const tooltip = attachPinTooltip(stage, {
    sites,
    project: projectLatLon,
    positions,
    width: AW,
    initialSelectId,
    onNavigate,
  });
  const cards = renderSiteCards({
    sites,
    stage,
    onNavigate,
    onSelectOnMap: (siteId) => tooltip.selectSite(siteId),
  });
  container.insertBefore(cards, credit);

  stage.querySelector(".atlas-jump-sites")?.addEventListener("click", (e) => {
    e.preventDefault();
    cards.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  });
  startSea(stage, stage.querySelector<HTMLCanvasElement>(".world-sea")!, {
    width: AW,
    height: AH,
    landPath: world.landPath,
    landRepeat: 720 * SC,
    project: projectLatLon,
  });
}
