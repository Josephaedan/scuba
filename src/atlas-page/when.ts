// Picking the dive's month and time on the site page: a table of the year under the
// chart, a sun slider on it, and the Start button that carries the choice.
import {
  monthAnimals,
  specialByMonth,
  type AtlasSiteDetail,
  type MonthAnimal,
} from "../atlas/index";
import {
  DIVER_ICON,
  esc,
  fmtCount,
  fmtDepth,
  MONTHS,
  MONTHS_SHORT,
} from "./shared";

export type TimeSlot = "earlyMorning" | "afternoon" | "night";

const SLOTS: [TimeSlot, string][] = [
  ["earlyMorning", "Morning"],
  ["afternoon", "Afternoon"],
  ["night", "Night"],
];

/** The chosen month (0 = January) and time of day. */
export interface When {
  month: number;
  slot: TimeSlot;
}

const BAR_PX = 42;

function diveUrl(siteId: string, { month, slot }: When): string {
  return `./dive.html?site=${encodeURIComponent(siteId)}&month=${month + 1}&slot=${slot}`;
}

function subtitle({ month, slot }: When): string {
  const label = SLOTS.find(([id]) => id === slot)![1];
  return `${MONTHS[month]}, ${label.toLowerCase()}`;
}

function buildStartButton(siteId: string, when: When): HTMLAnchorElement {
  const a = document.createElement("a");
  a.className = "go-dive";
  a.href = diveUrl(siteId, when);
  a.innerHTML = `${DIVER_ICON}<span><b>Start the dive</b><span class="go-sub">${subtitle(when)}</span></span>`;
  return a;
}

export function buildHeroStats(detail: AtlasSiteDetail, month: number): string {
  const tempC = detail.conditions.temperatureC?.[month];
  const visM = detail.conditions.visibilityM?.[month];
  return `
    <div><b>${fmtDepth(detail.depthM)}</b>deepest</div>
    <div><b>${tempC != null ? `${tempC.toFixed(1)} °C` : "–"}</b>water in ${MONTHS[month]}</div>
    <div><b>${visM != null ? `${Math.round(visM)} m` : "–"}</b>visibility in ${MONTHS[month]}</div>
    <div><b>${fmtCount(detail.speciesCount, detail.speciesMore)}</b>species</div>
  `;
}

function sightingsText(n: number | undefined): string {
  return n ? `${fmtCount(n)} sighting${n === 1 ? "" : "s"}` : "No records";
}

/** One radio per month: the whole column of the table. */
function monthColumns(
  detail: AtlasSiteDetail,
  special: (string | null)[] | null,
): string {
  const { sightings, temperatureC, visibilityM } = detail.conditions;
  const most = Math.max(1, ...(sightings ?? []));
  return MONTHS.map((name, m) => {
    const n = sightings?.[m] ?? 0;
    const temp = temperatureC?.[m];
    const vis = visibilityM?.[m];
    const label = [
      name,
      sightingsText(n),
      temp != null ? `water ${temp.toFixed(1)} °C` : "",
      vis != null ? `visibility ${Math.round(vis)} m` : "",
      special?.[m] ? `big animals: ${special[m]}` : "",
    ]
      .filter(Boolean)
      .join(", ");
    const bar = n
      ? `<i style="height:${Math.max(3, Math.round((n / most) * BAR_PX))}px"></i>`
      : `<i class="none"></i>`;
    return `<div class="when-month" role="radio" data-m="${m}" aria-label="${esc(label)}">
      <span class="when-head"><b>${MONTHS_SHORT[m]}</b></span>
      <span class="when-bar">${bar}</span>
      <span>${temp != null ? `${Math.round(temp)}°` : "–"}</span>
      <span>${vis != null ? `${Math.round(vis)} m` : "–"}</span>
      ${special ? `<span class="when-big">${esc(special[m] ?? "")}</span>` : ""}
    </div>`;
  }).join("");
}

/** The line under the table: what was recorded in the chosen month. */
function monthLine(detail: AtlasSiteDetail, month: number): string {
  const n = detail.conditions.sightings?.[month];
  const head = `<b>${MONTHS[month]}</b><span>${sightingsText(n)}</span>`;
  if (!n) return head;
  const { big, other } = monthAnimals(detail.species, month);
  const group = (title: string, animals: MonthAnimal[]) =>
    animals.length
      ? `<span class="when-group"><em>${title}</em> ${animals
          .slice(0, 3)
          .map(
            (a) =>
              `<span class="when-animal">${esc(a.name)} <b>${fmtCount(a.count)}</b></span>`,
          )
          .join(" ")}</span>`
      : "";
  return `${head} ${group("Big animals", big)} ${group("Animals", other)}`;
}

/**
 * Makes a set of radios behave as one: one tab stop, arrows, Home and End move
 * and pick. Returns the function that shows which is picked.
 */
