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
  depth: z.number().min(8).max(75).describe("Depth of the sand floor, m."),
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
  x: metres.describe("Centre of the bay floor, m east of the site centre."),
  z: metres.describe("Centre of the bay floor, m south of the site centre."),
  radius: z.number().positive().describe("Radius of the raised bay floor, m."),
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
  "capstan",
  "chain",
  "column",
  "debris",
  "deckhouse",
  "gear",
  "girder",
  "gun",
  "ladder",
  "railing",
  "propeller",
  "rudder",
  "stairs",
  "winch",
  "drum",
  "plate",
  "house",
  "funnel",
  "ventilator",
  "davit",
  "boat",
  "truck",
  "lorry",
  "motorcycle",
  "locomotive",
  "wagon",
  "crate",
  "twin-gun",
  "reel",
  "crane",
  "flag",
  "gate",
  "bridge",
  "gun-gear",
  "fuselage",
  "wing",
  "tailplane",
  "aero-engine",
  "fuel-drum",
  "panel",
  "silt",
  "telegraph",
  "r2d2",
  "lady",
  "jeep",
] as const;

const Part = fact({
  id,
  kind: z.enum(PART_KINDS),
  at: Place,
  to: Place.optional().describe("The far end of a long part."),
  size: Size.optional(),
  radius: z.number().positive().optional(),
  crisp: z
    .boolean()
    .optional()
    .describe(
      "Drawn with straight edges, kept out of the skin of growth that softens an overgrown wreck.",
    ),
  only: z
    .enum(["as-built", "wreck"])
    .optional()
    .describe(
      "A part that only the ship as built had, or only the wreck has. Without it, both.",
    ),
  storeys: z
    .array(
      z.strictObject({
        length: z.number().positive(),
        width: z.number().positive(),
        height: z.number().positive(),
        forward: z
          .number()
          .optional()
          .describe("Its middle, m ahead of the part's `at`."),
        deck: z
          .number()
          .positive()
          .optional()
          .describe(
            "Width of the deck over it, where that overhangs its walls.",
          ),
        windows: z
          .enum(["ports", "panes", "square", "worn", "openings", "posts"])
          .optional()
          .describe(
            "Round ports along its walls, square panes along its front and sides, large square windows all round, the same eaten uneven, a row of tall arched openings along its sides with stanchions before them, or posts: the sides eaten away to thin uneven posts, some leaning or broken, with a few window frames left.",
          ),
        aft: z
          .array(
            z.tuple([
              z.number(),
              z.number(),
              z.number().positive(),
              z.number().positive(),
            ]),
          )
          .optional()
          .describe(
            "Round-cornered openings in its after wall, each: to starboard of the middle, height of its centre above the floor, width, height, m.",
          ),
      }),
    )
    .min(1)
    .max(4)
    .optional()
    .describe(
      "The storeys of a house on deck, from the lowest, which stands on `at`.",
    ),
  wings: z
    .number()
    .positive()
    .optional()
    .describe(
      "Half the width the open bridge wings reach, at the floor of a house's top storey, m.",
    ),
  broken: z
    .boolean()
    .optional()
    .describe(
      "The upper forward corner to port of a house has fallen away; or a lorry's trailer is down to its frame.",
    ),
  tilt: z
    .number()
    .min(-180)
    .max(180)
    .optional()
    .describe(
      "Degrees a fallen plate is raised at its left-hand edge, looking along it; or a lorry is rolled.",
    ),
  heading: z
    .number()
    .optional()
    .describe(
      "Compass direction of a part on the floor, degrees. On a crisp part placed on the ship, how far it is turned from the ship's own line.",
    ),
  door: z
    .strictObject({
      width: z.number().positive(),
      height: z.number().positive(),
    })
    .optional()
    .describe("The doorway through a bulkhead, centred on `at`."),
  blades: z
    .number()
    .int()
    .min(3)
    .max(6)
    .optional()
    .describe("How many blades a propeller has. Default 4."),
  portholes: z
    .boolean()
    .optional()
    .describe(
      "Whether a bulkhead has small round portholes beside its doorway. Default true.",
    ),
  encrusted: z
    .boolean()
    .optional()
    .describe(
      "A gun so thickly grown over that its mount is one mound, with a clump on the muzzle.",
    ),
});

