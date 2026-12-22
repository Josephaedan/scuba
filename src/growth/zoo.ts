// The coral roster. The position in the list is the growth kind it replaces: 0 soft coral, 1 sea fan.
import { SeaFan } from "./seafan";
import { SoftCoral } from "./softcoral";
import { ANNELLA, DENDRONEPHTHYA } from "./species";

export const CORALS = [
  new SoftCoral(DENDRONEPHTHYA),
  new SeaFan(ANNELLA),
] as const;

/** The kind matching ?coral=<name>: part of the common name, scientific name or family. -1 if none. */
export function findCoral(param: string): number {
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, ""),
    q = plain(param);
  if (!q) return -1;
  return CORALS.findIndex((c) =>
    [c.data.name, c.data.sci, c.family].some((n) => plain(n).includes(q)),
  );
}
