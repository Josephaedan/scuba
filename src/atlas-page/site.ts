// Site page with two tabs: "Map and conditions" and "Animals".
import {
  CLEAR,
  depthTint,
  edgeDepth,
  PALETTE,
  prepareReef,
  prepareTopo,
  renderChartFrame,
  renderCompass,
  renderCrossSectionSvg,
  renderReadyMarker,
  renderTopoSvg,
  type AnimalGroup,
  type AtlasSiteDetail,
  type SiteSpeciesEntry,
} from "../atlas/index";
import {
  buildAnimalLoop,
  DIVER_ICON,
  esc,
  fmtCount,
  fmtDepth,
  GROUP_LABELS,
  MONTHS,
  MONTHS_SHORT,
} from "./shared";

type TimeSlot = "earlyMorning" | "afternoon" | "night";

const SLOT_LABELS: Record<TimeSlot, string> = {
  earlyMorning: "Morning",
  afternoon: "Afternoon",
  night: "Night",
};

function diveUrl(siteId: string, month: number, slot: TimeSlot): string {
  return `./dive.html?site=${encodeURIComponent(siteId)}&month=${month + 1}&slot=${slot}`;
}

function defaultViewForSite(detail: AtlasSiteDetail): {
  s: number;
  u0: number;
  v0: number;
} {
  if (detail.id === "usat-liberty") {
    return { s: 7.1, u0: -101.4, v0: -59 };
  }
  // A liner from bow to stern, with the whole chart round her mapped.
  if (detail.id === "ss-president-coolidge") {
    return { s: 2.05, u0: -398, v0: -168 };
  }
  // Zoom to the rock itself: everything that stands clear of the floor, without the odd far boulder.
  const { topo } = detail;
  const { G } = prepareTopo(topo);
  const clear = 3 - edgeDepth(topo);
  const us: number[] = [];
  const vs: number[] = [];
  for (let k = 0; k < G.length; k++) {
    if (G[k] <= clear) continue;
    us.push(topo.x0 + (k % topo.w) * topo.step);
    vs.push(topo.z0 + Math.floor(k / topo.w) * topo.step);
  }
  const marks = [topo.start.p, ...topo.landmarks.map((l) => l.p)];
  const span = (all: number[], axis: 0 | 1): [number, number] => {
    all.sort((a, b) => a - b);
    const at = marks.map((p) => p[axis]);
    const cut = Math.floor(all.length * 0.01);
    return [
      Math.min(...at, all[cut] ?? Infinity) - 2,
      Math.max(...at, all[all.length - 1 - cut] ?? -Infinity) + 2,
    ];
  };
  const [x0, x1] = span(us, 0);
  const [z0, z1] = span(vs, 1);
  // The free part of the chart: right of and below the title, above the scale bar.
  const s = Math.min(900 / (x1 - x0), 450 / (z1 - z0));
  return {
    s,
    u0: (x0 + x1) / 2 - 820 / s,
    v0: (z0 + z1) / 2 - 345 / s,
  };
}

/** Whether the water around the rock or wreck is dark enough that text on it must be light. */
function isDeepChart(detail: AtlasSiteDetail): boolean {
  return !detail.topo.hasSlope && edgeDepth(detail.topo) > 22;
}

/** Behind dark names that lie on the golden rock. */
const ROCK_HALO = "#FFE6B0";

type Box = [x0: number, y0: number, x1: number, y1: number];

/** Finds room for a landmark's name near its point, clear of everything placed before it. */
function placeLabel(
  x: number,
  y: number,
  width: number,
  taken: Box[],
): [number, number] {
  let best: [number, number] = [0, -64];
  let least = Infinity;
  for (const r of [70, 105, 145, 190]) {
    for (const a of [-90, -45, -135, 45, 135, 0, 180, 90]) {
      const dx = Math.cos((a * Math.PI) / 180) * (r + width * 0.35);
      const dy = Math.sin((a * Math.PI) / 180) * r || -1;
      const cy = y + dy + (dy < 0 ? -20 : 24);
      const cx = x + dx;
      const b: Box = [cx - width / 2, cy - 24, cx + width / 2, cy + 22];
      let clash = b[0] < 50 || b[2] > 1390 || b[1] < 50 || b[3] > 580 ? 1e6 : 0;
      for (const t of taken) {
        clash +=
          Math.max(0, Math.min(b[2], t[2]) - Math.max(b[0], t[0])) *
          Math.max(0, Math.min(b[3], t[3]) - Math.max(b[1], t[1]));
      }
      if (clash < least) {
        least = clash;
        best = [dx, dy];
      }
      if (least === 0) return best;
    }
  }
  return best;
}

