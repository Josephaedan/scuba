// What an entry of a small animal holds: its shape and the marks painted on it. Entries hold numbers and names
// only; src/macro turns them into coloured meshes. Lengths are fractions of the body's length (`size`, from the
// head to the end of the tail or foot). Colours are linear red, green and blue.
import { z } from "zod";
import { activity, num, rgb } from "./values";

const kebab = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const name = z.string().regex(/^[^<>&]+$/);
const unit = z.number().min(0).max(1);
const span = z.tuple([num, num]);
/** A place on the body: `s` from the head (0) to the tail (1), `t` across from the middle of the back (0) to the
 * side or margin (1 or -1). */
const spot = z.tuple([unit, z.number().min(-1).max(1)]);

const part = <N extends string, S extends z.ZodRawShape>(type: N, shape: S) =>
  z.strictObject({
    type: z.literal(type),
    colour: rgb,
    /**
     * Light the mark gives back for the blue light that reaches it, linear red, green and blue. It fades with
     * depth and darkness and lights nothing else.
     */
    fluorescence: rgb.optional(),
    ...shape,
  });

/** One marking, painted over those before it. */
export const mark = z.discriminatedUnion("type", [
  /**
   * Round spots scattered over the body, about one to each `spacing`, the same on every visit. `rim` is a ring
   * round each.
   */
  part("spots", {
    spacing: z.number().min(0.01).max(1),
    radius: span,
    rim: rgb.optional(),
    /** Only this far from the middle of the back, 0 to 1. */
    within: span.optional(),
  }),
  /** Patches at given places, each a soft irregular blotch with an optional rim. */
  part("patches", {
    at: z.array(spot).min(1).max(60),
    radius: num,
    rim: rgb.optional(),
    /** How far the rim reaches past the patch. Left out, three tenths of the radius. */
    rimWidth: num.positive().optional(),
    /** Veins and blotches inside each patch: their colour, how many to a body length and how much each fills. */
    veins: z.strictObject({ colour: rgb, scale: num, width: num }).optional(),
    /** How much longer than wide, along the body. */
    stretch: num.positive().optional(),
    /** How ragged the edge is, 0 to 1. */
    ragged: unit.optional(),
  }),
  /** Bands across the body. */
  part("bands", {
    at: z
      .array(z.tuple([unit, num]))
      .min(1)
      .max(30),
    rim: rgb.optional(),
  }),
  /** Lengthwise lines at distances from the middle of the back, wavering. Both sides have them. */
  part("stripes", {
    at: z.array(unit).min(1).max(8),
    width: num,
    from: unit.optional(),
    to: unit.optional(),
    wobble: num.optional(),
  }),
  /** Lines running out to the margin, like spokes. */
  part("spokes", {
    count: z.int().min(2).max(80),
    width: num,
    from: unit,
  }),
  /** The outer rim of a mantle. */
  part("edge", { width: num }),
  /** A network of fine wavering lines. */
  part("web", { scale: num, width: num }),
  /** Small dots everywhere. */
  part("speckle", { density: num, cover: unit }),
  /** Soft blotches covering about `cover` of the body. */
  part("mottle", { scale: num, cover: unit }),
]);
export type Mark = z.infer<typeof mark>;

export const paint = z.strictObject({
  base: rgb,
  marks: z.array(mark).max(24),
});
export type Paint = z.infer<typeof paint>;

/** Raised lumps on a mantle: the warts of the phyllidias. */
const warts = z.strictObject({
  /** Where they stand: rows along the body, or scattered over it. */
  rows: z
    .array(
      z.strictObject({
        t: z.number().min(0).max(1),
        count: z.int().min(1).max(60),
        radius: num,
        height: num,
      }),
    )
    .max(8)
    .optional(),
  scatter: z
    .strictObject({
      count: z.int().min(1).max(400),
      radius: span,
      height: span,
    })
    .optional(),
  /** The side of each, and its top. */
  side: rgb,
  cap: rgb,
  /** How much of each, from the top, has the cap's colour. */
  capSize: unit,
});

