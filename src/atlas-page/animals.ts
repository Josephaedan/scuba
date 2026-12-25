// Global Animals page: all species across the catalogue, list on the left, large panel on the right.
import {
  formatSiteWatermark,
  PALETTE,
  pickAnimalBgSite,
  type Atlas,
  type AtlasAnimal,
} from "../atlas/index";
import {
  buildAnimalLoop,
  dotIcon,
  esc,
  fmtCount,
  GROUP_LABELS,
  MAG_ICON,
} from "./shared";

export interface AnimalsPageOptions {
  /** Replaceable background site picker for tests; receives recorded site IDs only. */
  pickBgSite?: (recordedAt: readonly string[]) => string | undefined;
}

export function renderAnimalsPage(
  atlas: Atlas,
  container: HTMLElement,
  initialId: string | null,
  onNavigate: (hash: string) => void,
  options: AnimalsPageOptions = {},
): void {
  const siteById = new Map(atlas.sites.map((s) => [s.id, s]));
  const pickBg =
    options.pickBgSite ?? ((recordedAt) => pickAnimalBgSite(recordedAt));
  let query = "";
  let selectedId =
    initialId ??
    atlas.animals.find(
      (a) =>
        a.id === "whale-shark" ||
        a.scientificName.toLowerCase() === "rhincodon typus",
    )?.id ??
    atlas.animals[0]?.id ??
    "";
  let currentBgAnimalId = "";
  let currentBgSiteId: string | undefined;

  const page = document.createElement("main");
  page.className = "animals-page";

  const directCount = atlas.animals.filter(
    (a) => a.recordedAt.length > 0,
  ).length;
  const left = document.createElement("div");
  left.className = "animals-left";
  left.innerHTML = `
    <h1>${directCount.toLocaleString("en-US")}</h1>
    <p class="sub">species recorded</p>
    <label class="animals-find" aria-label="Filter animals by name or Latin name">
      ${MAG_ICON}
      <input type="search" placeholder="Name or Latin name" />
    </label>
    <div class="animals-table-wrap">
      <table class="animals-list-table"><tbody></tbody></table>
    </div>
  `;

  const right = document.createElement("aside");
  right.className = "animals-right";

  const input = left.querySelector("input") as HTMLInputElement;
  const tbody = left.querySelector("tbody") as HTMLTableSectionElement;

  function renderPanel(animal: AtlasAnimal | undefined): void {
    if (!animal) {
      right.innerHTML = `<div class="animals-panel-top"><h1>–</h1><p>Select an animal from the list.</p></div>`;
      return;
    }
    const top = document.createElement("div");
    top.className = "animals-panel-top";
    top.innerHTML = `
      <h1>${esc(animal.name)}</h1>
      <p><i>${esc(animal.scientificName)}</i></p>
      <p class="kind">${esc(GROUP_LABELS[animal.group])}, ${animal.sightings != null ? `${fmtCount(animal.sightings)} sightings` : "– sightings"}</p>
    `;

    if (animal.id !== currentBgAnimalId) {
      currentBgAnimalId = animal.id;
      currentBgSiteId = pickBg(animal.recordedAt);
    }
    const watermark = currentBgSiteId
      ? formatSiteWatermark(siteById.get(currentBgSiteId))
      : undefined;
    const media = buildAnimalLoop(
      animal.loopUrl,
      animal.stillUrl,
      animal.name,
      currentBgSiteId,
      watermark,
    );
    if (media) media.classList.add("animals-panel-media");

    const lists = document.createElement("div");
    lists.className = "animals-panel-lists";

    const recHtml = animal.recordedAt.length
      ? animal.recordedAt
          .slice(0, 14)
          .map((id) => {
            const s = siteById.get(id);
            const name = s?.name ?? id;
            const href = s?.hasDive
              ? `#/site/${encodeURIComponent(id)}`
              : `#/?select=${encodeURIComponent(id)}`;
            return `<a class="animals-rec" href="${href}"><svg width="22" height="22" aria-hidden="true">${dotIcon(11, 11, 6)}</svg><span class="animals-rec-name">${esc(name)}</span>${s?.hasDive ? "" : `<small class="animals-rec-badge">No dive yet</small>`}</a>`;
          })
          .join("")
      : `<p>Not directly recorded at any listed site.</p>`;

    const nearHtml = animal.nearbyAt.length
      ? animal.nearbyAt
          .map((id) => {
            const name = siteById.get(id)?.name ?? id;
            return `<span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="${PALETTE.shell}" stroke-width="1.8" stroke-dasharray="2.6 2"/></svg>${esc(name)}</span>`;
          })
          .join("")
      : `<p>None listed.</p>`;

    lists.innerHTML = `
      <div><h2>Recorded at</h2>${recHtml}</div>
      <div><h2>Seen within 25 km</h2><div class="animals-near">${nearHtml}</div></div>
    `;
    lists.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest("a");
      if (!a) return;
      const href = a.getAttribute("href");
      if (href) {
        e.preventDefault();
        onNavigate(href);
      }
    });

    if (media) {
      right.replaceChildren(top, media, lists);
    } else {
      right.replaceChildren(top, lists);
    }
  }

  function renderList(): void {
    const q = query.trim().toLowerCase();
    const list = q
      ? atlas.animals.filter(
          (a) =>
            a.name.toLowerCase().includes(q) ||
            a.scientificName.toLowerCase().includes(q),
        )
      : atlas.animals;

    const activeIdx = list.findIndex((a) => a.id === selectedId);
    const showLimit = Math.max(120, activeIdx >= 0 ? activeIdx + 20 : 120);
    const shown = list.slice(0, showLimit);
    const active = list.find((a) => a.id === selectedId) ?? shown[0];
    if (active) selectedId = active.id;

    tbody.innerHTML = shown
      .map(
        (a) =>
          `<tr class="${active?.id === a.id ? "on" : ""}" data-id="${esc(a.id)}" tabindex="0"><td><b>${esc(a.name)}</b><i>${esc(a.scientificName)}</i></td><td>${fmtCount(a.sightings)}</td></tr>`,
      )
      .join("");

    renderPanel(active);
    const activeRow = tbody.querySelector<HTMLTableRowElement>("tr.on");
    activeRow?.scrollIntoView({ block: "nearest" });
  }

  input.addEventListener("input", () => {
    query = input.value;
    renderList();
  });
  tbody.addEventListener("click", (e) => {
    const row = (e.target as HTMLElement).closest<HTMLTableRowElement>("tr");
    if (!row?.dataset.id) return;
    selectedId = row.dataset.id;
    currentBgAnimalId = ""; // fresh selection may pick another recorded site picture
    renderList();
  });
  tbody.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const row = (e.target as HTMLElement).closest<HTMLTableRowElement>("tr");
    if (!row?.dataset.id) return;
    e.preventDefault();
    selectedId = row.dataset.id;
    currentBgAnimalId = "";
    renderList();
  });

  renderList();
  page.append(left, right);
  container.replaceChildren(page);
  const tableWrap = left.querySelector(".animals-table-wrap") as HTMLElement;
  requestAnimationFrame(() => {
    const row = tbody.querySelector<HTMLTableRowElement>("tr.on");
    if (row && tableWrap) {
      const top =
        row.offsetTop - tableWrap.clientHeight / 2 + row.clientHeight / 2;
      tableWrap.scrollTop = Math.max(0, top);
    }
  });
}
