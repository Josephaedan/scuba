// Entry point and hash router for the dive atlas home page, site pages and global animals page.
// Never starts WebGPU: works in every browser, including where WebGPU is missing.
import "./atlas.css";
import { createHttpAtlasSource, openAtlas, type Atlas } from "../atlas/index";
import { renderAnimalsPage } from "./animals";
import { renderHomePage } from "./home";
import { buildHeader } from "./shared";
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
    headerSlot.replaceChildren(buildHeader(atlas, active, navigate));

    if (route.view === "animals") {
      document.title = "Animals — Dive atlas";
      renderAnimalsPage(atlas, bodySlot, route.id ?? null, navigate);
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
