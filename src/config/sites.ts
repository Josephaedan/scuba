// The site configurations bundled into the build, chosen by ?site=. Each file is named after its id.
/// <reference types="vite/client" />
import { parseSite, type Site } from "./parse";

export const DEFAULT_SITE = "richelieu-rock";

const files = import.meta.glob<unknown>("../../sites/*.json", {
  eager: true,
  import: "default",
});
const bundled = new Map(
  Object.entries(files).map(([path, raw]) => [
    path.replace(/^.*\/|\.json$/g, ""),
    raw,
  ]),
);

/** Loads one bundled site. A fault in another site's file does not stop this one. */
export function loadSite(id: string): Site {
  if (!bundled.has(id))
    throw new Error(
      `Unknown site "${id}". Sites in this build: ${[...bundled.keys()].sort().join(", ")}.`,
    );
  return parseSite(bundled.get(id));
}
