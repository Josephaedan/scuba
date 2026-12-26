// The growth roster: every species that is drawn, the family that builds it, and which species a placed piece of
// growth is. A species is found by its place in the list.
import type { Site } from "../config/parse";
import { hex } from "../maths/colour";
import { Anemone } from "./anemone";
import {
  Bubble,
  Candelabra,
  Fingers,
  Harp,
  Hillocks,
  Knobs,
  Mushroom,
  Ridges,
} from "./recorded";
import { CupCluster, CupTree } from "./cup";
import { Gorgonian } from "./gorgonian";
import type { ReefFamily } from "./family";
import { BlackCoral, Hydroid, Turf, Whip } from "./feathery";
import type { Growth } from "./place";
import { REEF, type Family, type ReefData } from "./reefspecies";
import { SeaFan } from "./seafan";
import { SoftCoral } from "./softcoral";
import { Barrel, LumpySponge, Sheet, Tube } from "./sponge";
import {
  ANNELLA,
  ACANTHOGORGIA,
  ANTHOGORGIA,
  DENDRONEPHTHYA,
  MELITHAEA,
  SCLERONEPHTHYA,
  type CoralData,
  type Habitat,
  type Kind,
} from "./species";
import { Branching, Crusting, Massive, Plate, Table } from "./stony";

const FAMILIES: Record<Family, new (data: ReefData) => ReefFamily> = {
  anemone: Anemone,
  massive: Massive,
  table: Table,
  branching: Branching,
  plate: Plate,
  crust: Crusting,
  cupTree: CupTree,
  cupCluster: CupCluster,
  barrel: Barrel,
  tube: Tube,
  sponge: Sheet,
  lumpySponge: LumpySponge,
  blackCoral: BlackCoral,
  whip: Whip,
  hydroid: Hydroid,
  turf: Turf,
  bubble: Bubble,
  mushroom: Mushroom,
  harp: Harp,
  candelabra: Candelabra,
  fingers: Fingers,
  knobs: Knobs,
  ridges: Ridges,
  hillocks: Hillocks,
  gorgonian: Gorgonian,
};

/** Soft corals and sea fans, drawn with painted textures. */
export const SOFT = [
  new SoftCoral(DENDRONEPHTHYA),
  new SeaFan(ANNELLA),
  new SeaFan(ANTHOGORGIA),
  new SoftCoral(SCLERONEPHTHYA),
  new SeaFan(MELITHAEA),
  new SeaFan(ACANTHOGORGIA),
] as const;

export const SPECIES: readonly ((typeof SOFT)[number] | ReefFamily)[] = [
  ...SOFT,
  ...REEF.map((d) => new FAMILIES[d.family](d)),
];

/** A species' place in the list. */
export function speciesIndex(id: string): number {
  const i = SPECIES.findIndex((s) => s.data.id === id);
  if (i < 0) throw new Error(`no growth species "${id}"`);
  return i;
}

/** A fixed number from a position, so each individual keeps its species, shape and tint. */
export const hash = (p: number[], k: number): number => {
  const x =
    Math.sin(p[0] * 127.1 + p[1] * 311.7 + p[2] * 74.7 + k) * 43758.5453;
  return x - Math.floor(x);
};

/** Whether a species takes this place, by its light: `sun` is how much of the sun reaches it, 0 to 1. */
export function suits({ light }: Habitat, p: number[], sun: number): boolean {
  return !light || hash(p, 9) < light[0] + (light[1] - light[0]) * sun;
}

/** A choice from [species id, share] pairs, by a number from 0 to 1. The shares add up to 1. */
function choose(x: number, shares: [string, number][]): number {
  for (const [id, share] of shares)
    if ((x -= share) < 0) return speciesIndex(id);
  return speciesIndex(shares[0][0]);
}

const green = hex("#1f3a24").join();

/**
 * The species of a placed piece. The prototype placed six kinds; the last four of them (anemones, hard coral, sun
 * coral and turf) are now several species each, told apart by where a piece is, so nothing is moved or drawn anew.
 * Pieces added later carry their species.
 */
export function speciesOf(o: Growth): number {
  if (o.sp !== undefined) return o.sp;
  const x = hash(o.p, 7);
  switch (o.k) {
    case 0:
      return 0;
    case 1:
      return 1;
    case 2:
      return choose(x, [
        ["radianthus-magnifica", 0.75],
        ["heteractis-aurora", 0.25],
      ]);
    case 3:
      // a table needs ground near enough level
      return choose(x, [
        ["porites", 0.2],
        ["dipsastraea", 0.17],
        [o.u[1] > 0.88 ? "acropora-table" : "encrusting-coral", 0.14],
        ["pocillopora", 0.21],
        ["pavona-explanulata", 0.16],
        ["encrusting-coral", 0.12],
      ]);
    case 4:
      // the green ones of the prototype are the black sun coral, the orange ones the cup corals
      return o.c.join() === green
        ? speciesIndex("tubastraea-micranthus")
        : choose(x, [
            ["tubastraea-coccinea", 0.65],
            ["tubastraea-violacea", 0.35],
          ]);
    default:
      return choose(x, [
        ["turf", 0.8],
        ["monanchora-clathrata", 0.08],
        ["encrusting-coral", 0.07],
        ["hydroid", 0.05],
      ]);
  }
}

/** The further shapes a species has for wrecks alone. */
export const wreckShapes = (sp: number): number => {
  const { data } = SPECIES[sp];
  return "family" in data ? (data.wreckVariants ?? 0) : 0;
};

