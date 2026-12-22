// The coral roster. The position in the list is the growth kind it replaces: 0 soft coral, 1 sea fan.
import { SeaFan } from "./seafan";
import { SoftCoral } from "./softcoral";
import { ANNELLA, DENDRONEPHTHYA } from "./species";
import type { Site } from "../config/parse";
import { CORAL_KINDS } from "../config/schema";

export const CORALS = [
  new SoftCoral(DENDRONEPHTHYA),
  new SeaFan(ANNELLA),
] as const;

/**
 * The site's entry for a growth kind, if it lists one. Corals with species data are linked by id, the other
 * shapes by kind.
 */
export function siteCoral(site: Site, k: number) {
  const id = CORALS[k]?.data.id;
  return site.corals?.find((c) =>
    id ? c.id === id : c.kind === CORAL_KINDS[k],
  );
}

/**
 * The kind matching ?coral=<name>: part of the common name, scientific name or family of a coral the site
 * lists. -1 if none.
 */
export function findCoral(site: Site, param: string): number {
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, ""),
    q = plain(param);
  if (!q) return -1;
  return CORALS.findIndex((coral, k) => {
    const c = siteCoral(site, k);
    return (
      c &&
      [c.name, c.scientificName, coral.family].some((n) => plain(n).includes(q))
    );
  });
}
