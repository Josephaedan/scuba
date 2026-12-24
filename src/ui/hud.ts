// Display: the readouts, the wildlife panel, the view and visibility controls, the species label and the species log.
// It is built inside the dive's own shadow tree, so its ids never meet the host page's or another dive's.
import type { Site } from "../config/parse";
import type { Stage } from "./stage";
import type { TimeSlot } from "../growth/zoo";
import type { QualityMode } from "../app/quality";
import { resolveVisibility } from "../lighting/slots";

const MONTHS = [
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
];

const MARKUP = `
<div class="hud" id="title"><h1></h1><p>Reconstruction from written descriptions. Not for dive planning.</p>
<p id="keys">Click to dive (full screen) · W kick · S back-kick to stop · A / D pivot · Space add air, rise · Ctrl vent, sink · Mouse look · T torch · V view · E look closely · hold R look around diver · M sound · H hide · Esc leaves</p></div>
<div class="hud" id="computer"><div><span>Depth</span><b id="dep">–</b></div><div><span>Time</span><b id="tim">0:00</b></div><div><span>Water</span><b id="tmp">–</b></div><div><span>Heading</span><b id="hdg">–</b></div></div>
<div class="hud" id="panel">
<label><span>Wildlife sightings by month</span></label><div id="bars"></div><p id="note"></p>
<label for="vis"><span>Visibility</span><output id="viso">22 m</output></label><input id="vis" type="range" min="6" max="40" value="22">
<div id="slots"><span>Time</span><div class="seg"><button type="button" data-slot="earlyMorning">Morning</button><button type="button" data-slot="afternoon">Afternoon</button><button type="button" data-slot="night">Night</button></div></div>
<div id="quality"><span>Quality</span><div class="seg"><button type="button" data-q="auto">Auto</button><button type="button" data-q="low">Low</button><button type="button" data-q="medium">Med</button><button type="button" data-q="high">High</button><button type="button" data-q="full">Full</button></div></div>
<div id="sw"><span>View</span><button type="button" id="bv"></button></div>
</div>
<div class="hud" id="log"></div>
<div class="hud off" id="hint" role="status">Press E to look closely · move the mouse to look around · E again or swim to go back</div>
<div class="hud off" id="turn" role="status">Turn back: you are leaving the dive site</div>
<div class="hud" id="macro-marker" aria-hidden="true"></div>
<div class="hud" id="dot"></div><div class="hud" id="label"></div><div class="hud" id="landmark" role="status"></div>
`;

/** Settings the URL, the panel and the host control. */
export interface Settings {
  month: number;
  third: boolean;
  visR: number;
  /** True when the host, URL or diver explicitly chose visibility, so month/slot changes leave it alone. */
  visPinned?: boolean;
  torch: number;
  timeSlot: TimeSlot;
  quality: QualityMode;
}

/** A species name, scientific name and iNaturalist count, as shown on the label. */
export type Label = [
  name: string,
  sci: string,
  seen: number,
  /** The species has no entry of its own, so it wears its family's look. */
  approximate?: boolean,
  /** Seen near this site, never at it. */
  nearbyOnly?: boolean,
];

/** A landmark name and whether its position is approximate. */
export interface LandmarkLabel {
  id: string;
  name: string;
  approximate: boolean;
}

export interface Display {
  /** Shows a month, 0 to 11. */
  setMonth(month: number): void;
  /** Shows a time slot. */
  setTimeSlot(slot: TimeSlot): void;
  /** Shows the chosen quality mode. */
  setQuality(mode: QualityMode): void;
  setView(third: boolean): void;
  /** Hides or shows the whole interface, on H. */
  toggle(): void;
  /** The depth, time and heading readouts. */
  readouts(depth: number, start: number, yaw: number): void;
  /** The label under the centre dot: the species in the crosshair, or nothing. */
  label(inf: Label | null | undefined): void;
  /** The quiet landmark caption, shown only when no species label is visible. */
  landmark(inf: LandmarkLabel | null | undefined): void;
  /** Asks the diver to turn back, or stops asking. */
  turnBack(on: boolean): void;
  /** Clears the middle of the picture for the magnified view, or gives the display back. */
  magnified(on: boolean): void;
  /** Tells the diver of the magnified view, once. False while the display is hidden. */
  hint(on: boolean): boolean;
  /** Places and fades the soft floating marker above the macro rock. */
  macroMarker(x: number, y: number, opacity: number): void;
  /** The species found so far, newest first. */
  log(seen: ReadonlyMap<string, unknown>, total: number): void;
}

/** An element holding plain text. Names come from site files, so they are never parsed as HTML. */
function element(tag: string, text: string): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
}

/**
 * Builds the display and wires its panel: month, view and visibility.
 * `onMonth` is told when the diver picks a month.
 */
