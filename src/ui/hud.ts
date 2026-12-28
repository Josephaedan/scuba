// Display: approved dive screen with species counter (top left), menu drawer (top right),
// borderless mini-map with sliding compass tape and coords/bearing below (bottom left),
// and translucent dive computer with Bühlmann ZH-L16C no-stop time (bottom right).
// Built inside the dive's own shadow tree, so its ids never meet the host page's or another dive's.
import {
  CUT,
  SPREAD,
  deviation,
  lengthText,
  smallerShare,
  type Size,
} from "../wildlife/size";
import type { Site } from "../config/parse";
import type { Stage } from "./stage";
import type { TimeSlot } from "../growth/zoo";
import type { QualityMode } from "../app/quality";
import { resolveVisibility } from "../lighting/slots";
import { msToKnots, type CurrentSample } from "../swim/current";
import {
  createTissueState,
  formatNoStop,
  noStopMinutes,
  stepTissues,
} from "../atlas/buhlmann";
import { formatLatLon, PALETTE, yawToMapAngleDeg } from "../atlas/topo";
import type { DiveSound, MusicTrack } from "../sound";
import { diverMapPosition, type MiniMapInfo } from "./minimap";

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

const MW = 380;
const MH = 196;
const H_TOTAL = MH + 56;
const PX_PER_DEG = 3.6;
const COMPASS_NAMES: Record<number, string> = {
  0: "N",
  45: "NE",
  90: "E",
  135: "SE",
  180: "S",
  225: "SW",
  270: "W",
  315: "NW",
};

function buildCompassTapeTicks(): string {
  let tp = "";
  for (let d = -90; d <= 450; d += 5) {
    const n = ((d % 360) + 360) % 360;
    const label = COMPASS_NAMES[n];
    const x = d * PX_PER_DEG;
    tp += `<path d="M${x.toFixed(1)} 2V${label ? 10 : n % 15 ? 6 : 8}" stroke="#fff" stroke-width="${label ? 2.5 : 1.5}"/>`;
    if (label || n % 15 === 0) {
      tp += `<text x="${x.toFixed(1)}" y="25" text-anchor="middle" font-size="${label ? 15 : 11}" font-weight="${label ? 800 : 600}" fill="#fff">${label ?? n}</text>`;
    }
  }
  return tp;
}

const TAPE_TICKS = buildCompassTapeTicks();

/** The bell curve under an animal's name: its box, and where a length lies in it, in standard deviations. */
const CURVE_W = 200,
  CURVE_H = 40,
  curveX = (z: number) => ((z + CUT) / (2 * CUT)) * CURVE_W,
  curveY = (z: number) => CURVE_H - (CURVE_H - 5) * Math.exp((-z * z) / 2);
const BELL = Array.from({ length: 41 }, (_, i) => {
  const z = (i / 20 - 1) * CUT;
  return `L${curveX(z).toFixed(1)} ${curveY(z).toFixed(1)}`;
}).join("");
const SIZE_CURVE = `<div id="size" class="off"><p><strong id="size-length"></strong> <span id="size-share"></span></p>
<svg viewBox="0 0 ${CURVE_W} ${CURVE_H}" aria-hidden="true"><clipPath id="size-clip"><rect id="size-below" width="0" height="${CURVE_H}"/></clipPath>
<path class="all" d="M0 ${CURVE_H}${BELL}V${CURVE_H}Z"/><path class="below" clip-path="url(#size-clip)" d="M0 ${CURVE_H}${BELL}V${CURVE_H}Z"/>
<path class="edge" d="M${BELL.slice(1)}"/><path id="size-line"/><circle id="size-dot" r="3.5"/></svg>
<div class="ends"><span id="size-least"></span><span id="size-usual"></span><span id="size-most"></span></div></div>`;