/** A pair of organs on the head, a tuft of gills or a bundle of horns. */
const organ = z.strictObject({
  length: num,
  radius: num,
  paint,
  /** Where along the body they stand, and how far apart. */
  at: unit,
  apart: num,
});

/**
 * The figure of a sea slug as it is drawn: rounder and stouter than the real animal, but with what gives that animal
 * its own outline. Lengths are fractions of the body's length.
 */
const figure = z.strictObject({
  length: num.positive(),
  /** Half its width, and its height, where it is fullest. */
  width: num.positive(),
  height: num.positive(),
  /** The width of the head and of the neck behind it, against the fullest part. */
  head: num,
  neck: num,
  /** How much of the body runs out into a slender tail. */
  tail: unit,
  /** How far it winds from side to side, as a snake. */
  winding: num,
  /** How far the edge of the foot stands out as a wavy skirt, and how strongly that is coloured. */
  skirt: unit,
  rim: unit,
  /** Whether the skirt runs on round the head, as a dorid's mantle does, and how far it ruffles, in how many waves. */
  hood: z.boolean().optional(),
  frill: num.optional(),
  waves: num.optional(),
  /** The feelers at the mouth and the horns on the head. */
  feelers: z.strictObject({ length: num, radius: num }).optional(),
  horns: z.strictObject({ length: num, radius: num }),
  /** The cerata: groups along each side, of `rows` one below the other with `per` in each row. */
  tufts: z
    .strictObject({
      groups: z.int().min(1).max(16),
      rows: z.int().min(1).max(5),
      per: z.int().min(1).max(9),
      from: unit,
      to: unit,
      /** Where the highest and lowest rows grow: 0 is the middle of the back, 4 is low on the side. */
      top: num,
      low: num,
      length: num,
      radius: num,
      /** How much fuller the middle is than the root, and how thick the round end is against it. */
      belly: num,
      end: num,
      /** How far a row spreads like a fan, in radians each way, and how much of the way to the next group it fills. */
      fan: num,
      fill: unit,
      /** How far they lean back, how far they point up, and how far their ends curl up and in. */
      lean: num,
      /** How far those in front lean forward and those behind lean back, as in a pompom. */
      splay: num,
      lift: num,
      curl: num,
      /** How far their ends hook back over the body, and how much light shines through them. */
      hook: num.optional(),
      clear: unit.optional(),
      /** Where along the body they are longest, and how much shorter the others are. */
      peak: unit,
      fall: unit,
    })
    .optional(),
  /** The gills: soft plumes in a ring, each with pairs of small lobes. */
  plumes: z
    .strictObject({
      count: z.int().min(3).max(12),
      length: num,
      radius: num,
      lobes: z.int().min(0).max(8),
    })
    .optional(),
  /** Little fingers round the front of the head. */
  beard: z
    .strictObject({ count: z.int().min(2).max(16), length: num, radius: num })
    .optional(),
});

export const nudibranchBody = z.strictObject({
  /** Half the width of the mantle, and its height, at the middle. */
  width: num.positive(),
  height: num.positive(),
  /** How blunt the head and tail are: 2 is an ellipse, higher is squarer. */
  square: num.positive(),
  /** The wavy edge of the mantle: how far it rises and falls, and how many waves to a side. */
  wave: num,
  waves: z.int().min(0).max(20),
  /** How far the foot trails behind the mantle. */
  tail: num,
  /** A mantle that hangs over the foot, seen side on, is a dorid's; a narrow body is an aeolid's. */
  overhang: unit,
  foot: paint,
  mantle: paint,
  warts: warts.optional(),
  rhinophores: organ.extend({ rings: z.int().min(0).max(30) }),
  /** A ring of feathery gills near the tail, of a dorid. */
  gills: z
    .strictObject({
      at: unit,
      count: z.int().min(3).max(20),
      length: num,
      radius: num,
      paint,
    })
    .optional(),
  /** Two trailing lobes at the rear, of a headshield slug. */
  tails: z
    .strictObject({ length: num, radius: num, apart: num, paint })
    .optional(),
  /** A pair of long feelers at the mouth, of an aeolid. */
  tentacles: organ.optional(),
  /** Finger-like outgrowths in tufts down both sides of an aeolid's back. */
  cerata: z
    .strictObject({
      tufts: z.int().min(1).max(20),
      perTuft: z.int().min(1).max(40),
      length: num,
      radius: num,
      from: unit,
      to: unit,
      paint,
    })
    .optional(),
  figure: figure.optional(),
});

