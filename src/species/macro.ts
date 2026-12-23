// What an entry of a small animal holds: its shape and the marks painted on it. Entries hold numbers and names
// only; src/macro turns them into coloured meshes. Lengths are fractions of the body's length (`size`, from the
// head to the end of the tail or foot). Colours are linear red, green and blue.
import { z } from "zod";
import { num, rgb } from "./values";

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

const behaviour = z.strictObject({
  /** Creeps over the surface, or stands on it, shifting now and then. */
  movement: z.enum(["creep", "perch"]),
  count: z.int().min(0).max(30),
  /** How many stand together. */
  group: z.int().min(1).max(12).optional(),
  /** m/s. */
  speed: num.min(0),
});

/** Where it is put: on the open rock, on shaded rock, on an anemone or by a hydroid. */
const habitat = z.enum(["rock", "shade", "anemone", "hydroid"]);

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
