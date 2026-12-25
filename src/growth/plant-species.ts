// Marine plant and algae species as plain data (no functions, no shader code), mirroring growth/reefspecies.ts.
// Families are classes in growth/plants.ts. Colours are sRGB hex: `blade` is the main frond/blade, `stem` is the
// stipe/holdfast, and `bladder` is the pneumatocyst gas bladder (where present).

import type { VegetationKind } from "../config/schema";

export type PlantFamilyName =
  "giantKelp" | "bullKelp" | "stalkedKelp" | "featherBoa" | "seagrass";

export interface PlantHabitat {
  /** Minimum depth of the seabed anchor point, metres. */
  minDepth: number;
  /** Maximum depth of the seabed anchor point, metres. */
  maxDepth: number;
  /** Range of the rock normal's upward part: 1 flat top, 0 vertical wall. */
  normalY: [number, number];
  /** If true, the plant grows up from the seabed to the surface canopy. */
  reachesSurface?: boolean;
  /** If true, prefers open sand patches near rock rather than bare rock only. */
  onSandEdge?: boolean;
}

export interface PlantMorph {
  blade: string;
  stem: string;
  bladder?: string;
}

export interface PlantData {
  id: string;
  name: string;
  scientificName: string;
  kind: VegetationKind;
  family: PlantFamilyName;
  seed: string;
  habitat: PlantHabitat;
  /** Height (for understory/seagrass) or canopy spread scale (for surface kelps), metres. */
  size: [number, number];
  /** Minimum spacing between neighbouring individuals of this species, metres. */
  spacing: number;
  /** Target count placed across a kelp site (multiplied by site entry `abundance`). */
  count: number;
  /** How strongly the swell bends it (larger = more flexible). */
  sway: number;
  /** Individual blade flutter amplitude. */
  flutter: number;
  /** How strongly divers, buddies and fish push it aside. */
  give: number;
  /** How many geometric variants are built. */
  variants: number;
  /** LOD crossfade distance bands, metres. */
  lods: [[number, number], [number, number]];
  /** Preview height when shown alone via ?plant=, metres. */
  specimenHeight: number;
  /** Colour forms matching real California underwater photographs. */
  morphs: PlantMorph[];
  /** Family-specific structural parameters. */
  form: Record<string, number>;
}

const LONG_LODS: PlantData["lods"] = [
  [4.5, 6.2],
  [18, 24],
];

const SHORT_LODS: PlantData["lods"] = [
  [7, 10],
  [18, 23],
];

