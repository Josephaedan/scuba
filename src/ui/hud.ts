// Display: the readouts, the wildlife panel, the view and visibility controls, the species label and the species log.
import type { Site } from "../config/parse";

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

export const $ = (id: string): HTMLElement =>
  document.getElementById(id) as HTMLElement;
const input = (id: string): HTMLInputElement =>
  document.getElementById(id) as HTMLInputElement;

/** Settings the URL and the panel control. */
export interface Settings {
  month: number;
  third: boolean;
  visR: number;
  torch: number;
}

/** Shows a message over the scene and logs it. Used for start-up and device failures. */
export function fail(m: string): void {
  $("msg").style.opacity = "1";
  $("msg").classList.remove("off");
  $("msg").textContent = m;
  console.error(m);
}

/** Fades the start-up message out once the first frames have run. */
export function hideMessage(): void {
  $("msg").style.opacity = "0";
  setTimeout(() => $("msg").classList.add("off"), 650);
}

/** Names the site in the tab, the heading and the canvas's description. */
export function showSite(site: Site): void {
  const country = site.location?.country;
  const heading = country ? `${site.name}, ${country}` : site.name;
  document.title = `${site.name} dive`;
  (document.querySelector("#title h1") as HTMLElement).textContent = heading;
  $("c").setAttribute("aria-label", `3D underwater view of ${site.name}`);
  if (site.disclaimer) {
    const note = element("p", site.disclaimer);
    note.id = "disclaimer";
    (document.querySelector("#title h1") as HTMLElement).after(note);
  }
}

/**
 * Builds the sightings bars and wires the panel: month, view and visibility.
 * Returns the setters the controls need.
 */
export function bindPanel(s: Settings, q: URLSearchParams, site: Site) {
  const { temperature, records, season } = site.conditions ?? {};
  const most = Math.max(1, ...(records?.counts ?? []));
  $("bars").innerHTML = MONTHS.map((month, i) => {
    const n = records?.counts[i];
    const about = n === undefined ? "no sighting records" : `${n} sightings`;
    return `<button type="button" data-m="${i}" aria-label="${month}, ${about}"><i style="height:${((n ?? 0) / most) * 26}px"></i>${month[0]}</button>`;
  }).join("");
  const setM = (m: number): void => {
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
  };
  const setView = (v: boolean): void => {
    s.third = v;
    $("bv").textContent = v ? "Third person" : "First person";
  };
  $("bv").onclick = () => setView(!s.third);
  setView(s.third);
  $("bars").onclick = (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (b) setM(+(b.dataset.m as string));
  };
  setM(s.month);
  const setV = (v: number | string): void => {
    s.visR = +v;
    input("vis").value = String(v);
    $("viso").textContent = v + " m";
  };
  input("vis").oninput = (e) => setV((e.target as HTMLInputElement).value);
  setV(s.visR);
  if (q.get("hud") === "0") $("ui").classList.add("off");
  return { setM, setView };
}

/** Toggles the whole interface, on H. */
export function toggleInterface(): void {
  $("ui").classList.toggle("off");
}

/** The depth, time and heading readouts. */
export function readouts(depth: number, start: number, yaw: number): void {
  $("dep").textContent = depth.toFixed(1) + " m";
  $("tim").textContent =
    `${(start / 60) | 0}:${String((start % 60) | 0).padStart(2, "0")}`;
  const b = (((yaw * 57.2958) % 360) + 360) % 360;
  $("hdg").textContent =
    (Math.round(b) % 360) +
    "° " +
    ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(b / 45) % 8];
}

/** An element holding plain text. Names come from site files, so they are never parsed as HTML. */
function element(tag: string, text: string): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
}

/** A species name, scientific name and iNaturalist count, as shown on the label. */
export type Label = [
  name: string,
  sci: string,
  seen: number,
  /** The species has no entry of its own, so it wears its family's look. */
  approximate?: boolean,
];

/** The label under the centre dot: the species in the crosshair, or nothing. */
export function setLabel(inf: Label | null | undefined): void {
  $("label").style.opacity = inf ? "1" : "0";
  if (inf)
    $("label").replaceChildren(
      element("b", inf[0]),
      element("em", inf[1]),
      element(
        "small",
        (inf[2]
          ? `${inf[2]} iNaturalist records here`
          : "Not in the records for this site") +
          (inf[3] ? " · approximate appearance" : ""),
      ),
    );
}

/** Messages that stay on the screen, about data the dive could not use. */
export function notices(messages: string[]): void {
  for (const m of messages) console.warn(m);
  $("notice").textContent = messages.join("\n");
  $("notice").classList.toggle("off", messages.length === 0);
}

/** The species found so far, newest first. */
export function setLog(seen: Map<string, number>, total: number): void {
  $("log").replaceChildren(
    element("b", `${seen.size} of ${total} species found`),
    ...[...seen.keys()]
      .reverse()
      .flatMap((name) => [document.createElement("br"), name]),
  );
}
