// Time-of-day lighting presets and water clarity resolution.
// Afternoon matches the prototype's fixed lighting exactly so that equivalence holds with no slot given.
// All values without a published measurement are marked as guesses.
import { hypot3 } from "../maths/hypot";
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

/** Refractive index of seawater relative to air, used for Snell's law at the surface. */
const WATER_IOR = 1.34;

/**
 * Converts a sun or moon direction from sky (azimuth degrees from north clockwise toward east,
 * elevation degrees above the horizon in air) to the refracted unit direction underwater
 * pointing back toward the light source, by Snell's law (n = 1.34).
 * Even at the horizon (0 deg in air), sunlight underwater never drops below ~41.7 deg.
 */
export function underwaterLightDir(
  azimuthDeg: number,
  airElevationDeg: number,
): Vec3 {
  const toRad = Math.PI / 180;
  const az = azimuthDeg * toRad;
  const thetaAir = (90 - airElevationDeg) * toRad;
  const sinWater = Math.sin(thetaAir) / WATER_IOR;
  const thetaWater = Math.asin(Math.min(1, sinWater));
  const horiz = Math.sin(thetaWater);
  return norm([
    Math.sin(az) * horiz,
    Math.cos(thetaWater),
    -Math.cos(az) * horiz,
  ]);
}

/** Visual parameters for one time-of-day slot, blended smoothly per frame. */
export interface SlotLighting {
  /** Unit vector pointing toward the sun (or moon at night), underwater after Snell refraction. */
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
  /** Torch intensity multiplier (1 = unchanged daytime torch; higher at night for eye/camera adaptation). */
  torchPower: number;
  /** Multiplier applied to monthly water visibility when the site sets no override. */
  visibilityFactor: number;
  /** Whether these values are guesses rather than sourced measurements. */
  guess?: true;
  /** Short note explaining the choice or guess. */
  notes: string;
}

/**
 * Default lighting for each slot.
 * - earlyMorning: sun 18 deg above horizon in air -> 44.8 deg underwater (Snell's law, n = 1.34).
 *   Soft, blue, diffuse skylight so the reef stays clearly readable with gentler contrast than afternoon.
 * - afternoon: exact prototype lighting SUN = norm([0.35, 0.88, 0.32]),
 *   which is 61.7 deg above horizontal underwater -> 50.5 deg above horizon in air (n = 1.34).
 * - night: moon 35 deg above horizon in air -> 52.3 deg underwater (Snell's law, n = 1.34).
 *   Very dark ambient with faint silver-blue full-moon silhouette; torchPower boosts the torch so eyes/cameras
 *   read vivid true colours 1-5 m away in the beam while everything outside stays nearly black.
 */
export const SLOT_LIGHTING: Record<TimeSlot, SlotLighting> = {
  earlyMorning: {
    sunDir: underwaterLightDir(115, 18),
    sunCol: [0.56, 0.48, 0.36],
    ambCol: [0.62, 0.72, 0.84],
    watCol: [0.58, 0.68, 0.8],
    rayCol: [1.14, 0.96, 0.78],
    shafts: 0.75,
    caustics: 0.45,
    sky: 0.76,
    torchPower: 1.15,
    visibilityFactor: 1.08,
    guess: true,
    notes:
      "Sun 18 deg in air (~44.8 deg underwater, n=1.34), soft blue diffuse skylight with lower contrast. Visibility multiplier is a guess; calm mornings typically have less wind chop than afternoons.",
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
    torchPower: 1,
    visibilityFactor: 1,
    notes:
      "Baseline daylight matching the prototype (~61.7 deg underwater, ~50.5 deg in air, n=1.34).",
  },
  night: {
    sunDir: underwaterLightDir(210, 35),
    sunCol: [0.012, 0.018, 0.03],
    ambCol: [0.018, 0.03, 0.056],
    watCol: [0.016, 0.028, 0.056],
    rayCol: [0.35, 0.55, 0.95],
    shafts: 0.03,
    caustics: 0.06,
    sky: 0.09,
    torchPower: 4.5,
    visibilityFactor: 0.78,
    guess: true,
    notes:
      "Moon 35 deg in air (~52.3 deg underwater, n=1.34). Faint silver-blue moonlight ambient; torch is the main light with boosted power simulating eye/camera adaptation. Visibility factor is a guess.",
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
  torchPower: number;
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
    torchPower: base.torchPower,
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

/** The month (0..11) a dive opens in when none is chosen: the first with the clearest water, or February. */
export function clearestMonth(site: Site): number {
  const metres = site.conditions?.visibility?.metres;
  return metres ? metres.indexOf(Math.max(...metres)) : 1;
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
  const d = hypot3(dir[0], dir[1], dir[2]);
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
    torchPower: lerp(a.torchPower, b.torchPower, k),
  };
}
