// Filterable, sortable dive sites card view rendered below the world chart.
// Primary navigation surface on mobile, where individual map pins are too small for touch.
import type { AtlasSiteSummary } from "../atlas/index";
import {
  dotIcon,
  esc,
  fmtCount,
  fmtDepth,
  prefersReducedMotion,
  shipIcon,
} from "./shared";
import { zoomFromPreview } from "./zoom";

type FilterKind = "all" | "live" | "wreck" | "reef";
type SortKey = "dive-first" | "name" | "deepest" | "shallowest" | "species";

export interface SiteCardsOptions {
  readonly sites: readonly AtlasSiteSummary[];
  /** World chart stage element (used for the receding backdrop during preview-map expansion). */
  readonly stage: HTMLElement;
  /** Opens a site's hash route. */
  readonly onNavigate: (hash: string) => void;
  /** Selects a site's pin tooltip on the world map (for catalogue-only sites). */
  readonly onSelectOnMap: (siteId: string) => void;
}

function buildCardElement(
  site: AtlasSiteSummary,
  stage: HTMLElement,
  onNavigate: (hash: string) => void,
  onSelectOnMap: (siteId: string) => void,
): HTMLElement {
  const where = [site.region, site.country].filter(Boolean).join(", ") || "–";
  const depth = site.depthM != null ? fmtDepth(site.depthM) : "–";
  const species =
    site.speciesCount != null
      ? `${fmtCount(site.speciesCount, site.speciesMore)} sp.`
      : "–";
  const kind = site.hasDive
    ? site.isWreck
      ? "Wreck dive"
      : "Reef dive"
    : site.isWreck
      ? "Wreck"
      : "Reef, rock or cave";

  const card = document.createElement(site.hasDive ? "a" : "button");
  card.className = `site-card${site.hasDive ? " live" : ""}`;
  card.dataset.site = site.id;
  if (card instanceof HTMLAnchorElement) {
    card.href = `#/site/${encodeURIComponent(site.id)}`;
  } else {
    card.type = "button";
  }

  const thumb = document.createElement("div");
  thumb.className = "site-card-thumb";
  if (site.hasDive && site.previewSvg) {
    const pv = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    pv.setAttribute("class", "site-card-pv");
    pv.setAttribute("viewBox", "0 0 262 112");
    pv.setAttribute("aria-hidden", "true");
    pv.innerHTML = site.previewSvg;
    thumb.appendChild(pv);
  } else {
    const empty = document.createElement("div");
    empty.className = "site-card-empty";
    empty.innerHTML = `<svg width="28" height="28" viewBox="0 0 30 30" aria-hidden="true">${site.isWreck ? shipIcon(15, 15, 1.15) : dotIcon(15, 15, 4.5, 1.6)}</svg><span>${site.hasDive ? "Dive ready" : "No dive yet"}</span>`;
    thumb.appendChild(empty);
  }

  const badge = document.createElement("span");
  badge.className = `site-card-badge${site.hasDive ? " live" : ""}`;
  badge.textContent = site.hasDive ? "Dive now" : "Soon";
  thumb.appendChild(badge);

  const body = document.createElement("div");
  body.className = "site-card-body";
  body.innerHTML = `
    <div class="site-card-head">
      <span class="site-card-kicker">${esc(kind)}</span>
      <span class="site-card-badge inline${site.hasDive ? " live" : ""}">${site.hasDive ? "Dive now" : "Soon"}</span>
    </div>
    <h3>${esc(site.name)}</h3>
    <p class="site-card-where">${esc(where)}</p>
    <div class="site-card-foot">
      <span class="site-card-meta">${esc(depth)} · ${esc(species)}</span>
      <span class="site-card-cta${site.hasDive ? "" : " muted"}">${site.hasDive ? "Open map →" : "On chart"}</span>
    </div>
  `;

  card.append(thumb, body);

  card.addEventListener("click", (e) => {
    if (!site.hasDive) {
      e.stopPropagation();
      window.scrollTo({
        top: 0,
        behavior: prefersReducedMotion() ? "auto" : "smooth",
      });
      onSelectOnMap(site.id);
      return;
    }
    e.preventDefault();
    const hash = `#/site/${encodeURIComponent(site.id)}`;
    const pv = card.querySelector<SVGSVGElement>(".site-card-pv");
    const rect = pv?.getBoundingClientRect();
    if (pv && rect && rect.width > 0 && rect.height > 0) {
      zoomFromPreview(
        stage,
        0.5,
        0.5,
        { rect, svg: pv.cloneNode(true) as SVGSVGElement },
        hash,
        onNavigate,
      );
    } else {
      onNavigate(hash);
    }
  });

  return card;
}

