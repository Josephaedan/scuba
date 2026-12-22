// The site configurations bundled into the demo, chosen by ?site=. Each file is named after its id.
/// <reference types="vite/client" />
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

/** The configuration of one bundled site, as written. The dive checks it when it loads. */
export function siteConfig(id: string): unknown {
  if (!bundled.has(id))
    throw new Error(
      `Unknown site "${id}". Sites in this build: ${[...bundled.keys()].sort().join(", ")}.`,
    );
  return bundled.get(id);
}
