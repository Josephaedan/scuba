// Coral species as plain data. No functions and no shader code, so this can move to JSON later.
// Lengths in `form` are fractions of a coral's size. Colours are sRGB hex.

import type { CoralKind } from "../config/schema";
import { BY_GUESS, type Feeds } from "./feeding";

/** Where a species grows. Placement rejects points outside `minDepth` and `normalY`. */
export interface Habitat {
  /** Shallowest depth it grows at, in metres. */
  minDepth: number;
  /** Range of the rock normal's upward part: 1 is a flat top, 0 a wall, -1 a ceiling. Both ends excluded. */
  normalY: [number, number];
  /** Drawn size in full sun and in full shade, as a factor of the placed size. */
  sunShade: [number, number];
  /**
   * The share of places it takes in full shade and in full sun, evening out in between: how it prefers one light
   * to another. Without it, light does not matter. These shares are guesses.
   */
  light?: [number, number];
}

/** One colour form: the polyps and the trunk or main branches. */
export interface Morph {
  polyp: string;
  trunk: string;
}

/** The kinds a site's coral list uses, and turf, which it does not list. */
export type Kind = CoralKind | "turf";

export interface CoralData {
  /** Links it to the entry with this id in a site's coral list, which gives its names and record count. */
  id: string;
  /** Used when the site lists only its kind: the label then says "approximate appearance". */
  name: string;
  scientificName: string;
  kind: Kind;
  /** A family look: labelled "approximate appearance". */
  approximate?: true;
  /** When it feeds: none for sponges and algae, which have no polyps. */
  feeds?: Feeds;
  /** Seeds its random shapes. */
  seed: string;
  habitat: Habitat;
  /** Size in metres. */
  size: [number, number];
  /** How far it bends in the surge: larger is softer. */
  sway: number;
  /** How many different shapes are built. */
  variants: number;
  morphs: Morph[];
  /** Distances in metres where the detail level changes. Each pair is the start and end of the crossfade. Keep them
   * short: a coral caught part way through looks speckled.
   */
  lods: [[number, number], [number, number]];
}

export interface SoftCoralData extends CoralData {
  form: {
    trunkHeight: [number, number];
    trunkRadius: [number, number];
    branches: [number, number];
    /** Side shoots on each branch. */
    twigs: [number, number];
    branchLength: [number, number];
    /** Radius of a bundle of polyps. */
    bundle: [number, number];
    /** Polyps in each bundle, up close. */
    polyps: number;
    /** Small tufts sprouting straight from the trunk. */
    tufts: number;
  };
}

export interface SeaFanData extends CoralData {
  form: {
    /** Half angle of the fan, in radians. */
    spread: number;
    height: [number, number];
    primaries: [number, number];
    /** Gap between neighbouring strands of the net. */
    spacing: number;
    strand: number;
    /** How far the fan cups out of its plane. */
    cup: [number, number];
    /** Polyps drawn up close. */
    polyps: number;
  };
}

export const DENDRONEPHTHYA: SoftCoralData = {
  id: "dendronephthya",
  name: "Carnation Coral",
  scientificName: "Dendronephthya sp.",
  kind: "soft-coral",
  feeds: BY_GUESS.any,
  seed: "Dendronephthya sp.",
  // It feeds on what drifts by and needs no sun: it crowds under ledges and on shaded walls.
  habitat: {
    minDepth: 7,
    normalY: [-0.6, 1.01],
    sunShade: [0.9, 1.1],
    light: [1, 0.35],
  },
  size: [0.35, 1.2],
  sway: 0.17,
  variants: 4,
  lods: [
    [2.85, 3.15],
    [7.5, 8],
  ],
  morphs: [
    { polyp: "#e2306a", trunk: "#dc8fa4" },
    { polyp: "#c81e50", trunk: "#d27d90" },
    { polyp: "#f4609c", trunk: "#e6a9bd" },
    { polyp: "#a8328f", trunk: "#c192bd" },
    { polyp: "#f27aa0", trunk: "#ecc0b8" },
    { polyp: "#e03440", trunk: "#dc9486" },
    { polyp: "#d81c24", trunk: "#d0706c" },
    { polyp: "#f5821e", trunk: "#ead0b4" },
    // White and lilac: recorded on some wrecks. A site picks them by listing them.
    { polyp: "#d9d0d6", trunk: "#d6cfd4" },
    { polyp: "#a987bd", trunk: "#cbbbd0" },
  ],
  form: {
    trunkHeight: [0.24, 0.34],
    trunkRadius: [0.052, 0.074],
    branches: [6, 8],
    twigs: [4, 5],
    branchLength: [0.3, 0.44],
    bundle: [0.029, 0.037],
    polyps: 22,
    tufts: 22,
  },
};