export function renderSiteCards(opts: SiteCardsOptions): HTMLElement {
  const { sites, stage, onNavigate, onSelectOnMap } = opts;

  const section = document.createElement("section");
  section.className = "atlas-cards";
  section.id = "atlas-sites";
  section.setAttribute("aria-label", "All dive sites");

  const counts = {
    all: sites.length,
    live: sites.filter((s) => s.hasDive).length,
    wreck: sites.filter((s) => s.isWreck).length,
    reef: sites.filter((s) => !s.isWreck).length,
  };

  section.innerHTML = `
    <div class="atlas-cards-bar">
      <h2>All dive sites <small>${counts.all} total · ${counts.live} dive now</small></h2>
      <span class="atlas-cards-count" aria-live="polite"></span>
    </div>
    <div class="atlas-cards-controls">
      <div class="atlas-cards-chips" role="group" aria-label="Filter dive sites">
        <button type="button" class="on" data-filter="all" aria-pressed="true">All <b>${counts.all}</b></button>
        <button type="button" class="coral" data-filter="live" aria-pressed="false">Dive now <b>${counts.live}</b></button>
        <button type="button" data-filter="wreck" aria-pressed="false">Wrecks <b>${counts.wreck}</b></button>
        <button type="button" data-filter="reef" aria-pressed="false">Reef / rock / cave <b>${counts.reef}</b></button>
      </div>
      <div class="atlas-cards-tools">
        <input class="atlas-cards-find" type="search" placeholder="Filter sites…" aria-label="Filter dive sites by name or place" autocomplete="off" />
        <label class="atlas-cards-sort-wrap">
          <span class="atlas-cards-sr">Sort dive sites</span>
          <select class="atlas-cards-sort" aria-label="Sort dive sites">
            <option value="dive-first">Sort: Dive now first</option>
            <option value="name">Sort: A–Z</option>
            <option value="deepest">Sort: Deepest first</option>
            <option value="shallowest">Sort: Shallowest first</option>
            <option value="species">Sort: Most species</option>
          </select>
        </label>
        <button type="button" class="atlas-cards-clear" hidden>Clear</button>
      </div>
    </div>
    <div class="atlas-cards-grid"></div>
    <p class="atlas-cards-empty" hidden></p>
  `;

  // Cache rendered card DOM nodes once so filtering/sorting never re-parses large preview SVGs.
  const cardById = new Map<string, HTMLElement>();
  for (const s of sites) {
    cardById.set(s.id, buildCardElement(s, stage, onNavigate, onSelectOnMap));
  }

  const grid = section.querySelector<HTMLElement>(".atlas-cards-grid")!;
  const countEl = section.querySelector<HTMLElement>(".atlas-cards-count")!;
  const emptyEl = section.querySelector<HTMLElement>(".atlas-cards-empty")!;
  const chips = [
    ...section.querySelectorAll<HTMLButtonElement>(".atlas-cards-chips button"),
  ];
  const findInput =
    section.querySelector<HTMLInputElement>(".atlas-cards-find")!;
  const sortSelect =
    section.querySelector<HTMLSelectElement>(".atlas-cards-sort")!;
  const clearBtn =
    section.querySelector<HTMLButtonElement>(".atlas-cards-clear")!;

  let filter: FilterKind = "all";
  let sort: SortKey = "dive-first";
  let query = "";

  function matches(s: AtlasSiteSummary): boolean {
    if (filter === "live" && !s.hasDive) return false;
    if (filter === "wreck" && !s.isWreck) return false;
    if (filter === "reef" && s.isWreck) return false;
    if (query) {
      const hay =
        `${s.name} ${s.region ?? ""} ${s.country ?? ""}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  }

  function compare(a: AtlasSiteSummary, b: AtlasSiteSummary): number {
    switch (sort) {
      case "dive-first":
        if (a.hasDive !== b.hasDive) return a.hasDive ? -1 : 1;
        return a.name.localeCompare(b.name);
      case "name":
        return a.name.localeCompare(b.name);
      case "deepest": {
        const da = a.depthM ?? -1;
        const db = b.depthM ?? -1;
        return db - da || a.name.localeCompare(b.name);
      }
      case "shallowest": {
        const da = a.depthM ?? Infinity;
        const db = b.depthM ?? Infinity;
        return da - db || a.name.localeCompare(b.name);
      }
      case "species": {
        const sa = a.speciesCount ?? -1;
        const sb = b.speciesCount ?? -1;
        return sb - sa || a.name.localeCompare(b.name);
      }
    }
  }

  function render(): void {
    const visible = sites.filter(matches).sort(compare);
    for (const chip of chips) {
      const on = chip.dataset.filter === filter;
      chip.classList.toggle("on", on);
      chip.setAttribute("aria-pressed", String(on));
    }
    const dirty = filter !== "all" || sort !== "dive-first" || query !== "";
    clearBtn.hidden = !dirty;
    countEl.textContent =
      visible.length === sites.length
        ? `Showing all ${sites.length}`
        : `Showing ${visible.length} of ${sites.length}`;
    if (visible.length === 0) {
      grid.replaceChildren();
      emptyEl.textContent = query
        ? `No dive sites match “${findInput.value.trim()}”.`
        : "No dive sites match these filters.";
      emptyEl.hidden = false;
    } else {
      emptyEl.hidden = true;
      grid.replaceChildren(...visible.map((s) => cardById.get(s.id)!));
    }
  }

  for (const chip of chips) {
    chip.addEventListener("click", () => {
      filter = (chip.dataset.filter as FilterKind) ?? "all";
      render();
    });
  }
  findInput.addEventListener("input", () => {
    query = findInput.value.trim().toLowerCase();
    render();
  });
  sortSelect.addEventListener("change", () => {
    sort = sortSelect.value as SortKey;
    render();
  });
  clearBtn.addEventListener("click", () => {
    filter = "all";
    sort = "dive-first";
    query = "";
    findInput.value = "";
    sortSelect.value = "dive-first";
    render();
  });

  render();
  return section;
}
