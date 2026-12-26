// Shared ocean current and surge model: velocity as a function of place, depth, time and terrain shelter.
// Diver, particles, bubbles, plants, fish and the dive computer all read this module so they agree on direction.
import { hypot2 } from "../maths/hypot";
import { clamp, ss } from "../maths/util";
import type { Vec3 } from "../maths/types";
import type { Site } from "../config/parse";

export interface CurrentConfig {
  /** Typical current strength at the site, m/s (1 knot ≈ 0.514 m/s). */
  speed: number;
  /** Compass direction the water flows toward, degrees. 0 = north (-z), 90 = east (+x). */
  bearing: number;
  /** Slow direction swing amplitude over time, degrees. */
  swing?: number;
  /** Slow speed variation amplitude as a fraction of speed (0..1). */
  vary?: number;
  /** Shallow-water wave surge speed amplitude near the surface, m/s. */
  surge?: number;
  /** Exponential depth decay scale for surge, m. Default 6. */
  surgeDepth?: number;
  /** Fraction by which steady current weakens toward deeper water (0..1). */
  depthFalloff?: number;
  source?: string;
  guess?: true;
}

export interface CurrentSample {
  /** Total velocity (steady current + shallow surge), m/s (+x east, +y up, +z south). */
  v: Vec3;
  /** Steady current only (excluding oscillating surge), m/s. */
  base: Vec3;
  /** Horizontal speed of total flow, m/s. */
  speed: number;
  /** Compass bearing the total flow moves toward, degrees [0, 360). */
  bearing: number;
  /** Exposure factor [0, 1]: 1 = open water, lower behind rock, near zero inside wrecks. */
  shelter: number;
}

/**
 * Maximum physical drift applied to the diver (m/s).
 * A normal forward kick averages well over 0.65 m/s, so capping applied drift guarantees
 * the diver can always make headway back to the start even at high-current sites like Darwin's Arch.
 */
export const DIVER_MAX_CURRENT = 0.32;

/** Converts m/s to knots. */
export const msToKnots = (ms: number): number => ms / 0.514444;

/** Compass bearing (degrees, 0 = north = -z, 90 = east = +x) to unit horizontal vector. */
export function bearingToDir(bearingDeg: number): Vec3 {
  const r = (bearingDeg * Math.PI) / 180;
  return [Math.sin(r), 0, -Math.cos(r)];
}

