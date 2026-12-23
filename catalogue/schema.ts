// The catalogue format: facts about dive sites and diving regions, with where each one comes from. One folder per
// site, and per region under regions/, and one file per licence group. This one definition is the runtime check, the types and the published JSON schema
// (npm run schema writes schema/catalogue.v1.schema.json
// and schema/catalogue-region.v1.schema.json). Field shapes are taken from the site format, so a
// fact copies into a site file once `licence`, `retrieved` and the other catalogue-only fields are removed.
import { z } from "zod";
import { SiteSchema } from "../src/config/schema";

export const VERSION = 1;

/** Which licences each file of a site folder may hold. Files of different groups are never merged. */
export const GROUPS = {
  odbl: ["ODbL-1.0"],
  "cc-by-sa": ["CC-BY-SA-4.0"],
  "cc-by": ["CC-BY-4.0"],
  "cc-by-nc": ["CC-BY-NC-4.0"],
  open: [
    "CC0-1.0",
    "public-domain",
    "ESA-CCI-free-and-open",
    "PacIOOS-free",
    "CCMP-public-use",
    "IBTrACS-no-formal-licence",
  ],
  // Hand-made. "facts" is a fact read from a page by hand, with none of its text or drawings.
  corrections: ["facts"],
} as const;
export type Group = keyof typeof GROUPS;
export const GROUP_NAMES = Object.keys(GROUPS) as Group[];

const licence = z.enum(Object.values(GROUPS).flat() as [string, ...string[]]);
/** `source` is a URL here; a fact without one is marked as a guess. */
const provenance = {
  source: z.url().optional(),
  licence: licence.optional(),
  retrieved: z.iso.date().optional(),
  note: z.string().optional(),
};

const site = SiteSchema.shape;
const location = site.location.unwrap().shape;
const conditions = site.conditions.unwrap().shape;
const species = site.species.unwrap().element.shape;
const vegetation = site.vegetation.unwrap().element.shape;

const month = <S extends z.ZodType>(value: S) => z.array(value).length(12);
/** A month with no data is null. The site format needs all twelve, so only complete rows copy across. */
const measured = month(z.number().min(0).nullable());
const metres = z.number().min(0);
const block = <S extends z.core.$ZodLooseShape>(shape: S) =>
  z.strictObject({
    ...shape,
    guess: z.literal(true).optional(),
    ...provenance,
  });

/** Which part of a site with several wrecks a value is of. Without it, the value is of the site. */
const of = z.string().optional();
const Location = z.strictObject({ ...location, of, ...provenance });
const Temperature = z.strictObject({
  ...conditions.temperature.unwrap().shape,
  celsius: month(z.number().nullable()),
  ...provenance,
});
const Records = z.strictObject({
  ...conditions.records.unwrap().shape,
  ...provenance,
});
const Visibility = z.strictObject({
  ...conditions.visibility.unwrap().shape,
  metres: month(z.number().positive().nullable()),
  ...provenance,
});
const Season = z.strictObject({
  ...conditions.season.unwrap().shape,
  ...provenance,
});

/** Things the site format has no place for. */
const Waves = block({ heightM: measured });
const Wind = block({ metresPerSecond: measured });
const Storms = block({ daysPerYear: measured });
const Depth = block({
  kind: z.enum(["max", "min", "charted-seabed", "sand", "crest"]),
  metres,
  of,
});
const Text = block({
  kind: z.enum(["description", "hazards", "visibility", "conditions"]),
  text: z.string().min(1),
});

const GROUP_OF_ANIMAL = [
  "fish",
  "shark-ray",
  "coral-anemone",
  "invertebrate",
  "turtle-mammal",
] as const;
const Species = z.strictObject({
  ...species,
  ...provenance,
  group: z.enum(GROUP_OF_ANIMAL).optional(),
  /** Sightings by month, January first. Not how common the animal is. */
  monthly: month(z.number().int().min(0)).optional(),
  /** Diver surveys that saw it, and by month. Not the same count as `records`, which is of observations. */
  surveys: z.number().int().min(0).optional(),
  monthlySurveys: month(z.number().int().min(0)).optional(),
  /** Seen only somewhere in the wider area, so not evidence that it is at the site. */
  nearbyOnly: z.literal(true).optional(),
  /** Largest total length divers recorded in surveys. */
  maxSeenCm: z.number().positive().optional(),
});
const Vegetation = z.strictObject({ ...vegetation, ...provenance });
const Trait = block({
  id: species.id,
  scientificName: z.string(),
  lengthCm: z.number().positive().optional(),
  depthShallowM: metres.optional(),
  depthDeepM: metres.optional(),
  bodyShape: z.string().optional(),
  position: z.string().optional(),
});