function buildStartButton(
  siteId: string,
  month: number,
  slot: TimeSlot,
  extraClass = "",
): HTMLElement {
  const a = document.createElement("a");
  a.className = `go-dive ${extraClass}`.trim();
  a.href = diveUrl(siteId, month, slot);
  a.innerHTML = `${DIVER_ICON}<span><b>Start the dive</b><span class="go-sub">${MONTHS[month]}, ${SLOT_LABELS[slot].toLowerCase()}</span></span>`;
  return a;
}

function buildHeroMapSvg(detail: AtlasSiteDetail): string {
  const MW = 1440;
  const MH = 650;
  const { topo } = detail;
  const { s, u0, v0 } = defaultViewForSite(detail);
  const { G } = prepareTopo(topo);
  const X = (u: number, v: number): [number, number] => [
    (u - u0) * s,
    (v - v0) * s,
  ];

  let out = renderTopoSvg(topo, MW, MH, s, u0, v0, { lines: true });

  // Depth contour labels along the right edge
  const labelU = u0 + (MW - 88) / s;
  const labelI = Math.max(
    0,
    Math.min(topo.w - 1, Math.round((labelU - topo.x0) / topo.step)),
  );
  for (let d = 5; d <= 30; d += 5) {
    let j = 0;
    while (j < topo.h - 1 && G[labelI + j * topo.w] > -d) j++;
    if (j === 0 || j === topo.h - 1) continue; // this depth is not crossed here
    const [, py] = X(labelU, topo.z0 + j * topo.step);
    // A chart that reaches far below the diver keeps these from under the page's figures.
    if (py > (topo.maxDepth ? 230 : 38) && py < MH - 24) {
      out += `<text class="iso" x="${(MW - 70).toFixed(1)}" y="${(py + 5).toFixed(1)}" style="stroke:${depthTint(d)}" fill="${d > 22 ? PALETTE.shell : PALETTE.ink}">${d} m</text>`;
    }
  }

  // Landmark callouts: use site-supplied labelOffset when present, else clean auto layout.
  const libertyOffsets: Record<string, [number, number]> = {
    "Rudder swim-through": [-150, -86],
    "Stern gun": [-215, -46],
    "Lower boiler": [-110, -120],
    Bridge: [-30, -140],
    Booms: [95, 58],
    "Foredeck gun": [-20, -186],
  };

  const [bx, by] = X(topo.start.p[0], topo.start.p[1]);
  const taken: Box[] = [
    [0, 0, Math.min(800, 60 + detail.name.length * 52), 185], // title
    [900, 0, 1440, 100], // figures
    [1270, 455, 1390, 580], // compass
  ];
  for (const l of topo.landmarks) {
    const [x, y] = X(l.p[0], l.p[1]);
    taken.push([x - 9, y - 9, x + 9, y + 9]);
  }

  // Decide which side of the start beacon is clear for "You start here".
  const leftStartBox: Box = [bx - 165, by - 20, bx - 18, by + 26];
  const rightStartBox: Box = [bx + 18, by - 20, bx + 165, by + 26];
  const startClash = (b: Box) => {
    let c =
      b[0] < 50 || b[2] > MW - 50 || b[1] < 50 || b[3] > MH - 50 ? 1e6 : 0;
    for (const t of taken) {
      c +=
        Math.max(0, Math.min(b[2], t[2]) - Math.max(b[0], t[0])) *
        Math.max(0, Math.min(b[3], t[3]) - Math.max(b[1], t[1]));
    }
    return c;
  };
  const startRight = startClash(rightStartBox) < startClash(leftStartBox);
  taken.push(startRight ? rightStartBox : leftStartBox);

  for (let idx = 0; idx < topo.landmarks.length; idx++) {
    const l = topo.landmarks[idx];
    const [x, y] = X(l.p[0], l.p[1]);
    if (x < 30 || x > MW - 30 || y < 30 || y > MH - 30) continue;
    const preset =
      l.labelOffset ??
      (detail.id === "usat-liberty" ? libertyOffsets[l.name] : undefined);
    if (detail.id === "usat-liberty" && !preset) continue;
    const width = Math.max(44, l.name.length * 9.6);
    const [dx, dy] = preset ?? placeLabel(x, y, width, taken);
    const ex = Math.max(90, Math.min(MW - 90, x + dx));
    const ey = Math.max(60, Math.min(MH - 60, y + dy));
    if (!preset) {
      const cy = ey + (dy < 0 ? -20 : 24);
      taken.push([ex - width / 2, cy - 24, ex + width / 2, cy + 22]);
    }
    const vx = Math.max(
      0,
      Math.min(topo.w - 1, Math.round((ex / s + u0 - topo.x0) / topo.step)),
    );
    const vy = Math.max(
      0,
      Math.min(topo.h - 1, Math.round((ey / s + v0 - topo.z0) / topo.step)),
    );
    const under = -G[vx + vy * topo.w];
    const onRock =
      !!topo.floor &&
      topo.wreckless &&
      prepareReef(topo).rise[vx + vy * topo.w] > CLEAR;
    const onWreck = !topo.wreckless && topo.mat[vx + vy * topo.w] >= 3;
    const ha = onRock || onWreck ? ROCK_HALO : depthTint(under);
    const dk = preset
      ? !onRock && !onWreck && (isDeepChart(detail) || ey > 420)
      : under > 20 && !onRock && !onWreck;
    out += `<path d="M${x.toFixed(1)} ${y.toFixed(1)}L${ex.toFixed(1)} ${ey.toFixed(1)}" stroke="${dk ? PALETTE.shell : PALETTE.ink}" stroke-width="1.6"/>`;
    out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${PALETTE.shell}" stroke="${PALETTE.ink}" stroke-width="2"/>`;
    out += `<g class="lm" stroke="${ha}" stroke-width="6" paint-order="stroke" stroke-linejoin="round" fill="${dk ? PALETTE.shell : PALETTE.ink}">`;
    out += `<text x="${ex.toFixed(1)}" y="${(ey + (dy < 0 ? -26 : 20)).toFixed(1)}" text-anchor="middle">${esc(l.name)}</text>`;
    if (l.depth != null) {
      out += `<text class="s" x="${ex.toFixed(1)}" y="${(ey + (dy < 0 ? -8 : 38)).toFixed(1)}" text-anchor="middle">${l.depth} m</text>`;
    }
    out += `</g>`;
  }

  // Start point beacon
  const [sx, sy] = X(topo.start.p[0], topo.start.p[1]);
  out += renderReadyMarker(sx, sy, 8);
  const startLabelX = startRight ? sx + 24 : sx - 24;
  const startAnchor = startRight ? "start" : "end";
  const startCell =
    Math.round(
      (topo.start.p[0] + (startRight ? 8 : -8) - topo.x0) / topo.step,
    ) +
    Math.round((topo.start.p[1] - topo.z0) / topo.step) * topo.w;
  const startOnRock =
    !!topo.floor && topo.wreckless && prepareReef(topo).rise[startCell] > CLEAR;
  out += `<g class="lm" stroke="${startOnRock ? ROCK_HALO : depthTint(31)}" stroke-width="6" paint-order="stroke" stroke-linejoin="round" fill="${startOnRock ? PALETTE.ink : PALETTE.shell}"><text x="${startLabelX.toFixed(1)}" y="${(sy + 2).toFixed(1)}" text-anchor="${startAnchor}">You start here</text><text class="s" x="${startLabelX.toFixed(1)}" y="${(sy + 20).toFixed(1)}" text-anchor="${startAnchor}">${topo.start.depth} m</text></g>`;

  // Scale bar (0, 20, 40 m)
  const sbX = 882 - 40 * s; // ends before the Start button
  const sbY = 592;
  for (let i = 0; i < 4; i++) {
    out += `<rect x="${(sbX + i * 10 * s).toFixed(1)}" y="${sbY}" width="${(10 * s).toFixed(1)}" height="9" fill="${i % 2 ? PALETTE.shell : PALETTE.ink}" stroke="${PALETTE.shell}" stroke-width="1.5"/>`;
  }
  for (const k of [0, 20, 40]) {
    out += `<text class="sc" fill="${PALETTE.shell}" x="${(sbX + k * s).toFixed(1)}" y="${sbY + 27}" text-anchor="middle">${k}${k === 40 ? " m" : ""}</text>`;
  }

  // Compass rose
  const northDeg = (Math.atan2(topo.north[0], -topo.north[1]) * 180) / Math.PI;
  out += renderCompass(
    1330,
    520,
    34,
    northDeg,
    isDeepChart(detail) ? PALETTE.shell : PALETTE.ink,
  );
  out += renderChartFrame(MW, MH, 16, 44);
  return out;
}