/** Why the diver is asked to turn back. */
const TURN_BACK = {
  edge: "Turn back: you are leaving the dive site",
  shallows: "Turn back: the water is too shallow here",
};
const MARKUP = `
<div class="hud" id="log"></div>
<button type="button" class="hud" id="menu-btn" aria-label="Open dive menu" aria-expanded="false" aria-controls="panel">
  <svg width="24" height="24" stroke="${PALETTE.shell}" stroke-width="3" aria-hidden="true"><path d="M2 5H22M2 12H22M2 19H22"/></svg>
</button>
<div class="hud off" id="panel" role="dialog" aria-label="Dive options">
  <div id="title"><h1></h1><p>Reconstruction. Not for navigation.</p>
  <p id="keys">Click to dive (full screen) · W kick · S back-kick · A / D pivot · Space rise · Ctrl sink · Mouse look · T torch · V view · E look closely · hold R look around · M sound · H hide · Esc leaves</p></div>
  <label><span>Wildlife sightings by month</span></label><div id="bars"></div><p id="note"></p>
  <label for="vis"><span>Visibility</span><output id="viso">22 m</output></label><input id="vis" type="range" min="6" max="40" value="22">
  <div id="slots"><span>Time</span><div class="seg"><button type="button" data-slot="earlyMorning">Morning</button><button type="button" data-slot="afternoon">Afternoon</button><button type="button" data-slot="night">Night</button></div></div>
  <div id="quality"><span>Quality</span><div class="seg"><button type="button" data-q="auto">Auto</button><button type="button" data-q="low">Low</button><button type="button" data-q="medium">Med</button><button type="button" data-q="high">High</button><button type="button" data-q="full">Full</button></div></div>
  <div id="sw"><span>View</span><button type="button" id="bv"></button></div>
  <div id="cur-sw"><span>Current</span><button type="button" id="bc"></button></div>
  <div id="sound-box">
    <div id="sound-row"><span>Sound</span><button type="button" id="sound-mute">Mute</button></div>
    <label for="vol-dive"><span>Dive sounds</span><output id="vol-dive-o">75%</output></label><input id="vol-dive" type="range" min="0" max="100" value="75">
    <div id="music-box" class="off">
      <div id="music-row"><span>Music</span><button type="button" id="music-toggle" aria-pressed="false">Off</button></div>
      <label for="vol-music"><span>Music volume</span><output id="vol-music-o">50%</output></label><input id="vol-music" type="range" min="0" max="100" value="50">
      <div id="music-credits"></div>
    </div>
  </div>
  <a id="atlas-link" href="./index.html">Back to dive atlas</a>
  <p id="deco-credit">No-stop time: Bühlmann ZH-L16C (1995), air, sea level. Simulated — not for real diving.</p>
</div>
<div class="hud" id="minimap" aria-label="Compass and site map">
  <svg width="${MW}" height="${H_TOTAL}" viewBox="0 0 ${MW} ${H_TOTAL}">
    <defs>
      <linearGradient id="tape-fade"><stop offset="0" stop-color="#000"/><stop offset=".05" stop-color="#fff"/><stop offset=".95" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>
      <mask id="tape-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${MW}" height="30"><rect width="${MW}" height="30" fill="url(#tape-fade)"/></mask>
      <clipPath id="map-clip"><rect width="${MW}" height="${MH}"/></clipPath>
    </defs>
    <path d="M0 1.5H${MW}" stroke="#fff" stroke-width="3"/>
    <g mask="url(#tape-mask)"><g id="tape" transform="translate(${MW / 2} 0)">${TAPE_TICKS}</g></g>
    <path id="compass-pointer" d="M${MW / 2 - 7} 0h14l-7 8z" fill="${PALETTE.amber}"/>
    <svg y="34" width="${MW}" height="${MH}">
      <g clip-path="url(#map-clip)" id="map-layer">
        <rect width="${MW}" height="${MH}" fill="#1E5058"/>
      </g>
      <g id="me-pos" transform="translate(${MW / 2} ${MH / 2})">
        <g id="me" transform="rotate(0)">
          <path d="M0 0L-22 -46A52 52 0 0 1 22 -46Z" fill="${PALETTE.shell}" opacity=".4"/>
          <path d="M0 -13L9.5 11L0 5.5L-9.5 11Z" fill="${PALETTE.coral}" stroke="${PALETTE.shell}" stroke-width="2.5" stroke-linejoin="round"/>
        </g>
      </g>
    </svg>
    <g fill="#fff" font-weight="700" font-size="14">
      <text id="coords" x="0" y="${MH + 52}">–</text>
      <text id="hdg" x="${MW}" y="${MH + 52}" text-anchor="end">–</text>
    </g>
  </svg>
</div>
<div class="hud" id="computer" aria-label="Dive computer">
  <svg width="262" height="292" viewBox="0 0 262 292">
    <rect class="glass" x="1.5" y="1.5" width="259" height="289" rx="30"/>
    ${Array.from({ length: 7 }, (_, i) => `<rect class="ascent-bar" data-idx="${i}" x="18" y="${(98 - i * 12.5).toFixed(1)}" width="8" height="9" rx="2" fill="${PALETTE.shell}" opacity="0.3"/>`).join("")}
    <g fill="${PALETTE.shell}">
      <text x="40" y="34" class="q">Depth</text>
      <text x="37" y="100" font-size="76" font-weight="800" letter-spacing="-3.5" fill="${PALETTE.amber}"><tspan id="dep">–</tspan><tspan font-size="26" dx="7" letter-spacing="0">m</tspan></text>
      <path d="M18 118H244M131 128V276" stroke="${PALETTE.shell}" stroke-opacity=".4" stroke-width="1.5"/>
      <text x="20" y="140" class="q">No-stop</text>
      <text id="ndl" x="19" y="166" class="v">99+ min</text>
      <text x="146" y="140" class="q">Dive time</text>
      <text id="tim" x="145" y="166" class="v">0:00</text>
      <text x="20" y="192" class="q">Water</text>
      <text id="tmp" x="19" y="218" class="v">–</text>
      <text x="146" y="192" class="q">Deepest</text>
      <text id="maxd" x="145" y="218" class="v">–</text>
      <text x="20" y="246" class="q">Current</text>
      <text id="cur" x="19" y="272" class="v">–</text>
      <text x="146" y="246" class="q">Flow</text>
      <g id="cur-dir-wrap" transform="translate(154 263)">
        <g id="cur-arrow" transform="rotate(0)">
          <path d="M0 -9L6 7L0 3.5L-6 7Z" fill="${PALETTE.amber}"/>
        </g>
      </g>
      <text id="cur-dir" x="170" y="272" class="v">–</text>
    </g>
  </svg>
</div>
<div class="hud off" id="hint" role="status">Press E to look closely · move the mouse to look around · E again or swim to go back</div>
<div class="hud off" id="turn" role="status">${TURN_BACK.edge}</div>
<div class="hud" id="macro-marker" aria-hidden="true"></div>
<div class="hud" id="dot"></div><div class="hud" id="label"><div id="name"></div>${SIZE_CURVE}</div><div class="hud" id="landmark" role="status"></div>
`;

