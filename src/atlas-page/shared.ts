// Shared header, icons, search dropdown and formatting helpers for the dive atlas pages.
import {
  PALETTE,
  SITES_WITH_BG,
  type Atlas,
  type AnimalGroup,
} from "../atlas/index";

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const GROUP_LABELS: Record<AnimalGroup, string> = {
  fish: "Fish",
  "shark-ray": "Sharks and rays",
  "coral-anemone": "Corals and anemones",
  invertebrate: "Invertebrates",
  "turtle-mammal": "Turtles and mammals",
};

export const MAG_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="${PALETTE.ink}" stroke-width="2.6" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M21 21l-5.6-5.6"/></svg>`;

export function shipIcon(
  x: number,
  y: number,
  s = 1,
  f: string = PALETTE.ink,
  k: string = PALETTE.shell,
): string {
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s})"><path d="M-7 1H7L4.5 6H-4.5ZM-1 0V-7H1V-5L5 -3.5L1 -2V0Z" fill="${f}" stroke="${k}" stroke-width="2.4" paint-order="stroke" stroke-linejoin="round"/></g>`;
}

export function dotIcon(
  x: number,
  y: number,
  r = 4.6,
  strokeWidth = 2,
): string {
  return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${PALETTE.ink}" stroke="${PALETTE.shell}" stroke-width="${strokeWidth}"/>`;
}

export const DIVER_ICON = `<svg width="140" height="118" viewBox="0 0 168 118" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<path d="M104 62L66 68" stroke-width="21"/><path d="M62 68L40 60L24 70" stroke-width="11"/><path d="M62 72L38 82" stroke-width="11"/>
<path d="M25 65L4 60L9 76L25 75Z" fill="#fff" stroke-width="4"/><path d="M39 77L14 84L22 99L41 87Z" fill="#fff" stroke-width="4"/>
<path d="M104 68L114 86L131 88" stroke-width="9"/>
<path d="M100 40L66 46" stroke="${PALETTE.red}" stroke-width="25"/><path d="M99 41L68 46.5" stroke-width="17"/><path d="M106 40L111 39" stroke-width="7"/>
<circle cx="126" cy="54" r="14.5" fill="#fff" stroke="none"/><path d="M127 49H143V60H131Z" fill="${PALETTE.red}" stroke="${PALETTE.red}" stroke-width="3"/><path d="M132 52H142V57H134Z" fill="#fff" stroke="none"/>
<path d="M112 38Q124 32 138 66" stroke-width="4"/><path d="M134 67H142" stroke-width="8"/>
<g stroke-width="3.5"><circle cx="150" cy="46" r="5"/><circle cx="143" cy="29" r="7"/><circle cx="155" cy="14" r="4"/></g></svg>`;

export function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function fmtCount(n: number | null | undefined, more = false): string {
  if (n == null) return "–";
  return n.toLocaleString("en-US") + (more ? "+" : "");
}

export function fmtDepth(m: number | null | undefined): string {
  if (m == null) return "–";
  return `${Math.round(m)} m`;
}

export function prefersReducedMotion(): boolean {
  return (
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  );
}