const Exclude = z.strictObject({
  /** A species id, or a source URL, to leave out when the site is resolved. */
  species: species.id.optional(),
  source: z.url().optional(),
  reason: z.string().min(1),
});

const FileShape = z.strictObject({
  $schema: z.string().optional(),
  schemaVersion: z.literal(VERSION),
  id: site.id,
  name: site.name,
  group: z.enum(GROUP_NAMES as [Group, ...Group[]]),
  location: z.array(Location).optional(),
  depth: z.array(Depth).optional(),
  temperature: z.array(Temperature).optional(),
  records: z.array(Records).optional(),
  visibility: z.array(Visibility).optional(),
  season: z.array(Season).optional(),
  waves: z.array(Waves).optional(),
  wind: z.array(Wind).optional(),
  storms: z.array(Storms).optional(),
  text: z.array(Text).optional(),
  species: z.array(Species).optional(),
  vegetation: z.array(Vegetation).optional(),
  traits: z.array(Trait).optional(),
  exclude: z.array(Exclude).optional(),
});

export const SECTIONS = [
  "location",
  "depth",
  "temperature",
  "records",
  "visibility",
  "season",
  "waves",
  "wind",
  "storms",
  "text",
  "species",
  "vegetation",
  "traits",
] as const;
export type Section = (typeof SECTIONS)[number];

/** Every fact says where it is from or that it is a guess, and sits in the file of its licence. */
function checkProvenance(
  file: { group: Group } & Record<string, unknown>,
  sections: readonly string[],
  ctx: z.RefinementCtx,
) {
  const allowed: readonly string[] = GROUPS[file.group];
  for (const section of sections)
    (
      (file[section] ?? []) as {
        source?: string;
        guess?: boolean;
        licence?: string;
        retrieved?: string;
      }[]
    ).forEach((f, i) => {
      const fail = (message: string) =>
        ctx.addIssue({ code: "custom", path: [section, i], message });
      if (!!f.source === !!f.guess) fail("needs a source or a guess mark");
      if (f.source && !(f.licence && f.retrieved))
        fail("a sourced fact needs a licence and a retrieval date");
      if (f.licence && !allowed.includes(f.licence))
        fail(`${f.licence} does not belong in the ${file.group} file`);
    });
}

export const FileSchema = FileShape.superRefine((file, ctx) => {
  checkProvenance(file, SECTIONS, ctx);
  if (file.exclude && file.group !== "corrections")
    ctx.addIssue({
      code: "custom",
      path: ["exclude"],
      message: "only corrections can exclude",
    });
});

// --- Regions ---------------------------------------------------------------------------------------------------

/** Where a region is, in the catalogue's own words. */
const Area = block({ summary: z.string().min(1) });
/** A species typical of a region: at how many of its listed sites it was seen. Sightings and surveys are the
 * sums over those sites, so they say where divers looked as much as what lives there. */
const RegionSpecies = z.strictObject({
  ...Species.shape,
  atSites: z.number().int().min(1),
});

const RegionShape = z.strictObject({
  $schema: z.string().optional(),
  schemaVersion: z.literal(VERSION),
  id: site.id,
  name: site.name,
  group: FileShape.shape.group,
  /** The listed sites of the region, each a catalogue folder. */
  sites: z.array(site.id).optional(),
  countries: z.array(z.string()).optional(),
  area: z.array(Area).optional(),
  temperature: z.array(z.strictObject({ ...Temperature.shape, of })).optional(),
  visibility: z.array(Visibility).optional(),
  season: z.array(Season).optional(),
  waves: z.array(z.strictObject({ ...Waves.shape, of })).optional(),
  wind: z.array(Wind).optional(),
  storms: z.array(Storms).optional(),
  species: z.array(RegionSpecies).optional(),
});

