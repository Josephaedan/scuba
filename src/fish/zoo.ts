// The species roster of one dive: built from the bundle, in the order the site lists them.
import { hypot2 } from "../maths/hypot";
import { ENDS, STRIPED } from "./graphic";
import { SUPPLE, SUPPLE_FROM } from "../wildlife/spine";
import { FAMILY_CLASSES } from "./registry";
import type { Fish } from "./base";
import type { Life, Path, SchoolEntry, SchoolLife } from "./types";
import { genericLook, speciesEntry } from "../species/schema";
import { isMacroFamily } from "../species/schema";
import type {
  FamilyName,
  FishFamily,
  MacroEntry,
  SpeciesEntry,
  Traits,
} from "../species/schema";
import { pinnacles, wrecks } from "../config/parse";
import type { Site, SiteSpecies, Station } from "../config/parse";
import { resolveActivity } from "../wildlife/activity";
import { shynessFor } from "../wildlife/motion";

const looks = import.meta.glob("./looks/*.json", {
  eager: true,
  import: "default",
});

const isFamily = (s: string): s is FamilyName =>
  Object.hasOwn(FAMILY_CLASSES, s) || isMacroFamily(s);

/** An entry without its names, one family at a time: family and shape stay paired. */
type Unnamed<E> = E extends unknown
  ? Omit<E, "$schema" | "id" | "name" | "scientificName">
  : never;

/** A small animal the site lists, such as a nudibranch or a crab. src/macro draws these, not the fish. */
export interface MacroSpecies {
  key: string;
  name: string;
  sci: string;
  seen: number;
  /** It wears its family's look. */
  approximate: boolean;
  entry: Unnamed<MacroEntry>;
  size: number;
  abundance: number;
  depths?: { shallow: number; deep: number };
  /** When it is out, from its entry or its family. */
  activity: ReturnType<typeof resolveActivity>;
}

/** "graphic": clear strips of colour and slightly shaped fins. "natural": photographic hides. */
export type AnimalLook = "graphic" | "natural";

