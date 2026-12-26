// Opening a site from the world map: the map left behind swells towards the site's pin and fades,
// over the site page that is already there underneath. Nothing waits for it and it takes no input.
import { prefersReducedMotion } from "./shared";

const MS = 700;

/**
 * Goes to `hash` by calling `go`, with the world `stage` taken out of the page and zooming towards the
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

  // Building the next page keeps the browser busy for a moment. Let the zoom draw its first picture
  // before that starts, so that it plays through it instead of waiting.
  requestAnimationFrame(() =>
    setTimeout(() => {
      if (over.isConnected) go(hash);
    }),
  );
}