function buildConditionLine(
  title: string,
  values: number[] | null,
  unit: string,
  month: number,
): string {
  if (!values || values.length !== 12) {
    return `<div class="cond-line"><p class="cond-line-head"><b>${esc(title)}</b><span>–</span></p><p class="cond-range">No monthly data available.</p></div>`;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = Math.max(0.5, (max - min) * 0.25);
  const lo = min - pad;
  const hi = max + pad;
  const x = (i: number) => 14 + i * 29.2;
  const y = (q: number) => 96 - ((q - lo) / (hi - lo)) * 78;
  const segs = values
    .map((q, i) =>
      i
        ? `<path d="M${x(i - 1).toFixed(1)} ${y(values[i - 1]).toFixed(1)}L${x(i).toFixed(1)} ${y(q).toFixed(1)}" stroke="${PALETTE.sea}" stroke-width="4" stroke-linecap="round"/>`
        : "",
    )
    .join("");
  const dot = `<circle cx="${x(month).toFixed(1)}" cy="${y(values[month]).toFixed(1)}" r="8" fill="${PALETTE.amber}" stroke="${PALETTE.ink}" stroke-width="2"/>`;
  const labels = MONTHS_SHORT.map(
    (m, i) =>
      `<text font-size="14" font-weight="600" x="${x(i).toFixed(1)}" y="121" text-anchor="middle" fill="${PALETTE.ink}">${m[0]}</text>`,
  ).join("");
  const cur =
    unit === "°C" ? values[month].toFixed(1) : Math.round(values[month]);
  const range =
    min === max
      ? `${min} ${esc(unit)}`
      : `${min} to ${max} ${esc(unit)} over the year`;
  return `<div class="cond-line">
    <p class="cond-line-head"><b>${esc(title)}</b><span>${cur} ${esc(unit)}</span></p>
    <svg viewBox="0 0 350 126" aria-label="${esc(title)} by month">${segs}<path d="M0 104H350" stroke="${PALETTE.ink}" stroke-width="1.5"/>${dot}${labels}</svg>
    <p class="cond-range">${range}</p>
  </div>`;
}

export function renderSitePage(
  detail: AtlasSiteDetail,
  container: HTMLElement,
  initialTab: "map" | "animals",
  onNavigate: (hash: string) => void,
): void {
  let tab = initialTab;
  // Default to November (index 10) for USAT Liberty to match approved design, else current month.
  let month = detail.id === "usat-liberty" ? 10 : new Date().getMonth();
  let slot: TimeSlot = "earlyMorning";
  let activeGroup: AnimalGroup | "all" = "fish";
  let showAll = false;
  let selectedId =
    detail.species.find((s) => s.id === "emperor-angelfish")?.id ??
    detail.species[0]?.id ??
    "";

  const page = document.createElement("main");
  page.className = "site-page";

  function render(): void {
    const place =
      [detail.region, detail.country].filter(Boolean).join(", ") || "–";
    const tabBar = document.createElement("div");
    tabBar.className = "site-tabs";
    tabBar.setAttribute("role", "tablist");
    tabBar.innerHTML = `
      <button type="button" role="tab" aria-selected="${tab === "map"}" class="${tab === "map" ? "on" : ""}" data-tab="map">Map and conditions</button>
      <button type="button" role="tab" aria-selected="${tab === "animals"}" class="${tab === "animals" ? "on" : ""}" data-tab="animals">Animals <small>${fmtCount(detail.speciesCount, detail.speciesMore)}</small></button>
    `;
    tabBar.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest("button");
      if (!btn) return;
      const next = btn.dataset.tab as "map" | "animals";
      if (next === tab) return;
      tab = next;
      onNavigate(
        next === "animals"
          ? `#/site/${encodeURIComponent(detail.id)}/animals`
          : `#/site/${encodeURIComponent(detail.id)}`,
      );
      render();
    });

    page.replaceChildren();

    if (tab === "map") {
      page.appendChild(tabBar);
      const hero = document.createElement("section");
      hero.className = isDeepChart(detail) ? "site-hero deep" : "site-hero";
      const tempC = detail.conditions.temperatureC?.[month];
      const visM = detail.conditions.visibilityM?.[month];
      hero.innerHTML = `
        <svg class="site-hero-map" viewBox="0 0 1440 650" role="img" aria-label="Depth map of ${esc(detail.name)}">${buildHeroMapSvg(detail)}</svg>
        <div class="site-hero-title">
          <h1>${esc(detail.name)}</h1>
          <p>${esc(place)}</p>
        </div>
        <div class="site-hero-stats">
          <div><b>${fmtDepth(detail.depthM)}</b>deepest</div>
          <div><b>${tempC != null ? `${tempC.toFixed(1)} °C` : "–"}</b>water in ${MONTHS[month]}</div>
          <div><b>${visM != null ? `${Math.round(visM)} m` : "–"}</b>visibility in ${MONTHS[month]}</div>
          <div><b>${fmtCount(detail.speciesCount, detail.speciesMore)}</b>species</div>
        </div>
        <div class="site-stamp">Not For Navigation</div>
      `;
      page.appendChild(hero);

      // Month & time-slot strip + Start button
      const strip = document.createElement("section");
      strip.className = "site-strip";
      const counts = detail.conditions.sightings;
      const maxC = Math.max(1, ...(counts ?? [1]));
      const barsHtml = MONTHS_SHORT.map((m, i) => {
        const c = counts?.[i] ?? 0;
        const h = c > 0 ? Math.max(3, (c / maxC) * 78) : 0;
        return `<button type="button" class="month-bar ${i === month ? "on" : ""}" data-m="${i}" aria-pressed="${i === month}" aria-label="${MONTHS[i]}, ${c > 0 ? `${c} sightings` : "no records"}"><i style="height:${h.toFixed(0)}px"></i><span>${m}</span></button>`;
      }).join("");
      const curCount = counts?.[month];
      strip.innerHTML = `
        <div class="site-months">
          <h3>Sightings by month</h3>
          <div class="month-bars">${barsHtml}</div>
        </div>
        <div class="site-when">
          <h3>${MONTHS[month]}</h3>
          <p>${curCount != null ? `${curCount.toLocaleString("en-US")} sightings` : "–"}</p>
          <div class="slot-seg" role="group" aria-label="Time of day">
            ${(["earlyMorning", "afternoon", "night"] as TimeSlot[])
              .map(
                (sl) =>
                  `<button type="button" class="${sl === slot ? "on" : ""}" data-slot="${sl}" aria-pressed="${sl === slot}">${SLOT_LABELS[sl]}</button>`,
              )
              .join("")}
          </div>
        </div>
      `;
      strip.appendChild(
        buildStartButton(detail.id, month, slot, "site-strip-go"),
      );

      strip.addEventListener("click", (e) => {
        const mb = (e.target as HTMLElement).closest<HTMLButtonElement>(
          ".month-bar",
        );
        if (mb) {
          month = Number(mb.dataset.m);
          render();
          return;
        }
        const sb = (e.target as HTMLElement).closest<HTMLButtonElement>(
          ".slot-seg button",
        );
        if (sb) {
          slot = sb.dataset.slot as TimeSlot;
          render();
        }
      });
      page.appendChild(strip);

      // Cross section + conditions by month
      const low = document.createElement("section");
      low.className = "site-low";
      low.innerHTML = `
        <div>
          <h2>Depth profile</h2>
          <svg class="site-section-svg" viewBox="0 0 960 352" role="img" aria-label="Depth profile">${renderCrossSectionSvg(detail.topo, 960, 352, { labels: true })}</svg>
        </div>
        <div>
          <h2>Conditions by month</h2>
          ${buildConditionLine("Water", detail.conditions.temperatureC, "°C", month)}
          ${buildConditionLine("Visibility", detail.conditions.visibilityM, "m", month)}
        </div>
      `;
      page.appendChild(low);
    } else {
      // Animals tab
      const head = document.createElement("div");
      head.className = "site-animals-head";
      head.innerHTML = `<div><h1>${esc(detail.name)}</h1><p>${esc(place)}</p></div>`;
      head.appendChild(buildStartButton(detail.id, month, slot));
      page.appendChild(head);
      page.appendChild(tabBar);

      const groups: (AnimalGroup | "all")[] = [
        "all",
        "fish",
        "invertebrate",
        "coral-anemone",
        "shark-ray",
        ...(detail.species.some((s) => s.group === "turtle-mammal")
          ? (["turtle-mammal"] as const)
          : []),
      ];
      const countOf = (g: AnimalGroup | "all") =>
        g === "all"
          ? detail.species.length
          : detail.species.filter((s) => s.group === g).length;

      const filtered =
        activeGroup === "all"
          ? detail.species
          : detail.species.filter((s) => s.group === activeGroup);
      const selected: SiteSpeciesEntry | undefined =
        filtered.find((s) => s.id === selectedId) ?? filtered[0];
      if (selected) selectedId = selected.id;

      const rowsToShow = showAll ? filtered : filtered.slice(0, 60);
      const maxMo = Math.max(1, ...rowsToShow.flatMap((x) => x.monthly ?? []));

      const body = document.createElement("div");
      body.className = "site-animals-body";

      const listCol = document.createElement("div");
      listCol.className = "site-animals-list";
      const chipsHtml = groups
        .filter((g) => g === "all" || countOf(g) > 0)
        .map((g) => {
          const label = g === "all" ? "All" : GROUP_LABELS[g];
          const num =
            g === "all"
              ? fmtCount(detail.speciesCount, detail.speciesMore)
              : fmtCount(countOf(g));
          return `<button type="button" class="${activeGroup === g ? "on" : ""}" data-group="${g}">${esc(label)} <b>${num}</b></button>`;
        })
        .join("");

      const monthHead = MONTHS_SHORT.map(
        (m, i) => `<span class="${i === month ? "on" : ""}">${m[0]}</span>`,
      ).join("");

      const rowsHtml = rowsToShow
        .map((s) => {
          const cells = MONTHS_SHORT.map((_, i) => {
            const v = s.monthly?.[i] ?? 0;
            const bg = v
              ? mixHexColor("#DCEAD8", "#1E5058", Math.sqrt(v / maxMo))
              : "transparent";
            const fg = v / maxMo > 0.3 ? PALETTE.shell : PALETTE.ink;
            return `<span class="${i === month ? "cur" : ""}" style="background:${bg};color:${fg}">${v || ""}</span>`;
          }).join("");
          const depthRange =
            s.depthShallowM != null && s.depthDeepM != null
              ? `${s.depthShallowM} to ${s.depthDeepM} m`
              : "–";
          return `<tr class="${selected?.id === s.id ? "on" : ""}" data-species="${esc(s.id)}" tabindex="0">
            <td><b>${esc(s.name)}</b><i>${esc(s.scientificName)}</i></td>
            <td><div class="mm-grid">${cells}</div></td>
            <td>${esc(depthRange)}</td>
            <td>${fmtCount(s.records)}</td>
          </tr>`;
        })
        .join("");

      listCol.innerHTML = `
        <div class="kind-chips" role="group" aria-label="Filter by kind">${chipsHtml}</div>
        <table class="species-table">
          <thead><tr><th>${activeGroup === "all" ? "All species" : esc(GROUP_LABELS[activeGroup])}, most seen first</th><th><div class="mm-grid">${monthHead}</div></th><th>Lives at</th><th>Sightings</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        ${rowsToShow.length < filtered.length ? `<button type="button" class="species-more">Show all ${fmtCount(filtered.length)}</button>` : ""}
      `;

      listCol.addEventListener("click", (e) => {
        const chip = (e.target as HTMLElement).closest<HTMLButtonElement>(
          ".kind-chips button",
        );
        if (chip) {
          activeGroup = chip.dataset.group as AnimalGroup | "all";
          showAll = false;
          render();
          return;
        }
        if ((e.target as HTMLElement).closest(".species-more")) {
          showAll = true;
          render();
          return;
        }
        const row = (e.target as HTMLElement).closest<HTMLTableRowElement>(
          "tbody tr",
        );
        if (row && row.dataset.species) {
          selectedId = row.dataset.species;
          render();
        }
      });
      listCol.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const row = (e.target as HTMLElement).closest<HTMLTableRowElement>(
          "tbody tr",
        );
        if (row && row.dataset.species) {
          e.preventDefault();
          selectedId = row.dataset.species;
          render();
        }
      });

      const detCol = document.createElement("aside");
      detCol.className = "species-detail";
      if (selected) {
        const media = buildAnimalLoop(
          selected.loopUrl,
          selected.stillUrl,
          selected.name,
          detail.id,
        );
        if (media) {
          media.classList.add("species-media");
          detCol.appendChild(media);
        }

        const maxS = Math.max(1, ...(selected.monthly ?? [1]));
        const bars = MONTHS_SHORT.map((m, i) => {
          const v = selected.monthly?.[i] ?? 0;
          const h = v > 0 ? Math.max(3, (v / maxS) * 60) : 0;
          return `<div class="species-mini-bar ${i === month ? "on" : ""}"><i style="height:${h.toFixed(0)}px"></i><span>${m[0]}</span></div>`;
        }).join("");

        const surveyText =
          selected.surveys != null
            ? detail.totalSurveys != null
              ? `${selected.surveys} of ${detail.totalSurveys}`
              : String(selected.surveys)
            : "–";

        const depthText =
          selected.depthShallowM != null && selected.depthDeepM != null
            ? `Lives from ${selected.depthShallowM} to ${selected.depthDeepM} m`
            : "Depth range unknown";

        const detBody = document.createElement("div");
        detBody.className = "species-detail-body";
        detBody.innerHTML = `
          <h2>${esc(selected.name)}</h2>
          <p><i>${esc(selected.scientificName)}</i></p>
          <div class="species-facts">
            <div><b>${fmtCount(selected.records)}</b>sightings here</div>
            <div><b>${surveyText}</b>reef surveys nearby</div>
            <div><b>${selected.lengthCm != null ? `${selected.lengthCm} cm` : "–"}</b>longest</div>
          </div>
          <h3>Seen here by month</h3>
          <div class="species-mini-bars">${bars}</div>
          <h3>Where on the ${detail.isWreck ? "wreck" : "site"}</h3>
          <svg viewBox="58 22 902 290" style="width:100%;height:132px;display:block" preserveAspectRatio="none" aria-hidden="true">${renderCrossSectionSvg(detail.topo, 960, 352, { labels: false })}</svg>
          <p class="species-depth-note">${esc(depthText)}</p>
        `;
        detCol.appendChild(detBody);
      }

      body.append(listCol, detCol);
      page.appendChild(body);
    }
  }

  render();
  container.replaceChildren(page);
}

function mixHexColor(a: string, b: string, t: number): string {
  const p = (h: string) => [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ];
  const ha = p(a);
  const hb = p(b);
  return (
    "#" +
    ha
      .map((v, i) =>
        Math.round(v + (hb[i] - v) * t)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