function radios(
  group: HTMLElement,
  pick: (index: number) => void,
): (index: number) => void {
  const items = [...group.querySelectorAll<HTMLElement>('[role="radio"]')];
  const indexOf = (e: Event) =>
    items.indexOf(
      (e.target as HTMLElement).closest<HTMLElement>('[role="radio"]')!,
    );
  group.addEventListener("click", (e) => {
    const i = indexOf(e);
    if (i >= 0) pick(i);
  });
  group.addEventListener("keydown", (e) => {
    const i = indexOf(e);
    const n = items.length;
    const next = {
      ArrowRight: i + 1,
      ArrowDown: i + 1,
      ArrowLeft: i - 1,
      ArrowUp: i - 1,
      Home: 0,
      End: n - 1,
      " ": i,
      Enter: i,
    }[e.key];
    if (i < 0 || next === undefined) return;
    e.preventDefault();
    const to = (next + n) % n;
    pick(to);
    items[to].focus();
  });
  return (index) =>
    items.forEach((item, i) => {
      item.setAttribute("aria-checked", String(i === index));
      item.tabIndex = i === index ? 0 : -1;
    });
}

function buildDiveBarMeta(detail: AtlasSiteDetail, when: When): string {
  const tempC = detail.conditions.temperatureC?.[when.month];
  const visM = detail.conditions.visibilityM?.[when.month];
  const parts = [
    fmtDepth(detail.depthM),
    tempC != null ? `${tempC.toFixed(1)} °C` : null,
    visM != null ? `${Math.round(visM)} m vis` : null,
  ].filter(Boolean);
  return `<b>${esc(detail.name)}</b><span>${esc(parts.join(" · "))}</span>`;
}

/**
 * The picker under the chart, with the sun slider added to the chart itself and the
 * Start button placed in a fixed banner at the bottom of `page`.
 * It writes the choice into `when` and updates the page in place.
 */
export function buildWhen(
  detail: AtlasSiteDetail,
  when: When,
  hero: HTMLElement,
  page: HTMLElement,
): HTMLElement {
  const special = specialByMonth(detail.species, detail.conditions.sightings);
  const strip = document.createElement("section");
  strip.className = "site-strip";
  strip.innerHTML = `
    <div class="when">
      <div class="when-scroll">
        <div class="when-table${special ? " has-big" : ""}">
          <div class="when-labels" aria-hidden="true">
            <span>Month</span><span>Sightings</span><span>Water</span><span>Visibility</span>${special ? "<span>Big animals</span>" : ""}
          </div>
          <div class="when-months" role="radiogroup" aria-label="Month">${monthColumns(detail, special)}</div>
        </div>
      </div>
      <div class="when-line" aria-live="polite"></div>
    </div>
  `;
  const sun = document.createElement("div");
  sun.className = "sun";
  // The slider is for dragging; the buttons under it carry the same choice for keys and screen readers.
  sun.innerHTML = `
    <div class="sun-track"><input type="range" min="0" max="2" step="1" tabindex="-1" aria-hidden="true"></div>
    <div class="sun-slots" role="radiogroup" aria-label="Time of day">
      ${SLOTS.map(([, label]) => `<button type="button" role="radio">${label}</button>`).join("")}
    </div>
  `;
  hero.appendChild(sun);

  const diveBar = document.createElement("div");
  diveBar.className = "site-dive-bar";
  const barInfo = document.createElement("div");
  barInfo.className = "site-dive-bar-info";
  const start = buildStartButton(detail.id, when);
  diveBar.append(barInfo, start);
  page.appendChild(diveBar);

  const scroller = strip.querySelector<HTMLElement>(".when-scroll")!;
  const labels = strip.querySelector<HTMLElement>(".when-labels")!;
  const columns = [...strip.querySelectorAll<HTMLElement>(".when-month")];
  const range = sun.querySelector("input")!;

  /** Scrolls the table, never the page, until the chosen month is clear of the labels. */
  const reveal = () => {
    const column = columns[when.month].getBoundingClientRect();
    const left = labels.getBoundingClientRect().right;
    const right = scroller.getBoundingClientRect().right;
    if (column.left < left) scroller.scrollLeft -= left - column.left;
    else if (column.right > right) scroller.scrollLeft += column.right - right;
  };

  const showMonth = radios(strip.querySelector(".when-months")!, (m) => {
    when.month = m;
    show();
    reveal();
  });
  const pickSlot = (i: number) => {
    when.slot = SLOTS[i][0];
    show();
  };
  const showSlot = radios(sun.querySelector(".sun-slots")!, pickSlot);
  range.addEventListener("input", () => pickSlot(Number(range.value)));

  function show(): void {
    const slot = SLOTS.findIndex(([id]) => id === when.slot);
    showMonth(when.month);
    showSlot(slot);
    range.value = String(slot);
    sun.dataset.slot = hero.dataset.slot = when.slot;
    strip.querySelector(".when-line")!.innerHTML = monthLine(
      detail,
      when.month,
    );
    hero.querySelector(".site-hero-stats")!.innerHTML = buildHeroStats(
      detail,
      when.month,
    );
    barInfo.innerHTML = buildDiveBarMeta(detail, when);
    start.href = diveUrl(detail.id, when);
    start.querySelector(".go-sub")!.textContent = subtitle(when);
  }
  show();
  // Runs once the page is on screen, and again when the width changes.
  new ResizeObserver(reveal).observe(scroller);
  return strip;
}
