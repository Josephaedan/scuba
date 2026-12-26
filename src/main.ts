// The dive page's first script: shows the loading screen at once, then loads the dive, which is far larger.
// ?loading=off leaves the loading screen out, as the tests and the recording scripts do.
import "@fontsource-variable/bricolage-grotesque";
import { DEFAULT_SITE } from "./demo/default-site";
import { showLoading, type LoadingSite } from "./loading/loading";

declare global {
  /** Each bundled site's name and place, put here by vite.config.ts so that they are known before the site is. */
  const __SITE_NAMES__: Record<string, LoadingSite>;
}

const q = new URLSearchParams(location.search);
const site = __SITE_NAMES__[q.get("site") || DEFAULT_SITE];
const slot = q.get("slot");
const screen =
  site && !window.__bundle && navigator.gpu && q.get("loading") !== "off"
    ? showLoading(document.body, {
        ...site,
        slot: slot === "night" || slot === "earlyMorning" ? slot : "afternoon",
      })
    : null;

import("./demo/page").then(
  ({ start }) => start(screen),
  (e: unknown) => {
    screen?.remove();
    console.error(e);
  },
);
