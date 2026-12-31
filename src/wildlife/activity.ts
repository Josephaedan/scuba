// Wildlife activity patterns (diurnal, nocturnal, crepuscular, cathemeral),
// family defaults, provenance tracking (source URL or guess: true), and
// species monthly weighting. Pure logic with no GPU or DOM dependency.
import type { Site, SiteSpecies } from "../config/parse";
import type { FamilyName, TimeSlot } from "../species/schema";
import { namedStream } from "../maths/random";

export type ActivityPattern =
  "diurnal" | "nocturnal" | "crepuscular" | "cathemeral";

export type WildlifeRole =
  "predator" | "reef" | "anemone" | "benthic" | "pelagic";

export type NightStyle = "rest" | "active" | "shelter" | "stay";

export interface ActivityConfig {
  pattern: ActivityPattern;
  slots?: {
    earlyMorning?: number;
    afternoon?: number;
    night?: number;
  };
  source?: string;
  guess?: true;
}

export interface ResolvedActivity {
  pattern: ActivityPattern;
  role: WildlifeRole;
  nightStyle: NightStyle;
  slots: Record<TimeSlot, number>;
  source?: string;
  guess?: true;
  /** True when this came from the species entry itself rather than family default. */
  fromEntry: boolean;
}

interface FamilyDefault {
  pattern: ActivityPattern;
  role: WildlifeRole;
  nightStyle: NightStyle;
  slots: Record<TimeSlot, number>;
  source?: string;
  guess?: true;
}

// Afternoon stays at 1.0 across families because the recorded site lists come mainly
// from daytime dives: nocturnal species stay sheltered close to rock by day (behaviour,
// not absence), so differences between slots come from behaviour first and absence second.
const SLOTS_BY_PATTERN: Record<ActivityPattern, Record<TimeSlot, number>> = {
  diurnal: { earlyMorning: 0.9, afternoon: 1.0, night: 0.78 },
  nocturnal: { earlyMorning: 0.7, afternoon: 1.0, night: 1.0 },
  crepuscular: { earlyMorning: 1.0, afternoon: 1.0, night: 0.45 },
  cathemeral: { earlyMorning: 0.95, afternoon: 1.0, night: 0.85 },
};

/**
 * When each family is active. A source is a page that states the habit for a member of the family (or for
 * the family itself). A habit that no page read here states is marked `guess: true`.
 */
