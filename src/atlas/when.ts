// What a month at a site holds, worked out from the sighting records.
import type { SiteSpeciesEntry } from "./types";

/**
 * Fish genera and species that count as big animals. Length alone would let in
 * eels, trumpetfish and needle-like fish, so big fish are named groups: groupers,
 * barracuda, sunfish, tunas, humphead wrasse, bumphead parrotfish, giant trevally.
 */
const BIG_FISH_GENERA = new Set([
  "Epinephelus",
  "Plectropomus",
  "Mycteroperca",
  "Dermatolepis",
  "Sphyraena",
  "Mola",
  "Thunnus",
  "Bolbometopon",
]);
const BIG_FISH_SPECIES = new Set(["Cheilinus undulatus", "Caranx ignobilis"]);

/** Nothing under a metre is big: small rays, small groupers and the like. */
const BIG_CM = 100;

/** Sharks, rays, turtles, whales, dolphins, seals and the big fish above, a metre or longer. */
export function isBigAnimal(
  s: Pick<SiteSpeciesEntry, "group" | "scientificName" | "lengthCm">,
): boolean {
  if (s.group === "shark-ray" || s.group === "turtle-mammal") {
    return s.lengthCm == null || s.lengthCm >= BIG_CM;
  }
  return (
    s.group === "fish" &&
    (s.lengthCm ?? 0) >= BIG_CM &&
    (BIG_FISH_GENERA.has(s.scientificName.split(" ")[0]) ||
      BIG_FISH_SPECIES.has(s.scientificName))
  );
}

export interface MonthAnimal {
  id: string;
  name: string;
  /** Sightings in that month. */
  count: number;
}

/** The animals recorded in a month (0 = January), most seen first, the big ones apart. */
export function monthAnimals(
  species: readonly SiteSpeciesEntry[],
  month: number,
): { big: MonthAnimal[]; other: MonthAnimal[] } {
  const big: MonthAnimal[] = [];
  const other: MonthAnimal[] = [];
  for (const s of species) {
    const count = s.monthly?.[month] ?? 0;
    if (count <= 0) continue;
    (isBigAnimal(s) ? big : other).push({ id: s.id, name: s.name, count });
  }
  const order = (a: MonthAnimal, b: MonthAnimal) =>
    b.count - a.count || a.name.localeCompare(b.name);
  return { big: big.sort(order), other: other.sort(order) };
}

/**
 * For each month, the big animal that is special to it, or null. Null altogether
 * when fewer than three months have one: the row would be mostly empty. Special: at least 3 sightings in the month, at least a
 * fifth of all its sightings here, and half as many again as its share if it were
 * seen evenly with everything else (some months simply have more divers).
 */
export function specialByMonth(
  species: readonly SiteSpeciesEntry[],
  sightings: readonly number[] | null,
): (string | null)[] | null {
  if (!sightings) return null;
  const all = sightings.reduce((a, b) => a + b, 0);
  const best = sightings.map(() => ({ name: null as string | null, score: 0 }));
  for (const s of species) {
    if (!isBigAnimal(s) || !s.monthly) continue;
    const total = s.monthly.reduce((a, b) => a + b, 0);
    s.monthly.forEach((n, m) => {
      if (n < 3 || !sightings[m]) return;
      const share = n / total;
      const lift = share / (sightings[m] / all);
      if (share < 0.2 || lift < 1.5) return;
      if (n * lift > best[m].score) best[m] = { name: s.name, score: n * lift };
    });
  }
  return best.filter((b) => b.name).length >= 3
    ? best.map((b) => b.name)
    : null;
}
