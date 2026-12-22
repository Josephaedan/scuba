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

/** A sand floor that runs down a slope from the shallows. It flattens out at the sand depth. */
const Slope = fact({
  type: z.literal("slope"),
  name: name.optional(),
  x: metres.describe("A point the slope passes through."),
  z: metres,
  depth: depth.describe("Depth of the floor at that point, m."),
  angle: z.number().min(0).max(40).describe("Degrees below level."),
  bearing: z
    .number()
    .min(0)
    .lt(360)
    .describe("Compass direction the floor goes down, degrees. 90 is east."),
  shore: z
    .number()
    .positive()
    .optional()
    .describe("Metres up the slope from the point to the waterline."),
  steepenAt: z
    .number()
    .min(0)
    .optional()
    .describe(
      "Metres up the slope where the run to the waterline begins. Default 6.",
    ),
  banks: z
    .array(
      z.strictObject({
        from: z.strictObject({ x: metres, z: metres, depth }),
        to: z.strictObject({ x: metres, z: metres, depth }),
        width: z.number().positive(),
      }),
    )
    .max(4)
    .optional()
    .describe(
      "Sand heaped along a line, as against the underside of a wreck: the depth of its flat top at each end, and how wide that is, m.",
    ),
});

/** A point on a wreck: metres aft of the bow, to starboard of the centreline and above the keel. */
const OnShip = z.strictObject({
  aft: z.number(),
  starboard: z.number(),
  above: z.number(),
});
/** A point on the sea floor beside a wreck, and how far above the floor. */
const OnFloor = z.strictObject({
  x: metres,
  z: metres,
  above: z.number().optional(),
});
const Place = z.union([OnShip, OnFloor]);
/** Length, width across and height, m. Which way each runs depends on the part. */
const Size = z.tuple([
  z.number().positive(),
  z.number().positive(),
  z.number().positive(),
]);

export const PART_KINDS = [
  "anchor",
  "boiler",
  "bollard",
  "boom",
  "bulkhead",
  "chain",
  "column",
  "debris",
  "deckhouse",
  "gear",
  "girder",
  "gun",
  "ladder",
  "railing",
  "rudder",
  "winch",
  "drum",
  "plate",
] as const;

const Part = fact({
  id,
  kind: z.enum(PART_KINDS),
  at: Place,
  to: Place.optional().describe("The far end of a long part."),
  size: Size.optional(),
  radius: z.number().positive().optional(),
  decks: z
    .number()
    .int()
    .min(1)
    .max(4)
    .optional()
    .describe(
      "Stacked decks of a deckhouse, each smaller than the one below. size is the lowest one.",
    ),
  tilt: z
    .number()
    .min(-80)
    .max(80)
    .optional()
    .describe(
      "Degrees a fallen plate is raised at its left-hand edge, looking along it.",
    ),
  heading: z
    .number()
    .optional()
    .describe("Compass direction of a part on the floor, degrees."),
  door: z
    .strictObject({
      width: z.number().positive(),
      height: z.number().positive(),
    })
    .optional()
    .describe("The doorway through a bulkhead, centred on `at`."),
});

