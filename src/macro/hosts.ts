// Hidden animals that ride on a piece of growth: an egg cowry or a spider crab on a sea fan, a guard crab in a
// sun coral, a seahorse holding a whip. The place is taken from the host's own mesh and moved as the growth
// shaders move it, so the animal stays on its host as the surge bends it.
import { hypot2 } from "../maths/hypot";
import type { Growth } from "../growth/place";
import { SPECIES, speciesOf, variantOf } from "../growth/zoo";
import { PART, STRIDE } from "../growth/geometry";
import { REEF_STRIDE, SKIN } from "../growth/builder";
import type { Vec3 } from "../maths/types";
import { add, cross, dot, norm, sub } from "../maths/vec";

/** The habitats that are a place on a host. */
export const HOSTED = ["fan", "suncoral", "whip"] as const;
export type Hosted = (typeof HOSTED)[number];
export const isHosted = (h: string): h is Hosted =>
  (HOSTED as readonly string[]).includes(h);

const KIND: Record<Hosted, string> = {
  fan: "sea-fan",
  suncoral: "sun-coral",
  whip: "whip-coral",
};

export const hostsFor = (habitat: Hosted, growth: Growth[]): Growth[] =>
  growth.filter((o) => SPECIES[speciesOf(o)].data.kind === KIND[habitat]);

/** A place on a host, in the host's own units: the point, the way out of it and the way along it. */
export interface Mount {
  host: Growth;
  local: Vec3;
  out: Vec3;
  along: Vec3;
}

interface Spot {
  p: Vec3;
  n: Vec3;
  along: Vec3;
}

/** Worked out once to a dive: keyed by its list of hosts, so that nothing is kept when the dive goes. */
const caches = new WeakMap<Growth[], Map<string, Spot[]>>();

/** The places of one shape of a host that an animal can take: low enough to see, and barely moved by the surge. */
function spots(
  growth: Growth[],
  habitat: Hosted,
  sp: number,
  variant: number,
  natural: boolean,
): Spot[] {
  let cache = caches.get(growth);
  if (!cache) caches.set(growth, (cache = new Map()));
  const key = `${habitat}/${sp}/${variant}`;
  let got = cache.get(key);
  if (got) return got;
  got = [];
  const fan = habitat === "fan",
    v = SPECIES[sp].mesh(variant, 1, false, natural).v,
    stride = fan ? STRIDE : REEF_STRIDE,
    part = fan ? PART.branch : SKIN.cupWall,
    [lo, hi] = fan
      ? [0.08, 0.3]
      : habitat === "whip"
        ? [0.14, 0.36]
        : [0.02, 0.16];
  const points: Vec3[] = [],
    normals: Vec3[] = [];
  for (let i = 0; i < v.length; i += stride)
    if (Math.round(v[i + 8]) === part) {
      points.push([v[i], v[i + 1], v[i + 2]]);
      normals.push([v[i + 3], v[i + 4], v[i + 5]]);
    }
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      n = norm(normals[i]);
    if (p[1] < lo || p[1] > hi) continue;
    // on a fan, the face of a branch, where it is seen from the side
    if (fan && Math.abs(n[2]) < 0.75) continue;
    if (habitat === "suncoral" && n[1] > 0.75) continue;
    let along: Vec3 = [0, 1, 0],
      at = p;
    if (habitat === "whip") {
      // the middle of the stalk, and the way it leans, from the points round and above and below
      const ring = (dy: number) => {
        const near = points.filter(
          (q) =>
            Math.abs(q[1] - p[1] - dy) < 0.035 &&
            hypot2(q[0] - p[0], q[2] - p[2]) < 0.05,
        );
        return near.length
          ? (near
              .reduce((a, q) => add(a, q), [0, 0, 0] as Vec3)
              .map((x) => x / near.length) as Vec3)
          : undefined;
      };
      const below = ring(-0.07),
        above = ring(0.07),
        mid = ring(0);
      if (!below || !above || !mid) continue;
      along = norm(sub(above, below));
      at = mid;
    }
    got.push({ p: at, n, along });
  }
  cache.set(key, got);
  return got;
}

/** Choose a place on a host by `r`, from 0 to 1. */
export function mountOn(
  growth: Growth[],
  habitat: Hosted,
  host: Growth,
  r: number,
): Mount | undefined {
  const sp = speciesOf(host),
    list = spots(growth, habitat, sp, variantOf(host, sp), !!host.own);
  if (!list.length) return undefined;
  const s = list[Math.floor(r * list.length)];
  return { host, local: s.p, out: s.n, along: s.along };
}

export interface Pose {
  p: Vec3;
  up: Vec3;
  d: Vec3;
  /**
   * For a rider on a fan: how far up the host the place is, m. Each fan is drawn a little taller or squatter
   * by its own tint, which only the graphics card can work out (shaders/softcoral.ts and macro.ts).
   */
  stretch: Vec3;
}

/**
 * Where a mounted animal is at time t: the host's own turn and size, and the surge that bends it
 * (shaders/softcoral and reef). `standing` is for an animal that stands on the surface; a seahorse holds it.
 */
export function mountPose(m: Mount, t: number, standing: boolean): Pose {
  const o = m.host,
    sp = speciesOf(o),
    { habitat, sway } = SPECIES[sp].data,
    [sun, shade] = habitat.sunShade,
    size = o.s * (shade + (sun - shade) * o.l[1]),
    U = o.u as Vec3,
    a = norm(cross(U, Math.abs(U[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
    bb = cross(U, a),
    c = Math.cos(o.y),
    s = Math.sin(o.y),
    X = add(add([0, 0, 0], a, c), bb, s),
    Z = cross(X, U),
    world = (q: Vec3): Vec3 =>
      add(add(add([0, 0, 0], X, q[0]), U, q[1]), Z, q[2]),
    ph = o.p[0] * 0.5 + o.p[2] * 0.4,
    h = Math.max(m.local[1], 0),
    surge: Vec3 = [
      Math.sin(t * 0.9 + ph) + 0.35 * Math.sin(t * 2.1 + ph * 1.7),
      0,
      0.7 * Math.cos(t * 0.8 + ph) + 0.25 * Math.sin(t * 1.7 + ph * 2.3),
    ],
    at = add(
      add(o.p as Vec3, world(m.local), size),
      surge,
      h * h * sway * size,
    ),
    out = norm(world(m.out)),
    along = norm(world(m.along));
  const k = SPECIES[sp].data.kind === "sea-fan" ? m.local[1] * size : 0,
    stretch: Vec3 = [U[0] * k, U[1] * k, U[2] * k];
  // a seahorse is upright on the stalk and faces away from it; the others stand on the surface, head along it
  const [up, way] = standing ? [out, along] : [along, out];
  return { stretch, p: at, up, d: norm(add(way, up, -dot(way, up))) };
}