/** Builds the shared top header with navigation and live search across sites and animals. */
export function buildHeader(
  atlas: Atlas,
  active: "atlas" | "animals" | "",
  onNavigate: (hash: string) => void,
): HTMLElement {
  const header = document.createElement("header");
  header.className = "atlas-header";
  header.innerHTML = `
    <a class="atlas-brand" href="#/">Dive atlas</a>
    <nav class="atlas-nav" aria-label="Main">
      <a href="#/" class="${active === "atlas" ? "on" : ""}">Atlas</a>
      <a href="#/animals" class="${active === "animals" ? "on" : ""}">Animals</a>
    </nav>
    <div class="atlas-search-wrap">
      <label class="atlas-search" aria-label="Search sites and animals">
        ${MAG_ICON}
        <input type="search" placeholder="Search sites and animals" autocomplete="off" />
      </label>
      <div class="atlas-search-results" hidden></div>
    </div>
  `;

  const input = header.querySelector("input") as HTMLInputElement;
  const results = header.querySelector(".atlas-search-results") as HTMLElement;

  function renderResults(): void {
    const q = input.value.trim();
    if (!q) {
      results.hidden = true;
      results.innerHTML = "";
      return;
    }
    const found = atlas.search(q);
    const sites = found.sites.slice(0, 8);
    const animals = found.animals.slice(0, 8);
    if (!sites.length && !animals.length) {
      results.innerHTML = `<div class="atlas-search-item"><span>No matches for “${esc(q)}”.</span></div>`;
      results.hidden = false;
      return;
    }
    let html = "";
    if (sites.length) {
      html += `<div class="atlas-search-group">Sites</div>`;
      html += sites
        .map(
          (s) =>
            `<a class="atlas-search-item" href="${s.hasDive ? `#/site/${encodeURIComponent(s.id)}` : `#/?select=${encodeURIComponent(s.id)}`}">
              <span><b>${esc(s.name)}</b><small>${esc([s.region, s.country].filter(Boolean).join(", ") || "Dive site")}</small></span>
              <span class="atlas-search-badge ${s.hasDive ? "live" : ""}">${s.hasDive ? "Dive now" : "No dive yet"}</span>
            </a>`,
        )
        .join("");
    }
    if (animals.length) {
      html += `<div class="atlas-search-group">Animals</div>`;
      html += animals
        .map(
          (a) =>
            `<a class="atlas-search-item" href="#/animals?id=${encodeURIComponent(a.id)}">
              <span><b>${esc(a.name)}</b><small><i>${esc(a.scientificName)}</i></small></span>
              <span class="atlas-search-badge">${fmtCount(a.sightings)}</span>
            </a>`,
        )
        .join("");
    }
    results.innerHTML = html;
    results.hidden = false;
  }

  input.addEventListener("input", renderResults);
  input.addEventListener("focus", renderResults);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      results.hidden = true;
      input.blur();
    }
  });
  results.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest("a");
    if (!a) return;
    results.hidden = true;
    input.value = "";
    const href = a.getAttribute("href");
    if (href) {
      e.preventDefault();
      onNavigate(href);
    }
  });
  document.addEventListener("click", (e) => {
    if (!header.contains(e.target as Node)) results.hidden = true;
  });

  return header;
}

/** Creates a layered animal cut-out stage (animated WebP with alpha over the site's background still + light water tint). */
export function buildAnimalLoop(
  loopUrl: string | undefined,
  stillUrl: string | undefined,
  alt: string,
  bgSiteId?: string,
  watermarkText?: string,
): HTMLElement | null {
  if (!loopUrl) return null;
  const wrap = document.createElement("div");
  wrap.className = "animal-stage";
  const hasBg = Boolean(bgSiteId && SITES_WITH_BG.has(bgSiteId));
  if (hasBg && bgSiteId) {
    wrap.dataset.bg = bgSiteId;
    const bg = document.createElement("img");
    bg.className = "animal-stage-bg";
    bg.src = `./atlas-data/bg/${encodeURIComponent(bgSiteId)}.jpg`;
    bg.alt = "";
    bg.setAttribute("aria-hidden", "true");
    wrap.appendChild(bg);
  }
  const tint = document.createElement("div");
  tint.className = "animal-stage-tint";
  tint.setAttribute("aria-hidden", "true");
  wrap.appendChild(tint);

  const img = document.createElement("img");
  img.className = "animal-stage-fg";
  img.src = prefersReducedMotion() && stillUrl ? stillUrl : loopUrl;
  img.alt = alt;
  img.decoding = "async";
  wrap.appendChild(img);

  if (hasBg && watermarkText) {
    const wm = document.createElement("span");
    wm.className = "animal-stage-wm";
    wm.textContent = watermarkText;
    wrap.appendChild(wm);
  }
  return wrap;
}
