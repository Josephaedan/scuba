// Where the small animals go: open rock for some, shaded rock for others, an anemone or the foot of a hydroid.
// Each species draws from a stream of its own, so nothing else moves when it is added or left out.
import type { MacroSpecies } from "../fish/zoo";
import type { Growth } from "../growth/place";
import { SPECIES, speciesOf } from "../growth/zoo";
import type { Vec3 } from "../maths/types";
import { add, cross, len, norm, sub } from "../maths/vec";
import { namedStream } from "../maths/random";
import type { Point, Surface } from "./surface";

/** A place for one animal. */
export interface Perch {
  p: Vec3;
  up: Vec3;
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
}

/** A diver is kept this far off the rock, m: src/app/frame.ts. */
const DIVER = 0.75;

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

export function placeMacro(ground: Ground, species: MacroSpecies[]): Perch[][] {
  const clear = clearance(ground.growth);
  return species.map((sp) => {
    const R = namedStream(`macro:${sp.key}`),
      { behaviour, habitat } = sp.entry,
      count = Math.round(behaviour.count * sp.abundance),
      group = behaviour.group ?? 1,
      { shallow, deep } = sp.depths ?? { shallow: 6, deep: 32 };
    const inDepth = (y: number) => -y >= shallow && -y <= deep;
    const fits = (w: Point, relaxed: boolean) =>
      w.p[1] < -6 &&
      w.p[1] - ground.floorY(w.p[0], w.p[2]) > 0.3 &&
      (relaxed || inDepth(w.p[1])) &&
      // open water in front, not the inside of a crack
      ground.distance(add(w.p, w.n, DIVER + 0.05)) > DIVER &&
      (habitat === "shade"
        ? // the sides of the rock and under its ledges
          w.n[1] > -0.5 && w.n[1] < 0.5
        : w.n[1] > 0.6);
    /** The clearest of some places on the rock; shade goes to the darkest of the clear ones. */
    const onRock = (): Perch => {
      let best: Point | undefined,
        score = -1e9;
      for (let t = 0, found = 0; t < TRIES && found < ENOUGH; t++) {
        const w = ground.surface.point(R());
        if (!fits(w, t > TRIES / 2)) continue;
        found++;
        const s =
          Math.min(clear(w.p), 0.25) * 4 - (habitat === "shade" ? w.light : 0);
        if (s > score) {
          score = s;
          best = w;
        }
      }
      best ??= ground.surface.point(R());
      return { p: best.p, up: best.n };
    };
    const hosts = ground.growth.filter((o) => {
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
    const ofDepth = hosts.filter((o) => inDepth(o.p[1]));
    const pool = ofDepth.length ? ofDepth : hosts;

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
        perches.push({ ...onRim(rim), rim });
        continue;
      }
      if (first) {
        if (habitat === "hydroid" && pool.length) {
          // on the rock at the foot of one
          const o = pool[Math.floor(R() * pool.length)];
          anchor = {
            p: add(o.p, [(R() - 0.5) * o.s * 0.5, 0, (R() - 0.5) * o.s * 0.5]),
            up: norm(o.u),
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
      });
    }
    return perches;
  });
}
