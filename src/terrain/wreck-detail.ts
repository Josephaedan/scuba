// The thin parts of a wreck as triangles. They are too slight for the distance field to mesh.
import { mesh } from "../growth/mesh";
import { vn } from "../maths/noise";
import { add, len, sub } from "../maths/vec";
import type { Tube } from "./wreck";

/**
 * Position and unit normal for every corner of every triangle, six numbers each. Rods carry lumps of growth,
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
  return m.v.filter((_, i) => i % 8 < 6);
}