export function createDisplay(
  stage: Stage,
  site: Site,
  s: Settings,
  hidden: boolean,
  onMonth: (month: number) => void,
  onTimeSlot?: (slot: TimeSlot) => void,
  onQuality?: (mode: QualityMode) => void,
): Display {
  const ui = document.createElement("div");
  ui.id = "ui";
  ui.innerHTML = MARKUP;
  stage.canvas.after(ui);
  const $ = (id: string): HTMLElement => {
    const e = stage.root.getElementById(id);
    if (!e) throw new Error(`The display has no #${id}.`);
    return e;
  };
  const country = site.location?.country;
  (ui.querySelector("#title h1") as HTMLElement).textContent = country
    ? `${site.name}, ${country}`
    : site.name;
  if (site.disclaimer) {
    const note = element("p", site.disclaimer);
    note.id = "disclaimer";
    const title = ui.querySelector("#title h1") as HTMLElement;
    // The site's own words replace the general ones about where the reconstruction comes from.
    (title.nextElementSibling as HTMLElement).textContent =
      "Not for dive planning.";
    title.after(note);
  }

  const { temperature, records, season } = site.conditions ?? {};
  const most = Math.max(1, ...(records?.counts ?? []));
  $("bars").innerHTML = MONTHS.map((month, i) => {
    const n = records?.counts[i];
    const about = n === undefined ? "no sighting records" : `${n} sightings`;
    return `<button type="button" data-m="${i}" aria-label="${month}, ${about}"><i style="height:${((n ?? 0) / most) * 26}px"></i>${month[0]}</button>`;
  }).join("");
  const vis = $("vis") as HTMLInputElement;
  const setV = (v: number | string): void => {
    s.visR = +v;
    vis.value = String(v);
    $("viso").textContent = v + " m";
  };
  const syncVis = (): void => {
    if (!s.visPinned) setV(resolveVisibility(site, s.month, s.timeSlot));
  };
  const setMonth = (m: number): void => {
    s.month = m;
    for (const b of Array.from($("bars").children) as HTMLElement[])
      b.setAttribute("aria-pressed", String(b.dataset.m == String(m)));
    $("tmp").textContent = temperature
      ? temperature.celsius[m].toFixed(1) + "°C"
      : "–";
    const sightings = records
      ? `${records.counts[m]} iNaturalist records.`
      : "no sighting records.";
    $("note").textContent = [`${MONTHS[m]}: ${sightings}`, season?.notes[m]]
      .filter(Boolean)
      .join(" ");
    syncVis();
  };
  const setTimeSlot = (slot: TimeSlot): void => {
    s.timeSlot = slot;
    for (const b of Array.from(
      $("slots").querySelectorAll("button"),
    ) as HTMLElement[])
      b.setAttribute("aria-pressed", String(b.dataset.slot === slot));
    syncVis();
  };
  const setQuality = (mode: QualityMode): void => {
    s.quality = mode;
    for (const b of Array.from(
      $("quality").querySelectorAll("button"),
    ) as HTMLElement[])
      b.setAttribute("aria-pressed", String(b.dataset.q === mode));
  };
  const setView = (v: boolean): void => {
    s.third = v;
    $("bv").textContent = v ? "Third person" : "First person";
  };
  $("bv").onclick = () => setView(!s.third);
  setView(s.third);
  $("slots").onclick = (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    const slot = b.dataset.slot as TimeSlot;
    setTimeSlot(slot);
    onTimeSlot?.(slot);
  };
  $("quality").onclick = (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    const mode = b.dataset.q as QualityMode;
    setQuality(mode);
    onQuality?.(mode);
  };
  $("bars").onclick = (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    const m = +(b.dataset.m as string);
    setMonth(m);
    onMonth(m);
  };
  setMonth(s.month);
  setTimeSlot(s.timeSlot);
  setQuality(s.quality);
  vis.oninput = () => {
    s.visPinned = true;
    setV(vis.value);
  };
  setV(s.visR);
  if (hidden) ui.classList.add("off");

  return {
    setMonth,
    setTimeSlot,
    setQuality,
    setView,
    toggle: () => {
      ui.classList.toggle("off");
    },
    readouts(depth, start, yaw) {
      $("dep").textContent = depth.toFixed(1) + " m";
      $("tim").textContent =
        `${(start / 60) | 0}:${String((start % 60) | 0).padStart(2, "0")}`;
      const b = (((yaw * 57.2958) % 360) + 360) % 360;
      $("hdg").textContent =
        (Math.round(b) % 360) +
        "° " +
        ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(b / 45) % 8];
    },
    label(inf) {
      $("label").style.opacity = inf ? "1" : "0";
      if (inf)
        $("label").replaceChildren(
          element("b", inf[0]),
          element("em", inf[1]),
          element(
            "small",
            (inf[2]
              ? `${inf[2]} iNaturalist record${inf[2] === 1 ? "" : "s"} here`
              : inf[4]
                ? "Seen nearby, never recorded at this site"
                : "Not in the records for this site") +
              (inf[3] ? " · approximate appearance" : ""),
          ),
        );
    },
    landmark(inf) {
      const el = $("landmark");
      el.style.opacity = inf ? "1" : "0";
      if (inf)
        el.replaceChildren(
          element("b", inf.name),
          element("small", inf.approximate ? "approximate" : "landmark"),
        );
    },
    magnified(on) {
      ui.classList.toggle("magnified", on);
    },
    hint(on) {
      if (ui.classList.contains("off")) return false;
      $("hint").classList.toggle("off", !on);
      return true;
    },
    turnBack(on) {
      $("turn").classList.toggle("off", !on);
    },
    macroMarker(x, y, opacity) {
      const m = $("macro-marker");
      m.style.opacity = opacity.toFixed(3);
      if (opacity > 0.005)
        m.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    },
    log(seen, total) {
      $("log").replaceChildren(
        element("b", `${seen.size} of ${total} species found`),
        ...[...seen.keys()]
          .reverse()
          .flatMap((name) => [document.createElement("br"), name]),
      );
    },
  };
}