export const FAMILY_ACTIVITY: Record<FamilyName, FamilyDefault> = {
  // --- Predators (actively patrol & hunt schools in early morning & twilight) ---
  jack: {
    pattern: "crepuscular",
    role: "predator",
    nightStyle: "shelter",
    slots: { earlyMorning: 1.0, afternoon: 1.0, night: 0.35 },
    guess: true,
  },
  remora: {
    pattern: "crepuscular",
    role: "predator",
    nightStyle: "shelter",
    slots: { earlyMorning: 1.0, afternoon: 1.0, night: 0.35 },
    guess: true,
  },
  barracuda: {
    pattern: "crepuscular",
    role: "predator",
    nightStyle: "shelter",
    slots: { earlyMorning: 1.0, afternoon: 1.0, night: 0.35 },
    guess: true,
  },
  shark: {
    pattern: "crepuscular",
    role: "predator",
    nightStyle: "shelter",
    slots: { earlyMorning: 1.0, afternoon: 1.0, night: 0.65 },
    guess: true,
  },
  grouper: {
    pattern: "crepuscular",
    role: "predator",
    nightStyle: "shelter",
    slots: { earlyMorning: 1.0, afternoon: 1.0, night: 0.4 },
    guess: true,
  },
  billfish: {
    pattern: "diurnal",
    role: "pelagic",
    nightStyle: "shelter",
    slots: { earlyMorning: 0.95, afternoon: 1.0, night: 0.25 },
    guess: true,
  },

  // --- Nocturnal reef fish & invertebrates (shelter near rock by day, forage at night) ---
  snapper: {
    pattern: "nocturnal",
    role: "predator",
    nightStyle: "active",
    slots: { earlyMorning: 0.85, afternoon: 1.0, night: 1.0 },
    source: "https://www.fishbase.se/summary/Lutjanus-monostigma.html",
  },
  squirrelfish: {
    pattern: "nocturnal",
    role: "reef",
    nightStyle: "active",
    slots: { earlyMorning: 0.65, afternoon: 1.0, night: 1.0 },
    source: "https://www.fishbase.se/summary/Myripristis-murdjan.html",
  },
  cardinalfish: {
    pattern: "nocturnal",
    role: "reef",
    nightStyle: "active",
    slots: { earlyMorning: 0.65, afternoon: 1.0, night: 1.0 },
    guess: true,
  },
  "sea-snake": {
    pattern: "cathemeral",
    role: "predator",
    nightStyle: "rest",
    slots: { earlyMorning: 0.95, afternoon: 1.0, night: 0.85 },
    guess: true,
  },
  moray: {
    pattern: "nocturnal",
    role: "predator",
    nightStyle: "active",
    slots: { earlyMorning: 0.75, afternoon: 1.0, night: 1.0 },
    guess: true,
  },
  porcupinefish: {
    pattern: "nocturnal",
    role: "reef",
    nightStyle: "active",
    slots: { earlyMorning: 0.65, afternoon: 1.0, night: 1.0 },
    source: "https://www.fishbase.se/summary/Diodon-holocanthus.html",
  },
  lionfish: {
    pattern: "nocturnal",
    role: "predator",
    nightStyle: "active",
    slots: { earlyMorning: 0.8, afternoon: 1.0, night: 1.0 },
    source: "https://www.fishbase.se/summary/Pterois-volitans.html",
  },
  urchin: {
    pattern: "nocturnal",
    role: "benthic",
    nightStyle: "active",
    slots: { earlyMorning: 0.75, afternoon: 1.0, night: 1.0 },
    source: "https://www.sealifebase.se/summary/Diadema-setosum.html",
  },
  "feather-star": {
    pattern: "nocturnal",
    role: "benthic",
    nightStyle: "active",
    slots: { earlyMorning: 0.75, afternoon: 1.0, night: 1.0 },
    guess: true,
  },
  "sea-squirt": {
    pattern: "cathemeral",
    role: "benthic",
    nightStyle: "active",
    slots: { earlyMorning: 1, afternoon: 1, night: 1 },
    guess: true,
  },
  // Rays lie out on the sand by day and forage more after dark.
  ray: {
    pattern: "cathemeral",
    role: "benthic",
    nightStyle: "active",
    slots: { earlyMorning: 1, afternoon: 1, night: 1 },
    guess: true,
  },
  "zebra-shark": {
    pattern: "cathemeral",
    role: "benthic",
    nightStyle: "active",
    slots: { earlyMorning: 1, afternoon: 1, night: 1 },
    guess: true,
  },
  "brittle-star": {
    pattern: "nocturnal",
    role: "benthic",
    nightStyle: "active",
    slots: { earlyMorning: 1, afternoon: 1, night: 1 },
    guess: true,
  },
  // Spiny lobsters hold in their crevices by day and walk out at night.
  lobster: {
    pattern: "nocturnal",
    role: "benthic",
    nightStyle: "active",
    slots: { earlyMorning: 1, afternoon: 1, night: 1 },
    guess: true,
  },
  jellyfish: {
    pattern: "cathemeral",
    role: "benthic",
    nightStyle: "active",
    slots: { earlyMorning: 1, afternoon: 1, night: 1 },
    guess: true,
  },
  "sea-cucumber": {
    pattern: "nocturnal",
    role: "benthic",
    nightStyle: "active",
    slots: { earlyMorning: 0.8, afternoon: 1.0, night: 1.0 },
    guess: true,
  },
  octopus: {
    pattern: "nocturnal",
    role: "benthic",
    nightStyle: "active",
    slots: { earlyMorning: 0.7, afternoon: 1.0, night: 1.0 },
    guess: true,
  },
  cuttlefish: {
    pattern: "crepuscular",
    role: "reef",
    nightStyle: "active",
    slots: { earlyMorning: 0.95, afternoon: 1.0, night: 0.8 },
    guess: true,
  },

  // --- Diurnal reef fish (active in afternoon, resting on/near reef at night) ---
  parrotfish: {
    pattern: "diurnal",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 0.88, afternoon: 1.0, night: 0.85 },
    source: "https://www.fishbase.se/summary/FamilySummary.php?ID=364",
  },
  fusilier: {
    pattern: "diurnal",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 0.92, afternoon: 1.0, night: 0.8 },
    guess: true,
  },
  wrasse: {
    pattern: "diurnal",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 0.85, afternoon: 1.0, night: 0.65 },
    guess: true,
  },
  "humphead-wrasse": {
    pattern: "diurnal",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 0.85, afternoon: 1.0, night: 0.5 },
    guess: true,
  },
  butterflyfish: {
    pattern: "diurnal",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 0.88, afternoon: 1.0, night: 0.8 },
    guess: true,
  },
  surgeonfish: {
    pattern: "diurnal",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 0.9, afternoon: 1.0, night: 0.75 },
    guess: true,
  },
  damselfish: {
    pattern: "diurnal",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 0.9, afternoon: 1.0, night: 0.78 },
    guess: true,
  },
  angelfish: {
    pattern: "diurnal",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 0.88, afternoon: 1.0, night: 0.75 },
    guess: true,
  },
  triggerfish: {
    pattern: "diurnal",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 0.88, afternoon: 1.0, night: 0.7 },
    guess: true,
  },
  goatfish: {
    pattern: "cathemeral",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 0.9, afternoon: 1.0, night: 0.85 },
    guess: true,
  },
  batfish: {
    pattern: "diurnal",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 0.88, afternoon: 1.0, night: 0.72 },
    guess: true,
  },
  "moorish-idol": {
    pattern: "diurnal",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 0.85, afternoon: 1.0, night: 0.75 },
    guess: true,
  },
  pufferfish: {
    pattern: "diurnal",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 0.88, afternoon: 1.0, night: 0.75 },
    guess: true,
  },
  boxfish: {
    pattern: "diurnal",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 0.85, afternoon: 1.0, night: 0.72 },
    guess: true,
  },
  goby: {
    pattern: "diurnal",
    role: "benthic",
    nightStyle: "rest",
    slots: { earlyMorning: 0.85, afternoon: 1.0, night: 0.7 },
    guess: true,
  },
  fangblenny: {
    pattern: "diurnal",
    role: "benthic",
    nightStyle: "rest",
    slots: { earlyMorning: 0.85, afternoon: 1.0, night: 0.7 },
    guess: true,
  },
  lizardfish: {
    pattern: "diurnal",
    role: "benthic",
    nightStyle: "rest",
    slots: { earlyMorning: 0.85, afternoon: 1.0, night: 0.7 },
    guess: true,
  },
  scorpionfish: {
    pattern: "cathemeral",
    role: "predator",
    nightStyle: "rest",
    slots: { earlyMorning: 0.9, afternoon: 1.0, night: 0.9 },
    guess: true,
  },
  anglerfish: {
    pattern: "cathemeral",
    role: "benthic",
    nightStyle: "rest",
    slots: { earlyMorning: 0.95, afternoon: 1.0, night: 0.95 },
    guess: true,
  },
  frogfish: {
    pattern: "cathemeral",
    role: "benthic",
    nightStyle: "rest",
    slots: { earlyMorning: 0.95, afternoon: 1.0, night: 0.95 },
    guess: true,
  },
  pipefish: {
    pattern: "diurnal",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 0.85, afternoon: 1.0, night: 0.7 },
    guess: true,
  },
  "sea-star": {
    pattern: "cathemeral",
    role: "benthic",
    nightStyle: "active",
    slots: { earlyMorning: 0.9, afternoon: 1.0, night: 0.95 },
    guess: true,
  },

  // --- Anemonefish: always stay with their anemone ---
  clownfish: {
    pattern: "diurnal",
    role: "anemone",
    nightStyle: "stay",
    slots: { earlyMorning: 1.0, afternoon: 1.0, night: 1.0 },
    guess: true,
  },

  // --- Big ocean animals ---
  "whale-shark": {
    pattern: "cathemeral",
    role: "pelagic",
    nightStyle: "active",
    slots: { earlyMorning: 1.0, afternoon: 1.0, night: 1.0 },
    guess: true,
  },
  hammerhead: {
    pattern: "diurnal",
    role: "pelagic",
    nightStyle: "shelter",
    slots: { earlyMorning: 1.0, afternoon: 1.0, night: 0 },
    source: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3873083",
  },
  dolphin: {
    pattern: "cathemeral",
    role: "pelagic",
    nightStyle: "active",
    slots: { earlyMorning: 1.0, afternoon: 1.0, night: 1.0 },
    guess: true,
  },
  manta: {
    pattern: "cathemeral",
    role: "pelagic",
    nightStyle: "active",
    slots: { earlyMorning: 1.0, afternoon: 1.0, night: 1.0 },
    guess: true,
  },
  turtle: {
    pattern: "diurnal",
    role: "reef",
    nightStyle: "rest",
    slots: { earlyMorning: 1.0, afternoon: 1.0, night: 1.0 },
    guess: true,
  },
  iguana: {
    pattern: "diurnal",
    role: "benthic",
    nightStyle: "rest",
    slots: { earlyMorning: 0.9, afternoon: 1.0, night: 0 },
    guess: true,
  },
  seal: {
    pattern: "cathemeral",
    role: "pelagic",
    nightStyle: "active",
    slots: { earlyMorning: 1.0, afternoon: 1.0, night: 0.6 },
    guess: true,
  },
  // --- Macro families ---
  nudibranch: {
    pattern: "cathemeral",
    role: "benthic",
    nightStyle: "active",
    slots: { earlyMorning: 0.9, afternoon: 1.0, night: 0.95 },
    guess: true,
  },
  shrimp: {
    pattern: "nocturnal",
    role: "benthic",
    nightStyle: "active",
    slots: { earlyMorning: 0.75, afternoon: 1.0, night: 1.0 },
    guess: true,
  },
  "mantis-shrimp": {
    pattern: "diurnal",
    role: "benthic",
    nightStyle: "rest",
    slots: { earlyMorning: 0.9, afternoon: 1.0, night: 0.5 },
    guess: true,
  },
  crab: {
    pattern: "nocturnal",
    role: "benthic",
    nightStyle: "active",
    slots: { earlyMorning: 0.75, afternoon: 1.0, night: 1.0 },
    guess: true,
  },
  snail: {
    pattern: "nocturnal",
    role: "benthic",
    nightStyle: "active",
    slots: { earlyMorning: 0.8, afternoon: 1.0, night: 1.0 },
    guess: true,
  },
  seahorse: {
    pattern: "diurnal",
    role: "benthic",
    nightStyle: "rest",
    slots: { earlyMorning: 0.95, afternoon: 1.0, night: 0.9 },
    guess: true,
  },
};

