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
  [12, 16],
  [26, 32],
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
      minDepth: 4.0,
      maxDepth: 24,
      normalY: [0.05, 1.01],
      reachesSurface: true,
    },
    size: [0.9, 1.3],
    spacing: 2.0,
    count: 230,
    sway: 1.0,
    flutter: 0.12,
    give: 1.15,
    variants: 3,
    lods: LONG_LODS,
    specimenHeight: 3.4,
    morphs: [
      { blade: "#b58926", stem: "#634c18", bladder: "#cfa93a" },
      { blade: "#a67e22", stem: "#594516", bladder: "#c49f35" },
      { blade: "#c2922a", stem: "#6b4e1a", bladder: "#d8b240" },
      { blade: "#947420", stem: "#4e3f14", bladder: "#b49430" },
    ],
    form: {
      stipes: 5,
      bladesPerStipe: 18,
      bladeLen: 0.82,
      bladeWidth: 0.135,
      canopyBlades: 14,
      holdfastRadius: 0.44,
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
    size: [0.85, 1.25],
    spacing: 2.6,
    count: 48,
    sway: 1.25,
    flutter: 0.14,
    give: 1.2,
    variants: 2,
    lods: LONG_LODS,
    specimenHeight: 3.2,
    morphs: [
      { blade: "#a87e24", stem: "#7c5f1e", bladder: "#c8a23a" },
      { blade: "#947020", stem: "#6c541b", bladder: "#b69234" },
    ],
    form: {
      straps: 16,
      strapLen: 2.5,
      strapWidth: 0.075,
      bulbRadius: 0.125,
      holdfastRadius: 0.24,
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
      normalY: [0.45, 1.01],
    },
    size: [0.85, 1.45],
    spacing: 1.0,
    count: 180,
    sway: 0.32,
    flutter: 0.075,
    give: 0.75,
    variants: 3,
    lods: SHORT_LODS,
    specimenHeight: 1.25,
    morphs: [
      { blade: "#946f24", stem: "#4a3615" },
      { blade: "#806220", stem: "#413012" },
      { blade: "#a37828", stem: "#523a16" },
    ],
    form: {
      blades: 9,
      bladeLen: 0.78,
      bladeWidth: 0.1,
      stipeRadius: 0.026,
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
    size: [1.1, 2.2],
    spacing: 1.4,
    count: 110,
    sway: 0.65,
    flutter: 0.11,
    give: 1.0,
    variants: 2,
    lods: SHORT_LODS,
    specimenHeight: 1.65,
    morphs: [
      { blade: "#8c7424", stem: "#4d3c12", bladder: "#ad9632" },
      { blade: "#786920", stem: "#403410", bladder: "#99882c" },
    ],
    form: {
      fronds: 3,
      bladelets: 28,
      bladeletLen: 0.18,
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
      normalY: [0.55, 1.01],
    },
    size: [0.45, 0.9],
    spacing: 0.55,
    count: 260,
    sway: 0.75,
    flutter: 0.09,
    give: 0.9,
    variants: 3,
    lods: SHORT_LODS,
    specimenHeight: 0.72,
    morphs: [
      { blade: "#2c7a36", stem: "#1e4f24" },
      { blade: "#3b8a3b", stem: "#245925" },
      { blade: "#296b34", stem: "#1b4522" },
    ],
    form: {
      blades: 26,
      bladeWidth: 0.022,
      spread: 0.24,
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