export const ANNELLA: SeaFanData = {
  id: "annella-mollis",
  name: "Giant Sea Fan",
  scientificName: "Annella mollis",
  kind: "sea-fan",
  feeds: BY_GUESS.any,
  seed: "Annella mollis",
  habitat: {
    minDepth: 13,
    normalY: [-0.5, 0.5],
    sunShade: [0.95, 1.08],
    light: [1, 0.4],
  },
  size: [1.1, 2.6],
  sway: 0.035,
  variants: 3,
  lods: [
    [2.85, 3.15],
    [9.7, 10.3],
  ],
  morphs: [
    { polyp: "#c8381f", trunk: "#c4603f" },
    { polyp: "#dd7420", trunk: "#d29a62" },
    { polyp: "#b82c4c", trunk: "#bc6670" },
    { polyp: "#c98a26", trunk: "#d0ac70" },
    // Deep purple, for the sites that list it.
    { polyp: "#6d3a86", trunk: "#7c5a8c" },
  ],
  form: {
    spread: 1.75,
    height: [0.82, 0.98],
    primaries: [5, 7],
    spacing: 0.0165,
    strand: 0.0027,
    cup: [0.05, 0.16],
    polyps: 7000,
  },
};

/**
 * A small bushy sea fan, drawn by the sea fan family with the giant fan's painted nets: the same seed and
 * proportions, so the nets fit.
 */
export const ANTHOGORGIA: SeaFanData = {
  ...ANNELLA,
  id: "anthogorgia-caerulea",
  approximate: true,
  name: "Blue Sea Fan",
  scientificName: "Anthogorgia caerulea",
  seed: ANNELLA.seed,
  habitat: {
    minDepth: 15,
    normalY: [-0.4, 0.75],
    sunShade: [1, 1],
    light: [1, 0.35],
  },
  size: [0.35, 0.75],
  sway: 0.07,
  variants: 2,
  morphs: [
    { polyp: "#9db4e6", trunk: "#8c9cc8" },
    { polyp: "#e4e2d6", trunk: "#b4ac98" },
    { polyp: "#b7a6d8", trunk: "#9a8cbc" },
  ],
  form: { ...ANNELLA.form, polyps: 2600 },
};

/** A smaller, denser soft coral with a fleshy stem, drawn with the carnation coral's polyps. */
export const SCLERONEPHTHYA: SoftCoralData = {
  ...DENDRONEPHTHYA,
  id: "scleronephthya",
  approximate: true,
  name: "Orange Soft Coral",
  scientificName: "Scleronephthya sp.",
  seed: "Scleronephthya sp.",
  habitat: {
    minDepth: 9,
    normalY: [-0.6, 0.8],
    sunShade: [1, 1],
    light: [1, 0.35],
  },
  size: [0.2, 0.45],
  sway: 0.1,
  variants: 2,
  morphs: [
    { polyp: "#e8b23c", trunk: "#e2641e" },
    { polyp: "#f0986a", trunk: "#d8582c" },
    { polyp: "#eac89a", trunk: "#cf8454" },
  ],
  form: {
    trunkHeight: [0.14, 0.22],
    trunkRadius: [0.075, 0.1],
    branches: [4, 6],
    twigs: [3, 4],
    branchLength: [0.34, 0.5],
    bundle: [0.045, 0.058],
    polyps: 16,
    tufts: 6,
  },
};

/** The two other fans recorded at Richelieu Rock, drawn with the giant fan's painted nets. */
const fan = (
  d: Pick<SeaFanData, "id" | "name" | "scientificName" | "size" | "morphs"> & {
    polyps: number;
  },
): SeaFanData => {
  const { polyps, ...rest } = d;
  return {
    ...ANNELLA,
    ...rest,
    approximate: true,
    seed: ANNELLA.seed,
    habitat: {
      minDepth: 12,
      normalY: [-0.5, 0.7],
      sunShade: [1, 1],
      light: [1, 0.4],
    },
    sway: 0.06,
    variants: 2,
    form: { ...ANNELLA.form, polyps },
  };
};

export const MELITHAEA = fan({
  id: "melithaea-ochracea",
  name: "Knotted Fan Coral",
  scientificName: "Melithaea ochracea",
  size: [0.45, 1.1],
  morphs: [
    { polyp: "#e0621c", trunk: "#c23a18" },
    { polyp: "#c8261e", trunk: "#a81818" },
    { polyp: "#d89438", trunk: "#a8602c" },
  ],
  polyps: 3600,
});

export const ACANTHOGORGIA = fan({
  id: "acanthogorgia",
  name: "Bushy Sea Fan",
  scientificName: "Acanthogorgia sp.",
  size: [0.25, 0.6],
  morphs: [
    { polyp: "#b0247c", trunk: "#8a1a64" },
    { polyp: "#e0a41c", trunk: "#b07c18" },
    { polyp: "#8a2a9c", trunk: "#66207a" },
  ],
  polyps: 5200,
});