const Curve = z
  .array(z.tuple([z.number(), z.number()]))
  .min(2)
  .refine((pairs) => pairs.every(([x], i) => !i || x > pairs[i - 1][0]), {
    message: "the first number of each pair must be more than the one before",
  })
  .describe(
    "Pairs of numbers, straight between them, the first of each rising.",
  );

/** The ship's lines, from its plans. What is left out is a plain cargo hull drawn from its length and beam. */
const Form = fact({
  deck: Curve.describe(
    "Half breadth of the weather deck, by metres aft of the stem.",
  ),
  bottom: Curve.describe(
    "Half breadth low in the water, by metres aft of the stem.",
  ),
  sheer: Curve.describe(
    "Height of the weather deck over the keel, by metres aft.",
  ),
  islands: z
    .array(
      z.strictObject({
        from: z.number(),
        to: z.number(),
        rise: z.number().positive(),
      }),
    )
    .describe("Lengths where the deck is raised: forecastle, bridge, poop."),
  stem: Curve.describe(
    "Metres the stem stands aft of its foremost, by height.",
  ),
  stern: Curve.describe(
    "Metres from the stem to where the hull ends aft, by height.",
  ),
  bulwarks: z
    .array(z.tuple([z.number(), z.number()]))
    .describe("Lengths of the deck edge walled in, from and to metres aft."),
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
    .min(-15)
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
  form: Form.optional(),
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
  overgrowth: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe(
      "How thickly marine growth covers the hull and hides the steel, 0 (clean) to 1 (completely overgrown, no seams or rivets visible). Default 0.35.",
    ),
  rust: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe(
      "How rusty red the exposed steel is, 0 (dull grey-olive steel) to 1 (deep rusty red-brown). Default 0.25.",
    ),
  solidTint: z
    .boolean()
    .optional()
    .describe(
      "With solidShading: false keeps the crust its own colours, without the light blue-green tint. Default true.",
    ),
  solidShading: z
    .boolean()
    .optional()
    .describe(
      "Shade the hull as solid steel where faces of different kinds meet, so that no crease or sand line reads as sand, water or black teeth. Default false.",
    ),
  underGrowth: z
    .boolean()
    .optional()
    .describe(
      "Growth runs on down the hull's undersides, thinning towards the sand. Default false.",
    ),
  closeSchools: z
    .boolean()
    .optional()
    .describe(
      "Schools swim close over the plating, as on a wreck known for its fish, instead of keeping a couple of metres off. Default false.",
    ),
  growthKind: z
    .enum(["coral", "algae", "silt"])
    .optional()
    .describe(
      "What covers an overgrown wreck: coral (default, tropical coralline/sponges/crust) or algae (temperate olive-tan turf, silt and hydroids; compiles out pink crust, sponge spots and cream specks) or silt (the same colours with dark crust and small rusty patches, and no tufts).",
    ),
  softGrowth: z
    .boolean()
    .optional()
    .describe(
      "An algae wreck wears one unbroken mat mottled softly at many sizes instead of distinct clumps, and rust, lumps and turf show on the walls inside.",
    ),
  tuftLength: z
    .number()
    .positive()
    .max(2)
    .optional()
    .describe(
      "Multiplies the length of the tufts on an algae wreck. Default 1.",
    ),
  bareFoot: z
    .boolean()
    .optional()
    .describe(
      "No clumps of growth on the hull within a metre of the floor. Default false.",
    ),
  depthFirst: z
    .boolean()
    .optional()
    .describe(
      "Draw the depth of the ground and wreck before shading them, so that hidden layers of growth are not shaded. Changes no pixel. Default false.",
    ),
  keepFittings: z
    .boolean()
    .optional()
    .describe(
      "Keep small solid parts that stand on a thin upper deck, which are otherwise taken for torn scraps. Default false.",
    ),
  fuzz: z
    .tuple([z.number(), z.number(), z.number()])
    .optional()
    .describe(
      "Colour of a pale fuzz over most of the steel of a coral wreck, with red sponge patches showing through.",
    ),
  well: fact({
    from: z.number().describe("Where the dock begins, m aft of the bow."),
    open: z
      .number()
      .describe("Aft of here the deck over it is gone, m aft of the bow."),
    width: z.number().positive().describe("Width between the dock walls, m."),
    floor: z
      .number()
      .positive()
      .describe("Height of its floor over the keel, m."),
  })
    .optional()
    .describe(
      "The well deck of a dock landing ship: a trough between solid wing walls, open through the stern.",
    ),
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
          .min(-140)
          .max(140)
          .optional()
          .describe(
            "Degrees from upright of the hull forward of this break (positive is starboard, negative is port), if not the ship's.",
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
        ragged: z
          .number()
          .positive()
          .max(2)
          .optional()
          .describe(
            "How far the torn edge of a hole without a rim wanders, m. By default it is only eaten a little.",
          ),
        clear: z
          .boolean()
          .optional()
          .describe(
            "Leave hull framing out of this opening so no severed beam stubs hang in mid-water.",
          ),
        lid: z
          .boolean()
          .optional()
          .describe("A hatch in the deck that keeps its lid, standing open."),
        smooth: z
          .boolean()
          .optional()
          .describe(
            "No clumps of growth round the edge, so that it reads as one long uneven line.",
          ),
        torn: z
          .boolean()
          .optional()
          .describe(
            "A blast hole in the side: an uneven rim with torn plating bent inwards round it.",
          ),
      }),
    )
    .optional(),
  parts: z.array(Part).max(400).optional(),
  coralCover: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe(
      "Share of the upward, sunlit surfaces covered edge to edge with large hard and leather corals, 0.3 to 1 m across. Placed from its own random stream. Without it, none.",
    ),
  gorgonians: z
    .array(
      fact({
        species: id,
        count: z.number().int().min(1).max(2000),
        size: z.tuple([z.number().positive(), z.number().positive()]),
        morphs: z.array(z.number().int().min(0)).min(1),
        tint: z
          .tuple([
            z.number().min(0).max(3),
            z.number().min(0).max(3),
            z.number().min(0).max(3),
          ])
          .optional(),
        clump: z.number().int().min(1).max(6).optional(),
        near: fact({
          x: metres,
          z: metres,
          depth,
          radius: z.number().positive(),
        }).optional(),
      }),
    )
    .optional()
    .describe(
      "Sea fans set on the high parts of the wreck: rails, superstructure and edges. species is a growth species listed in the site's corals, size the range of heights in m, morphs its colour forms, tint multiplies its colour, clump grows that many at each place, turned different ways, so that they read as a bush, and near keeps them within radius metres of a spot (all of them then go there, however low). Placed from a random stream of their own. Without it, none.",
    ),
  garden: z
    .array(
      fact({
        species: id,
        count: z.number().int().min(1).max(20000),
        size: z.tuple([z.number().positive(), z.number().positive()]),
        on: z.enum(["top", "side", "all", "shade"]).optional(),
        morphs: z.array(z.number().int().min(0)).min(1).optional(),
        mute: z.number().min(0).max(1).optional(),
      }),
    )
    .optional()
    .describe(
      "The corals, sponges and anemones that make a reef of the ship, seen from afar and in their own colours, largest first. species is a growth species, size the range of sizes in m, on where it stands (top: what faces the surface, side: walls, all: both, the default, shade: the dim walls and undersides within), morphs its colour forms, mute how far its colour is turned to the crust round it (default 0.15). They stand in patches, thickest along edges, and leave the ways through, hatches and doorways open. Placed from a random stream of their own. Without it, none.",
    ),
  crustTone: z
    .tuple([
      z.number().min(0).max(1),
      z.number().min(0).max(1),
      z.number().min(0).max(1),
    ])
    .optional()
    .describe(
      "Drabs the crust of the hull for a deep wreck in natural light: its brightness is kept, held down where it is pale, and coloured by this; only a little of its own colour is left. Without it, the crust's own colours.",
    ),
  looseCorals: z
    .boolean()
    .optional()
    .describe(
      "Whether loose tropical hard corals are dotted over the wreck besides its crust. Default true.",
    ),
  moundTint: z
    .tuple([
      z.number().min(0).max(3),
      z.number().min(0).max(3),
      z.number().min(0).max(3),
    ])
    .optional()
    .describe(
      "Multiplies the colour of the small mounds of the crust, which are otherwise olive and tan.",
    ),
  without: z
    .array(id)
    .optional()
    .describe("Growth species left out of this wreck's crust and rim growth."),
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