export const REGION_SECTIONS = [
  "area",
  "temperature",
  "visibility",
  "season",
  "waves",
  "wind",
  "storms",
  "species",
] as const;

export const RegionFileSchema = RegionShape.superRefine((file, ctx) =>
  checkProvenance(file, REGION_SECTIONS, ctx),
);
export type RegionFile = z.infer<typeof RegionShape>;

export type CatalogueFile = z.infer<typeof FileShape>;
type Fact<S extends Section> = NonNullable<CatalogueFile[S]>[number];
export type Resolved = { [S in Section]: Fact<S>[] } & {
  id: string;
  name: string;
  conflicts: string[];
};

/** The order facts are preferred in: corrections, then as listed. */
const ORDER: Group[] = [
  "corrections",
  "odbl",
  // Diver-recorded visibility (CC BY) comes before the satellite estimate (open).
  "cc-by",
  "cc-by-sa",
  "open",
  "cc-by-nc",
];
/** For animals, the sightings file (CC BY-NC), which has the common names, comes first. */
const ANIMAL_ORDER: Group[] = [
  "corrections",
  "cc-by-nc",
  "cc-by",
  "cc-by-sa",
  "open",
  "odbl",
];

const metresApart = (
  a: { latitude?: number; longitude?: number },
  b: { latitude?: number; longitude?: number },
) => {
  // The short way round, also across the 180 degree meridian.
  const lon = ((((a.longitude! - b.longitude! + 180) % 360) + 360) % 360) - 180;
  return (
    Math.hypot(
      a.latitude! - b.latitude!,
      lon * Math.cos((a.latitude! * Math.PI) / 180),
    ) * 111_200
  );
};
const SATELLITE = "ESA-CCI-free-and-open";
type Visibility = z.infer<typeof Visibility>;

/** Figures a source gives come before a guess, and a guess before the satellite estimate. Where the preferred
 * figures lack months and there is a guess, the first row is the two together: the guess fills only the gaps. */
function fillGaps(rows: Visibility[]): Visibility[] {
  const rank = (v: Visibility) =>
    v.guess ? 1 : v.licence === SATELLITE ? 2 : 0;
  const sorted = [...rows].sort((a, b) => rank(a) - rank(b));
  const [best] = sorted;
  const guess = sorted.find((v) => v.guess);
  if (!best || !guess || best === guess || rank(best) !== 0) return sorted;
  if (best.metres.every((v) => v !== null)) return sorted;
  const measured = best.metres.flatMap((v, i) => (v === null ? [] : [i + 1]));
  const merged = {
    metres: best.metres.map((v, i) => v ?? guess.metres[i]),
    // For the report; a site file has no place for it.
    measuredFrom: best.source,
  };
  return [
    {
      ...merged,
      guess: true,
      note: `months ${measured.join(", ")}: ${best.note} (${best.source}, ${best.licence}). Other months are a guess: ${guess.note}`,
    },
    ...sorted,
  ];
}

const mean = (row: (number | null)[]) => {
  const v = row.filter((x): x is number => x !== null);
  return v.reduce((a, b) => a + b, 0) / v.length;
};

/**
 * One site's files read together, in memory only: each section holds every fact, the preferred one first, and
 * `conflicts` says where sources disagree. Species and traits are one per id, taken from the preferred file, with
 * fields it lacks filled from the others.
 */
