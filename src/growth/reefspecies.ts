// Species of hard coral, cup coral, anemone, sponge, black and whip coral, hydroid and turf, as plain data. No
// functions and no shader code, so this can move to JSON later. Lengths are fractions of a piece's size. Colours
// are sRGB hex: `trunk` is the body, `polyp` the tips, mouths or edges. Which species were recorded at Richelieu
// Rock comes from catalogue/richelieu-rock/ (iNaturalist, CC BY-NC 4.0); the others are family looks.
import {
  ACROPORA,
  ANEMONE,
  BY_GUESS,
  DIPSASTRAEA,
  HYDNOPHORA,
  MONTIPORA,
  PAVONA,
  PAVONA_EXPLANULATA,
  POCILLOPORA,
  PORITES,
  SUN_CORAL,
} from "./feeding";
import type { CoralData } from "./species";

export interface ReefData extends CoralData {
  /** The family class that builds it. */
  family: Family;
  /** Its own stirring, apart from the surge: a tentacle or frond tip moves about this far. */
  wave: number;
  /** Its mesh is built this much larger than a unit: how far it spreads beyond its placed size. */
  scale: number;
  /** Lies along the rock under it, whatever way the piece is turned up. */
  hug?: boolean;
  /** Only grows and is counted on sites that explicitly list it by `id` in `site.corals`. */
  listedOnly?: boolean;
  /** Further shapes, numbered after the rest, that only a wreck's pieces take. */
  wreckVariants?: number;
  /** Corallite spacing on a stony coral, metres. */
  cell?: number;
  form: Record<string, number>;
}

export type Family =
  | "anemone"
  | "massive"
  | "table"
  | "branching"
  | "plate"
  | "crust"
  | "cupTree"
  | "cupCluster"
  | "barrel"
  | "tube"
  | "sponge"
  | "lumpySponge"
  | "blackCoral"
  | "whip"
  | "hydroid"
  | "turf"
  | "bubble"
  | "mushroom"
  | "harp"
  | "candelabra"
  | "fingers"
  | "knobs"
  | "ridges"
  | "hillocks"
  | "gorgonian";

const near: ReefData["lods"] = [
  [2.85, 3.15],
  [7.5, 8],
];

/** The fields most species share. */
const base = {
  seed: "",
  lods: near,
  sway: 0,
  wave: 0,
  scale: 1,
  variants: 3,
  size: [0.5, 1] as [number, number],
  habitat: {
    minDepth: 0,
    normalY: [-1, 1.01] as [number, number],
    sunShade: [1, 1] as [number, number],
  },
  form: {},
};

const species = (
  s: Pick<
    ReefData,
    "id" | "name" | "scientificName" | "kind" | "family" | "morphs"
  > &
    Partial<ReefData>,
): ReefData => ({ ...base, ...s, seed: s.scientificName });

const morphs = (...pairs: [string, string][]) =>
  pairs.map(([polyp, trunk]) => ({ polyp, trunk }));