const bearing = z
  .number()
  .min(0)
  .lt(360)
  .describe("Compass direction, degrees. 0 is north, 90 is east.");

/** A steep reef wall / drop-off rising from the floor to its crest. Bounds must stay within ±72 m of the centre. */
const Wall = fact({
  type: z.literal("wall"),
  name: name.optional(),
  position: fact({ x: metres, z: metres }).describe(
    "Middle of the wall face at its base.",
  ),
  length: z.number().positive().describe("Length along the wall ridge, m."),
  thickness: z
    .number()
    .positive()
    .describe("How far the rock mass extends back behind the face, m."),
  crest: fact({
    depth: z.number().min(2).describe("Depth of the top edge of the wall, m."),
  }),
  bottom: fact({
    depth: z
      .number()
      .min(2)
      .describe(
        "Depth where the wall meets the floor, m. Defaults to the sand depth.",
      ),
  }).optional(),
  bearing: bearing.describe(
    "Compass direction the wall face looks out into open water, degrees.",
  ),
  batter: z
    .number()
    .min(0)
    .max(45)
    .optional()
    .describe("Degrees the face leans back from vertical. Default 8."),
});

/** A broad, nearly level submerged reef plateau. Bounds must stay within ±72 m of the centre. */
const Flat = fact({
  type: z.literal("flat"),
  name: name.optional(),
  position: fact({ x: metres, z: metres }).describe("Centre of the reef flat."),
  width: z.number().positive().describe("Extent across the flat, m."),
  length: z
    .number()
    .positive()
    .describe("Extent along the bearing axis of the flat, m."),
  depth: z.number().min(2).describe("Depth of the top surface, m."),
  bearing: bearing.optional(),
  edgeSlope: z
    .number()
    .min(0.2)
    .max(10)
    .optional()
    .describe("Horizontal metres over which the rim rounds down. Default 2."),
});