/** Horizontal vector to compass bearing (degrees [0, 360)). */
export function dirToBearing(vx: number, vz: number): number {
  const deg = (Math.atan2(vx, -vz) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export interface ShelterQuery {
  /** Signed distance to nearest rock, floor or wreck plate (m). */
  distance: (p: number[]) => number;
  /** True on sites with wrecks/layered geometry (enables cheap interior-enclosure dampening). */
  layered?: boolean;
}

/**
 * Cheap shelter estimate: at most 3 SDF reads in open reef, up to 6 on wreck sites.
 * - Near-wall boundary layer slows flow close to rock/plates.
 * - Two upstream wake probes detect lee shelter behind pinnacles, walls or wrecks.
 * - On wreck sites, downstream/vertical probes detect interiors so inside wrecks stays nearly still.
 */
export function currentShelter(
  p: readonly number[],
  dir: readonly number[],
  q: ShelterQuery,
): number {
  const here = q.distance(p as number[]);
  if (here <= 0.15) return 0;

  // Boundary layer close to rock or plating.
  let s = 0.25 + 0.75 * ss(0.15, 1.4, here);

  // Two upstream wake probes (3 m and 8 m up-current).
  const up1 = q.distance([p[0] - dir[0] * 3, p[1], p[2] - dir[2] * 3]);
  const up2 = q.distance([p[0] - dir[0] * 8, p[1], p[2] - dir[2] * 8]);
  if (up1 < 1.8) s *= 0.22 + 0.78 * ss(0.1, 1.8, up1);
  if (up2 < 2.6) s *= 0.35 + 0.65 * ss(0.2, 2.6, up2);

  // Inside a wreck: steel plates close on opposite sides (upstream+downstream or overhead+below).
  if (q.layered) {
    const down = q.distance([p[0] + dir[0] * 3.2, p[1], p[2] + dir[2] * 3.2]);
    const above = q.distance([p[0], p[1] + 2.4, p[2]]);
    const below = q.distance([p[0], p[1] - 2.4, p[2]]);
    const blockedEnds = up1 < 2.8 && down < 2.8;
    const roofed = above < 2.4 && below < 3.2;
    if (blockedEnds || roofed) s *= 0.08;
    else if (above < 2.2) s *= 0.35;
  }

  return clamp(s, 0.04, 1);
}

export const ZERO_CURRENT: CurrentSample = {
  v: [0, 0, 0],
  base: [0, 0, 0],
  speed: 0,
  bearing: 0,
  shelter: 1,
};

/** Evaluates current velocity at world position `p` (y <= 0 underwater) and simulation time `t` (s). */
export function sampleCurrent(
  cfg: CurrentConfig | undefined,
  p: readonly number[],
  t: number,
  shelterQuery?: ShelterQuery,
): CurrentSample {
  if (!cfg) return ZERO_CURRENT;
  const depth = Math.max(0, -p[1]);
  const swing = cfg.swing ?? 0;
  const vary = cfg.vary ?? 0;
  const bearing =
    (((cfg.bearing + swing * Math.sin(t * 0.045)) % 360) + 360) % 360;
  const dir = bearingToDir(bearing);
  const wave = 1 + vary * Math.sin(t * 0.07 + 0.8);
  const depthMul = cfg.depthFalloff
    ? 1 - cfg.depthFalloff * ss(2, 32, depth)
    : 1;
  const shelter = shelterQuery ? currentShelter(p, dir, shelterQuery) : 1;
  const baseSpeed = Math.max(0, cfg.speed * wave * depthMul * shelter);
  const base: Vec3 = [dir[0] * baseSpeed, 0, dir[2] * baseSpeed];

  // Shallow-water back-and-forth surge along the current axis, decaying exponentially with depth.
  const surgeAmp = cfg.surge ?? 0;
  let sx = 0,
    sz = 0;
  if (surgeAmp > 0) {
    const scale = cfg.surgeDepth ?? 6;
    const decay = Math.exp(-depth / scale);
    const ph = t * 0.85 + p[0] * 0.05 + p[2] * 0.04;
    const along = Math.sin(ph) * surgeAmp * decay * (0.35 + 0.65 * shelter);
    sx = dir[0] * along;
    sz = dir[2] * along;
  }

  const vx = base[0] + sx;
  const vz = base[2] + sz;
  const speed = hypot2(vx, vz);
  return {
    v: [vx, 0, vz],
    base,
    speed,
    bearing: speed > 1e-4 ? dirToBearing(vx, vz) : bearing,
    shelter,
  };
}

/** Box wrap size for marine snow particles (must match `S` in src/shaders/snow.ts). */
export const SNOW_BOX = 16;

/** Wraps a coordinate into [0, size) so accumulated snow displacement stays bounded and exact over long dives. */
export const wrapSnow = (x: number, size = SNOW_BOX): number =>
  ((x % size) + size) % size;

/**
 * Caps a current vector for applying drift to the diver so a normal kick always makes headway back to start.
 */
export function diverCurrentVelocity(v: readonly number[]): Vec3 {
  const sp = hypot2(v[0], v[2]);
  if (sp <= DIVER_MAX_CURRENT) return [v[0], 0, v[2]];
  const k = DIVER_MAX_CURRENT / sp;
  return [v[0] * k, 0, v[2] * k];
}

/** Returns the site's current config, or undefined if none. */
export const siteCurrent = (site: Site): CurrentConfig | undefined =>
  site.conditions?.current;
