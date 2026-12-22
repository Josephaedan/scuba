// What the module is given: one bundle holding a site's species list and the entries it needs.
import { z } from "zod";
import { text } from "./schema";

/** A species as a site lists it. The family and names are only needed when there is no entry for the ID. */
export const siteSpecies = z.object({
  id: z.string(),
  /** Observations at this site. None means it is not in the records here. */
  records: z.int().min(0).optional(),
  /** Multiplies the number of animals the species entry gives. Default 1, and 0 leaves the species out. */
  abundance: z.number().min(0).optional(),
  family: z.string().optional(),
  name: text.optional(),
  scientificName: text.optional(),
});
export type SiteSpecies = z.infer<typeof siteSpecies>;

/** One coordinate of a school's centre: fixed, or swinging about a middle value. */
export type Axis =
  number | [middle: number, swing: number, wave: "sin" | "cos", rate: number];

/** Where at a site a school gathers, or the loop a cruising fish swims. */
export interface Station {
  school?: [x: Axis, y: Axis, z: Axis];
  path?: { c: number[]; r: number[]; rise: number };
}

export interface DiveBundle {
  species: SiteSpecies[];
  /** Species entries as data. They are checked before use. */
  entries: unknown[];
  /** By species ID. A school or cruising fish with none gets a station the module picks. */
  stations?: Record<string, Station>;
}