/** A spur-and-groove channel carved through rock and flanked by parallel spurs. Bounds must stay within ±72 m of the centre. */
const Channel = fact({
  type: z.literal("channel"),
  name: name.optional(),
  position: fact({ x: metres, z: metres }).describe(
    "Centre of the channel floor.",
  ),
  length: z.number().positive().describe("Length of the channel, m."),
  width: z
    .number()
    .positive()
    .describe("Clear open width between the flanking walls, m."),
  floorDepth: z.number().min(2).describe("Depth of the channel floor, m."),
  wallHeight: z
    .number()
    .positive()
    .describe("Height of the flanking rock spurs above the channel floor, m."),
  spurWidth: z
    .number()
    .positive()
    .optional()
    .describe("Width of each flanking rock spur, m. Default 4."),
  bearing: bearing.describe(
    "Compass direction the channel runs along, degrees.",
  ),
});

/** A rock massif with a swim-through tunnel open at both ends. Bounds must stay within ±72 m of the centre. */
const Cave = fact({
  type: z.literal("cave"),
  name: name.optional(),
  position: fact({ x: metres, z: metres }).describe(
    "Centre of the cave tunnel.",
  ),
  length: z
    .number()
    .positive()
    .describe("Tunnel length from entrance to exit, m."),
  width: z.number().positive().describe("Clear horizontal tunnel width, m."),
  height: z
    .number()
    .positive()
    .describe("Clear vertical height from tunnel floor to ceiling, m."),
  floorDepth: z.number().min(2).describe("Depth of the tunnel floor, m."),
  shellThickness: z
    .number()
    .positive()
    .optional()
    .describe("Thickness of solid rock around the tunnel, m. Default 4.5."),
  bearing: bearing.describe(
    "Compass direction the tunnel runs along, degrees.",
  ),
});