export interface Zoo {
  fish: Fish[];
  schools: SchoolEntry[];
  macro: MacroSpecies[];
  /** Messages about species that cannot be shown as listed. */
  problems: string[];
  /** How many of the problems, from the first, are entries that failed their check. */
  rejected: number;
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
        typeof raw === "object" &&
        raw !== null &&
        "id" in raw &&
        typeof raw.id === "string"
          ? raw.id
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

/** The most animals of one kind that swim on their own, however abundant. */
const MOST_ALONE = 200;
/** How many times as many of a keep-its-place fish a shoal holds as would be scattered about. */
const SHOAL = 6;
/** Fish in a school each look at every other, every frame. This many looks for all schools together is the limit. */
const MOST_LOOKS = 5000 ** 2;

/** Thins every school alike when together they would be too much work for the graphics card. */
function thin(schools: SchoolEntry[], problems: string[]): void {
  const looks = schools.reduce((sum, s) => sum + s.k ** 2, 0);
  if (looks <= MOST_LOOKS) return;
  const keep = Math.sqrt(MOST_LOOKS / looks);
  for (const s of schools) s.k = Math.max(1, Math.floor(s.k * keep));
  problems.push(
    `The schools at this site are too big together, so each has ${Math.round(keep * 100)}% of its fish.`,
  );
}

/** A station for a species the site gives none: around the outside of the rock, the same on every visit. */
function anyStation(i: number, site: Site) {
  const rock = Math.max(
      12,
      ...pinnacles(site).map(
        ({ position: p, radius }) => hypot2(p.x, p.z) + radius.base,
      ),
      // A wreck is long and narrow: go round its beam, not its ends.
      ...wrecks(site).map(({ position: p, beam }) => hypot2(p.x, p.z) + beam),
    ),
    out = Math.min(rock + 5 + (i % 3) * 1.5, site.boundary.radius - 4),
    x = out * Math.cos(i * 2.4),
    z = out * Math.sin(i * 2.4),
    depth = Math.min(14, site.terrain.sand.depth * 0.6);
  return {
    school: {
      x: { middle: x, swing: 3, wave: "sin", rate: 0.04 },
      depth,
      z: { middle: z, swing: 3, wave: "cos", rate: 0.04 },
    },
    loop: { x: 0, depth, z: 0, radius: { x: out, z: out }, rise: 1 },
  } satisfies Station;
}

/** Where and how the animals of one species live at this site. */
function life(
  t: Traits<FishFamily>,
  item: SiteSpecies,
  spare: ReturnType<typeof anyStation>,
): Life {
  const { abundance = 1, station } = item;
  const { habitat, behaviour } = t,
    size = item.size ?? t.size;
  const wanted = behaviour.count && Math.max(1, behaviour.count * abundance);
  if (behaviour.movement === "school")
    return {
      size,
      school: {
        k: Math.round(wanted),
        a: centre(station?.school ?? spare.school),
        h: item.spread ?? behaviour.spread,
        v: behaviour.speed,
        b: behaviour.steering,
      },
    };
  const v = behaviour.speed;
  // A fish that keeps its place shoals where the site gives it a school station, and many more of them than
  // would be scattered about: sweepers in holds, anthias over decks. So does a roaming one given a spread.
  const stays = behaviour.movement === "stay";
  if (
    station?.school &&
    (stays || (behaviour.movement === "roam" && item.spread))
  )
    return {
      size,
      school: {
        k: Math.round((wanted ?? 1) * (stays ? SHOAL : 1)),
        a: centre(station.school),
        h: item.spread ?? 0.8,
        v: [v * 0.5, v],
        b: [0.45, 1.6, 0.9, 0.15],
      },
    };
  const n = Math.round(Math.min(MOST_ALONE, wanted));
  const { movement } = behaviour;
  if (movement === "rest" || movement === "crawl" || movement === "drift")
    return { n, size, v, b: movement };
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

/** How many of the first species a site lists are painted at full size. A site lists its main species first. */
const FULL = 24;

/** Each species takes graphics memory for its skin, so later and smaller ones get smaller textures. */
function setTiers(fish: Fish[]): void {
  const layers = [0, 0, 0];
  for (const [i, F] of fish.entries()) {
    // a whale shark fills the view from well off, so it is painted in full however late it is listed
    const huge = F.giant && F.life.size >= 2;
    F.tier = i < FULL || huge ? 0 : F.life.size >= 0.3 ? 1 : 2;
    F.layer = layers[F.tier]++;
  }
}

/** The site is already checked, so only what its species list cannot know is reported here. */
export function buildZoo(
  site: Site,
  entries: unknown[],
  look: AnimalLook,
): Zoo {
  const problems: string[] = [],
    fish: Fish[] = [],
    macro: MacroSpecies[] = [],
    { byId, invalid } = readEntries(entries, problems),
    rejected = problems.length;
  for (const item of site.species ?? []) {
    if (item.abundance === 0) continue;
    const found = identity(item, byId.get(item.id), invalid.has(item.id));
    if (typeof found === "string") {
      problems.push(found);
      continue;
    }
    const { family, traits, ...names } = found;
    if (isMacroFamily(family)) {
      const entry = traits as MacroSpecies["entry"];
      macro.push({
        ...names,
        key: item.id,
        seen: item.records ?? 0,
        entry: { ...entry, family } as MacroSpecies["entry"],
        size: item.size ?? entry.size,
        abundance: item.abundance ?? 1,
        depths: item.depth,
        activity: resolveActivity(family, entry.activity),
      });
      continue;
    }
    const F = new FAMILY_CLASSES[family]();
    F.apply(traits as Traits<FishFamily>);
    if (look === "graphic") {
      F.ends = ENDS[family];
      F.strips = STRIPED.has(family);
    }
    const i = fish.length;
    Object.assign(F, names, {
      id: i,
      key: item.id,
      seen: item.records ?? 0,
      own: item.stream === "own",
      nearbyOnly: !!item.nearbyOnly,
      depths: item.depth,
      activity: resolveActivity(
        family,
        (traits as { activity?: Parameters<typeof resolveActivity>[1] })
          .activity,
      ),
      shyness: shynessFor(family, (traits as { shyness?: number }).shyness),
      life: life(traits as Traits<FishFamily>, item, anyStation(i, site)),
    });
    const { school } = F.life,
      { station } = item;
    // Small schooling fish are moved by their own flocking, which only bends their tails.
    if (F.motion || F.giant || (!school && F.life.size >= SUPPLE_FROM))
      F.supple = SUPPLE[family];
    if (school && station && !station.school)
      problems.push(
        `"${item.id}" lives in a school, so its station needs a "school".`,
      );
    if (F.life.b === "cruise" && station && !station.loop)
      problems.push(`"${item.id}" cruises, so its station needs a "loop".`);
    fish.push(F);
  }
  const hasSchool = (l: Life): l is SchoolLife => l.school !== undefined;
  const also = new Map(site.species?.map((s) => [s.id, s.alsoAt ?? []]));
  const schools = fish.flatMap((f): SchoolEntry[] => {
    if (!hasSchool(f.life) || !f.life.school.k) return [];
    const one = {
        fish: f,
        n: f.name,
        s: f.sci,
        o: f.seen,
        z: f.life.size,
        ...f.life.school,
      },
      more = also.get(f.key)!,
      k = Math.max(1, Math.round(one.k / (more.length + 1)));
    return [
      { ...one, k: more.length ? k : one.k },
      ...more.map((at) => ({ ...one, k, a: centre(at) })),
    ];
  });
  thin(schools, problems);
  setTiers(fish);
  return { fish, schools, macro, problems, rejected };
}