export const REEF: ReefData[] = [
  // ---- anemones ----
  species({
    id: "radianthus-magnifica",
    name: "Magnificent Sea Anemone",
    scientificName: "Radianthus magnifica",
    kind: "anemone",
    family: "anemone",
    feeds: ANEMONE,
    sway: 0.04,
    wave: 0.05,
    // the first two are chosen by the tan pieces of the prototype's growth list, the last two by the purple
    morphs: morphs(
      ["#b8964e", "#8e3c50"],
      ["#a88a30", "#6e3c8a"],
      ["#9a7cb8", "#8a2f62"],
      ["#7a78a8", "#2f6a72"],
    ),
    form: {
      tentacles: 340,
      length: 0.22,
      thick: 0.019,
      disc: 0.36,
      column: 0.27,
      beads: 0,
      curl: 1.15,
    },
  }),
  species({
    id: "heteractis-aurora",
    name: "Beaded Sea Anemone",
    scientificName: "Heteractis aurora",
    kind: "anemone",
    family: "anemone",
    feeds: ANEMONE,
    variants: 2,
    sway: 0.025,
    wave: 0.03,
    morphs: morphs(
      ["#b0a486", "#6e5844"],
      ["#968a68", "#54424e"],
      ["#a294b0", "#58486c"],
      ["#8c987a", "#404c3a"],
    ),
    form: {
      tentacles: 140,
      length: 0.27,
      thick: 0.017,
      disc: 0.4,
      column: 0.23,
      beads: 1,
      curl: 0.8,
    },
  }),
  // ---- cup and sun corals ----
  species({
    id: "tubastraea-micranthus",
    name: "Black Sun Coral",
    scientificName: "Tubastraea micranthus",
    kind: "sun-coral",
    family: "cupTree",
    feeds: SUN_CORAL,
    sway: 0.008,
    wave: 0.008,
    morphs: morphs(
      ["#e0b040", "#2e5c30"],
      ["#c0a838", "#4a5a22"],
      ["#e09838", "#3a4c2a"],
    ),
    form: { height: 0.34, cups: 1 },
  }),
  species({
    id: "tubastraea-coccinea",
    name: "Orange Cup Coral",
    scientificName: "Tubastraea coccinea",
    kind: "sun-coral",
    family: "cupCluster",
    feeds: SUN_CORAL,
    wave: 0.012,
    morphs: morphs(["#ffc41c", "#e2662a"], ["#ffae10", "#d44434"]),
    form: { cups: 36, tube: 0.11, radius: 0.038 },
  }),
  species({
    id: "tubastraea-violacea",
    name: "Violet Cup Coral",
    scientificName: "Tubastraea violacea",
    kind: "sun-coral",
    family: "cupCluster",
    feeds: SUN_CORAL,
    wave: 0.012,
    morphs: morphs(["#f2cc3c", "#d87890"], ["#f6d662", "#c45472"]),
    form: { cups: 24, tube: 0.16, radius: 0.036 },
  }),
  // ---- hard corals ----
  species({
    id: "porites",
    approximate: true,
    name: "Massive Coral",
    scientificName: "Porites sp.",
    kind: "hard-coral",
    family: "massive",
    feeds: PORITES,
    cell: 0.006,
    morphs: morphs(
      ["#b4a678", "#6e6040"],
      ["#a88ca8", "#66526e"],
      ["#94987a", "#525a40"],
    ),
    form: { lump: 0.55, height: 0.42, sharp: 8, lobes: 12 },
  }),
  species({
    id: "dipsastraea",
    approximate: true,
    name: "Honeycomb Coral",
    scientificName: "Dipsastraea sp.",
    kind: "hard-coral",
    family: "massive",
    feeds: DIPSASTRAEA,
    cell: 0.022,
    morphs: morphs(
      ["#8fae78", "#7c5c3c"],
      ["#c4b888", "#554a26"],
      ["#8ab0a0", "#6a4438"],
    ),
    form: { lump: 0.1, height: 0.38, sharp: 12, lobes: 11 },
  }),
  // Placed only where a wreck asks for coral cover (growth/wreck). Ahead of the species that stands for its
  // family, and named only where a site lists it.
  species({
    id: "sarcophyton",
    listedOnly: true,
    approximate: true,
    name: "Toadstool Leather Coral",
    scientificName: "Sarcophyton sp.",
    kind: "soft-coral",
    family: "table",
    feeds: BY_GUESS.any,
    variants: 3,
    sway: 0.012,
    morphs: morphs(
      ["#dcc48a", "#8a7440"],
      ["#c8b46c", "#6c602c"],
      ["#d4ccae", "#807456"],
    ),
    form: { folds: 6 },
  }),
  species({
    id: "acropora-table",
    approximate: true,
    name: "Table Coral",
    scientificName: "Acropora sp.",
    kind: "hard-coral",
    family: "table",
    feeds: ACROPORA,
    scale: 1.3,
    variants: 2,
    morphs: morphs(
      ["#d8caa0", "#6e5c36"],
      ["#c4d2ac", "#526430"],
      ["#d4bccc", "#6c4a56"],
    ),
  }),
  species({
    id: "acropora-staghorn",
    listedOnly: true,
    approximate: true,
    name: "Staghorn Coral",
    scientificName: "Acropora sp.",
    kind: "hard-coral",
    family: "branching",
    feeds: ACROPORA,
    variants: 3,
    morphs: morphs(
      ["#e4d8ac", "#7a6432"],
      ["#d0d098", "#5c6430"],
      ["#c8b8a8", "#665250"],
    ),
    form: { thicket: 1 },
  }),
  species({
    id: "pocillopora",
    approximate: true,
    name: "Cauliflower Coral",
    scientificName: "Pocillopora sp.",
    kind: "hard-coral",
    family: "branching",
    feeds: POCILLOPORA,
    morphs: morphs(
      ["#d89cac", "#984460"],
      ["#b4a0c8", "#60487a"],
      ["#c0b490", "#766442"],
    ),
  }),
  species({
    id: "pavona-explanulata",
    name: "Leaf Coral",
    scientificName: "Pavona explanulata",
    kind: "hard-coral",
    family: "plate",
    feeds: PAVONA_EXPLANULATA,
    scale: 1.15,
    cell: 0.012,
    morphs: morphs(
      ["#dcbc7c", "#7a5024"],
      ["#c2ba72", "#63561f"],
      ["#c8a48c", "#6e4236"],
    ),
  }),
  species({
    id: "encrusting-coral",
    approximate: true,
    name: "Encrusting Coral",
    scientificName: "Montipora sp.",
    kind: "hard-coral",
    family: "crust",
    feeds: MONTIPORA,
    hug: true,
    scale: 1.3,
    cell: 0.008,
    morphs: morphs(
      ["#a4b878", "#4c592c"],
      ["#c49c74", "#744434"],
      ["#aca4c4", "#4e4466"],
      ["#b8b088", "#66603a"],
    ),
  }),
  // ---- sponges ----
  species({
    id: "xestospongia-testudinaria",
    name: "Giant Barrel Sponge",
    scientificName: "Xestospongia testudinaria",
    kind: "sponge",
    family: "barrel",
    variants: 2,
    size: [0.45, 1.15],
    habitat: {
      minDepth: 12,
      normalY: [0.55, 1.01],
      sunShade: [1, 1],
      light: [0.5, 1],
    },
    morphs: morphs(
      ["#c08088", "#7c3830"],
      ["#ac8898", "#5c3e4a"],
      ["#b89478", "#7e5038"],
    ),
  }),
  species({
    id: "tube-sponge",
    approximate: true,
    name: "Tube Sponge",
    scientificName: "Haliclona sp.",
    kind: "sponge",
    family: "tube",
    size: [0.25, 0.7],
    sway: 0.012,
    habitat: {
      minDepth: 9,
      normalY: [-0.2, 1.01],
      sunShade: [1, 1],
      light: [1, 0.7],
    },
    morphs: morphs(
      ["#9c8cd4", "#56448e"],
      ["#e0c850", "#9c7c14"],
      ["#a4ccda", "#3e6a84"],
    ),
  }),
  species({
    id: "acanthella-cavernosa",
    name: "Cavernous Sponge",
    scientificName: "Acanthella cavernosa",
    kind: "sponge",
    family: "lumpySponge",
    size: [0.2, 0.5],
    habitat: {
      minDepth: 10,
      normalY: [-0.4, 1.01],
      sunShade: [1, 1],
      light: [1, 0.7],
    },
    morphs: morphs(
      ["#f6a426", "#dc5a10"],
      ["#ecc22c", "#c4800c"],
      ["#f08830", "#b8440e"],
    ),
  }),
  species({
    id: "monanchora-clathrata",
    name: "Red Encrusting Sponge",
    scientificName: "Monanchora clathrata",
    kind: "sponge",
    family: "sponge",
    hug: true,
    scale: 1.4,
    morphs: morphs(
      ["#f2a47c", "#bc2a18"],
      ["#ee7c64", "#96201e"],
      ["#f0b484", "#c25428"],
    ),
  }),
  // ---- black and whip corals, hydroids ----
  species({
    id: "antipathes",
    approximate: true,
    name: "Black Coral",
    scientificName: "Antipathes sp.",
    kind: "black-coral",
    family: "blackCoral",
    feeds: BY_GUESS.any,
    size: [0.5, 1.25],
    sway: 0.045,
    wave: 0.01,
    habitat: {
      minDepth: 16,
      normalY: [-0.7, 0.55],
      sunShade: [1, 1],
      light: [1, 0.3],
    },
    morphs: morphs(
      ["#a47838", "#24160a"],
      ["#6e7c34", "#161e0c"],
      ["#b4b2a0", "#242020"],
    ),
  }),
  species({
    id: "junceella",
    approximate: true,
    name: "Whip Coral",
    scientificName: "Junceella sp.",
    kind: "whip-coral",
    family: "whip",
    feeds: BY_GUESS.any,
    size: [0.6, 1.5],
    sway: 0.16,
    wave: 0.015,
    habitat: {
      minDepth: 13,
      normalY: [-0.5, 0.75],
      sunShade: [1, 1],
      light: [1, 0.5],
    },
    morphs: morphs(
      ["#f4ecdc", "#c4b494"],
      ["#f0764e", "#a42c18"],
      ["#eed04c", "#a27610"],
    ),
  }),
  species({
    id: "hydroid",
    approximate: true,
    name: "Stinging Hydroid",
    scientificName: "Aglaophenia sp.",
    kind: "hydroid",
    family: "hydroid",
    feeds: BY_GUESS.any,
    hug: true,
    sway: 0.14,
    wave: 0.03,
    scale: 1.1,
    morphs: morphs(
      ["#f2ecda", "#8a6e3c"],
      ["#dcca6c", "#76561c"],
      ["#e4e0d4", "#4e4438"],
    ),
  }),
  species({
    id: "turf",
    approximate: true,
    name: "Turf Algae",
    scientificName: "mixed algae",
    kind: "turf",
    family: "turf",
    hug: true,
    variants: 4,
    wreckVariants: 3,
    sway: 0.05,
    wave: 0.025,
    scale: 1.15,
    lods: [
      [2.85, 3.15],
      [6, 6.5],
    ],
    morphs: morphs(
      ["#7c7c38", "#46481e"],
      ["#8a6636", "#50361c"],
      ["#8e5056", "#562c32"],
      ["#668050", "#32482a"],
      ["#827a62", "#48422f"],
    ),
  }),
  // ---- recorded here besides those above: placed last, from their own stream ----
  species({
    id: "entacmaea-quadricolor",
    name: "Bubble-tip Anemone",
    scientificName: "Entacmaea quadricolor",
    kind: "anemone",
    family: "bubble",
    feeds: ANEMONE,
    size: [0.35, 0.7],
    variants: 2,
    sway: 0.03,
    wave: 0.035,
    habitat: {
      minDepth: 7,
      normalY: [0.55, 1.01],
      sunShade: [1, 1],
      light: [0.5, 1],
    },
    morphs: morphs(
      ["#c8845c", "#7a4a34"],
      ["#9aa070", "#5a5a36"],
      ["#b8645c", "#6a2c30"],
    ),
    form: { tentacles: 150, length: 0.25, thick: 0.02, disc: 0.34 },
  }),
  species({
    id: "stichodactyla-mertensii",
    name: "Mertens' Carpet Anemone",
    scientificName: "Stichodactyla mertensii",
    kind: "anemone",
    family: "anemone",
    feeds: ANEMONE,
    size: [0.55, 1],
    variants: 2,
    sway: 0.012,
    wave: 0.01,
    habitat: {
      minDepth: 7,
      normalY: [0.7, 1.01],
      sunShade: [1, 1],
      light: [0.5, 1],
    },
    morphs: morphs(
      ["#8c8a5c", "#c8b4a0"],
      ["#8a7460", "#bca89c"],
      ["#6e8468", "#b4b09c"],
    ),
    form: {
      tentacles: 850,
      length: 0.055,
      thick: 0.012,
      disc: 0.52,
      column: 0.1,
      beads: 0,
      curl: 0.4,
      fold: 2,
    },
  }),
  species({
    id: "rhodactis-rhodostoma",
    name: "Mushroom Anemone",
    scientificName: "Rhodactis rhodostoma",
    kind: "anemone",
    family: "mushroom",
    feeds: BY_GUESS.any,
    size: [0.25, 0.55],
    variants: 2,
    sway: 0.01,
    wave: 0.012,
    habitat: { minDepth: 7, normalY: [0.3, 1.01], sunShade: [1, 1] },
    morphs: morphs(
      ["#7c8c5c", "#4c5c38"],
      ["#8a6c50", "#54402e"],
      ["#6c7a70", "#3c4844"],
    ),
  }),
  species({
    id: "parasphaerasclera",
    approximate: true,
    name: "Finger Leather Coral",
    scientificName: "Parasphaerasclera sp.",
    kind: "soft-coral",
    family: "fingers",
    feeds: BY_GUESS.any,
    size: [0.2, 0.42],
    variants: 2,
    sway: 0.05,
    wave: 0.008,
    habitat: {
      minDepth: 12,
      normalY: [-0.6, 0.7],
      sunShade: [1, 1],
      light: [1, 0.3],
    },
    morphs: morphs(
      ["#f8d040", "#e8740c"],
      ["#f4ece0", "#c4261c"],
      ["#f0a830", "#d85408"],
    ),
  }),
  species({
    id: "euplexaura",
    approximate: true,
    name: "Candelabra Sea Fan",
    scientificName: "Euplexaura sp.",
    kind: "sea-fan",
    family: "candelabra",
    feeds: BY_GUESS.any,
    size: [0.35, 0.8],
    variants: 2,
    sway: 0.06,
    wave: 0.012,
    habitat: {
      minDepth: 12,
      normalY: [-0.2, 1.01],
      sunShade: [1, 1],
      light: [1, 0.6],
    },
    morphs: morphs(
      ["#7c9cf0", "#20348c"],
      ["#e8a040", "#5c2430"],
      ["#c4a0e0", "#4c2c70"],
    ),
  }),
  species({
    id: "ctenocella-pectinata",
    name: "Harp Gorgonian",
    scientificName: "Ctenocella pectinata",
    kind: "sea-fan",
    family: "harp",
    feeds: BY_GUESS.any,
    size: [0.5, 1.1],
    variants: 2,
    sway: 0.05,
    wave: 0.008,
    habitat: {
      minDepth: 15,
      normalY: [0.2, 1.01],
      sunShade: [1, 1],
    },
    morphs: morphs(
      ["#e8d8c4", "#a82c1c"],
      ["#f4f0e8", "#c4b8a8"],
      ["#e0a878", "#7c1c20"],
    ),
  }),
  species({
    id: "pavona-maldivensis",
    approximate: true,
    name: "Knobbly Leaf Coral",
    scientificName: "Pavona maldivensis",
    kind: "hard-coral",
    family: "knobs",
    feeds: PAVONA,
    hug: true,
    scale: 1.15,
    cell: 0.014,
    size: [0.3, 0.7],
    variants: 2,
    habitat: { minDepth: 7, normalY: [0.2, 1.01], sunShade: [1, 1] },
    morphs: morphs(
      ["#c4c464", "#6c6a20"],
      ["#d0b878", "#785c2c"],
      ["#98a8a0", "#3c4c48"],
    ),
  }),
  species({
    id: "pavona-varians",
    approximate: true,
    name: "Corrugated Coral",
    scientificName: "Pavona varians",
    kind: "hard-coral",
    family: "ridges",
    feeds: PAVONA,
    hug: true,
    scale: 1.25,
    cell: 0.008,
    size: [0.3, 0.75],
    variants: 2,
    habitat: { minDepth: 7, normalY: [-0.3, 1.01], sunShade: [1, 1] },
    morphs: morphs(
      ["#d89850", "#7a4a3c"],
      ["#c8c4a0", "#666448"],
      ["#c8a458", "#7c5c1c"],
    ),
  }),
  species({
    id: "leptastrea",
    approximate: true,
    name: "Crust Star Coral",
    scientificName: "Leptastrea sp.",
    kind: "hard-coral",
    family: "crust",
    feeds: BY_GUESS.day,
    hug: true,
    scale: 1.2,
    cell: 0.015,
    size: [0.25, 0.65],
    variants: 2,
    habitat: { minDepth: 7, normalY: [-0.3, 1.01], sunShade: [1, 1] },
    morphs: morphs(
      ["#a8c060", "#7c4c24"],
      ["#d0ccc4", "#4a3a48"],
      ["#e06458", "#8c2428"],
    ),
  }),
  species({
    id: "hydnophora",
    approximate: true,
    name: "Horn Coral",
    scientificName: "Hydnophora sp.",
    kind: "hard-coral",
    family: "hillocks",
    feeds: HYDNOPHORA,
    hug: true,
    scale: 1.2,
    cell: 0.01,
    size: [0.3, 0.7],
    variants: 2,
    habitat: { minDepth: 7, normalY: [0, 1.01], sunShade: [1, 1] },
    morphs: morphs(
      ["#b8cc84", "#53682c"],
      ["#d4c49c", "#7a5c34"],
      ["#9cc4b0", "#2c6054"],
    ),
  }),
  species({
    id: "gardineroseris-planulata",
    approximate: true,
    name: "Honeycomb Plate Coral",
    scientificName: "Gardineroseris planulata",
    kind: "hard-coral",
    family: "massive",
    feeds: BY_GUESS.night,
    cell: 0.016,
    size: [0.35, 0.8],
    variants: 2,
    habitat: { minDepth: 8, normalY: [0.35, 1.01], sunShade: [1, 1] },
    morphs: morphs(
      ["#c08c48", "#6c4418"],
      ["#d8b884", "#7c5830"],
      ["#b0b470", "#4c5424"],
    ),
    form: { lump: 0.2, height: 0.36, sharp: 4, lobes: 9 },
  }),
  // ---- Whalers Cove (temperate kelp forest) ----
  species({
    id: "cribrinopsis-albopunctata",
    listedOnly: true,
    name: "White-spotted Rose Anemone",
    scientificName: "Cribrinopsis albopunctata",
    kind: "anemone",
    family: "anemone",
    feeds: ANEMONE,
    sway: 0.035,
    wave: 0.045,
    size: [0.22, 0.38],
    variants: 3,
    habitat: { minDepth: 3, normalY: [-0.45, 0.92], sunShade: [1, 1] },
    morphs: morphs(
      ["#f0d8d8", "#b2222c"],
      ["#e8a8a8", "#9e1c26"],
      ["#f4e8e2", "#c84048"],
    ),
    form: {
      tentacles: 160,
      length: 0.26,
      thick: 0.022,
      disc: 0.34,
      column: 0.3,
      beads: 0,
      curl: 0.95,
    },
  }),
  species({
    id: "urticina-piscivora",
    listedOnly: true,
    name: "Fish-eating Anemone",
    scientificName: "Urticina piscivora",
    kind: "anemone",
    family: "anemone",
    feeds: ANEMONE,
    sway: 0.04,
    wave: 0.05,
    size: [0.28, 0.48],
    variants: 3,
    habitat: { minDepth: 4, normalY: [-0.5, 0.85], sunShade: [1, 1] },
    morphs: morphs(
      ["#f4eeea", "#b8241e"],
      ["#f0d6dc", "#9e1b20"],
      ["#faeae4", "#c83226"],
    ),
    form: {
      tentacles: 210,
      length: 0.3,
      thick: 0.024,
      disc: 0.38,
      column: 0.32,
      beads: 0,
      curl: 1.05,
    },
  }),
  species({
    id: "balanophyllia-elegans",
    listedOnly: true,
    name: "Orange Cup Coral",
    scientificName: "Balanophyllia elegans",
    kind: "sun-coral",
    family: "cupCluster",
    feeds: SUN_CORAL,
    size: [0.09, 0.17],
    variants: 2,
    habitat: { minDepth: 4, normalY: [-0.6, 0.82], sunShade: [1, 1] },
    morphs: morphs(
      ["#ff6b14", "#c43e08"],
      ["#ff8820", "#d8500a"],
      ["#ffa028", "#cc480c"],
    ),
    form: { cups: 7, tube: 0.15, radius: 0.11 },
  }),
  species({
    id: "tethya-californiana",
    listedOnly: true,
    name: "California Puffball Sponge",
    scientificName: "Tethya californiana",
    kind: "sponge",
    family: "lumpySponge",
    size: [0.16, 0.28],
    variants: 3,
    habitat: { minDepth: 4, normalY: [-0.25, 0.96], sunShade: [1, 1] },
    morphs: morphs(
      ["#e88a1e", "#c46212"],
      ["#f0a428", "#cc7418"],
      ["#dc7016", "#a8480e"],
    ),
    form: { height: 0.62, lobes: 11, width: 0.42 },
  }),
  // ---- the Mediterranean gorgonians: `polyp` is the colour of the tips, `trunk` of the rest ----
  species({
    id: "paramuricea-clavata",
    listedOnly: true,
    approximate: true,
    name: "Red Gorgonian",
    scientificName: "Paramuricea clavata",
    kind: "sea-fan",
    family: "gorgonian",
    feeds: BY_GUESS.any,
    size: [0.35, 0.9],
    sway: 0.035,
    lods: [
      [2.85, 3.15],
      [9.7, 10.3],
    ],
    habitat: { minDepth: 10, normalY: [-0.6, 1.01], sunShade: [1, 1] },
    morphs: morphs(
      ["#8a2452", "#421034"],
      ["#e0c23a", "#46122e"],
      ["#8e2440", "#4c1228"],
    ),
    form: { planes: 3, mains: 7, width: 0.0072 },
  }),
  species({
    id: "eunicella-cavolini",
    listedOnly: true,
    approximate: true,
    name: "Yellow Gorgonian",
    scientificName: "Eunicella cavolini",
    kind: "sea-fan",
    family: "gorgonian",
    feeds: BY_GUESS.any,
    size: [0.25, 0.6],
    sway: 0.045,
    lods: [
      [2.85, 3.15],
      [9.7, 10.3],
    ],
    habitat: { minDepth: 8, normalY: [-0.6, 1.01], sunShade: [1, 1] },
    morphs: morphs(["#ecd458", "#b89024"], ["#e8c440", "#a87c1c"]),
    form: { planes: 2, mains: 5, width: 0.0054 },
  }),
];
