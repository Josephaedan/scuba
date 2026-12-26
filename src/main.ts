// The demo page: dives the bundle the host page set, or the bundled site chosen by ?site=, using only the
// public interface.
import "@fontsource-variable/bricolage-grotesque";
import { createDive, DiveError, type DiveOptions } from "./app/dive";
import { parseQualityMode } from "./app/quality";
import { DEFAULT_SITE, demoBundle } from "./demo/sites";
import type { DiveBundle } from "./species/bundle";

declare global {
  interface Window {
    /** For the tests: the demo's dive, and the way to make more. */
    __demo?: {
      dive?: ReturnType<typeof createDive>;
      createDive: typeof createDive;
    };
  }
}

const q = new URLSearchParams(location.search);
const element = document.getElementById("dive") as HTMLElement;

/** The URL options, as dive options. */
function options(): DiveOptions {
  const month = +(q.get("month") || 0);
  const cam = (q.get("cam") || "").split(",").map(Number);
  return {
    display: q.get("hud") === "0" ? "hidden" : "shown",
    timeSlot:
      q.get("slot") === "night" || q.get("slot") === "earlyMorning"
        ? (q.get("slot") as "night" | "earlyMorning")
        : "afternoon",
    quality: parseQualityMode(q.get("quality")),
    month:
      Number.isInteger(month) && month >= 1 && month <= 12 ? month : undefined,
    view: q.get("view") === "first" ? "first" : "third",
    visibility: q.has("vis") ? +(q.get("vis") || 22) : undefined,
    torch: q.get("torch") !== "0",
    camera:
      cam.length > 4
        ? { x: cam[0], y: cam[1], z: cam[2], yaw: cam[3], pitch: cam[4] }
        : undefined,
    fish: q.get("fish") || "",
    coral: q.get("coral") || "",
    plant: q.get("plant") || "",
    plating: q.get("surfaces") === "plating",
    unscheduled: q.get("schedule") === "off",
    animals: q.get("animals") === "natural" ? "natural" : "graphic",
    currents: q.get("current") !== "off",
    cutout: q.get("cutout") === "1",
    noWorld: q.get("bg") === "1",
    time: +(q.get("t") || 0),
    dive: (() => {
      const d = q.get("dive");
      if (d !== null && /^\d+$/.test(d)) return +d;
      try {
        const key = `scuba:macro-dive:${q.get("site") || DEFAULT_SITE}`;
        const n = +(localStorage.getItem(key) ?? "0") || 0;
        localStorage.setItem(key, String(n + 1));
        return n;
      } catch {
        return 0;
      }
    })(),
  };
}

async function demo(): Promise<void> {
  window.__demo = { createDive };
  let bundle: DiveBundle;
  try {
    bundle = window.__bundle ?? demoBundle(q.get("site") || DEFAULT_SITE);
  } catch (e) {
    const text = "Could not start: " + (e as Error).message;
    const message = document.createElement("p");
    message.id = "msg";
    message.textContent = text;
    element.replaceChildren(message);
    console.error(text);
    return;
  }
  const dive = createDive(element, options());
  window.__demo.dive = dive;
  const site = await dive.load(bundle);
  if (!site) return;
  document.title = `${site.name} dive`;
  dive.start();
}

demo().catch((e: unknown) => {
  // A DiveError is already on the page.
  if (!(e instanceof DiveError)) console.error(e);
});