/** Resolve effective activity for a species from its optional entry override and family default. */
export function resolveActivity(
  family: FamilyName,
  entry?: ActivityConfig,
): ResolvedActivity {
  const base = FAMILY_ACTIVITY[family];
  if (!entry) {
    return {
      pattern: base.pattern,
      role: base.role,
      nightStyle: base.nightStyle,
      slots: { ...base.slots },
      source: base.source,
      guess: base.source ? undefined : true,
      fromEntry: false,
    };
  }
  const patSlots = SLOTS_BY_PATTERN[entry.pattern];
  const slots: Record<TimeSlot, number> = {
    earlyMorning: entry.slots?.earlyMorning ?? patSlots.earlyMorning,
    afternoon: entry.slots?.afternoon ?? patSlots.afternoon,
    night: entry.slots?.night ?? patSlots.night,
  };
  const nightStyle: NightStyle =
    base.role === "anemone"
      ? "stay"
      : entry.pattern === "nocturnal"
        ? "active"
        : base.nightStyle === "shelter"
          ? "shelter"
          : "rest";
  return {
    pattern: entry.pattern,
    role: base.role,
    nightStyle,
    slots,
    source: entry.source,
    // Behaviour without a source is always marked as a guess.
    guess: entry.source ? undefined : true,
    fromEntry: true,
  };
}

