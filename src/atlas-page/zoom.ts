// Opening a site: the page left behind (the world map, or the page with the link) swells towards the
// point picked and fades, over the site page already there underneath. It takes no input.
import { prefersReducedMotion } from "./shared";

const MS = 700;
const MORPH_MS = 560;
const MORPH_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

export interface PreviewSource {
  readonly rect: DOMRect;
  readonly svg: SVGSVGElement;
}

/**
 * Goes to `hash` by calling `go`, with `stage` (what is on screen now) taken out of the page and zooming towards the
 * point at `x`, `y` (as parts of its size) over what comes. Going anywhere else, such as back, ends it at once.
 */
export function zoomInto(
  stage: HTMLElement,
  x: number,
  y: number,
  hash: string,
  go: (hash: string) => void,
): void {
  if (prefersReducedMotion() || document.hidden || !stage.animate)
    return go(hash);
  const box = stage.getBoundingClientRect();
  const over = document.createElement("div");
  over.className = "atlas-zoom";
  over.inert = true;
  over.style.cssText = `left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px`;
  over.appendChild(stage);
  document.body.appendChild(over);

  stage.style.transformOrigin = `${(x * 100).toFixed(2)}% ${(y * 100).toFixed(2)}%`;
  stage.animate([{ transform: "scale(1)" }, { transform: "scale(3)" }], {
    duration: MS,
    easing: "cubic-bezier(0.45, 0, 0.75, 0.6)",
    fill: "forwards",
  });
  const fade = over.animate(
    [{ opacity: 1 }, { opacity: 0.9, offset: 0.35 }, { opacity: 0 }],
    { duration: MS, fill: "forwards" },
  );

  const end = () => {
    over.remove();
    window.removeEventListener("hashchange", elsewhere);
  };
  const elsewhere = () => {
    if (location.hash !== hash) end();
  };
  window.addEventListener("hashchange", elsewhere);
  fade.finished.then(end, end);

  // Building the next page keeps the browser busy for a moment. Go once the zoom is really under way, a
  // frame or two later, so that it plays through that instead of waiting for it.
  fade.ready.then(() => {
    if (over.isConnected) go(hash);
  });
}

/**
 * Transitions from a dive site's hover preview map directly into the site page's hero depth map.
 * The world map recedes gently underneath while the preview SVG expands (FLIP) and crossfades
 * into the full interactive `.site-chart` once the destination page has rendered.
 */
export function zoomFromPreview(
  stage: HTMLElement,
  originX: number,
  originY: number,
  preview: PreviewSource,
  hash: string,
  go: (hash: string) => void,
): void {
  if (prefersReducedMotion() || document.hidden || !stage.animate)
    return go(hash);

  const from = preview.rect;
  const box = stage.getBoundingClientRect();

  // Receding world map backdrop (kept inert so clicks on the site page pass straight through).
  const over = document.createElement("div");
  over.className = "atlas-zoom";
  over.inert = true;
  over.style.cssText = `left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px`;
  over.appendChild(stage);
  document.body.appendChild(over);

  // Floating preview map starting directly over the hover card's map rect.
  const morph = document.createElement("div");
  morph.className = "atlas-map-morph";
  morph.inert = true;
  morph.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px`;
  preview.svg.setAttribute("preserveAspectRatio", "none");
  morph.appendChild(preview.svg);
  document.body.appendChild(morph);

  stage.style.transformOrigin = `${(originX * 100).toFixed(2)}% ${(originY * 100).toFixed(2)}%`;

  const anims: Animation[] = [];
  let targetHero: HTMLElement | null = null;
  let ended = false;
  let raf = 0;

  const end = () => {
    if (ended) return;
    ended = true;
    if (raf) cancelAnimationFrame(raf);
    for (const a of anims) a.cancel();
    targetHero?.classList.remove("atlas-morphing");
    over.remove();
    morph.remove();
    window.removeEventListener("hashchange", elsewhere);
  };
  const elsewhere = () => {
    if (location.hash !== hash) end();
  };
  window.addEventListener("hashchange", elsewhere);

  // Begin gently receding the world map right away while the site data loads/renders.
  const worldScale = stage.animate(
    [{ transform: "scale(1)" }, { transform: "scale(1.16)" }],
    { duration: MORPH_MS, easing: MORPH_EASE, fill: "forwards" },
  );
  const worldFade = over.animate(
    [{ opacity: 1 }, { opacity: 0.72, offset: 0.3 }, { opacity: 0 }],
    { duration: MORPH_MS * 0.85, easing: "ease-out", fill: "forwards" },
  );
  anims.push(worldScale, worldFade);

  // Wait for the site page's hero chart to mount and scrollTo(0, 0) to settle, then expand into it.
  const deadline = performance.now() + 2500;
  let waitedAfterMount = false;
  const watchTarget = () => {
    if (ended) return;
    const chart = document.querySelector<HTMLElement>(".site-page .site-chart");
    if (!chart) {
      if (performance.now() < deadline) {
        raf = requestAnimationFrame(watchTarget);
      } else {
        end();
      }
      return;
    }
    if (!waitedAfterMount) {
      waitedAfterMount = true;
      raf = requestAnimationFrame(watchTarget);
      return;
    }

    const to = chart.getBoundingClientRect();
    if (to.width <= 0 || to.height <= 0) {
      end();
      return;
    }

    targetHero = chart.closest<HTMLElement>(".site-hero");
    targetHero?.classList.add("atlas-morphing");

    const dx = to.left - from.left;
    const dy = to.top - from.top;
    const sx = to.width / from.width;
    const sy = to.height / from.height;

    const morphMove = morph.animate(
      [
        {
          transform: "translate(0px, 0px) scale(1, 1)",
          opacity: 1,
          borderColor: "rgba(21, 36, 74, 1)",
        },
        {
          transform: `translate(${dx * 0.55}px, ${dy * 0.55}px) scale(${1 + (sx - 1) * 0.55}, ${1 + (sy - 1) * 0.55})`,
          opacity: 0.9,
          offset: 0.45,
          borderColor: "rgba(21, 36, 74, 0.35)",
        },
        {
          transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,
          opacity: 0,
          borderColor: "rgba(21, 36, 74, 0)",
        },
      ],
      { duration: MORPH_MS, easing: MORPH_EASE, fill: "forwards" },
    );

    const chartExpand = chart.animate(
      [
        {
          transform: `translate(${-dx}px, ${-dy}px) scale(${1 / sx}, ${1 / sy})`,
          opacity: 0.25,
        },
        {
          transform: "translate(0px, 0px) scale(1, 1)",
          opacity: 1,
        },
      ],
      { duration: MORPH_MS, easing: MORPH_EASE, fill: "forwards" },
    );

    // Reveal the surrounding chrome gently as the map lands (keeps hit-testing active immediately).
    const chrome = [
      ...document.querySelectorAll<HTMLElement>(
        ".site-hero-title, .site-hero-stats, .site-stamp, .site-hero .sun, .site-tabs, .site-panel, .site-dive-bar",
      ),
    ];
    for (const el of chrome) {
      anims.push(
        el.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 360,
          delay: 140,
          easing: "ease-out",
          fill: "both",
        }),
      );
    }

    anims.push(morphMove, chartExpand);
    morphMove.finished.then(end, end);
  };

  // Navigate once the overlays are painted so the user sees zero blank flash.
  worldFade.ready.then(() => {
    if (!ended) {
      go(hash);
      raf = requestAnimationFrame(watchTarget);
    }
  });
}
