// Display: the readouts, the wildlife panel, the view and visibility controls, the species label and the species log.
import { MONTHS, SEEN, TEMP } from "../site/data";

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

/**
 * Builds the sightings bars and wires the panel: month, view and visibility.
 * Returns the setters the controls need.
 */
export function bindPanel(s: Settings, q: URLSearchParams) {
  $("bars").innerHTML = SEEN.map(
    (n, i) =>
      `<button type="button" data-m="${i}" aria-label="${MONTHS[i]}, ${n} sightings"><i style="height:${(n / 282) * 26}px"></i>${MONTHS[i][0]}</button>`,
  ).join("");
  const setM = (m: number): void => {
    s.month = m;
    for (const b of Array.from($("bars").children) as HTMLElement[])
      b.setAttribute("aria-pressed", String(b.dataset.m == String(m)));
    $("tmp").textContent = TEMP[m].toFixed(1) + "°C";
    $("note").textContent =
      `${MONTHS[m]}: ${SEEN[m]} iNaturalist records. ` +
      (m > 4 && m < 9
        ? "Monsoon season, when the park normally closes."
        : m === 4 || m === 9
          ? "Season change; check park dates."
          : "Normal dive season.");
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

/** The label under the centre dot: the species in the crosshair, or nothing. */
/** A species name, scientific name and iNaturalist count, as shown on the label. */
export type Label = [
  name: string,
  sci: string,
  seen: number,
  /** The species has no entry of its own, so it wears its family's look. */
  approximate?: boolean,
];

export function setLabel(inf: Label | null | undefined): void {
  $("label").style.opacity = inf ? "1" : "0";
  if (inf)
    $("label").innerHTML =
      `<b>${inf[0]}</b><em>${inf[1]}</em><small>${inf[2] ? inf[2] + " iNaturalist records here" : "Not in the records for this site"}${inf[3] ? " · approximate appearance" : ""}</small>`;
}

/** Messages that stay on the screen, about data the dive could not use. */
export function notices(messages: string[]): void {
  for (const m of messages) console.warn(m);
  $("notice").textContent = messages.join("\n");
  $("notice").classList.toggle("off", messages.length === 0);
}

/** The species found so far, newest first. */
export function setLog(seen: Map<string, number>, total: number): void {
  $("log").innerHTML =
    `<b>${seen.size} of ${total} species found</b><br>` +
    [...seen.keys()].reverse().join("<br>");
}
