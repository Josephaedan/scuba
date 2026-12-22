// Where an animal that sits or crawls can be: a flat enough bit of rock that the large corals leave clear.
import type { Growth, SurfacePoint } from "../growth/place";
import { len, sub } from "../maths/vec";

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
