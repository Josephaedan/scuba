// The species roster of one dive: built from the bundle, in the order the site lists them.
import { FAMILY_CLASSES } from "./families";
import type { Fish } from "./base";
import type { Life, Path, SchoolEntry, SchoolLife } from "./types";
import { genericLook, speciesEntry } from "../species/schema";
import type { FamilyName, SpeciesEntry, Traits } from "../species/schema";
import type { Site, SiteSpecies, Station } from "../config/parse";

const looks = import.meta.glob("./looks/*.json", {
  eager: true,
  import: "default",
});

const isFamily = (s: string): s is FamilyName =>
  Object.hasOwn(FAMILY_CLASSES, s);

export interface Zoo {
  fish: Fish[];
  schools: SchoolEntry[];
  /** Messages about species that cannot be shown as listed. */
  problems: string[];
}

const explain = (issues: { path: PropertyKey[]; message: string }[]) =>
  issues.map((i) => `${i.path.map(String).join(".")}: ${i.message}`).join("; ");

/** Checks each entry, and keeps the good ones by ID. Also returns the IDs of the bad ones. */
function readEntries(entries: unknown[], problems: string[]) {
  const byId = new Map<string, SpeciesEntry>(),
    invalid = new Set<string>();
  for (const raw of entries) {
    const r = speciesEntry.safeParse(raw);
    if (r.success) byId.set(r.data.id, r.data);
    else {
      const id =
        typeof raw === "object" && raw !== null && "id" in raw
          ? String(raw.id)
          : "?";
      invalid.add(id);
      problems.push(
        `Species entry "${id}" is invalid. ${explain(r.error.issues)}`,
      );
    }
  }
  return { byId, invalid };
}

type Centre = NonNullable<Station["school"]>;

/** Where a school's centre is at time t. */
const centre = ({ x, depth, z }: Centre) => {
  const at = (a: Centre["x"], t: number) =>
    typeof a === "number" ? a : a.middle + a.swing * Math[a.wave](t * a.rate);
  return (t: number) => [at(x, t), -at(depth, t), at(z, t)];
};

const loopPath = (l: NonNullable<Station["loop"]>): Path => ({
  c: [l.x, -l.depth, l.z],
  r: [l.radius.x, l.radius.z],
  rise: l.rise,
});

/** The most animals one species can have, however abundant. Every fish in a school looks at every other. */
const MOST = 5000;

/** A station for a species the site gives none: spread around the middle of the site, the same on every visit. */
function anyStation(i: number, sand: number) {
  const a = i * 2.4,
    x = 14 * Math.cos(a),
    z = 14 * Math.sin(a),
    depth = Math.min(14, sand * 0.6);
  return {
    school: {
      x: { middle: x, swing: 4, wave: "sin", rate: 0.04 },
      depth,
      z: { middle: z, swing: 4, wave: "cos", rate: 0.04 },
    },
    loop: { x, depth, z, radius: { x: 14, z: 9 }, rise: 1 },
  } satisfies Station;
}

/** Where and how the animals of one species live at this site. */
function life(
  t: Traits<FamilyName>,
  { abundance = 1, station }: SiteSpecies,
  spare: ReturnType<typeof anyStation>,
): Life {
  const { size, habitat, behaviour } = t;
  const scaled = (n: number) =>
    n && abundance ? Math.min(MOST, Math.max(1, Math.round(n * abundance))) : 0;
  const n = scaled(behaviour.count);
  if (behaviour.movement === "school")
    return {
      size,
      school: {
        k: n,
        a: centre(station?.school ?? spare.school),
        h: behaviour.spread,
        v: behaviour.speed,
        b: behaviour.steering,
      },
    };
  const v = behaviour.speed;
  if (habitat === "anemone") return { n, size, v, b: "anem" };
  if (habitat === "crevice") return { n, size, v, b: "perch" };
  if (habitat === "ledge") return { n, size, v, b: "hover" };
  if (behaviour.movement === "cruise")
    return {
      n,
      size,
      v,
      b: "cruise",
      path: loopPath(station?.loop ?? spare.loop),
    };
  return { n, size, v, b: behaviour.movement === "roam" ? "roam" : "near" };
}

/** The entry for a listed species, or its family's generic look. A string says why it cannot be shown. */
function identity(
  item: SiteSpecies,
  entry: SpeciesEntry | undefined,
  invalid: boolean,
) {
  if (entry)
    return {
      family: entry.family,
      traits: entry,
      name: entry.name,
      sci: entry.scientificName,
      approximate: false,
    };
  const { id, family, name, scientificName } = item;
  if (!family || !name || !scientificName)
    return `"${name ?? id}": ${invalid ? "its species entry is invalid" : "there is no species entry"}, and the site list does not give its family and names, so it cannot be shown.`;
  if (!isFamily(family))
    return `"${name}" (${scientificName}): no known family "${family}", so it cannot be shown.`;
  return {
    family,
    traits: genericLook(family).parse(looks[`./looks/${family}.json`]),
    name,
    sci: scientificName,
    approximate: true,
  };
}

/** The site is already checked, so only what its species list cannot know is reported here. */
export function buildZoo(site: Site, entries: unknown[]): Zoo {
  const problems: string[] = [],
    fish: Fish[] = [],
    { byId, invalid } = readEntries(entries, problems);
  for (const item of site.species ?? []) {
    const found = identity(item, byId.get(item.id), invalid.has(item.id));
    if (typeof found === "string") {
      problems.push(found);
      continue;
    }
    const { family, traits, ...names } = found;
    const F = new FAMILY_CLASSES[family]();
    F.apply(traits);
    const i = fish.length;
    Object.assign(F, names, {
      id: i,
      key: item.id,
      seen: item.records ?? 0,
      life: life(traits, item, anyStation(i, site.terrain.sand.depth)),
    });
    fish.push(F);
  }
  const hasSchool = (l: Life): l is SchoolLife => l.school !== undefined;
  const schools = fish.flatMap((f): SchoolEntry[] =>
    hasSchool(f.life) && f.life.school.k
      ? [
          {
            fish: f,
            n: f.name,
            s: f.sci,
            o: f.seen,
            z: f.life.size,
            ...f.life.school,
          },
        ]
      : [],
  );
  return { fish, schools, problems };
}
