// Where the small animals go: open rock for some, shaded rock for others, an anemone or the foot of a hydroid.
// Each species draws from a stream of its own, so nothing else moves when it is added or left out.
import type { MacroSpecies } from "../fish/zoo";
import type { Growth } from "../growth/place";
import { SPECIES, speciesOf } from "../growth/zoo";
import type { Vec3 } from "../maths/types";
import { add, cross, len, norm, sub } from "../maths/vec";
import { namedStream } from "../maths/random";
import type { Point, Surface } from "./surface";
import { hostsFor, isHosted, mountOn, mountPose, type Mount } from "./hosts";

/** A place for one animal. */
export interface Perch {
  p: Vec3;
  up: Vec3;
  /** True when the perch stands on the site's macro rock rather than the main reef mesh. */
  onRock?: boolean;
  /** The fan, sun coral or whip it rides on, which carries it. */
  mount?: Mount;
  /** The anemone it sits on, and where round it: it walks round the rim instead of over the rock. */
  rim?: {
    centre: Vec3;
    up: Vec3;
    radius: number;
    height: number;
    angle: number;
  };
}

/** Where the rock an animal stands on may be. */
export interface Ground {
  surface: Surface;
  /** The growth, which an animal must not be hidden under. */
  growth: Growth[];
  floorY: (x: number, z: number) => number;
  /** The distance from p to the rock: an animal is put only where a diver can come to look at it. */
  distance: (p: Vec3) => number;
  /** How far a diver is kept off this surface, m. Defaults to DIVER (0.75). */
  clearance?: number;
}

/** A diver is kept this far off the rock, m: src/app/frame.ts. */
export const DIVER = 0.75;
/** A diver can come this close to the macro rock without clipping (near clip is 0.10 m). */
export const MACRO_DIVER = 0.2;

/**
 * Picks which species from the site's macro list appear on the macro rock, rotating between dives: the families
 * take turns, so a dive shows several kinds, and every species comes up.
 */
export function selectRockSpecies(
  species: MacroSpecies[],
  dive: number,
  maxKinds = 5,
): MacroSpecies[] {
  if (species.length <= maxKinds) return [...species];
  const families = new Map<string, MacroSpecies[]>();
  for (const s of species) {
    const list = families.get(s.entry.family);
    if (list) list.push(s);
    else families.set(s.entry.family, [s]);
  }
  const order: MacroSpecies[] = [];
  for (let i = 0; order.length < species.length; i++)
    for (const list of families.values()) if (list[i]) order.push(list[i]);
  const from =
    (((dive * maxKinds) % order.length) + order.length) % order.length;
  return Array.from(
    { length: maxKinds },
    (_, i) => order[(from + i) % order.length],
  );
}

/** Looked through before the best of the places found is taken. */
const TRIES = 6000,
  ENOUGH = 40;

/** How far the nearest piece of growth is from p. Turf is low, so it may come closer. */
function clearance(growth: Growth[]) {
  const cells = new Map<string, Growth[]>(),
    key = (x: number, y: number, z: number) =>
      `${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`;
  for (const o of growth) {
    const k = key(o.p[0], o.p[1], o.p[2]);
    cells.get(k)?.push(o) ?? cells.set(k, [o]);
  }
  return (p: number[]) => {
    let near = 1;
    for (let x = -1; x < 2; x++)
      for (let y = -1; y < 2; y++)
        for (let z = -1; z < 2; z++)
          for (const o of cells.get(key(p[0] + x, p[1] + y, p[2] + z)) ?? [])
            near = Math.min(
              near,
              len(sub(o.p, p)) - o.r * (o.k === 5 ? 0.45 : 0.85),
            );
    return near;
  };
}