/** Settings the URL, the panel and the host control. */
export interface Settings {
  month: number;
  third: boolean;
  /** The visibility the conditions give, m. */
  visR: number;
  /** Metres of sight for each metre of that. See lighting/sight.ts. */
  clarity: number;
  /** True when the host, URL or diver explicitly chose visibility, so month/slot changes leave it alone. */
  visPinned?: boolean;
  torch: number;
  timeSlot: TimeSlot;
  quality: QualityMode;
  currents: boolean;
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
  setCurrents(on: boolean): void;
  setView(third: boolean): void;
  /** Hides or shows the whole interface, on H. */
  toggle(): void;
  /** The depth, time, heading, optional diver world position (x, z) and current sample. */
  readouts(
    depth: number,
    start: number,
    yaw: number,
    posX?: number,
    posZ?: number,
    current?: CurrentSample,
  ): void;
  /** Gives the map its picture, which takes longer to draw than the rest. */
  setMap(map: MiniMapInfo): void;
  /** The label under the centre dot: the species in the crosshair, or nothing. */
  label(inf: Label | null | undefined): void;
  /** How long the one animal in the crosshair is, on its species' curve of lengths, or nothing. */
  size(size: Size | undefined): void;
  /** The quiet landmark caption, shown only when no species label is visible. */
  landmark(inf: LandmarkLabel | null | undefined): void;
  /** Asks the diver to turn back, saying why, or stops asking. */
  turnBack(why: keyof typeof TURN_BACK | null): void;
  /** Clears the middle of the picture for the magnified view, or gives the display back. */
  magnified(on: boolean): void;
  /** Tells the diver of the magnified view, once. False while the display is hidden. */
  hint(on: boolean): boolean;
  /** Places and fades the soft floating marker above the macro rock. */
  macroMarker(x: number, y: number, opacity: number): void;
  /** Refreshes the sound controls after a keyboard mute toggle. */
  syncSound?(): void;
  /** The species found so far, newest first. */
  log(seen: ReadonlyMap<string, unknown>, total: number): void;
}