/** A rock wall with a projecting ledge extending out over an open recess. Bounds must stay within ±72 m of the centre. */
const Overhang = fact({
  type: z.literal("overhang"),
  name: name.optional(),
  position: fact({ x: metres, z: metres }).describe(
    "Middle of the overhang base.",
  ),
  length: z.number().positive().describe("Length along the overhang face, m."),
  thickness: z
    .number()
    .positive()
    .describe("Depth of the solid rock backing behind the face, m."),
  crest: fact({
    depth: z
      .number()
      .min(2)
      .describe("Depth of the top of the overhang shelf, m."),
  }),
  floorDepth: z
    .number()
    .min(2)
    .describe("Depth of the open water floor under the overhang, m."),
  reach: z
    .number()
    .positive()
    .describe("How far the shelf juts forward over the open recess, m."),
  lipThickness: z
    .number()
    .positive()
    .optional()
    .describe("Thickness of the projecting shelf roof, m. Default 3."),
  bearing: bearing.describe(
    "Compass direction the overhang opens out toward, degrees.",
  ),
});

/** A localized sandy patch that gently shapes the sea floor depth. */
const SandPatch = fact({
  type: z.literal("sand"),
  name: name.optional(),
  position: fact({ x: metres, z: metres }).describe(
    "Centre of the sandy patch.",
  ),
  width: z.number().positive().describe("Extent across the patch, m."),
  length: z
    .number()
    .positive()
    .describe("Extent along the bearing axis of the patch, m."),
  depth: z.number().min(2).describe("Floor depth at the centre, m."),
  bearing: bearing.optional(),
  blend: z
    .number()
    .positive()
    .optional()
    .describe("Metres over which the patch blends into the floor. Default 4."),
});

const Terrain = fact({
  sand: Sand,
  pieces: z.array(
    z.discriminatedUnion("type", [
      Pinnacle,
      Bay,
      Slope,
      Wreck,
      Wall,
      Flat,
      Channel,
      Cave,
      Overhang,
      SandPatch,
    ]),
  ),
});

const Current = fact({
  speed: z
    .number()
    .min(0)
    .max(2.5)
    .describe(
      "Typical current strength at the site, m/s (1 knot ≈ 0.514 m/s).",
    ),
  bearing: z
    .number()
    .min(0)
    .lt(360)
    .describe(
      "Compass direction the water flows toward, degrees. 0 is north, 90 is east.",
    ),
  swing: z
    .number()
    .min(0)
    .max(180)
    .optional()
    .describe("Slow direction swing amplitude over time, degrees. Default 0."),
  vary: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe(
      "Slow current strength variation amplitude as a fraction of speed (0..1). Default 0.",
    ),
  surge: z
    .number()
    .min(0)
    .max(1.5)
    .optional()
    .describe(
      "Shallow-water wave surge speed amplitude near the surface, m/s. Default 0.",
    ),
  surgeDepth: z
    .number()
    .positive()
    .optional()
    .describe(
      "Depth scale (m) over which surge decays exponentially. Default 6.",
    ),
  depthFalloff: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe(
      "Fraction by which steady current weakens toward deeper water (0..1). Default 0.",
    ),
});

const Conditions = z.strictObject({
  temperature: fact({ celsius: month(z.number()) }).optional(),
  records: fact({ counts: month(count) }).optional(),
  visibility: fact({ metres: month(z.number().positive()) }).optional(),
  season: fact({ notes: month(z.string()) }).optional(),
  current: Current.optional(),
});

