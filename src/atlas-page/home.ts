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
import { dotIcon, esc, shipIcon } from "./shared";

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
  let pinsSvg = "";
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

  // Draw dive-ready sites prominently on top with coral beacons
  let pulse = 0;
  for (const s of liveSites) {
    const [x, y] = projectLatLon(s.latitude, s.longitude);
    pulsesSvg += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="18" style="animation-delay:${(-0.85 * (pulse++ % 6)).toFixed(2)}s"/>`;
    const wreckOverlay = s.isWreck
      ? shipIcon(x, y + 1, 1.15, PALETTE.ink, "none")
      : "";
    pinsSvg += `<g class="site-pin" data-site="${esc(s.id)}" role="button" tabindex="0" aria-label="${esc(s.name)} — dive now">${renderReadyMarker(x, y, 13)}${wreckOverlay}</g>`;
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
        <circle class="pin-ring" r="0"/>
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

  const credit = document.createElement("footer");
  credit.className = "atlas-credit";
  credit.textContent = `${world.credit} ${world.landCredit}`;

  container.replaceChildren(stage, credit);
  attachPinTooltip(stage, {
    sites,
    project: projectLatLon,
    width: AW,
    initialSelectId,
    onNavigate,
  });
  startSea(stage, stage.querySelector<HTMLCanvasElement>(".world-sea")!, {
    width: AW,
    height: AH,
    landPath: world.landPath,
    landRepeat: 720 * SC,
    project: projectLatLon,
  });
}