export const PLANTS: readonly PlantData[] = [
  {
    id: "macrocystis-pyrifera",
    name: "Giant Kelp",
    scientificName: "Macrocystis pyrifera",
    kind: "kelp",
    family: "giantKelp",
    seed: "Macrocystis pyrifera",
    habitat: {
      minDepth: 3.5,
      maxDepth: 24,
      normalY: [-0.05, 1.01],
      reachesSurface: true,
    },
    size: [0.95, 1.45],
    spacing: 0.9,
    count: 680,
    sway: 1.0,
    flutter: 0.07,
    give: 1.15,
    variants: 3,
    lods: LONG_LODS,
    specimenHeight: 3.8,
    // Deep dark brown-olive so columns silhouette dramatically against bright teal water; glows amber when backlit.
    morphs: [
      { blade: "#4a3811", stem: "#2b2009", bladder: "#6d551a" },
      { blade: "#3f3310", stem: "#241d08", bladder: "#604d17" },
      { blade: "#543c12", stem: "#30220a", bladder: "#785a1c" },
      { blade: "#382f0e", stem: "#201a07", bladder: "#544515" },
    ],
    form: {
      stipes: 11,
      bladesPerStipe: 40,
      // Real Macrocystis pyrifera blades: 30-80 cm long, 5-15 cm wide.
      bladeLen: 0.62,
      bladeWidth: 0.125,
      canopyLen: 6.0,
      canopyBlades: 22,
      holdfastRadius: 0.48,
      holdfastHeight: 0.36,
    },
  },
  {
    id: "nereocystis-luetkeana",
    name: "Bull Kelp",
    scientificName: "Nereocystis luetkeana",
    kind: "kelp",
    family: "bullKelp",
    seed: "Nereocystis luetkeana",
    habitat: {
      minDepth: 4,
      maxDepth: 20,
      normalY: [0.15, 1.01],
      reachesSurface: true,
    },
    size: [0.9, 1.25],
    spacing: 2.4,
    count: 46,
    sway: 1.2,
    flutter: 0.11,
    give: 1.2,
    variants: 2,
    lods: LONG_LODS,
    specimenHeight: 3.4,
    morphs: [
      { blade: "#634814", stem: "#4c3810", bladder: "#87691f" },
      { blade: "#554012", stem: "#3f300e", bladder: "#755b1b" },
    ],
    form: {
      straps: 18,
      strapLen: 2.9,
      strapWidth: 0.085,
      bulbRadius: 0.12,
      holdfastRadius: 0.25,
    },
  },
  {
    id: "pterygophora-californica",
    name: "Stalked Kelp",
    scientificName: "Pterygophora californica",
    kind: "algae",
    family: "stalkedKelp",
    seed: "Pterygophora californica",
    habitat: {
      minDepth: 4.5,
      maxDepth: 22,
      normalY: [0.4, 1.01],
    },
    size: [0.95, 1.55],
    spacing: 0.95,
    count: 190,
    sway: 0.28,
    flutter: 0.055,
    give: 0.75,
    variants: 3,
    lods: SHORT_LODS,
    specimenHeight: 1.35,
    morphs: [
      { blade: "#5c4216", stem: "#2f220c" },
      { blade: "#4e3b14", stem: "#291e0a" },
      { blade: "#684818", stem: "#36260d" },
    ],
    form: {
      blades: 14,
      bladeLen: 0.96,
      bladeWidth: 0.135,
      stipeRadius: 0.028,
    },
  },
  {
    id: "egregia-menziesii",
    name: "Feather Boa Kelp",
    scientificName: "Egregia menziesii",
    kind: "algae",
    family: "featherBoa",
    seed: "Egregia menziesii",
    habitat: {
      minDepth: 3.5,
      maxDepth: 14,
      normalY: [0.25, 1.01],
    },
    size: [1.2, 2.2],
    spacing: 1.35,
    count: 115,
    sway: 0.6,
    flutter: 0.075,
    give: 1.0,
    variants: 2,
    lods: SHORT_LODS,
    specimenHeight: 1.7,
    morphs: [
      { blade: "#574616", stem: "#33280c", bladder: "#786320" },
      { blade: "#493e14", stem: "#2b230b", bladder: "#68581c" },
    ],
    form: {
      fronds: 3,
      bladelets: 30,
      bladeletLen: 0.19,
    },
  },
  {
    id: "phyllospadix-scouleri",
    name: "Scouler's Surfgrass",
    scientificName: "Phyllospadix scouleri",
    kind: "seagrass",
    family: "seagrass",
    seed: "Phyllospadix scouleri",
    habitat: {
      minDepth: 3.5,
      maxDepth: 12.5,
      normalY: [0.5, 1.01],
    },
    size: [0.48, 0.95],
    spacing: 0.45,
    count: 340,
    sway: 0.72,
    flutter: 0.065,
    give: 0.9,
    variants: 3,
    lods: SHORT_LODS,
    specimenHeight: 0.78,
    // Deep, natural coastal emerald-olive (not neon green).
    morphs: [
      { blade: "#1a4224", stem: "#122e19" },
      { blade: "#224c28", stem: "#16331b" },
      { blade: "#173820", stem: "#0f2616" },
    ],
    form: {
      blades: 46,
      bladeWidth: 0.011,
      spread: 0.28,
    },
  },
];

export const plantIndex = (id: string): number =>
  PLANTS.findIndex((p) => p.id === id);

/** Matches ?plant=<name> by id, common/scientific name, or family/kind among plants listed by the site. */
export function findPlant(listedIds: Set<string>, param: string): number {
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  const q = plain(param);
  if (!q) return -1;
  const match = (test: (p: PlantData) => boolean) =>
    PLANTS.findIndex(
      (p) => (listedIds.size === 0 || listedIds.has(p.id)) && test(p),
    );
  for (const test of [
    (p: PlantData) => plain(p.id) === q,
    (p: PlantData) =>
      plain(p.name).includes(q) || plain(p.scientificName).includes(q),
    (p: PlantData) => plain(p.family).includes(q) || plain(p.kind).includes(q),
  ]) {
    const i = match(test);
    if (i >= 0) return i;
  }
  return -1;
}