/** An element holding plain text. Names come from site files, so they are never parsed as HTML. */
function element(tag: string, text: string): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
}

/** One track's credit: title and source, artist, licence, and what was changed. */
function trackCredit(t: MusicTrack): HTMLElement {
  const link = (href: string, text: string): HTMLElement => {
    const a = element("a", text) as HTMLAnchorElement;
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  };
  const li = document.createElement("li");
  li.append(
    link(t.sourceUrl, t.title),
    ` by ${t.artist}, `,
    link(t.licenceUrl, t.licence),
    t.changes ? `. ${t.changes}` : "",
  );
  return li;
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
  sound?: DiveSound,
): Display {
  const ui = document.createElement("div");
  ui.id = "ui";
  ui.innerHTML = MARKUP;
  stage.canvas.after(ui);
  const $ = (id: string): Element => {
    const e = stage.root.getElementById(id);
    if (!e) throw new Error(`The display has no #${id}.`);
    return e;
  };

  let miniMap: MiniMapInfo | undefined;

  const country = site.location?.country;
  (ui.querySelector("#title h1") as HTMLElement).textContent = country
    ? `${site.name}, ${country}`
    : site.name;
  // Menu button toggles the options drawer.
  const menuBtn = $("menu-btn") as HTMLButtonElement;
  const panel = $("panel") as HTMLElement;
  menuBtn.onclick = () => {
    const open = panel.classList.toggle("off");
    menuBtn.setAttribute("aria-expanded", String(!open));
  };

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
  ($("bv") as HTMLElement).onclick = () => setView(!s.third);
  setView(s.third);
  const setCurrents = (on: boolean): void => {
    s.currents = on;
    const btn = $("bc") as HTMLElement;
    btn.textContent = on ? "On" : "Off";
    btn.setAttribute("aria-pressed", String(on));
  };
  ($("bc") as HTMLElement).onclick = () => setCurrents(!s.currents);
  setCurrents(s.currents);
  ($("slots") as HTMLElement).onclick = (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    const slot = b.dataset.slot as TimeSlot;
    setTimeSlot(slot);
    onTimeSlot?.(slot);
  };
  ($("quality") as HTMLElement).onclick = (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    const mode = b.dataset.q as QualityMode;
    setQuality(mode);
    onQuality?.(mode);
  };
  ($("bars") as HTMLElement).onclick = (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    const m = +(b.dataset.m as string);
    setMonth(m);
    onMonth(m);
  };
  setMonth(s.month);
  setTimeSlot(s.timeSlot);
  setQuality(s.quality);
  let syncSound: (() => void) | undefined;
  if (sound) {
    const muteBtn = $("sound-mute") as HTMLButtonElement;
    const diveVol = $("vol-dive") as HTMLInputElement;
    const diveVolOut = $("vol-dive-o") as HTMLOutputElement;
    const musicBox = $("music-box") as HTMLElement;
    const musicBtn = $("music-toggle") as HTMLButtonElement;
    const musicVol = $("vol-music") as HTMLInputElement;
    const musicVolOut = $("vol-music-o") as HTMLOutputElement;
    const credits = $("music-credits") as HTMLElement;
    syncSound = (): void => {
      const st = sound.getState();
      muteBtn.textContent = st.muted ? "Unmute" : "Mute";
      muteBtn.setAttribute("aria-pressed", String(st.muted));
      const dv = Math.round(st.diveVolume * 100);
      diveVol.value = String(dv);
      diveVolOut.textContent = `${dv}%`;
      const mv = Math.round(st.musicVolume * 100);
      musicVol.value = String(mv);
      musicVolOut.textContent = `${mv}%`;
      musicBtn.textContent = st.musicEnabled ? "On" : "Off";
      musicBtn.setAttribute("aria-pressed", String(st.musicEnabled));
      const tracks: readonly MusicTrack[] = sound.getTracks();
      musicBox.classList.toggle("off", tracks.length === 0);
      if (tracks.length > 0 && credits.childElementCount === 0) {
        const list = document.createElement("ul");
        for (const t of tracks) list.append(trackCredit(t));
        credits.replaceChildren(element("span", "Music credits"), list);
      }
    };
    muteBtn.onclick = () => {
      sound.toggleMute();
      syncSound?.();
    };
    diveVol.oninput = () => {
      sound.setDiveVolume(Number(diveVol.value) / 100);
      syncSound?.();
    };
    musicBtn.onclick = () => {
      sound.setMusicEnabled(!sound.getState().musicEnabled);
      syncSound?.();
    };
    musicVol.oninput = () => {
      sound.setMusicVolume(Number(musicVol.value) / 100);
      syncSound?.();
    };
    syncSound();
  }
  vis.oninput = () => {
    s.visPinned = true;
    setV(vis.value);
  };
  setV(s.visR);
  if (hidden) ui.classList.add("off");
  const initialTotal = (site.species?.length ?? 0) + (site.corals?.length ?? 0);
  $("log").replaceChildren(element("b", `0 of ${initialTotal} species found`));

  // Dive computer state (Bühlmann ZH-L16C, air).
  const tissues = createTissueState();
  let lastTime = 0;
  let lastDepth = site.start.depth;
  let maxDepth = 0;
  const ascentBars = Array.from(
    ui.querySelectorAll<SVGRectElement>(".ascent-bar"),
  );
  const baseLat = site.location?.latitude;
  const baseLon = site.location?.longitude;
  const metresPerLat = 111_320;
  const metresPerLon =
    baseLat != null
      ? Math.max(10_000, 111_320 * Math.cos((baseLat * Math.PI) / 180))
      : 111_320;

  return {
    setMonth,
    setTimeSlot,
    setQuality,
    setCurrents,
    setView,
    syncSound,
    toggle: () => {
      ui.classList.toggle("off");
    },
    readouts(
      depth,
      start,
      yaw,
      posX = site.start.x,
      posZ = site.start.z,
      current,
    ) {
      const d = Math.max(0, depth);
      if (d > maxDepth) maxDepth = d;
      const dtSec = start > lastTime ? Math.min(5, start - lastTime) : 0;
      if (dtSec > 0) {
        stepTissues(tissues, d, dtSec / 60);
      }
      const ascentMpm = dtSec > 0 ? ((lastDepth - d) / dtSec) * 60 : 0;
      lastTime = start;
      lastDepth = d;

      $("dep").textContent = d.toFixed(1);
      $("ndl").textContent = formatNoStop(noStopMinutes(tissues, d, 99));
      $("maxd").textContent = `${maxDepth.toFixed(1)} m`;
      $("tim").textContent =
        `${(start / 60) | 0}:${String((start % 60) | 0).padStart(2, "0")}`;

      // Ascent rate indicator (7 vertical bars, green/shell up to amber/coral if fast).
      const lit = Math.min(7, Math.max(0, Math.round((ascentMpm / 18) * 7)));
      for (const bar of ascentBars) {
        const idx = Number(bar.dataset.idx);
        bar.setAttribute("opacity", idx < lit ? "1" : "0.3");
        bar.setAttribute(
          "fill",
          idx >= 5 && lit >= 6 ? PALETTE.coral : PALETTE.shell,
        );
      }

      const b = (((yaw * 57.2958) % 360) + 360) % 360;
      const deg = Math.round(b) % 360;
      $("hdg").textContent = `${deg}°`;
      $("tape").setAttribute(
        "transform",
        `translate(${(MW / 2 - b * PX_PER_DEG).toFixed(1)} 0)`,
      );

      if (!s.currents) {
        $("cur").textContent = "Off";
        $("cur-dir").textContent = "–";
        ($("cur-arrow") as SVGElement).style.opacity = "0";
      } else if (!current || current.speed < 0.02) {
        $("cur").textContent = "0.0 kt";
        $("cur-dir").textContent = "Calm";
        ($("cur-arrow") as SVGElement).style.opacity = "0.25";
      } else {
        const kt = msToKnots(current.speed);
        const cDeg = ((Math.round(current.bearing) % 360) + 360) % 360;
        const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
        const card = dirs[Math.round(cDeg / 45) % 8];
        $("cur").textContent = `${kt.toFixed(1)} kt`;
        $("cur-dir").textContent = card;
        const arrow = $("cur-arrow") as SVGElement;
        arrow.style.opacity = "1";
        arrow.setAttribute("transform", `rotate(${cDeg})`);
      }

      if (baseLat != null && baseLon != null) {
        const lat = baseLat - posZ / metresPerLat;
        const lon = baseLon + posX / metresPerLon;
        $("coords").textContent = formatLatLon(lat, lon);
      } else {
        $("coords").textContent =
          `${posX.toFixed(0)} m E, ${(-posZ).toFixed(0)} m N`;
      }

      if (miniMap) {
        const [mx, my] = diverMapPosition(miniMap, posX, posZ);
        $("me-pos").setAttribute(
          "transform",
          `translate(${mx.toFixed(1)} ${my.toFixed(1)})`,
        );
        const angle = yawToMapAngleDeg(miniMap.topo, yaw);
        $("me").setAttribute("transform", `rotate(${angle.toFixed(1)})`);
      }
    },
    setMap(map) {
      miniMap = map;
      $("map-layer").innerHTML = map.svgContent;
    },
    label(inf) {
      ($("label") as HTMLElement).style.opacity = inf ? "1" : "0";
      if (inf)
        $("name").replaceChildren(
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
    size(size) {
      $("size").classList.toggle("off", !size);
      if (!size) return;
      const x = curveX(deviation(size)).toFixed(1),
        y = curveY(deviation(size)).toFixed(1),
        share = Math.min(99, Math.max(1, Math.round(smallerShare(size) * 100)));
      $("size-length").textContent = lengthText(size.length);
      $("size-share").textContent = `bigger than ${share}% of its kind`;
      $("size-below").setAttribute("width", x);
      $("size-line").setAttribute("d", `M${x} ${y}V${CURVE_H}`);
      $("size-dot").setAttribute("cx", x);
      $("size-dot").setAttribute("cy", y);
      for (const [id, z] of [
        ["size-least", -CUT],
        ["size-usual", 0],
        ["size-most", CUT],
      ] as const)
        $(id).textContent = lengthText(size.usual * (1 + z * SPREAD));
    },
    landmark(inf) {
      const el = $("landmark") as HTMLElement;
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
    turnBack(why) {
      const turn = $("turn");
      if (why && turn.textContent !== TURN_BACK[why])
        turn.textContent = TURN_BACK[why];
      turn.classList.toggle("off", !why);
    },
    macroMarker(x, y, opacity) {
      const m = $("macro-marker") as HTMLElement;
      m.style.opacity = opacity.toFixed(3);
      if (opacity > 0.005)
        m.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    },
    log(seen, total) {
      const count = element("b", `${seen.size} of ${total} species found`);
      const list = element("span", [...seen.keys()].reverse().join(", "));
      list.className = "found-list";
      $("log").replaceChildren(count, list);
    },
  };
}