/**
 * Seasonal likelihood weight for a species in a given month (0..11).
 * Uses ONLY per-species `monthlyRecords.counts` when present, scaled from 1.0 at that
 * species' own best month. Species without monthly records keep a neutral weight of 1.0.
 * Never uses site-wide `conditions.records.counts` (which measures observer effort).
 */
export function monthWeight(
  item: Pick<SiteSpecies, "monthlyRecords"> | undefined,
  month: number,
): number {
  const counts = item?.monthlyRecords?.counts;
  if (!counts || counts.length !== 12) return 1;
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (total <= 0) return 1;
  const best = Math.max(...counts);
  if (best <= 0) return 1;
  const count = counts[month] ?? 0;
  // If a species has substantial records (>= 20) and zero in this month, treat it as absent.
  if (count === 0 && total >= 20) return 0;
  return Math.max(0.25, Math.min(1, count / best));
}

/**
 * Fraction [0..1] of a species' allocated individuals that should be present in (month, slot).
 * Anemonefish always stay at 1.0 with their anemones.
 */
export function targetFraction(
  activity: ResolvedActivity,
  item: Pick<SiteSpecies, "monthlyRecords"> | undefined,
  month: number,
  slot: TimeSlot,
): number {
  if (activity.role === "anemone") return 1;
  const slotFrac = activity.slots[slot];
  const mw = monthWeight(item, month);
  return Math.max(0, Math.min(1, slotFrac * mw));
}

/** Deterministic rank in [0, 1) for individual `index` of species `key`. Never touches shared R(). */
export function individualRank(speciesKey: string, index: number): number {
  return namedStream(`wildlife-schedule:${speciesKey}:${index}`)();
}

/** Finds a site's species config entry by id. */
export function siteSpeciesItem(
  site: Site,
  id: string,
): SiteSpecies | undefined {
  return site.species?.find((s) => s.id === id);
}

/** Short human-readable label for reporting activity provenance. */
export function describeActivity(a: ResolvedActivity): string {
  const src = a.source ? a.source : "guess";
  return `${a.pattern} (${a.nightStyle}, ${src}${a.guess ? " [guess]" : ""})`;
}
