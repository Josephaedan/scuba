// The world map's tooltip: which pin the pointer, finger or keyboard is on, and the small card that says
// what is there. A mouse shows it by hovering and opens the site with one click; a finger needs two taps.
import type { AtlasSiteSummary } from "../atlas/index";
import { esc, fmtCount, fmtDepth } from "./shared";
import { zoomFromPreview, zoomInto } from "./zoom";

/** How near a pin's middle the pointer must be, in screen pixels. */
const REACH = { mouse: 12, touch: 24 };
/** Pins this much nearer than the one already open take its place: less is a shaky hand. */
const HOLD = 1.5;
/** Pins closer together than this look like one mark, so the tooltip offers them all. */
const CLUSTER = 10;
/** Time for the pointer to cross from a pin to its tooltip. */
const GRACE_MS = 250;

export interface PinMap {
  readonly sites: readonly AtlasSiteSummary[];
  /** Where a place lies on the chart, in chart units. */
  readonly project: (lat: number, lon: number) => readonly [number, number];
  /** Optional rendered marker positions (after overlap separation), keyed by site id. */
  readonly positions?: ReadonlyMap<string, readonly [number, number]>;
  /** The chart's width in chart units. */
  readonly width: number;
  /** A site whose tooltip is open from the start, as asked for by a link. */
  readonly initialSelectId: string | null;
  readonly onNavigate: (hash: string) => void;
}

interface Pin {
  site: AtlasSiteSummary;
  el: SVGGElement;
  x: number;
  y: number;
}

export interface PinTooltipHandle {
  /** Opens a site's tooltip on the map by id (used by the card view's "No dive yet" cards). */
  selectSite(siteId: string): void;
}

