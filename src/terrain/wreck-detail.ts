// The thin parts of a wreck as triangles. They are too slight for the distance field to mesh.
import { vn } from "../maths/noise";
import { add, cross, len, norm, sub } from "../maths/vec";
import { cubeKey } from "../maths/cells";
import { rods } from "./rods";
import type { Tube } from "./wreck";

/**
 * Position, unit normal and edge for every corner of every triangle, seven numbers each. Rods carry lumps of growth,
 * with ragged strands hanging from them. All of it is placed by noise, not by the random stream.
 */
export function detailMesh(tubes: Tube[], bare = false): number[] {
  const m = rods();
  for (const t of tubes) {
    if (t.fitting) {
      const edge = t.surface && { cargo: 2, tyre: 3, alloy: 4 }[t.surface];
      m.tube(t.a, t.b, t.radius, t.flare ?? t.radius, 10, edge);
      // Its end, closed, unless it is a mouth.
      if (!t.flare) m.ball(t.b, t.radius, 0.35, edge);
      continue;
    }
    const thick = !bare && t.radius > 0.2,
      run = sub(t.b, t.a),
      // A rod is drawn in short lengths, so that it can be uneven.
      pieces = Math.max(1, Math.round(len(run) / (thick ? 1.2 : 2.4)));
    // Thick rods taper to their far end and are bent a little.
    const width = (p: number[], u: number) =>
      t.radius *
      (thick ? 1.25 - 0.55 * u : 1) *
      (1 + 0.3 * vn(p[0] * 1.9, p[1] * 1.9, p[2] * 1.9));
    const along = (u: number) => {
      const p = add(t.a, run, u),
        bend = thick ? 0.45 * Math.sin(u * Math.PI) : 0;
      return add(p, [
        bend * vn(p[0] * 0.3, p[1] * 0.3, 5),
        bend * vn(p[1] * 0.3, p[2] * 0.3, 9),
        bend * vn(p[2] * 0.3, p[0] * 0.3, 2),
      ]);
    };
    for (let i = 0; i < pieces; i++) {
      const a = along(i / pieces),
        b = along((i + 1) / pieces);
      m.tube(
        a,
        b,
        width(a, i / pieces),
        width(b, (i + 1) / pieces),
        thick ? 12 : 4,
      );
      const n = vn(a[0] * 3.1 + 7, a[1] * 3.1, a[2] * 3.1);
      if (bare || t.radius < 0.085 || n < -0.15) continue;
      const lump = add(a, [n * 0.2, 0.05, -n * 0.15]);
      m.ball(lump, t.radius * (0.9 + Math.abs(n)) + 0.05, 0.8);
    }
  }
  return m.v;
}

/** What a scattering of growth is like: how far apart, how large and how tall, and how much is left bare. */
export interface Scatter {
  /** At most one in each cube this wide, m. */
  every: number;
  radius: [number, number];
  /** Height over radius. */
  tall: number;
  /** Share of places left bare. */
  bare: number;
  /** Growth comes in patches, with clean plate between them. */
  patchy?: boolean;
}

/**
 * Small uneven clumps of growth, each a rough dome, on some of the places given. Which ones is decided by where
 * they are, so no random numbers are drawn. Each clump goes to `grow` with the place it stands on.
 */
export function lumpMesh<S extends { p: number[]; n: number[] }>(
  seats: S[],
  { every, radius: [least, most], tall, bare, patchy }: Scatter,
  grow: (seat: S, dome: Float64Array) => void,
): void {
  const around = 6,
    rings = 2,
    // Two triangles for each piece of a ring, one in the top ring. The same list serves every clump.
    out = new Float64Array(around * (2 * rings - 1) * 3 * 7);
  const taken = new Set<number>();
  for (const seat of seats) {
    const { p, n } = seat;
    const pick = (vn(p[0] * 2.7 + 3, p[1] * 2.7, p[2] * 2.7) + 1) / 2;
    const cell = cubeKey(p[0] / every, p[1] / every, p[2] / every);
    if (pick < bare || taken.has(cell)) continue;
    if (patchy && vn(p[0] * 0.3 + 7, p[1] * 0.3, p[2] * 0.3) < -0.05) continue;
    taken.add(cell);
    const size = (vn(p[0] * 5.3, p[1] * 5.3 + 9, p[2] * 5.3) + 1) / 2,
      radius = least + (most - least) * size * size,
      side = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      other = cross(side, n);
    const at = (i: number, k: number): number[] => {
      const turn = ((i % around) / around) * 6.2832 + pick * 6,
        rise = (k / rings) * 1.5708,
        flat = Math.cos(rise),
        lumpy =
          1 +
          0.8 * vn(p[0] * 7 + (i % around) * 1.7, p[1] * 7 + k * 2.3, p[2] * 7);
      const r = radius * (k === rings ? 1 : lumpy);
      let q = add(p, side, Math.cos(turn) * flat * r);
      q = add(q, other, Math.sin(turn) * flat * r);
      return add(q, n, Math.sin(rise) * r * tall - 0.05);
    };
    /**
     * Smooth, and half the plate's own: away from a point under the middle of the dome, turned towards the way the
     * plate faces. Its own shape alone lit each clump as a dark faceted stone.
     */
    const facing = (q: number[]) =>
      norm(add(norm(sub(q, add(p, n, -radius * 0.3))), n, 1));
    // Each point is shared by the pieces round it: made once, with its normal.
    const points: number[][] = [];
    for (let k = 0; k <= rings; k++)
      for (let i = 0; i < around; i++) {
        const q = at(i, k);
        points.push([...q, ...facing(q), 0.5]);
      }
    let o = 0;
    for (let k = 0; k < rings; k++)
      for (let i = 0; i < around; i++) {
        const next = (i + 1) % around,
          low = k * around,
          high = low + around;
        const q = [low + i, low + next, high + next, high + i];
        // The top ring closes to one point, so it takes one triangle a side.
        for (const v of k === rings - 1 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3])
          for (const x of points[q[v]]) out[o++] = x;
      }
    grow(seat, out);
  }
}
