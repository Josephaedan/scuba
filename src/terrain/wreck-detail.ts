// The thin parts of a wreck as triangles. They are too slight for the distance field to mesh.
import { mesh } from "../growth/mesh";
import { vn } from "../maths/noise";
import { add, cross, len, norm, sub } from "../maths/vec";
import type { Tube } from "./wreck";

/**
 * Position, unit normal and edge for every corner of every triangle, seven numbers each. Rods carry lumps of growth,
 * with ragged strands hanging from them. All of it is placed by noise, not by the random stream.
 */
export function detailMesh(tubes: Tube[]): number[] {
  const m = mesh();
  for (const t of tubes) {
    const thick = t.radius > 0.2,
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
        0,
        0,
        thick ? 12 : 4,
      );
      const n = vn(a[0] * 3.1 + 7, a[1] * 3.1, a[2] * 3.1);
      if (t.radius < 0.085 || n < -0.15) continue;
      const lump = add(a, [n * 0.2, 0.05, -n * 0.15]);
      m.ball(lump, t.radius * (0.9 + Math.abs(n)) + 0.05, 0, 0.8);
      if (thick && n > 0.05)
        m.tube(
          lump,
          add(lump, [n * 0.5, -0.3 - 1.4 * n, n * 0.35]),
          0.09,
          0.02,
          0,
          0,
          3,
        );
    }
  }
  // growth/mesh.ts keeps two more numbers per vertex, which a wreck has no use for.
  // growth/mesh.ts keeps two more numbers per vertex: one of them is replaced by how much of an edge this is.
  return m.v.flatMap((x, i) => (i % 8 < 6 ? [x] : i % 8 === 6 ? [0.35] : []));
}

/**
 * Low encrusting lumps, each a flattened uneven dome, on some of the places given. Which ones is decided by
 * where they are, so no random numbers are drawn.
 */
export function lumpMesh(seats: { p: number[]; n: number[] }[]): number[] {
  const out: number[] = [];
  const taken = new Set<string>();
  for (const { p, n } of seats) {
    const pick = vn(p[0] * 2.7 + 3, p[1] * 2.7, p[2] * 2.7);
    const cell = `${p.map((x) => Math.floor(x / 1.9))}`;
    if (pick < 0.16 || taken.has(cell)) continue;
    taken.add(cell);
    const radius = 0.16 + 0.45 * (pick - 0.16),
      side = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      other = cross(side, n),
      around = 9,
      rings = 3;
    const at = (i: number, k: number): number[] => {
      const turn = ((i % around) / around) * 6.2832,
        rise = (k / rings) * 1.5708,
        flat = Math.cos(rise),
        lumpy =
          1 +
          0.45 *
            vn(p[0] * 3 + (i % around) * 1.7, p[1] * 3 + k * 2.3, p[2] * 3);
      const r = radius * (k === rings ? 1 : lumpy);
      let q = add(p, side, Math.cos(turn) * flat * r);
      q = add(q, other, Math.sin(turn) * flat * r);
      return add(q, n, Math.sin(rise) * r * 0.26 - 0.06);
    };
    /** Smooth: away from a point under the middle of the dome. */
    const facing = (q: number[]) => norm(sub(q, add(p, n, -radius * 0.45)));
    for (let k = 0; k < rings; k++)
      for (let i = 0; i < around; i++) {
        const q = [at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)];
        for (const v of [0, 1, 2, 0, 2, 3])
          out.push(...q[v], ...facing(q[v]), 0.4);
      }
  }
  return out;
}
