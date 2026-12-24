// Species of hard coral, cup coral, anemone, sponge, black and whip coral, hydroid and turf, as plain data. No
// functions and no shader code, so this can move to JSON later. Lengths are fractions of a piece's size. Colours
// are sRGB hex: `trunk` is the body, `polyp` the tips, mouths or edges. Which species were recorded at Richelieu
// Rock comes from catalogue/richelieu-rock/ (iNaturalist, CC BY-NC 4.0); the others are family looks.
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
  | "turf";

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
    cell: 0.006,
    morphs: morphs(
      ["#a89660", "#6c5c32"],
      ["#96809c", "#564468"],
      ["#8a9066", "#48522e"],
    ),
    form: { lump: 0.34, height: 0.4 },
  }),
  species({
    id: "dipsastraea",
    approximate: true,
    name: "Honeycomb Coral",
    scientificName: "Dipsastraea sp.",
    kind: "hard-coral",
    family: "massive",
    cell: 0.022,
    morphs: morphs(
      ["#8fae78", "#7c5c3c"],
      ["#c4b888", "#554a26"],
      ["#8ab0a0", "#6a4438"],
    ),
    form: { lump: 0.1, height: 0.38 },
  }),
  species({
    id: "acropora-table",
    approximate: true,
    name: "Table Coral",
    scientificName: "Acropora sp.",
    kind: "hard-coral",
    family: "table",
    scale: 1.3,
    variants: 2,
    morphs: morphs(
      ["#d8caa0", "#6e5c36"],
      ["#c4d2ac", "#526430"],
      ["#d4bccc", "#6c4a56"],
    ),
  }),
  species({
    id: "pocillopora",
    approximate: true,
    name: "Cauliflower Coral",
    scientificName: "Pocillopora sp.",
    kind: "hard-coral",
    family: "branching",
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
];
