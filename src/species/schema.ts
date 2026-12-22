// What a species entry holds. Each family has one definition of the traits it accepts. From it come the runtime
// check, the TypeScript types and the published JSON Schema (schema/species.v1.schema.json, `npm run schema`).
import { z } from "zod";
import * as P from "./patterns";
import * as F from "./fins";
import { num } from "./values";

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

/** The traits of one family: those every fish has, and the patterns this family can be painted with. */
function family<
  Name extends string,
  Body extends z.ZodType,
  Fins extends z.ZodType,
>(name: Name, pattern: Body, fins: Fins) {
  return z.strictObject({
    $schema: z.string().optional(),
    id: kebab,
    family: z.literal(name),
    name: text,
    scientificName: text,
    size: num.positive().max(40).describe("Total length, m."),
    proportions,
    colours: z.strictObject({ iris: z.string().regex(/^#[0-9a-f]{6}$/) }),
    pattern,
    fins,
    habitat,
    behaviour,
  });
}

/** Every family, and the traits it accepts. */
export const families = {
  jack: family(
    "jack",
    z.discriminatedUnion("name", [P.jack, P.lined]),
    z.discriminatedUnion("name", [F.plain, F.dorsalTip]),
  ),
  snapper: family(
    "snapper",
    z.discriminatedUnion("name", [P.stripedSnapper, P.twinSpot, P.mottled]),
    F.plain,
  ),
  clownfish: family(
    "clownfish",
    z.discriminatedUnion("name", [P.bars, P.saddle, P.backStripe]),
    z.discriminatedUnion("name", [F.edged, F.plain]),
  ),
  angelfish: family(
    "angelfish",
    z.discriminatedUnion("name", [P.rings, P.imperator]),
    z.discriminatedUnion("name", [F.trimmed, F.regal]),
  ),
  pufferfish: family("pufferfish", P.blotched, F.shaded),
  boxfish: family("boxfish", P.polka, F.plain),
  billfish: family("billfish", P.billfish, F.dorsalFade),
  shark: family("shark", P.reefShark, F.blackTips),
  grouper: family("grouper", P.spotted, F.dotted),
  barracuda: family("barracuda", P.chevrons, F.fade),
  damselfish: family("damselfish", P.demoiselle, F.plume),
  lionfish: family("lionfish", P.zebra, F.barred),
  batfish: family("batfish", P.banded, F.sail),
  "moorish-idol": family("moorish-idol", P.idol, F.pennant),
  moray: family("moray", P.eel, F.gradient),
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
]);

export type SpeciesEntry = z.infer<typeof speciesEntry>;

/** The traits of family F: an entry without the names that identify one species. */
export type Traits<F extends FamilyName> = Omit<
  z.infer<(typeof families)[F]>,
  "$schema" | "id" | "family" | "name" | "scientificName" | "proportions"
> & { proportions?: z.infer<typeof proportions> };

/** A family's generic look, for a species that has no entry: src/fish/looks/<family>.json. */
export const genericLook = (name: FamilyName) =>
  families[name].omit({
    $schema: true,
    id: true,
    family: true,
    name: true,
    scientificName: true,
    proportions: true,
  });

export const publishedSchema = () =>
  z.toJSONSchema(speciesEntry, { reused: "ref" });
