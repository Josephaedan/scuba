// Entry point and hash router for the dive atlas home page, site pages and global animals page.
// Never starts WebGPU: works in every browser, including where WebGPU is missing.
import "./atlas.css";
import { createHttpAtlasSource, openAtlas, type Atlas } from "../atlas/index";
import { renderAnimalsPage } from "./animals";
import { renderHomePage } from "./home";
import { buildHeader } from "./shared";
import { zoomInto } from "./zoom";
import { renderSitePage, type SiteTab } from "./site";

const root = document.getElementById("atlas") as HTMLElement;

function parseHash(raw: string): {
  view: "home" | "site" | "animals";
  id?: string;
  tab?: SiteTab;
  params: URLSearchParams;
} {
  const hash = raw.replace(/^#/, "") || "/";
  const [pathPart, queryPart = ""] = hash.split("?");
  const params = new URLSearchParams(queryPart);
  const segs = pathPart.split("/").filter(Boolean);
  if (segs[0] === "animals") {
    return { view: "animals", id: params.get("id") ?? undefined, params };
  }
  if (segs[0] === "site" && segs[1]) {
    return {
      view: "site",
      id: decodeURIComponent(segs[1]),
      tab: segs[2] === "animals" ? "animals" : "conditions",
      params,
    };
  }
  return { view: "home", params };
}

async function boot(): Promise<void> {
  const atlas: Atlas = await openAtlas(createHttpAtlasSource("./atlas-data"));

  const headerSlot = document.createElement("div");
  const bodySlot = document.createElement("div");
  root.replaceChildren(headerSlot, bodySlot);

  function navigate(hash: string): void {
    if (location.hash !== hash) {
      location.hash = hash;
    } else {
      void renderRoute();
    }
  }

  /** Where the visitor last clicked: the zoom from a page without pins goes towards it. */
  let clicked = { x: 0, y: 0 };
  document.addEventListener(
    "click",
    (e) => {
      // A click from the keyboard has no point of its own.
      const box = (e.target as Element).getBoundingClientRect();
      clicked = e.detail
        ? { x: e.clientX, y: e.clientY }
        : { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    },
    true,
  );

  /**
   * Follows a link from the search or the animals page. A site opens with the same zoom as from its pin on
   * the world map: the page left behind swells towards that pin, or towards the link where there is none.
   */
  function follow(hash: string): void {
    const to = parseHash(hash);
    const old = bodySlot.firstElementChild as HTMLElement | null;
    // The site already on screen only has its tab changed.
    if (to.view !== "site" || to.id === parseHash(location.hash).id || !old)
      return navigate(hash);
    const pin = old.querySelector(
      `.site-pin[data-site="${CSS.escape(to.id!)}"]`,
    );
    const at = pin?.getBoundingClientRect();
    const point = at
      ? { x: at.x + at.width / 2, y: at.y + at.height / 2 }
      : clicked;
    const box = old.getBoundingClientRect();
    // Lists keep their place in the page that zooms away.
    const scrolled = [...old.querySelectorAll("*")]
      .filter((el) => el.scrollTop)
      .map((el) => [el, el.scrollTop] as const);
    zoomInto(
      old,
      (point.x - box.x) / box.width,
      (point.y - box.y) / box.height,
      hash,
      navigate,
    );
    for (const [el, top] of scrolled) el.scrollTop = top;
  }

  /** The site page on screen: its other tab is shown without drawing the page again. */
  let shown: { id: string; show: (tab: SiteTab) => void } | null = null;

  async function renderRoute(): Promise<void> {
    const route = parseHash(location.hash);
    if (route.view === "site" && shown && shown.id === route.id) {
      shown.show(route.tab!);
      return;
    }
    shown = null;
    const active =
      route.view === "home"
        ? "atlas"
        : route.view === "animals"
          ? "animals"
          : "";
    headerSlot.replaceChildren(buildHeader(atlas, active, follow));

    if (route.view === "animals") {
      document.title = "Animals — Dive atlas";
      renderAnimalsPage(atlas, bodySlot, route.id ?? null, follow);
      window.scrollTo(0, 0);
      return;
    }

    if (route.view === "site" && route.id) {
      bodySlot.innerHTML = `<p style="padding:32px;font-weight:700">Loading site…</p>`;
      const asked = location.hash;
      const detail = await atlas.site(route.id);
      // The visitor may have gone elsewhere while it came.
      if (location.hash !== asked) return;
      if (!detail) {
        document.title = "Site not found — Dive atlas";
        bodySlot.innerHTML = `<main style="padding:44px"><h1>No dive yet</h1><p style="margin-top:8px">That site has no interactive dive yet.</p><a class="atlas-btn" href="#/">Back to atlas</a></main>`;
        return;
      }
      document.title = `${detail.name} — Dive atlas`;
      shown = {
        id: route.id,
        show: renderSitePage(
          detail,
          bodySlot,
          route.tab ?? "conditions",
          navigate,
        ),
      };
      window.scrollTo(0, 0);
      return;
    }

    document.title = "Dive atlas";
    renderHomePage(atlas, bodySlot, route.params.get("select"), navigate);
    window.scrollTo(0, 0);
  }

  window.addEventListener("hashchange", () => void renderRoute());
  await renderRoute();
}

/** Takes the loading screen, which is part of index.html, off the finished page. */
function reveal(): void {
  const screen = document.querySelector(".sea-loading");
  // The sea rises the rest of the way as the page takes its place.
  for (const a of screen?.getAnimations({ subtree: true }) ?? [])
    a.playbackRate = 6;
  screen?.classList.add("out");
  setTimeout(() => screen?.remove(), 400);
}

boot().then(reveal, (err) => {
  reveal();
  root.innerHTML = `<main style="padding:44px"><h1>Could not load dive atlas</h1><p style="margin-top:8px">${String(err)}</p></main>`;
});
