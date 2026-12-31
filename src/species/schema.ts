// What a species entry holds. Each family has one definition of the traits it accepts. From it come the runtime
// check, the TypeScript types and the published JSON Schema (schema/species.v1.schema.json, `npm run schema`).
import { z } from "zod";
import * as P from "./patterns";
import * as F from "./fins";
import * as H from "./hides";
import { activity, num } from "./values";
import {
  crab,
  mantisShrimp,
  nudibranch,
  seahorse,
  shrimp,
  snail,
} from "./macro";

const kebab = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
/** Names are shown on the page, so they cannot hold markup. */
export const text = z.string().regex(/^[^<>&]+$/);

const curve = z
  .array(z.tuple([num, num]))
  .min(2)
  .refine(
    (c) =>
      c[0][0] === 0 &&
      c[c.length - 1][0] === 1 &&
      c.every(([s], i) => i === 0 || s > c[i - 1][0]),
    "must run from 0 to 1, each position after the one before",
  );
/** The body's shape. Lengths are fractions of total length. Outlines run from snout (0) to tail base (1). */
const proportions = z.strictObject({
  /** An angelfish with pointed rear fin corners and long pelvic fins. */
  lobes: z.boolean().optional(),
  body: num,
  top: curve,
  bot: curve,
  wid: curve,
  eye: z.strictObject({
    s: num,
    y: num,
    r: num,
    pupil: num,
    slit: num.optional(),
  }),
  mouth: z.strictObject({
    len: num,
    y: num,
    from: num.optional(),
    beak: num.optional(),
  }),
  blunt: num.positive().optional(),
  e: num.positive().optional(),
  gill: num.optional(),
  scales: num.optional(),
  relief: num.optional(),
  /** Tall spiny notched front dorsal fin and fan-like pectorals (rockfish). */
  spiny: z.boolean().optional(),
  /** A deeply forked tail (surfperch). */
  forked: z.boolean().optional(),
});

/** For families whose shape the family class holds: an entry gives only what differs. */
const outline = {
  ...proportions.partial().shape,
  /** Multiplies the body's height and width. */
  deep: num.positive().optional(),
  thick: num.positive().optional(),
};
const shape = z.strictObject({
  ...outline,
  /** A long trailing dorsal filament, and a long thread from the tail, in fractions of length. */
  banner: num.optional(),
  filament: num.optional(),
  /** Ragged flaps of skin (how many), and how far it hangs head down when still (0 to 1). */
  frills: z.int().min(0).max(200).optional(),
  headDown: z.number().min(0).max(0.95).optional(),
  /** A tall first dorsal fin of separate spines (gobies and hawkfish). */
  spiny: z.boolean().optional(),
  /** Short spines standing on the hide: how many, and how long. */
  spikes: z.tuple([z.int().min(0).max(200), num.min(0)]).optional(),
});
const surgeonShape = shape.extend({
  /** A unicornfish's horn: how far it stands forward of the forehead, in fractions of length. */
  horn: num.min(0).optional(),
});
/** A shark's fin on the back: its root from and to along the body, how far back and up its tip is, and its chord. */
const backFin = z.tuple([num, num, num, num, num]).optional();
const sharkShape = proportions.extend({
  dorsal: backFin,
  second: backFin,
  /** A pectoral fin's tip, back, down and out from its root, and its chord. */
  pectoral: z.tuple([num, num, num, num]).optional(),
});
const cucumberShape = shape.extend({
  /** A crown of bushy feeding tentacles at the head end: how many. */
  crown: z.int().min(0).max(20).optional(),
  /** The tentacles are short, flat-ended shields held to the ground. */
  shields: z.boolean().optional(),
});
const rayShape = shape.extend({
  /** The disc's outline: a maskray's, a fantail ray's, a whipray's, a skate's, a guitarfish's or an eagle ray's. */
  outline: z
    .enum(["kite", "oval", "whip", "skate", "guitar", "eagle"])
    .optional(),
});
const brittleShape = z.strictObject({
  ...outline,
  /** The disc's radius and an arm's width at its root, in fractions of the span of the arms. */
  disc: num.positive().optional(),
  armWidth: num.positive().optional(),
  /** Spines on each side of an arm, and how long they are. */
  spines: z.int().min(0).max(80).optional(),
  spine: num.min(0).optional(),
});
const jellyShape = z.strictObject({
  ...outline,
  /** The bell's height, its width being 1. */
  tall: num.positive().optional(),
  /** Canals from the top to the rim, the tentacles round it, and how long they hang. */
  canals: z.int().min(0).max(40).optional(),
  tentacles: z.int().min(0).max(200).optional(),
  trail: num.min(0).optional(),
});
const urchinShape = z.strictObject({
  ...outline,
  /** Spines: how many, and their length and width in fractions of the whole animal. */
  spines: z.int().min(0).max(600).optional(),
  spine: num.positive().optional(),
  spineWidth: num.positive().optional(),
  /** Flower-like cups instead of points. */
  cups: num.optional(),
  /** Bare bands running down from the top. */
  bands: z.int().min(0).max(10).optional(),
});
const starShape = z.strictObject({
  ...outline,
  arms: z.int().min(3).max(60).optional(),
  armWidth: num.positive().optional(),
  /** 0 flat, 1 as thick as it is wide. */
  cushion: z.number().min(0).max(1).optional(),
  /** Webbing between the arms: 0 separate arms, 1 nearly pentagonal. */
  web: z.number().min(0).max(1).optional(),
  spines: z.int().min(0).max(600).optional(),
  spine: num.positive().optional(),
  /** Arms of unlike length, each curving its own way: 0 even, 1 as uneven as half their length. */
  uneven: z.number().min(0).max(1).optional(),
});