/** A thread on the head: an antenna. */
const antenna = z.strictObject({
  length: num,
  radius: num,
  /** Which way it leaves the head: forward, up and out. */
  way: z.tuple([num, num, num]),
  /** How far it curves down along its length. */
  droop: num,
  paint,
});

export const shrimpBody = z.strictObject({
  /** The shield over the head and chest: length, half width and half height. */
  carapace: z.strictObject({ length: num, width: num, height: num }),
  /** A horn between the eyes, and how steeply it points up. */
  rostrum: z.strictObject({ length: num, rise: num }),
  /**
   * The tail: its length, how far it curves down (radians in all, negative curves up) and how thick it is at the
   * root.
   */
  abdomen: z.strictObject({ length: num, bend: num, width: num }),
  /** The fan at the end. */
  fan: z.strictObject({ length: num, spread: num }),
  /** Eyes on stalks, each with a dark pupil; `cap` is a ring round the pupil and a crown on top. */
  eyes: z.strictObject({
    radius: num,
    stalk: num,
    colour: rgb,
    cap: rgb.optional(),
  }),
  /** How high the body stands on its legs. */
  stance: num,
  /** How far the whole body is tipped, nose up. */
  tilt: num,
  body: paint,
  legs: z.strictObject({
    /** How far out the feet reach, and the radius at the root. */
    reach: num,
    radius: num,
    paint,
  }),
  claws: z.strictObject({
    kind: z.enum(["paddle", "long", "small"]),
    length: num,
    size: num,
    paint,
  }),
  antennae: z.array(antenna).min(1).max(6),
  /** The leaf-like flags of a harlequin's short feelers. */
  flags: z.strictObject({ length: num, width: num, paint }).optional(),
});

/** A mantis shrimp: a long flat segmented body, a shield, folded clubs, stalked eyes and leaf-like scales. */
export const mantisBody = z.strictObject({
  carapace: z.strictObject({ length: num, width: num, height: num }),
  abdomen: z.strictObject({
    width: num,
    height: num,
    /** The seam between its rings. */
    seam: rgb,
  }),
  body: paint,
  shield: paint,
  /** The telson and the blades beside it, with the colour of their rims. */
  tail: z.strictObject({ paint, rim: rgb, length: num, width: num }),
  eyes: z.strictObject({ radius: num, stalk: num, colour: rgb, band: rgb }),
  /** The broad leaf on each feeler, with a coloured rim. */
  scales: z.strictObject({ length: num, width: num, paint, rim: rgb }),
  antennae: z.strictObject({ length: num, radius: num, paint }),
  clubs: z.strictObject({ size: num, paint }),
  legs: z.strictObject({ radius: num, reach: num, paint }),
  swimmers: paint,
});

/**
 * A crab: a broad shield, two claws, four pairs of jointed legs and stalked eyes. A porcelain crab waves feeding
 * fans, a spider crab has a long horn, and a hermit carries a shell.
 */
export const crabBody = z.strictObject({
  carapace: z.strictObject({
    length: num,
    width: num,
    height: num,
    /** How far the widest point is toward the back, 0 (front) to 1. */
    widest: unit,
    /** Small teeth along the front edge, how many to a side. */
    teeth: z.int().min(0).max(12),
    /** Round knobs over the back of a spiny one. */
    knobs: z.int().min(0).max(60).optional(),
    paint,
  }),
  /** A long horn between the eyes, in body lengths. */
  rostrum: num.min(0),
  claws: z.strictObject({
    length: num,
    size: num,
    paint,
    /** The colour of the fingers, if not the claw's. */
    fingers: rgb.optional(),
  }),
  legs: z.strictObject({
    reach: num,
    radius: num,
    /** How long the legs are, from the body. */
    paint,
  }),
  eyes: z.strictObject({ radius: num, stalk: num, colour: rgb, cap: rgb }),
  antennae: z.strictObject({ length: num, radius: num, colour: rgb }),
  /** A porcelain crab's two fans of fine hairs, at the mouth. */
  fans: z.strictObject({ length: num, colour: rgb }).optional(),
  /** A hermit's borrowed shell, behind the legs. */
  shell: z
    .strictObject({ size: num, height: num, paint, spire: num })
    .optional(),
});

