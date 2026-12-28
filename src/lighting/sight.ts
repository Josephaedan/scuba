// How far the diver sees, from the visibility that the conditions give.
import type { Settings } from "../ui/hud";

/**
 * Metres of sight for each metre of visibility. The figure for the month, time of day and site is the distance at
 * which a diver loses a small dark target. A reef or a hull is far larger and paler, and reads from further off.
 */
export const CLARITY = 1.5;

/** How far off things fade into the water, m. Whatever is drawn, spawned or named by distance goes by this. */
export const sight = (s: Pick<Settings, "visR" | "clarity">): number =>
  s.visR * s.clarity;
