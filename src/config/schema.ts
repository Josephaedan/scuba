// The site configuration format, version 1. This one definition is the runtime check, the TypeScript types
// (see parse.ts) and the published JSON schema (npm run schema writes schema/site.v1.schema.json).
// It imports only zod and other definitions that do, so it can be run on its own.
import { z } from "zod";
import { Surfaces } from "../materials/schema";

export const VERSION = 1;

/** Any fact can carry where it comes from, or be marked as a guess. */
const provenance = {
  source: z.string().min(1).optional(),
  guess: z.literal(true).optional(),
};

/** An object that rejects unknown keys, so a misspelt field is reported rather than ignored. */
const fact = <S extends z.core.$ZodLooseShape>(shape: S) =>
  z.strictObject({ ...shape, ...provenance });

const id = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "must be a kebab-case id");
const name = z.string().min(1);
/** Metres east (x) or south (z) of the site's centre. */
const metres = z.number();
/** Metres below the surface, as a positive number. */
const depth = z.number().min(0);
const count = z.number().int().min(0);
const month = <S extends z.ZodType>(value: S) =>
  z.array(value).length(12).describe("One value per month, January first.");

const Sand = fact({
  depth: z.number().min(8).max(35).describe("Depth of the sand floor, m."),
});

const Pinnacle = fact({
  type: z.literal("pinnacle"),
  name: name.optional(),
  position: fact({ x: metres, z: metres }),
  crest: fact({ depth: z.number().min(3) }),
  radius: fact({ top: z.number().positive(), base: z.number().positive() }),
});

const Bay = fact({
  type: z.literal("bay"),
  name: name.optional(),
  x: metres,
  z: metres,
  radius: z.number().positive(),
  rise: z.number().min(0).describe("How far the bay floor rises, m."),
});

/** Shapes that a configuration may describe but that are not drawn yet. */
const Undrawn = fact({
  type: z.enum(["wall", "slope", "flat", "channel", "cave", "sand", "wreck"]),
  name: name.optional(),
  x: metres.optional(),
  z: metres.optional(),
  depth: depth.optional(),
  notes: z.string().optional(),
});

const Terrain = fact({
  sand: Sand,
  pieces: z.array(z.discriminatedUnion("type", [Pinnacle, Bay, Undrawn])),
});

const Conditions = z.strictObject({
  temperature: fact({ celsius: month(z.number()) }).optional(),
  records: fact({ counts: month(count) }).optional(),
  visibility: fact({ metres: month(z.number().positive()) }).optional(),
  season: fact({ notes: month(z.string()) }).optional(),
});

const Slot = fact({
  visibilityM: z.number().positive().optional(),
  sunStrength: z.number().min(0).optional(),
  notes: z.string().optional(),
});

const TimeSlots = z.strictObject({
  earlyMorning: Slot.optional(),
  afternoon: Slot.optional(),
  night: Slot.optional(),
});

const Landmark = fact({
  id,
  name,
  x: metres,
  z: metres,
  depth: depth.optional(),
});

/** One coordinate of a school's centre: fixed, or swinging slowly about a middle value. */
const Axis = z.union([
  z.number(),
  z.strictObject({
    middle: z.number(),
    swing: z.number(),
    wave: z.enum(["sin", "cos"]),
    rate: z.number().describe("Radians per second."),
  }),
]);

/** Where at the site a school gathers, or the loop a cruising animal swims. */
const Station = fact({
  school: z.strictObject({ x: Axis, depth: Axis, z: Axis }).optional(),
  loop: z
    .strictObject({
      x: metres,
      depth,
      z: metres,
      radius: z.strictObject({
        x: z.number().positive(),
        z: z.number().positive(),
      }),
      rise: z.number().describe("How far it climbs and sinks on the way, m."),
    })
    .optional(),
});

const Species = fact({
  id,
  /** Observations at this site. None, or 0, means it is not in the records here. */
  records: count.optional(),
  /** Multiplies the number of animals the species entry gives. Default 1, and 0 leaves the species out. */
  abundance: z.number().min(0).max(10).optional(),
  /** The family and names are only needed when there is no entry for the id in species/. */
  family: name.optional(),
  name: name.optional(),
  scientificName: name.optional(),
  /** Total length here, m, in place of the entry's or the family's. */
  size: z.number().positive().max(40).optional(),
  /** The depths it is found between, m. */
  depth: z
    .strictObject({ shallow: depth, deep: depth })
    .refine((d) => d.shallow <= d.deep, "shallow must not be below deep")
    .optional(),
  /** Placed from a random stream of its own, so that listing it moves no other animal. */
  stream: z.literal("own").optional(),
  /** A species that needs a station and has none gets one the module picks. */
  station: Station.optional(),
});

/** The kinds of coral and other fixed life that are drawn. */
export const CORAL_KINDS = [
  "soft-coral",
  "sea-fan",
  "anemone",
  "hard-coral",
  "sun-coral",
  "black-coral",
  "whip-coral",
  "sponge",
  "hydroid",
] as const;
export type CoralKind = (typeof CORAL_KINDS)[number];

const Coral = fact({
  id,
  /** Which of the drawn growth shapes this is. */
  kind: z.enum(CORAL_KINDS),
  name,
  scientificName: name,
  records: count.optional(),
});

const Vegetation = fact({
  id,
  name,
  scientificName: name.optional(),
  records: count.optional(),
});

export const SiteSchema = z.strictObject({
  $schema: z.string().optional(),
  schemaVersion: z.literal(VERSION),
  id,
  name,
  location: fact({
    country: name.optional(),
    region: name.optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  }).optional(),
  terrain: Terrain,
  surfaces: Surfaces.optional().describe(
    "What the rock and wrecks are covered with. Default: as at Richelieu Rock.",
  ),
  conditions: Conditions.optional(),
  timeSlots: TimeSlots.optional(),
  landmarks: z.array(Landmark).optional(),
  species: z
    .array(Species)
    .max(256)
    .describe("Each one is a texture layer, and 256 is what every GPU allows.")
    .optional(),
  corals: z.array(Coral).optional(),
  vegetation: z.array(Vegetation).optional(),
  start: fact({
    x: metres,
    z: metres,
    depth,
    yaw: z.number().describe("Heading in radians. 0 is north, positive east."),
    pitch: z.number().min(-1).max(1),
  }).optional(),
  macroRock: fact({ x: metres, z: metres }).optional(),
  boundary: fact({
    radius: z
      .number()
      .min(10)
      .max(200)
      .describe("How far from the centre the diver is asked to turn back, m."),
  }).optional(),
});

/** The published form of the schema. Rules that compare two fields (see parse.ts) are not part of it. */
export const publishedSchema = () => z.toJSONSchema(SiteSchema);
