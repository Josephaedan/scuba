// Time-of-day lighting presets and water clarity resolution.
// Afternoon matches the prototype's fixed lighting exactly so that equivalence holds with no slot given.
// All values without a published measurement are marked as guesses.
import type { Site } from "../config/parse";
import type { TimeSlot } from "../growth/zoo";
import type { Vec3 } from "../maths/types";
import { norm } from "../maths/vec";
import { SUN } from "../terrain/field";

export const TIME_SLOTS: readonly TimeSlot[] = [
  "earlyMorning",
  "afternoon",
  "night",
];

export const DEFAULT_TIME_SLOT: TimeSlot = "afternoon";
export const DEFAULT_VISIBILITY_M = 22;
/** Duration of the smooth blend when switching time slot mid-dive, seconds. */
export const SLOT_FADE_S = 0.6;

/** Visual parameters for one time-of-day slot, blended smoothly per frame. */
export interface SlotLighting {
  /** Unit vector pointing toward the sun (or moon at night). */
  sunDir: Vec3;
  /** Direct light colour multiplied by strength. */
  sunCol: Vec3;
  /** Ambient fill colour multiplied by strength. */
  ambCol: Vec3;
  /** Water column colour multiplier. */
  watCol: Vec3;
  /** Light shaft & sky tint. */
  rayCol: Vec3;
  /** Light shafts intensity multiplier. */
  shafts: number;
  /** Surface caustics intensity multiplier. */
  caustics: number;
  /** Overhead sky dome intensity multiplier. */
  sky: number;
  /** Multiplier applied to monthly water visibility when the site sets no override. */
  visibilityFactor: number;
  /** Whether these values are guesses rather than sourced measurements. */
  guess?: true;
  /** Short note explaining the choice or guess. */
  notes: string;
}

/**
 * Default lighting for each slot.
 * - afternoon: exact prototype lighting (sun ~62° high, neutral-warm daylight).
 * - earlyMorning: low slanted dawn sun (~21° high), warmer sun glow/shafts, cooler dimmer ambient.
 * - night: very dark water with faint full-moon silver-blue ambient so the torch is the main light.
 */
export const SLOT_LIGHTING: Record<TimeSlot, SlotLighting> = {
  earlyMorning: {
    sunDir: norm([0.84, 0.36, -0.4]),
    sunCol: [1.06, 0.8, 0.52],
    ambCol: [0.46, 0.52, 0.62],
    watCol: [0.44, 0.52, 0.62],
    rayCol: [1.24, 0.9, 0.62],
    shafts: 1.05,
    caustics: 0.6,
    sky: 0.72,
    visibilityFactor: 1.08,
    guess: true,
    notes:
      "Low slanted dawn sun (~21 deg), warm rays and slightly calmer clearer water. Multiplier is a guess; calm mornings typically have less wind chop than afternoons.",
  },
  afternoon: {
    sunDir: SUN,
    sunCol: [1, 1, 1],
    ambCol: [1, 1, 1],
    watCol: [1, 1, 1],
    rayCol: [1, 1, 1],
    shafts: 1,
    caustics: 1,
    sky: 1,
    visibilityFactor: 1,
    notes: "Baseline daylight matching the prototype (sun ~62 deg elevation).",
  },
  night: {
    sunDir: norm([-0.32, 0.78, 0.54]),
    sunCol: [0.015, 0.022, 0.036],
    ambCol: [0.024, 0.038, 0.068],
    watCol: [0.022, 0.036, 0.07],
    rayCol: [0.35, 0.55, 0.95],
    shafts: 0.04,
    caustics: 0.08,
    sky: 0.1,
    visibilityFactor: 0.78,
    guess: true,
    notes:
      "Faint silver-blue moonlight ambient (full-moon night dive cue); torch is the main light. Visibility factor is a guess representing shorter effective sight range in torchlight.",
  },
};

/** Flattened GPU lighting state interpolated smoothly between slots. */
export interface LightingState {
  sunDir: Vec3;
  sunCol: Vec3;
  ambCol: Vec3;
  watCol: Vec3;
  rayCol: Vec3;
  shafts: number;
  caustics: number;
  sky: number;
}

/**
 * Effective lighting for a site and slot, applying any site-level `sunStrength` override.
 */
export function slotLighting(site: Site, slot: TimeSlot): LightingState {
  const base = SLOT_LIGHTING[slot];
  const strength = site.timeSlots?.[slot]?.sunStrength ?? 1;
  return {
    sunDir: [...base.sunDir] as Vec3,
    sunCol: base.sunCol.map((c) => c * strength) as Vec3,
    ambCol: [...base.ambCol] as Vec3,
    watCol: [...base.watCol] as Vec3,
    rayCol: [...base.rayCol] as Vec3,
    shafts: base.shafts * strength,
    caustics: base.caustics * strength,
    sky: base.sky,
  };
}

/**
 * Effective water visibility (metres) for a site, month (0..11) and slot.
 * Precedence:
 *   1. `site.timeSlots[slot].visibilityM` (absolute slot override)
 *   2. `site.conditions.visibility.metres[month]` (or 22 m default) multiplied by
 *      `site.timeSlots[slot].visibilityFactor` (or the slot's default guess multiplier).
 */
export function resolveVisibility(
  site: Site,
  month: number,
  slot: TimeSlot,
): number {
  const ov = site.timeSlots?.[slot];
  if (ov?.visibilityM !== undefined) return ov.visibilityM;
  const base =
    site.conditions?.visibility?.metres[month] ?? DEFAULT_VISIBILITY_M;
  const factor = ov?.visibilityFactor ?? SLOT_LIGHTING[slot].visibilityFactor;
  return Math.max(6, Math.min(40, Math.round(base * factor)));
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

/** Smoothly blends two lighting states (t in 0..1), keeping the light direction unit length. */
export function blendLighting(
  a: LightingState,
  b: LightingState,
  t: number,
): LightingState {
  const k = t * t * (3 - 2 * t);
  const dir = lerp3(a.sunDir, b.sunDir, k);
  // Keep direction well-formed if blended near-opposite.
  const d = Math.hypot(dir[0], dir[1], dir[2]);
  const sunDir: Vec3 =
    d > 1e-4 ? [dir[0] / d, Math.max(0.15, dir[1] / d), dir[2] / d] : b.sunDir;
  return {
    sunDir: norm(sunDir),
    sunCol: lerp3(a.sunCol, b.sunCol, k),
    ambCol: lerp3(a.ambCol, b.ambCol, k),
    watCol: lerp3(a.watCol, b.watCol, k),
    rayCol: lerp3(a.rayCol, b.rayCol, k),
    shafts: lerp(a.shafts, b.shafts, k),
    caustics: lerp(a.caustics, b.caustics, k),
    sky: lerp(a.sky, b.sky, k),
  };
}