export function resolve(files: CatalogueFile[]): Resolved {
  const excluded = files
    .filter((f) => f.group === "corrections")
    .flatMap((f) => f.exclude ?? []);
  const out = {
    id: files[0].id,
    name: files[0].name,
    conflicts: [],
  } as unknown as Resolved;
  for (const section of SECTIONS) {
    const facts = (section === "species" ? ANIMAL_ORDER : ORDER).flatMap((g) =>
      files
        .filter((f) => f.group === g)
        .flatMap((f) => (f[section] ?? []) as Fact<Section>[])
        .filter(
          (x) =>
            g === "corrections" ||
            !excluded.some(
              (e) =>
                (e.source !== undefined && e.source === x.source) ||
                (e.species !== undefined && "id" in x && e.species === x.id),
            ),
        ),
    );
    if (
      section === "species" ||
      section === "vegetation" ||
      section === "traits"
    ) {
      const byId = new Map<string, Record<string, unknown>>();
      for (const f of facts as (Record<string, unknown> & { id: string })[])
        byId.set(f.id, { ...f, ...byId.get(f.id) });
      (out[section] as unknown[]) = [...byId.values()];
    } else (out[section] as unknown[]) = facts;
  }

  // Values of different parts of a site do not disagree with each other.
  const parts = <T extends { of?: string }>(facts: T[]) =>
    [...new Set(facts.map((f) => f.of))].map(
      (of) => [of ? `${of} ` : "", facts.filter((f) => f.of === of)] as const,
    );
  for (const [label, list] of parts(out.location)) {
    const positions = list.filter((l) => l.latitude !== undefined);
    const far = positions
      .slice(1)
      .map((l) => Math.round(metresApart(positions[0], l)))
      .filter((d) => d > 200);
    if (far.length)
      out.conflicts.push(
        `${label}position: sources are up to ${Math.max(...far)} m away`,
      );
  }
  for (const kind of ["max", "min", "charted-seabed"] as const)
    for (const [label, list] of parts(
      out.depth.filter((d) => d.kind === kind),
    )) {
      const v = list.map((d) => d.metres);
      if (Math.max(...v) - Math.min(...v) > 2)
        out.conflicts.push(
          `${label}${kind} depth: ${[...new Set(v)].join(" / ")} m`,
        );
    }
  const vis = out.visibility.map((v) => mean(v.metres));
  out.visibility = fillGaps(out.visibility);
  if (vis.length && Math.max(...vis) > 1.3 * Math.min(...vis))
    out.conflicts.push(
      `visibility: yearly means of ${vis.map((v) => Math.round(v)).join(" / ")} m`,
    );
  const temp = out.temperature.map((t) => mean(t.celsius));
  if (temp.length && Math.max(...temp) - Math.min(...temp) > 1.5)
    out.conflicts.push(
      `temperature: yearly means of ${temp.map((v) => v.toFixed(1)).join(" / ")} °C`,
    );
  return out;
}

const only = <T extends object>(fact: T, shape: object) =>
  Object.fromEntries(
    Object.entries(fact).filter(([k]) => k in shape),
  ) as Partial<T>;

/** The parts of a resolved site that the site format can hold, ready to paste into a site file. */
export function toSiteParts(r: Resolved) {
  const first = <T extends object>(list: T[], shape: object) =>
    list.length ? only(list[0], shape) : undefined;
  // Only the preferred row, and only when it has all twelve months: a worse source never stands in for it.
  const whole = <T extends object>(list: T[], key: keyof T) =>
    (list[0]?.[key] as unknown[] | undefined)?.every((v) => v !== null)
      ? list[0]
      : undefined;
  const temperature = whole(r.temperature, "celsius");
  // A satellite estimate can be far out near shore, and the site format cannot label it, so it does not copy.
  const visibility = whole(
    r.visibility.filter((v) => v.licence !== SATELLITE),
    "metres",
  );
  return {
    location: first(
      r.location.filter((l) => !l.of),
      location,
    ),
    conditions: {
      ...(temperature && {
        temperature: only(temperature, conditions.temperature.unwrap().shape),
      }),
      ...(visibility && {
        visibility: only(visibility, conditions.visibility.unwrap().shape),
      }),
      ...(r.records[0] && {
        records: first(r.records, conditions.records.unwrap().shape),
      }),
      ...(r.season[0] && {
        season: first(r.season, conditions.season.unwrap().shape),
      }),
    },
    // A species only seen somewhere nearby cannot say so in a site file, so it does not copy.
    species: r.species
      .filter((s) => !s.nearbyOnly)
      .sort(
        (a, b) =>
          (b.records ?? 0) - (a.records ?? 0) ||
          (b.surveys ?? 0) - (a.surveys ?? 0) ||
          a.id.localeCompare(b.id),
      )
      .slice(0, 256)
      .map((s) => only(s, species)),
    vegetation: r.vegetation.map((v) => only(v, vegetation)),
  };
}

/** The published form of the schema. The rules that compare fields (above) are not part of it. */
export const publishedSchema = () => z.toJSONSchema(FileShape);
export const publishedRegionSchema = () => z.toJSONSchema(RegionShape);