/** Which of its species' shapes a piece has: only where it is decides. */
export const variantOf = (p: Growth, sp: number): number => {
  const { variants } = SPECIES[sp].data,
    own = p.mute === undefined ? 0 : wreckShapes(sp);
  return own
    ? variants + Math.floor(hash(p.p, 1) * own)
    : Math.floor(hash(p.p, 1) * variants);
};

/** The colour form of a piece: soft corals and fans carry it as their colour. */
export function morphOf(o: Growth, sp: number): number {
  if (o.morph !== undefined) return o.morph;
  const { morphs } = SPECIES[sp].data,
    colour = o.c.join();
  if (sp < SOFT.length)
    return Math.max(
      0,
      morphs.findIndex((m) => hex(m.polyp).join() === colour),
    );
  // the prototype's anemones were tan or purple
  if (SPECIES[sp].data.kind === "anemone" && o.k === 2)
    return (
      (colour === hex("#a98fc0").join() ? 2 : 0) + (hash(o.p, 4) < 0.5 ? 0 : 1)
    );
  return Math.floor(hash(o.p, 4) * morphs.length);
}

export interface CoralEntry {
  name: string;
  scientificName: string;
  records: number;
  approximate: boolean;
  /** The colour forms the site records, by their place in the species' list. */
  morphs?: number[];
}

/** Soft corals and sea fans grow, and are named, only where the site lists them by id. */
const byIdOnly = (kind: Kind): boolean =>
  kind === "soft-coral" || kind === "sea-fan";

/**
 * The site's entry for a species: the one with its id, or else, for the other kinds, the species' own name where
 * the site lists a coral of its kind. Turf is in no site list.
 */
export function siteCoral(site: Site, sp: number): CoralEntry | undefined {
  const { data } = SPECIES[sp],
    own = site.corals?.find((c) => c.id === data.id);
  if (own)
    return {
      name: own.name,
      scientificName: own.scientificName,
      records: own.records ?? 0,
      approximate: !!data.approximate,
      morphs: own.morphs,
    };
  if (
    byIdOnly(data.kind) ||
    ("listedOnly" in data && data.listedOnly) ||
    !site.corals?.some((c) => c.kind === data.kind)
  )
    return undefined;
  return {
    name: data.name,
    scientificName: data.scientificName,
    records: 0,
    approximate: true,
  };
}

/** Whether a species grows on this site at all. */
/** How much of a species' kind the site asks for. */
export function amount(site: Site, sp: number): number {
  return Number(
    site.growth?.[SPECIES[sp].data.kind as keyof NonNullable<Site["growth"]>] ??
      1,
  );
}

export const grows = (site: Site, sp: number): boolean =>
  !byIdOnly(SPECIES[sp].data.kind) || siteCoral(site, sp) !== undefined;

export type TimeSlot = "earlyMorning" | "afternoon" | "night";

/**
 * How far polyps are out, 0 closed to 1 open, by when a species feeds. A night feeder is not quite shut in the
 * early morning; a black or whip coral or a hydroid draws in a little by day, an anemone a little at night.
 */
const NIGHT_FEEDER: Record<TimeSlot, number> = {
  earlyMorning: 0.35,
  afternoon: 0.06,
  night: 1,
};
/** A sun coral's arms are longer, and show sooner. */
const NIGHT_SUN_CORAL: Record<TimeSlot, number> = {
  earlyMorning: 0.49,
  afternoon: 0.08,
  night: 1,
};
const DAY_FEEDER: Record<TimeSlot, number> = {
  earlyMorning: 1,
  afternoon: 1,
  night: 0.25,
};
const ANY_HOUR: Partial<Record<Kind, Record<TimeSlot, number>>> = {
  "black-coral": { earlyMorning: 0.85, afternoon: 0.55, night: 1 },
  "whip-coral": { earlyMorning: 0.85, afternoon: 0.6, night: 1 },
  anemone: { earlyMorning: 1, afternoon: 1, night: 0.82 },
  hydroid: { earlyMorning: 0.9, afternoon: 0.8, night: 1 },
};

export function openness({ kind, feeds }: CoralData, slot: TimeSlot): number {
  if (feeds?.at === "night")
    return (kind === "sun-coral" ? NIGHT_SUN_CORAL : NIGHT_FEEDER)[slot];
  if (feeds?.at === "day") return DAY_FEEDER[slot];
  return ANY_HOUR[kind]?.[slot] ?? 1;
}

/**
 * The species matching ?coral=<name>: by its id, part of its common or scientific name, or its family, among those
 * the site lists, and turf. An exact id shows any species, listed or not. -1 if none.
 */
export function findCoral(site: Site, param: string): number {
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, ""),
    q = plain(param);
  if (!q) return -1;
  const names = SPECIES.map((s, i) => {
    const e =
      siteCoral(site, i) ??
      (s.data.kind === "turf" || plain(s.data.id) === q ? s.data : undefined);
    return e && [s.data.id, e.name, e.scientificName, s.family].map(plain);
  });
  for (const test of [
    (n: string[]) => n[0] === q,
    (n: string[]) => n[1].includes(q) || n[2].includes(q),
    (n: string[]) => n[3].includes(q),
  ]) {
    const i = names.findIndex((n) => n && test(n));
    if (i >= 0) return i;
  }
  return -1;
}