/** Gives the pins in `stage` their tooltip. The stage must be in the page. */
export function attachPinTooltip(
  stage: HTMLElement,
  map: PinMap,
): PinTooltipHandle {
  const svg = stage.querySelector<SVGSVGElement>(".world-map-svg")!;
  const ring = svg.querySelector<SVGCircleElement>(".pin-ring")!;
  const pins: Pin[] = [];
  for (const el of svg.querySelectorAll<SVGGElement>(".site-pin")) {
    const site = map.sites.find((s) => s.id === el.dataset.site);
    if (!site) continue;
    const [x, y] =
      map.positions?.get(site.id) ?? map.project(site.latitude, site.longitude);
    pins.push({ site, el, x, y });
  }

  /** Cache parsed preview SVGs so hovering back and forth over large wrecks stays instant. */
  const previewCache = new Map<string, SVGSVGElement>();
  function getPreviewSvg(site: AtlasSiteSummary): SVGSVGElement | null {
    if (!site.previewSvg) return null;
    let node = previewCache.get(site.id);
    if (!node) {
      node = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      node.setAttribute("class", "atlas-card-preview");
      node.setAttribute("viewBox", "0 0 262 112");
      node.setAttribute("aria-hidden", "true");
      node.innerHTML = site.previewSvg;
      previewCache.set(site.id, node);
    }
    return node;
  }

  const card = document.createElement("aside");
  card.className = "atlas-card";
  card.id = "atlas-tip";

  let shown: Pin | null = null;
  /** A hovered tooltip leaves with the pointer. One opened by tap or link stays until put away. */
  let hovered = false;
  let leaving = 0;
  let pointerType = "";

  /** Screen pixels to a chart unit. */
  const scale = () => svg.getBoundingClientRect().width / map.width;

  /** The pin under a point of the window, keeping to the open one unless another is clearly nearer. */
  function pinAt(x: number, y: number, reach: number): Pin | null {
    const box = svg.getBoundingClientRect();
    const k = box.width / map.width;
    const far = (p: Pin) =>
      Math.hypot(box.x + p.x * k - x, box.y + p.y * k - y);
    let best: Pin | null = null;
    let least = reach;
    for (const p of pins) {
      // Of two pins on one spot, the one you can dive at.
      const d = far(p) - (p.site.hasDive ? 0.5 : 0);
      if (d <= least) {
        best = p;
        least = d;
      }
    }
    if (best && shown && far(shown) <= far(best) + HOLD) return shown;
    return best;
  }

  function hide(): void {
    clearTimeout(leaving);
    leaving = 0;
    if (!shown) return;
    shown.el.classList.remove("on");
    shown.el.removeAttribute("aria-describedby");
    ring.setAttribute("r", "0");
    card.remove();
    shown = null;
  }

  function hideSoon(): void {
    if (hovered && !leaving) leaving = window.setTimeout(hide, GRACE_MS);
  }

  function stay(): void {
    clearTimeout(leaving);
    leaving = 0;
  }

  /** Beside the pin, or above or below it on a narrow screen; always within the window and the map's page. */
  function place(pin: Pin): void {
    const box = svg.getBoundingClientRect();
    const k = box.width / map.width;
    const px = box.x + pin.x * k;
    const py = box.y + pin.y * k;
    const area = stage.getBoundingClientRect();
    const gap = pin.site.hasDive ? 18 : 11;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const left = Math.max(area.left, 0) + 8;
    const right =
      Math.min(area.right, document.documentElement.clientWidth) - 8;
    const top = Math.max(area.top, 0) + 8;
    const bottom = Math.min(area.bottom, window.innerHeight) - 8;
    const within = (v: number, lo: number, hi: number) =>
      Math.max(lo, Math.min(v, hi));
    let x = px + gap;
    let y = within(py - h / 2, top, bottom - h);
    if (x + w > right) x = px - gap - w;
    // A small map would be hidden by a card beside the pin.
    if (x < left || box.width < 600) {
      x = within(px - w / 2, left, right - w);
      y =
        py + gap + h <= bottom
          ? py + gap
          : within(py - gap - h, top, bottom - h);
    }
    card.style.left = `${x - area.left}px`;
    card.style.top = `${y - area.top}px`;
  }

  function show(pin: Pin, byHover: boolean): void {
    stay();
    hovered = byHover;
    if (shown === pin) return;
    hide();
    shown = pin;
    const { site } = pin;
    const k = scale();
    const near = pins.filter(
      (p) => p !== pin && Math.hypot(p.x - pin.x, p.y - pin.y) * k <= CLUSTER,
    );
    const where = [site.region, site.country].filter(Boolean).join(", ") || "–";
    const depth =
      site.depthM != null ? `${fmtDepth(site.depthM)} deep` : "Depth –";
    const species =
      site.speciesCount != null
        ? `${fmtCount(site.speciesCount, site.speciesMore)} species`
        : "Species –";
    const kind = site.isWreck ? "Wreck dive" : "Reef dive";
    card.setAttribute("aria-label", site.name);
    card.classList.toggle("dive", site.hasDive);
    card.innerHTML = `
      <div class="atlas-card-body">
        ${site.hasDive ? `<span class="atlas-card-kicker">${kind}</span>` : ""}
        <h2>${esc(site.name)}</h2>
        <p>${esc(where)}</p>
        <p class="atlas-card-meta">${esc(depth)} · ${esc(species)}</p>
        ${
          site.hasDive
            ? `<a class="atlas-btn" href="#/site/${encodeURIComponent(site.id)}">Open dive map →</a>`
            : `<span class="atlas-no-dive">No dive yet</span>`
        }
      </div>
      ${
        near.length
          ? `<div class="atlas-card-near"><span>Also here</span>${near.map((p) => `<button type="button" data-near="${esc(p.site.id)}">${esc(p.site.name)}</button>`).join("")}</div>`
          : ""
      }
    `;
    if (site.hasDive) {
      const preview = getPreviewSvg(site);
      if (preview) card.prepend(preview);
    }
    pin.el.classList.add("on");
    pin.el.setAttribute("aria-describedby", card.id);
    ring.setAttribute("cx", pin.x.toFixed(1));
    ring.setAttribute("cy", pin.y.toFixed(1));
    ring.setAttribute("r", site.hasDive ? "11.5" : "7");
    stage.appendChild(card);
    place(pin);
  }

  function open(pin: Pin): void {
    if (!pin.site.hasDive) return;
    const box = svg.getBoundingClientRect();
    const area = stage.getBoundingClientRect();
    const k = box.width / map.width;
    const x = (box.x - area.x + pin.x * k) / area.width;
    const y = (box.y - area.y + pin.y * k) / area.height;
    const hash = `#/site/${encodeURIComponent(pin.site.id)}`;

    // If the dive site preview map is visible, expand it directly into the site page's depth map.
    const previewEl =
      shown === pin && card.isConnected
        ? card.querySelector<SVGSVGElement>(".atlas-card-preview")
        : null;
    const previewRect = previewEl?.getBoundingClientRect();
    const preview =
      previewEl &&
      previewRect &&
      previewRect.width > 0 &&
      previewRect.height > 0
        ? {
            rect: previewRect,
            svg: previewEl.cloneNode(true) as SVGSVGElement,
          }
        : null;

    hide();
    if (preview) {
      zoomFromPreview(stage, x, y, preview, hash, map.onNavigate);
    } else {
      zoomInto(stage, x, y, hash, map.onNavigate);
    }
  }

  stage.addEventListener("pointerdown", (e) => {
    pointerType = e.pointerType;
  });
  stage.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    if (card.contains(e.target as Node)) return stay();
    const pin = svg.contains(e.target as Node)
      ? pinAt(e.clientX, e.clientY, REACH.mouse)
      : null;
    stage.classList.toggle("near-pin", !!pin);
    if (pin) show(pin, true);
    else hideSoon();
  });
  stage.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "touch") hideSoon();
  });

  stage.addEventListener("click", (e) => {
    const target = e.target as Element;
    if (card.contains(target)) {
      const other = target.closest<HTMLElement>("[data-near]")?.dataset.near;
      if (other)
        return show(
          pins.find((p) => p.site.id === other)!,
          hovered,
        );
      e.preventDefault();
      if (shown) open(shown);
      return;
    }
    const type = (e as PointerEvent).pointerType || pointerType;
    const touch = type === "touch";
    const pin = svg.contains(target)
      ? pinAt(e.clientX, e.clientY, touch ? REACH.touch : REACH.mouse)
      : null;
    if (!pin) return hide();
    if (touch) {
      if (pin === shown) open(pin);
      else show(pin, false);
    } else {
      show(pin, true);
      open(pin);
    }
  });

  for (const pin of pins) {
    // Focus from a key, not from the click or tap that is about to be handled above.
    pin.el.addEventListener("focus", () => {
      if (pin.el.matches(":focus-visible")) show(pin, true);
    });
    pin.el.addEventListener("blur", (e) => {
      if (!card.contains(e.relatedTarget as Node)) hideSoon();
    });
    pin.el.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      show(pin, true);
      open(pin);
    });
  }

  // Listeners outside the stage, for as long as it is in the page.
  const gone = new AbortController();
  const outside = (type: string, run: (e: Event) => void) =>
    (type === "resize" ? window : document).addEventListener(
      type,
      (e) => (stage.isConnected ? run(e) : gone.abort()),
      { signal: gone.signal },
    );
  outside("click", (e) => {
    // A card's own button replaces it, so a removed target was inside.
    const target = e.target as Node;
    if (target.isConnected && !stage.contains(target)) hide();
  });
  outside("keydown", (e) => {
    if ((e as KeyboardEvent).key === "Escape") hide();
  });
  outside("resize", hide);

  const asked = pins.find((p) => p.site.id === map.initialSelectId);
  if (asked) show(asked, false);

  return {
    selectSite(siteId: string): void {
      const target = pins.find((p) => p.site.id === siteId);
      if (target) show(target, false);
    },
  };
}