/** The top rim of an anemone's disc, at an angle round it. */
export function onRim(rim: NonNullable<Perch["rim"]>): { p: Vec3; up: Vec3 } {
  const U = rim.up,
    X = norm(cross(U, Math.abs(U[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
    Z = cross(X, U),
    out = add(add([0, 0, 0], X, Math.cos(rim.angle)), Z, Math.sin(rim.angle));
  return {
    p: add(add(rim.centre, U, rim.height), out, rim.radius),
    up: norm(add(U, out, 0.6)),
  };
}

/** Looked at for each animal that rides on a host, before the best is taken. */
const HOSTS = 24;

/** Animals that ride on growth, on hosts of the right kind that a diver can come to. A site without any has none. */
function onHosts(
  sp: MacroSpecies,
  ground: Ground,
  habitat: Parameters<typeof hostsFor>[0],
  R: () => number,
  count: number,
  onRockSurface: boolean,
): Perch[] {
  const all = hostsFor(habitat, ground.growth),
    { shallow, deep } = sp.depths ?? { shallow: 6, deep: 32 },
    ofDepth = onRockSurface
      ? all
      : all.filter((o) => -o.p[1] >= shallow && -o.p[1] <= deep),
    pool = ofDepth.length ? ofDepth : all,
    diverClear = ground.clearance ?? DIVER,
    perches: Perch[] = [];
  for (let i = 0; i < count && pool.length; i++) {
    let best: Perch | undefined,
      score = -1e9;
    for (let t = 0; t < HOSTS; t++) {
      const mount = mountOn(
        ground.growth,
        habitat,
        pool[Math.floor(R() * pool.length)],
        R(),
      );
      if (!mount) continue;
      const { p, up } = mountPose(mount, 0, habitat !== "whip"),
        // room for a diver's eye in front of it
        room = ground.distance(add(p, up, diverClear + 0.05)) - diverClear,
        s = Math.min(room, 0.3);
      if (s > score) {
        score = s;
        best = { p, up, mount, onRock: onRockSurface || undefined };
      }
      if (room > 0) break;
    }
    if (best) perches.push(best);
  }
  return perches;
}

/** Places one species on one surface using the given random stream and clearance. */
function placeOnSurface(
  sp: MacroSpecies,
  ground: Ground,
  clear: (p: number[]) => number,
  R: () => number,
  count: number,
  onRockSurface: boolean,
): Perch[] {
  const { behaviour, habitat } = sp.entry,
    group = behaviour.group ?? 1,
    { shallow, deep } = sp.depths ?? { shallow: 6, deep: 32 },
    diverClear = ground.clearance ?? DIVER;
  const inDepth = (y: number) => -y >= shallow && -y <= deep;
  const low = habitat === "rubble";
  const fits = (w: Point, relaxed: boolean) =>
    w.p[1] < -6 &&
    w.p[1] - ground.floorY(w.p[0], w.p[2]) >
      (onRockSurface ? 0.14 : low ? 0.04 : 0.3) &&
    (relaxed || onRockSurface || inDepth(w.p[1])) &&
    // loose rubble and cracks are rough: a place there must still be close to the rock the diver sees
    ((!low && habitat !== "crevice") || Math.abs(ground.distance(w.p)) < 0.1) &&
    // open water in front, not the inside of a crack
    ground.distance(add(w.p, w.n, diverClear + 0.05)) > diverClear &&
    (habitat === "shade"
      ? // the sides of the rock and under its ledges
        w.n[1] > -0.5 && w.n[1] < 0.5
      : habitat === "crevice"
        ? w.n[1] > -0.3
        : onRockSurface
          ? w.n[1] > 0.35
          : w.n[1] > 0.6);
  /** The clearest of some places on the rock; shade goes to the darkest of the clear ones. */
  const onRock = (): Perch => {
    let best: Point | undefined,
      score = -1e9;
    for (let t = 0, found = 0; t < TRIES && found < ENOUGH; t++) {
      const w = ground.surface.point(R());
      if (!fits(w, t > TRIES / 2)) continue;
      found++;
      let s = Math.min(clear(w.p), 0.25) * 4;
      if (habitat === "shade") s -= w.light;
      // a crack is dim, and has rock close by
      if (habitat === "crevice")
        s -= w.light + ground.distance(add(w.p, w.n, 0.35)) * 3;
      // the rubble lies low, at the foot of the rock
      if (low) s -= (w.p[1] - ground.floorY(w.p[0], w.p[2])) * 0.08;
      if (s > score) {
        score = s;
        best = w;
      }
    }
    best ??= ground.surface.point(R());
    return { p: best.p, up: best.n, onRock: onRockSurface || undefined };
  };
  // only those two sit by a host, and to look through all the growth for every other species is slow
  const onHost = habitat === "anemone" || habitat === "hydroid";
  const hosts = (onHost ? ground.growth : []).filter((o) => {
    if (habitat === "anemone")
      return o.k === 2 && SPECIES[speciesOf(o)].data.kind === "anemone";
    return (
      habitat === "hydroid" &&
      SPECIES[speciesOf(o)].data.kind === "hydroid" &&
      o.u[1] > 0.5
    );
  });
  // A site with no anemones has no anemone shrimps.
  if (habitat === "anemone" && !hosts.length) return [];
  const ofDepth = onRockSurface ? hosts : hosts.filter((o) => inDepth(o.p[1]));
  const pool = ofDepth.length ? ofDepth : hosts;

  if (isHosted(habitat))
    return onHosts(sp, ground, habitat, R, count, onRockSurface);

  const perches: Perch[] = [];
  let anchor: Perch | undefined, host: Growth | undefined;
  for (let i = 0; i < count; i++) {
    const first = i % group === 0;
    if (habitat === "anemone") {
      if (first) host = pool[Math.floor(R() * pool.length)];
      const o = host!,
        { data } = SPECIES[speciesOf(o)],
        form = (data as { form?: Record<string, number> }).form ?? {},
        length = form.length ?? 0.4,
        // up among the tentacles, where it can be seen: on the disc itself they would hide it
        rim = {
          centre: [...o.p] as Vec3,
          up: norm(o.u),
          radius: ((form.disc ?? 0.36) + length * 0.4) * o.s,
          height: ((form.column ?? 0.25) + length * 0.6) * o.s,
          angle: R() * 6.283,
        };
      perches.push({ ...onRim(rim), rim, onRock: onRockSurface || undefined });
      continue;
    }
    if (first) {
      if (habitat === "hydroid" && pool.length) {
        // on the rock at the foot of one
        const o = pool[Math.floor(R() * pool.length)];
        anchor = {
          p: add(o.p, [(R() - 0.5) * o.s * 0.5, 0, (R() - 0.5) * o.s * 0.5]),
          up: norm(o.u),
          onRock: onRockSurface || undefined,
        };
      } else anchor = onRock();
      perches.push(anchor);
      continue;
    }
    // the rest of a group stand close by the first
    const { p, up } = anchor!,
      X = norm(cross(up, Math.abs(up[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
      Z = cross(X, up),
      a = R() * 6.283,
      d = (0.6 + R()) * sp.size * 1.3;
    perches.push({
      p: add(add(p, X, Math.cos(a) * d), Z, Math.sin(a) * d),
      up,
      onRock: onRockSurface || undefined,
    });
  }
  return perches;
}

/** Optional second surface (the site's macro rock) and which species from the site's list belong on it. */
export interface MacroRockPlacement {
  ground: Ground;
  /** Species keys selected for the macro rock on this dive. */
  species: Set<string>;
  /** How many individuals of each selected species to place on the macro rock. */
  countFor?: (sp: MacroSpecies) => number;
}

export function placeMacro(
  ground: Ground,
  species: MacroSpecies[],
  rock?: MacroRockPlacement,
): Perch[][] {
  const clear = clearance(ground.growth);
  const rockClear = rock ? clearance(rock.ground.growth) : undefined;
  return species.map((sp) => {
    const R = namedStream(`macro:${sp.key}`),
      count = Math.round(sp.entry.behaviour.count * sp.abundance);
    const reefPerches = placeOnSurface(sp, ground, clear, R, count, false);
    if (!rock || !rock.species.has(sp.key)) return reefPerches;
    const rockR = namedStream(`macro-rock:${sp.key}`);
    const rockCount =
      rock.countFor?.(sp) ??
      Math.max(1, Math.min(sp.entry.behaviour.group ?? 2, 2));
    const rockPerches = placeOnSurface(
      sp,
      rock.ground,
      rockClear!,
      rockR,
      rockCount,
      true,
    );
    return [...reefPerches, ...rockPerches];
  });
}