/** A shelled snail: the shell, and the foot and tentacles that show beneath it. */
export const snailBody = z.strictObject({
  /** A smooth egg (cowries), a long spindle with beaks, a rough shell with fronds, or a plain coiled cone. */
  form: z.enum(["egg", "spindle", "murex", "turret"]),
  /** Half width and height of the shell, in body lengths. */
  width: num.positive(),
  height: num.positive(),
  /** The shell: `s` along it from the head, `t` round it from the top. */
  shell: paint,
  /** How an egg's ends draw in: 0.6 blunt and round, 1 drawn out to points. */
  taper: num.positive(),
  /** Sheen of the shell, 0 to 1. */
  gloss: unit,
  /** Frond-like spines of a murex, and ridges. */
  spines: z.strictObject({
    count: z.int().min(0).max(120),
    length: num,
    colour: rgb,
  }),
  /** The lip of the opening, seen at the side. */
  lip: rgb,
  foot: paint,
  /** Small knobs on the foot, a colour. */
  tentacles: z.strictObject({ length: num, radius: num, colour: rgb }),
});

/** A seahorse: an armoured neck and trunk, a tail that curls round a stalk, a snout, a crown and eyes. */
export const seahorseBody = z.strictObject({
  /** Half thickness of the trunk, in body heights. */
  girth: num.positive(),
  snout: num.positive(),
  /** Knobs along its ridges: how many to a side and how long. */
  knobs: z.strictObject({
    count: z.int().min(0).max(40),
    length: num,
    colour: rgb,
  }),
  coronet: num.min(0),
  body: paint,
  eye: z.strictObject({ radius: num, colour: rgb }),
  fin: rgb,
});

const behaviour = z.strictObject({
  /** Creeps over the surface, or stands on it, shifting now and then. */
  movement: z.enum(["creep", "perch"]),
  count: z.int().min(0).max(30),
  /** How many stand together. */
  group: z.int().min(1).max(12).optional(),
  /** m/s. */
  speed: num.min(0),
});

/**
 * Where it is put: on the open rock, on shaded rock, in a crack, on the rubble at the foot of the rock, on an
 * anemone, by a hydroid, on a sea fan, in a sun coral or holding a whip coral.
 */
const habitat = z.enum([
  "rock",
  "shade",
  "crevice",
  "rubble",
  "anemone",
  "hydroid",
  "fan",
  "suncoral",
  "whip",
]);

// The two are written out rather than made by one generic function: TypeScript then tells their
// shapes apart by the family.
const common = {
  $schema: z.string().optional(),
  id: kebab,
  name,
  scientificName: name,
  size: num.positive().max(1).describe("Total length, m."),
  habitat,
  behaviour,
  activity: activity.optional(),
};

export const nudibranch = z.strictObject({
  ...common,
  family: z.literal("nudibranch"),
  shape: nudibranchBody,
});
export const shrimp = z.strictObject({
  ...common,
  family: z.literal("shrimp"),
  shape: shrimpBody,
});
export const mantisShrimp = z.strictObject({
  ...common,
  family: z.literal("mantis-shrimp"),
  shape: mantisBody,
});
export const crab = z.strictObject({
  ...common,
  family: z.literal("crab"),
  shape: crabBody,
});
export const snail = z.strictObject({
  ...common,
  family: z.literal("snail"),
  shape: snailBody,
});
export const seahorse = z.strictObject({
  ...common,
  family: z.literal("seahorse"),
  shape: seahorseBody,
});
