// Where the floor comes up to the surface the water is too shallow to swim. The diver is not let further up it: the
// part of their way that climbs is taken from them, and the rest is left, so they slide along the shore and can
// always turn round. It looks at the floor's height alone, so it works at any beach.
import type { Vec3 } from "../maths/types";

/** The least water a diver swims in, m: they are held 0.8 m down and keep 0.45 m clear beneath them. */
export const SHORE_WATER = 1.25;
/** Water shallower than this, m, has no room for the diver's usual clearance from the floor. */
const SHALLOWS = 1.8;
/**
 * The clearance a diver keeps in such water. Held down at the surface with their usual one, the floor would push
 * them up and the surface back down, all the way along the shore.
 */
const SHALLOW_CLEAR = 0.4;

/** The clearance from rock and floor to keep where the usual one is `clear` and the floor is at height `floor`. */
export const shoreClear = (clear: number, floor: number): number =>
  floor > -SHALLOWS ? Math.min(clear, SHALLOW_CLEAR) : clear;
/**
 * How fast the floor may rise under the diver, m/s for each metre it still has to rise before the limit: they slow
 * to a stop as they near it, and swim freely where it hardly rises at all.
 */
const CLIMB_RATE = 1.5;
/** How fast a diver who is past the limit is floated back to it, m/s. */
const BACK = 0.6;
/** Half the span the floor's slope is measured over, m. */
const SPAN = 0.5;

/**
 * Keeps one step of the diver, from `from` to `to` with velocity `v`, out of water too shallow to swim; `to` and
 * `v` are changed in place. Returns how much water there is to spare where they end up, m.
 */
export function holdOffShore(
  floorHeight: (x: number, z: number) => number,
  from: Vec3,
  to: Vec3,
  v: number[],
  dt: number,
): number {
  const room = (x: number, z: number) => -SHORE_WATER - floorHeight(x, z);
  const before = room(to[0], to[2]);
  // at this depth to spare, no kick is fast enough to be slowed
  if (before >= 0.6) return before;
  let ux = floorHeight(to[0] + SPAN, to[2]) - floorHeight(to[0] - SPAN, to[2]),
    uz = floorHeight(to[0], to[2] + SPAN) - floorHeight(to[0], to[2] - SPAN);
  const steep = Math.hypot(ux, uz);
  // on a flat top, away from the middle of the site counts as up the beach
  if (steep < 1e-4) [ux, uz] = [to[0], to[2]];
  const long = Math.hypot(ux, uz) || 1;
  ux /= long;
  uz /= long;
  // m/s up the beach: the steeper it is, the slower
  const most =
    (Math.max(0, room(from[0], from[2])) * CLIMB_RATE) /
    Math.max(steep / (2 * SPAN), 0.001);
  const climb = (to[0] - from[0]) * ux + (to[2] - from[2]) * uz - most * dt;
  if (climb > 0) {
    to[0] -= ux * climb;
    to[2] -= uz * climb;
  }
  const speed = v[0] * ux + v[2] * uz - most;
  if (speed > 0) {
    v[0] -= ux * speed;
    v[2] -= uz * speed;
  }
  if (room(to[0], to[2]) < 0) {
    to[0] -= ux * BACK * dt;
    to[2] -= uz * BACK * dt;
  }
  return room(to[0], to[2]);
}