/** Where it lives. An animal of an anemone, crevice or ledge stays there. */
const habitat = z.enum(["anemone", "crevice", "ledge", "reef", "open-water"]);

/** How it moves: on its own, or as one of a school. */
const behaviour = z.discriminatedUnion("movement", [
  z.strictObject({
    movement: z.enum(["stay", "roam", "cruise"]),
    count: z.int().min(0).max(200),
    speed: num.min(0),
  }),
  z.strictObject({
    movement: z.literal("school"),
    count: z.int().min(1).max(5000),
    speed: z.tuple([num, num]),
    spread: num.positive(),
    steering: z.tuple([num, num, num, num]),
  }),
]);

/** How an animal of a later family moves: also resting on the rock, crawling over it, or hanging in the water. */
const animalBehaviour = z.discriminatedUnion("movement", [
  z.strictObject({
    movement: z.enum(["stay", "roam", "rest", "crawl", "drift"]),
    count: z.int().min(0).max(200),
    speed: num.min(0),
  }),
  behaviour.options[1],
]);

export const TIME_SLOTS = ["earlyMorning", "afternoon", "night"] as const;
export type TimeSlot = (typeof TIME_SLOTS)[number];

export { activity };

/** A big ocean animal: its family class holds the whole shape, and one hide pattern paints it. */
function giant<Name extends string, Pattern extends z.ZodType>(
  name: Name,
  pattern: Pattern,
) {
  return z.strictObject({
    $schema: z.string().optional(),
    id: kebab,
    family: z.literal(name),
    name: text,
    scientificName: text,
    size: num
      .positive()
      .max(40)
      .describe("Total length, m. A manta's is its width across the wings."),
    /** Where the size and the look come from. */
    source: z.string().min(1).optional(),
    guess: z.literal(true).optional(),
    colours: z.strictObject({ iris: z.string().regex(/^#[0-9a-f]{6}$/) }),
    pattern,
    habitat,
    behaviour,
    activity: activity.optional(),
    shyness: z.number().min(0).max(1).optional(),
  });
}

/** A family painted with marks, whose shape the entry need not give. */
function animal<Name extends string, Shape extends z.ZodType>(
  name: Name,
  shapes: Shape,
) {
  return z.strictObject({
    $schema: z.string().optional(),
    id: kebab,
    family: z.literal(name),
    name: text,
    scientificName: text,
    size: num.positive().max(40).describe("Total length, m."),
    proportions: shapes,
    colours: z.strictObject({ iris: z.string().regex(/^#[0-9a-f]{6}$/) }),
    pattern: P.marks,
    fins: F.painted,
    habitat,
    behaviour: animalBehaviour,
    activity: activity.optional(),
    shyness: z.number().min(0).max(1).optional(),
  });
}

/** The traits of one family: those every fish has, and the patterns this family can be painted with. */
function family<
  Name extends string,
  Body extends z.ZodType,
  Fins extends z.ZodType,
  Shape extends z.ZodType = typeof proportions,
>(
  name: Name,
  pattern: Body,
  fins: Fins,
  shapes: Shape = proportions as z.ZodType as Shape,
) {
  return z.strictObject({
    $schema: z.string().optional(),
    id: kebab,
    family: z.literal(name),
    name: text,
    scientificName: text,
    size: num.positive().max(40).describe("Total length, m."),
    proportions: shapes,
    colours: z.strictObject({ iris: z.string().regex(/^#[0-9a-f]{6}$/) }),
    pattern,
    fins,
    habitat,
    behaviour,
    activity: activity.optional(),
    shyness: z.number().min(0).max(1).optional(),
  });
}

/** Every family, and the traits it accepts. */
export const families = {
  jack: family(
    "jack",
    z.discriminatedUnion("name", [P.jack, P.lined, P.marks]),
    z.discriminatedUnion("name", [F.plain, F.dorsalTip, F.painted]),
  ),
  snapper: family(
    "snapper",
    z.discriminatedUnion("name", [
      P.stripedSnapper,
      P.twinSpot,
      P.mottled,
      P.marks,
    ]),
    z.discriminatedUnion("name", [F.plain, F.painted]),
  ),
  clownfish: family(
    "clownfish",
    z.discriminatedUnion("name", [P.bars, P.saddle, P.backStripe, P.marks]),
    z.discriminatedUnion("name", [F.edged, F.plain, F.painted]),
  ),
  angelfish: family(
    "angelfish",
    z.discriminatedUnion("name", [P.rings, P.imperator, P.marks]),
    z.discriminatedUnion("name", [F.trimmed, F.regal, F.painted]),
  ),
  pufferfish: family(
    "pufferfish",
    z.discriminatedUnion("name", [P.blotched, P.marks]),
    z.discriminatedUnion("name", [F.shaded, F.painted]),
  ),
  boxfish: family(
    "boxfish",
    z.discriminatedUnion("name", [P.polka, P.marks]),
    z.discriminatedUnion("name", [F.plain, F.painted]),
  ),
  billfish: family("billfish", P.billfish, F.dorsalFade),
  shark: family(
    "shark",
    P.reefShark,
    z.discriminatedUnion("name", [F.blackTips, F.whiteTips, F.duskyTips]),
    sharkShape,
  ),
  grouper: family(
    "grouper",
    z.discriminatedUnion("name", [P.spotted, P.marks]),
    z.discriminatedUnion("name", [F.dotted, F.painted]),
  ),
  barracuda: family(
    "barracuda",
    z.discriminatedUnion("name", [P.chevrons, P.marks]),
    z.discriminatedUnion("name", [F.fade, F.painted]),
  ),
  damselfish: family(
    "damselfish",
    z.discriminatedUnion("name", [P.demoiselle, P.marks]),
    z.discriminatedUnion("name", [F.plume, F.painted]),
  ),
  lionfish: family(
    "lionfish",
    z.discriminatedUnion("name", [P.zebra, P.marks]),
    z.discriminatedUnion("name", [F.barred, F.painted]),
  ),
  batfish: family(
    "batfish",
    z.discriminatedUnion("name", [P.banded, P.marks]),
    z.discriminatedUnion("name", [F.sail, F.painted]),
  ),
  "moorish-idol": family("moorish-idol", P.idol, F.pennant),
  moray: family(
    "moray",
    z.discriminatedUnion("name", [P.eel, P.marks]),
    z.discriminatedUnion("name", [F.gradient, F.painted]),
  ),
  butterflyfish: animal("butterflyfish", shape),
  surgeonfish: animal("surgeonfish", surgeonShape),
  fangblenny: animal("fangblenny", shape),
  wrasse: animal("wrasse", shape),
  "humphead-wrasse": animal("humphead-wrasse", shape),
  parrotfish: animal("parrotfish", shape),
  triggerfish: animal("triggerfish", shape),
  goatfish: animal("goatfish", shape),
  fusilier: animal("fusilier", shape),
  squirrelfish: animal("squirrelfish", shape),
  cardinalfish: animal("cardinalfish", shape),
  "zebra-shark": animal("zebra-shark", shape),
  "sea-snake": animal("sea-snake", shape),
  remora: animal("remora", shape),
  lizardfish: animal("lizardfish", shape),
  goby: animal("goby", shape),
  scorpionfish: animal("scorpionfish", shape),
  frogfish: animal("frogfish", shape),
  anglerfish: animal("anglerfish", shape),
  pipefish: animal("pipefish", shape),
  porcupinefish: animal("porcupinefish", shape),
  cuttlefish: animal("cuttlefish", shape),
  octopus: animal("octopus", shape),
  "sea-cucumber": animal("sea-cucumber", cucumberShape),
  "sea-squirt": animal("sea-squirt", shape),
  ray: animal("ray", rayShape),
  "brittle-star": animal("brittle-star", brittleShape),
  lobster: animal("lobster", shape),
  jellyfish: animal("jellyfish", jellyShape),
  urchin: animal("urchin", urchinShape),
  "sea-star": animal("sea-star", starShape),
  "feather-star": animal("feather-star", starShape),
  "whale-shark": giant("whale-shark", H.whaleShark),
  hammerhead: giant("hammerhead", H.hammerhead),
  dolphin: giant("dolphin", H.dolphin),
  manta: giant(
    "manta",
    z.discriminatedUnion("name", [H.reefManta, H.oceanicManta]),
  ),
  turtle: giant(
    "turtle",
    z.discriminatedUnion("name", [H.greenTurtle, H.hawksbill]),
  ),
  iguana: giant("iguana", H.marineIguana),
  seal: giant("seal", H.seal),
  nudibranch,
  shrimp,
  "mantis-shrimp": mantisShrimp,
  crab,
  snail,
  seahorse,
} as const;

export type FamilyName = keyof typeof families;

export const speciesEntry = z.discriminatedUnion("family", [
  families.jack,
  families.snapper,
  families.clownfish,
  families.angelfish,
  families.pufferfish,
  families.boxfish,
  families.billfish,
  families.shark,
  families.grouper,
  families.barracuda,
  families.damselfish,
  families.lionfish,
  families.batfish,
  families["moorish-idol"],
  families.moray,
  families.butterflyfish,
  families.surgeonfish,
  families.fangblenny,
  families.wrasse,
  families["humphead-wrasse"],
  families.parrotfish,
  families.triggerfish,
  families.goatfish,
  families.fusilier,
  families.squirrelfish,
  families.cardinalfish,
  families["zebra-shark"],
  families["sea-snake"],
  families.remora,
  families.lizardfish,
  families.goby,
  families.scorpionfish,
  families.frogfish,
  families.anglerfish,
  families.pipefish,
  families.porcupinefish,
  families.cuttlefish,
  families.octopus,
  families["sea-cucumber"],
  families["sea-squirt"],
  families.ray,
  families["brittle-star"],
  families.lobster,
  families.jellyfish,
  families.urchin,
  families["sea-star"],
  families["feather-star"],
  families["whale-shark"],
  families.hammerhead,
  families.dolphin,
  families.manta,
  families.turtle,
  families.iguana,
  families.seal,
  families.nudibranch,
  families.shrimp,
  families["mantis-shrimp"],
  families.crab,
  families.snail,
  families.seahorse,
]);

export type SpeciesEntry = z.infer<typeof speciesEntry>;

/** The traits of family F: an entry without the names that identify one species. */
export type Traits<F extends FishFamily> = Omit<
  z.infer<(typeof families)[F]>,
  "$schema" | "id" | "family" | "name" | "scientificName" | "proportions"
> & { proportions?: Partial<z.infer<typeof proportions>> & Extras };

/** The families of small animals, drawn by src/macro rather than as fish. */
export const MACRO_FAMILIES = [
  "nudibranch",
  "shrimp",
  "mantis-shrimp",
  "crab",
  "snail",
  "seahorse",
] as const;
export type MacroFamily = (typeof MACRO_FAMILIES)[number];
export type MacroEntry = Extract<SpeciesEntry, { family: MacroFamily }>;
export const isMacroFamily = (name: string): name is MacroFamily =>
  (MACRO_FAMILIES as readonly string[]).includes(name);
/** The families drawn as fish, with painted skins. */
export type FishFamily = Exclude<FamilyName, MacroFamily>;

/** What the proportions of later families may also give. */
type Extras = Partial<
  z.infer<typeof surgeonShape> &
    z.infer<typeof urchinShape> &
    z.infer<typeof starShape> &
    z.infer<typeof rayShape> &
    z.infer<typeof sharkShape> &
    z.infer<typeof brittleShape> &
    z.infer<typeof jellyShape>
>;

/** A family's generic look, for a species that has no entry: src/fish/looks/<family>.json. */
export const genericLook = (name: FamilyName) => {
  const own = {
    $schema: true,
    id: true,
    family: true,
    name: true,
    scientificName: true,
  } as const;
  if (isMacroFamily(name)) return families[name].omit(own);
  // The big ocean animals have no proportions: their family classes hold their whole shape.
  if (!("proportions" in families[name].shape))
    return (families[name] as typeof families.turtle).omit(own);
  return (families[name] as typeof families.jack).omit({
    ...own,
    proportions: true,
  });
};

export const publishedSchema = () =>
  z.toJSONSchema(speciesEntry, { reused: "ref" });