/** A sunken ship. It is described upright, then turned, rolled and laid on its place. */
const Wreck = fact({
  type: z.literal("wreck"),
  name: name.optional(),
  position: fact({ x: metres, z: metres }).describe(
    "The middle of the hull: half its length, on the centre of its cross-section.",
  ),
  heading: z
    .number()
    .min(0)
    .lt(360)
    .describe("Compass direction the bow points, degrees."),
  lean: z
    .number()
    .min(-180)
    .max(180)
    .describe("Roll in degrees. Positive is onto the starboard side."),
  trim: z
    .number()
    .min(-10)
    .max(10)
    .optional()
    .describe("Degrees the stern rides above the bow."),
  length: z.number().min(10).max(200),
  beam: z.number().min(4).max(30),
  hullDepth: z
    .number()
    .min(3)
    .max(20)
    .describe("Keel to main deck, m, with the ship upright."),
  bottom: depth.describe("Depth of the lowest point of the hull amidships, m."),
  plate: z
    .number()
    .min(0.9)
    .max(2)
    .optional()
    .describe("Thickness of hull and deck as built. Default 1."),
  collapse: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe("How far the deck and upper side have fallen in."),
  breaks: z
    .array(
      fact({
        aft: z.number().positive().describe("Where the hull broke, m."),
        gap: z
          .number()
          .min(0)
          .max(30)
          .describe("Open water between the halves."),
        swing: z
          .number()
          .min(-45)
          .max(45)
          .optional()
          .describe("Degrees the forward half turned, clockwise."),
        drop: z.number().optional().describe("How much lower it lies, m."),
        collapse: z
          .number()
          .min(0)
          .max(1)
          .optional()
          .describe(
            "State of the hull forward of this break, if not the ship's.",
          ),
        shift: z
          .number()
          .optional()
          .describe("How far it moved to starboard of the old heading, m."),
        lean: z
          .number()
          .min(0)
          .max(140)
          .optional()
          .describe(
            "Degrees from upright of the hull forward of this break, if not the ship's.",
          ),
        crust: z
          .number()
          .min(0)
          .max(0.5)
          .optional()
          .describe(
            "How far lumps of growth stand out from the forward half, m. Its outline breaks up with them.",
          ),
      }),
    )
    .max(4)
    .optional(),
  holes: z
    .array(
      fact({
        id: id.optional().describe("A name, when it is a part of note."),
        at: OnShip,
        size: Size.describe(
          "Along the ship, across it and up from the keel, m.",
        ),
        rim: z
          .boolean()
          .optional()
          .describe(
            "A hatch in the deck: clean edges, inside a raised rim that is broken in places.",
          ),
      }),
    )
    .optional(),
  parts: z.array(Part).max(200).optional(),
  routes: z
    .array(
      fact({
        id,
        name,
        points: z
          .array(OnShip)
          .min(2)
          .max(12)
          .describe("Swum in straight lines. Both ends are in open water."),
      }),
    )
    .optional()
    .describe("Ways a diver can swim through. Growth keeps out of them."),
});

/** Shapes that a configuration may describe but that are not drawn yet. */
const Undrawn = fact({
  type: z.enum(["wall", "flat", "channel", "cave", "sand"]),
  name: name.optional(),
  x: metres.optional(),
  z: metres.optional(),
  depth: depth.optional(),
  notes: z.string().optional(),
});

const Terrain = fact({
  sand: Sand,
  pieces: z.array(
    z.discriminatedUnion("type", [Pinnacle, Bay, Slope, Wreck, Undrawn]),
  ),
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
  /** A species that needs a station and has none gets one the module picks. */
  station: Station.optional(),
});

/** The drawn growth shapes, in the order of the growth kinds in src/growth/shapes.ts. */
export const CORAL_KINDS = [
  "soft-coral",
  "sea-fan",
  "anemone",
  "hard-coral",
  "sun-coral",
] as const;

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
  disclaimer: z
    .string()
    .min(1)
    .max(300)
    .optional()
    .describe("Shown to the visitor beside the site's name."),
  waterColour: z
    .enum(["green", "blue"])
    .optional()
    .describe("The open water's colour. Default green."),
  growth: fact({
    "soft-coral": z.number().min(0).max(5).optional(),
    "sea-fan": z.number().min(0).max(5).optional(),
    anemone: z.number().min(0).max(5).optional(),
    "hard-coral": z.number().min(0).max(5).optional(),
    "sun-coral": z.number().min(0).max(5).optional(),
    turf: z.number().min(0).max(5).optional(),
  })
    .optional()
    .describe("Multiplies how much of each growth shape is placed. Default 1."),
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
      .describe("How far from the centre the diver can swim, m."),
  }).optional(),
});

/** The published form of the schema. Rules that compare two fields (see parse.ts) are not part of it. */
export const publishedSchema = () => z.toJSONSchema(SiteSchema);
