// Where an animal that sits or crawls can be: a flat enough bit of rock that the large corals leave clear.
import type { Growth, SurfacePoint } from "../growth/place";
import type { Vec3 } from "../maths/types";
import { add, cross, len, norm, sub } from "../maths/vec";
import { R } from "../maths/random";

/** Looks through random points of the reef for one that suits an animal of this size. */
export function findSpots(
  vtx: () => SurfacePoint,
  inst: Growth[],
  floorY: (x: number, z: number) => number,
) {
  // Growth by the cubic metre it stands in. Turf is low enough to sit among.
  const cells = new Map<string, Growth[]>(),
    key = (x: number, y: number, z: number) =>
      `${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`;
  for (const o of inst) {
    if (o.k === 5) continue;
    const k = key(o.p[0], o.p[1], o.p[2]);
    cells.get(k)?.push(o) ?? cells.set(k, [o]);
  }
  /** How far the nearest coral's crown is from p, m. */
  const clearance = (p: number[]) => {
    let near = 1;
    for (let x = -1; x < 2; x++)
      for (let y = -1; y < 2; y++)
        for (let z = -1; z < 2; z++)
          for (const o of cells.get(key(p[0] + x, p[1] + y, p[2] + z)) ?? [])
            near = Math.min(near, len(sub(o.p, p)) - o.r);
    return near;
  };
  /** `upright` animals may sit on a steeper slope than a fish lying on its belly. */
  return (
    size: number,
    upright: boolean,
    inRange: (y: number) => boolean,
  ): SurfacePoint => {
    let best = vtx(),
      score = -1e9;
    for (let t = 0, found = 0; t < 3000 && found < 40; t++) {
      const w = vtx();
      if (
        w.n[1] < (upright ? 0.55 : 0.75) ||
        w.p[1] > -6 ||
        w.p[1] - floorY(w.p[0], w.p[2]) < 0.3 ||
        (t < 2000 && !inRange(w.p[1]))
      )
        continue;
      found++;
      // room enough is enough; among those, the best lit
      const s = Math.min(clearance(w.p), size * 0.5) * 8 + w.l[0];
      if (s > score) {
        score = s;
        best = w;
      }
    }
    return best;
  };
}

type Field = {
  floorHeight: (x: number, z: number) => number;
  distance: (p: number[]) => number;
};

/** The sand's own slope at a point. */
export function floorNormal(
  floorY: Field["floorHeight"],
  x: number,
  z: number,
): Vec3 {
  const e = 0.3;
  return norm([
    floorY(x - e, z) - floorY(x + e, z),
    2 * e,
    floorY(x, z - e) - floorY(x, z + e),
  ]);
}

/** Open, gently sloping sand a few metres out from the reef or wreck, with no rock or steel over the disc. */
export function sandSpot(
  vtx: () => SurfacePoint,
  { floorHeight, distance }: Field,
  size: number,
  inRange: (y: number) => boolean,
): { p: Vec3; n: Vec3 } {
  let best: { p: Vec3; n: Vec3 } | undefined;
  for (let t = 0; t < 600; t++) {
    const w = vtx(),
      a = R() * 6.28318,
      out = 1.5 + R() * 6,
      x = w.p[0] + Math.cos(a) * out,
      z = w.p[2] + Math.sin(a) * out,
      y = floorHeight(x, z),
      spot = {
        p: [x, y + 0.008, z] as Vec3,
        n: floorNormal(floorHeight, x, z),
      };
    best ??= spot;
    const clear = (dx: number, dz: number, high: number) =>
      distance([x + dx, floorHeight(x + dx, z + dz) + high, z + dz]) >
      high * 0.45;
    const r = size * 0.45;
    if (
      spot.n[1] > 0.96 &&
      (t > 400 || inRange(y)) &&
      clear(0, 0, 0.3) &&
      clear(0, 0, 1) &&
      clear(r, 0, 0.25) &&
      clear(-r, 0, 0.25) &&
      clear(0, r, 0.25) &&
      clear(0, -r, 0.25)
    )
      return spot;
  }
  return best!;
}

/**
 * A place on the rock with rock beside or over it, for an animal that hides: a crevice, the foot of a step, under
 * a ledge. `face` points out of it, the most open way.
 */
export function shelterSpot(
  vtx: () => SurfacePoint,
  { floorHeight, distance }: Field,
  size: number,
  inRange: (y: number) => boolean,
): { p: Vec3; n: Vec3; face: Vec3 } {
  let best: { p: Vec3; n: Vec3; face: Vec3 } | undefined,
    score = -1e9;
  for (let t = 0, found = 0; t < 16000 && found < 500; t++) {
    const w = vtx(),
      p = w.p as Vec3,
      n = w.n as Vec3;
    if (
      n[1] < 0.6 ||
      p[1] > -6 ||
      // lower than this the sand lies over the rock
      p[1] - floorHeight(p[0], p[2]) < 0.22 ||
      (t < 12000 && !inRange(p[1]))
    )
      continue;
    found++;
    const side = norm(cross(n, [1, 0, 0])),
      fore = cross(side, n),
      reach = Math.max(0.12, size * 0.45);
    let walls = 0,
      open: Vec3 = [0, 0, 0];
    for (let k = 0; k < 8; k++) {
      const g = k * 0.785398,
        way = add(add([0, 0, 0], fore, Math.cos(g)), side, Math.sin(g));
      if (distance(add(add(p, way, reach), n, 0.1)) < 0.05) walls++;
      else open = add(open, way);
    }
    const roofed = distance(add(p, n, 0.3)) < 0.12;
    // walled on some sides, never shut in; then the better lit, so that it can be seen
    const s = (walls > 6 ? 0 : Math.min(walls, 5)) + (roofed ? 2 : 0) + w.l[0],
      face = len(open) > 0.1 ? norm(open) : (fore as Vec3);
    // one that no diver could see is no use: the way out must be open
    const out = norm(add(face, n, 1.2));
    if (s > score && distance(add(p, out, 0.4)) > 0.16) {
      score = s;
      // clear of the roughness of the rock
      best = { p: add(p, n, 0.012), n, face };
    }
  }
  if (best) return best;
  const w = vtx();
  return { p: w.p as Vec3, n: w.n as Vec3, face: [1, 0, 0] };
}