const Slot = fact({
  visibilityM: z.number().positive().optional(),
  visibilityFactor: z.number().positive().optional(),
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
  piece: z
    .string()
    .min(1)
    .optional()
    .describe("Name of the terrain piece this landmark marks, if any."),
  labelOffset: z
    .tuple([z.number(), z.number()])
    .optional()
    .describe(
      "Optional [dx, dy] pixel offset for the landmark's chart label on the site page map.",
    ),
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
  /**
   * Further places where this species' school gathers: its fish are shared evenly between these and its station.
   */
  alsoAt: z
    .array(z.strictObject({ x: Axis, depth: Axis, z: Axis }))
    .max(8)
    .optional(),
  /** How far from its station's centre a school here keeps, m, in place of the entry's. */
  spread: z.number().positive().max(40).optional(),
  /** Placed from a random stream of its own, so that listing it moves no other animal. */
  stream: z.literal("own").optional(),
  /** A species that needs a station and has none gets one the module picks. */
  station: Station.optional(),
  /** Seen nearby, but never recorded at this site itself: shown so, and not counted as a record here. */
  nearbyOnly: z.literal(true).optional(),
  /**
   * It is not about all the time: it swims in from beyond what the diver can see, stays a while and swims off
   * again. The months of \`monthlyRecords\`, where given, make it rarer or keep it away.
   */
  visit: fact({
    everyMinutes: z
      .number()
      .positive()
      .describe("Minutes it is away between visits, on average."),
    staysMinutes: z.number().positive().describe("Minutes a visit lasts."),
  }).optional(),
  /** Recorded sightings of THIS species by month (January first), with provenance. */
  monthlyRecords: fact({
    counts: month(count),
    licence: z.string().min(1).optional(),
    retrieved: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    note: z.string().min(1).optional(),
  }).optional(),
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
  /** The colour forms recorded at this site, by their place in the species' list. Used on wrecks. */
  morphs: z.array(count).min(1).optional(),
});

export const VEGETATION_KINDS = ["kelp", "algae", "seagrass"] as const;
export type VegetationKind = (typeof VEGETATION_KINDS)[number];

const Vegetation = fact({
  id,
  name,
  scientificName: name.optional(),
  kind: z.enum(VEGETATION_KINDS).optional(),
  /** Multiplies how densely this plant grows at the site. Default 1. */
  abundance: z.number().min(0).max(5).optional(),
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
    .describe(
      "How true to the real site this is. Kept with the site's data; the dive shows its own short notice.",
    ),
  waterColour: z
    .enum([
      "green",
      "blue",
      "kelp",
      "malta",
      "channel",
      "turquoise",
      "azure",
      "levant",
    ])
    .optional()
    .describe("The open water's colour. Default green."),
  growth: fact({
    "soft-coral": z.number().min(0).max(5).optional(),
    "sea-fan": z.number().min(0).max(5).optional(),
    anemone: z.number().min(0).max(5).optional(),
    "hard-coral": z.number().min(0).max(5).optional(),
    "sun-coral": z.number().min(0).max(5).optional(),
    turf: z.number().min(0).max(5).optional(),
    "black-coral": z.number().min(0).max(5).optional(),
    "whip-coral": z.number().min(0).max(5).optional(),
    sponge: z.number().min(0).max(5).optional(),
    hydroid: z.number().min(0).max(5).optional(),
  })
    .optional()
    .describe("Multiplies how much of each growth shape is placed. Default 1."),
  growthLight: z
    .boolean()
    .optional()
    .describe(
      "Whether light helps decide where soft corals and sea fans stand, with depth and slope. Default true. False keeps every piece where the prototype's placement puts it. Wrecks grow their own way.",
    ),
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
  macroRock: fact({
    x: metres,
    z: metres,
    part: z
      .string()
      .min(1)
      .optional()
      .describe(
        "On a wreck site, the existing wreck part used as the macro rock surface.",
      ),
  })
    .optional()
    .describe(
      "Horizontal position of the site's macro rock (or the wreck part/stretch on a wreck site). If omitted, placed deterministically within about 5 m of the start. Sites with no macro species still show the rock, without a marker.",
    ),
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
