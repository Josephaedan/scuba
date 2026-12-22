// The species roster of one dive: built from the bundle, in the order the site lists them.
import { FAMILY_CLASSES } from "./families";
import type { Fish } from "./base";
import type { Life, SchoolEntry, SchoolLife } from "./types";
import { genericLook, speciesEntry } from "../species/schema";
import type { FamilyName, SpeciesEntry, Traits } from "../species/schema";
import { siteSpecies } from "../species/bundle";
import type { Axis, DiveBundle, SiteSpecies, Station } from "../species/bundle";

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

const centre = ([x, y, z]: NonNullable<Station["school"]>) => {
  const at = (a: Axis, t: number) =>
    typeof a === "number" ? a : a[0] + a[1] * Math[a[2]](t * a[3]);
  return (t: number) => [at(x, t), at(y, t), at(z, t)];
};

/** A station for a species the site gives none: spread around the middle of the site, the same on every visit. */
function anyStation(i: number): Required<Station> {
  const a = i * 2.4,
    x = 14 * Math.cos(a),
    z = 14 * Math.sin(a);
  return {
    school: [[x, 4, "sin", 0.04], -14, [z, 4, "cos", 0.04]],
    path: { c: [x, -14, z], r: [14, 9], rise: 1 },
  };
}

/** Where and how the animals of one species live at this site. */
function life(
  t: Traits<FamilyName>,
  abundance: number,
  station: Station,
  i: number,
): Life {
  const { size, habitat, behaviour } = t;
  const scaled = (n: number) =>
    n && abundance ? Math.max(1, Math.round(n * abundance)) : 0;
  const n = scaled(behaviour.count);
  if (behaviour.movement === "school")
    return {
      size,
      school: {
        k: n,
        a: centre(station.school ?? anyStation(i).school),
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
      path: station.path ?? anyStation(i).path,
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

export function buildZoo(bundle: DiveBundle): Zoo {
  const problems: string[] = [],
    fish: Fish[] = [],
    { byId, invalid } = readEntries(bundle.entries, problems);
  for (const raw of bundle.species) {
    const r = siteSpecies.safeParse(raw);
    if (!r.success) {
      problems.push(
        `Species "${raw.id}" in the site list is invalid. ${explain(r.error.issues)}`,
      );
      continue;
    }
    const item = r.data;
    if (fish.some((f) => f.key === item.id)) {
      problems.push(`"${item.id}" is listed twice; the second is ignored.`);
      continue;
    }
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
      life: life(
        traits,
        item.abundance ?? 1,
        bundle.stations?.[item.id] ?? {},
        i,
      ),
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
