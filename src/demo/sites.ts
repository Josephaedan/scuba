// The sites and species built into the demo page. Each file is named after its id.
import type { DiveBundle } from "../species/bundle";
import { DEFAULT_SITE } from "./default-site";

export { DEFAULT_SITE };

/** Files by name, without the folder or extension. */
const byName = (files: Record<string, unknown>) =>
  new Map(
    Object.entries(files).map(([path, raw]) => [
      path.replace(/^.*\/|\.json$/g, ""),
      raw,
    ]),
  );
const sites = byName(
  import.meta.glob("../../sites/*.json", { eager: true, import: "default" }),
);
const species = byName(
  import.meta.glob("../../species/*.json", { eager: true, import: "default" }),
);

/** The ids a raw site lists. A malformed list gives none here, and is reported when the site is checked. */
function listed(site: unknown): unknown[] {
  if (typeof site !== "object" || site === null || !("species" in site))
    return [];
  return Array.isArray(site.species)
    ? site.species.map((s: { id?: unknown } | null) => s?.id)
    : [];
}

/** One bundled site and the species entries it lists. */
export function demoBundle(id: string): DiveBundle {
  if (!sites.has(id))
    throw new Error(
      `Unknown site "${id}". Sites in this build: ${[...sites.keys()].sort().join(", ")}.`,
    );
  const site = sites.get(id);
  return {
    site,
    entries: listed(site).flatMap((s) =>
      typeof s === "string" && species.has(s) ? [species.get(s)] : [],
    ),
  };
}
