// The dive page's loading screen: a dive boat on its way to the site. When the dive is ready, the view goes
// down through the surface and into it. It lies over the dive and takes no input.
import type { Intro } from "../app/arrival";
import type { TimeSlot } from "../species/schema";
import type { FromBoat, ToBoat } from "./boat.worker";
import "./loading.css";

export interface LoadingScreen {
  /** Settles when the boat is under way. Building the reef before that would hold up its start. */
  readonly underWay: Promise<void>;
  /**
   * The dive is ready: goes down through the surface and round the diver to where the dive starts, then leaves
   * the page. A key or a click goes there at once. Start the dive with what this returns.
   */
  finish(): Intro | undefined;
  /** Leaves the page now, such as to show why the dive could not start. */
  remove(): void;
}

/** The most pixels drawn across. The strips of colour stay sharp when they are made larger. */
const MAX_WIDTH = 1920;
/** The longest the dive waits for the boat to appear. */
const START_MS = 1000;
/** Short: the two pictures have the same diver in the same place, and only the sea around them changes. */
const FADE_MS = 600;

/** What the loading screen tells of a site. vite.config.ts takes it from the site files. */
export interface LoadingSite {
  name: string;
  place: string;
  /** The water is blue and not green. */
  blue: boolean;
}

export function showLoading(
  host: HTMLElement,
  { name, place, slot, blue }: LoadingSite & { slot: TimeSlot },
): LoadingScreen {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const outer = document.createElement("div");
  outer.className = "loading";
  outer.classList.toggle("blue", blue);
  outer.dataset.slot = slot;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const words = document.createElement("div");
  words.className = "loading-words";
  const title = document.createElement("b");
  title.textContent = name;
  const where = document.createElement("span");
  where.textContent = place;
  const status = document.createElement("i");
  status.setAttribute("role", "status");
  status.textContent = "Getting the dive ready…";
  words.append(title, where, status);
  outer.append(canvas, words);
  host.append(outer);

  const size = () => {
    const wide = Math.max(1, outer.clientWidth);
    const s = Math.min(devicePixelRatio || 1, 2, MAX_WIDTH / wide);
    return { width: wide * s, height: Math.max(1, outer.clientHeight) * s };
  };
  let worker: Worker | null = null;
  let gone = false;
  let fading = false;
  let shown = () => {};
  let started = () => {};
  const underWay = new Promise<void>((r) => {
    started = r;
    setTimeout(r, START_MS);
  });
  const showing = new Promise<void>((r) => (shown = r));
  const tell = (m: ToBoat, move: Transferable[] = []) =>
    worker?.postMessage(m, move);
  const drop = () => {
    started();
    worker?.terminate();
    worker = null;
  };
  const listening = new AbortController();
  const remove = () => {
    if (gone) return;
    gone = true;
    listening.abort();
    drop();
    outer.remove();
  };
  const fade = () => {
    if (fading || gone) return;
    fading = true;
    shown();
    outer.classList.add("out");
    setTimeout(remove, FADE_MS);
  };

  try {
    const own = canvas.transferControlToOffscreen();
    worker = new Worker(new URL("./boat.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = ({ data }: MessageEvent<FromBoat>) => {
      if (data === "drawn") started();
      else if (data === "cannot") drop();
      else fade();
    };
    worker.onerror = (e) => {
      e.preventDefault();
      drop();
    };
    tell({ type: "start", canvas: own, slot, blue, still, ...size() }, [own]);
    addEventListener("resize", () => tell({ type: "size", ...size() }), {
      signal: listening.signal,
    });
  } catch {
    // The plain sky and sea of the style sheet stay.
    drop();
  }

  return {
    underWay,
    finish() {
      if (gone) return undefined;
      words.classList.add("out");
      if (still || !worker) {
        fade();
        return undefined;
      }
      tell({ type: "sink" });
      const { signal } = listening;
      addEventListener("keydown", fade, { signal });
      addEventListener("pointerdown", fade, { signal });
      return {
        until: showing,
        mesh: (vertices) =>
          tell({ type: "diver", vertices }, [vertices.buffer]),
        frame: ({ bones, at, eye, ahead, span }) =>
          tell({
            type: "pose",
            view: {
              bones: bones.slice(),
              at: [...at],
              eye: [...eye],
              ahead: [...ahead],
              span,
            },
          }),
      };
    },
    remove,
  };
}
