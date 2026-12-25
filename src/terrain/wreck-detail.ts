// The thin parts of a wreck as triangles. They are too slight for the distance field to mesh.
import { vn } from "../maths/noise";
import { add, cross, len, norm, sub } from "../maths/vec";
import { rods } from "./rods";
import type { Tube } from "./wreck";

/** Shared multi-scale crust displacement for rods, used by both `detailMesh` and growth seating. */
export function rodCrustBump(
  p: number[],
  radius: number,
  crust: number,
  grown = false,
): number {
  if (crust <= 0) return 0;
  // Aim for genuine 25–35% radius variation on thick beams: swellings 0.3–1 m long plus smaller knobs.
  // Value noise averages near 0, so stretch it (`* 2.2`, clamped) to use the full relief range.
  const amp =
    Math.min(0.26, Math.max(0.055, radius * 0.38)) * (grown ? 1.15 : 1);
  const n1 = Math.max(
    -1,
    Math.min(
      1,
      vn(p[0] * 1.35 + 1.1, p[1] * 1.35 + 3.7, p[2] * 1.35 + 7.3) * 2.2,
    ),
  );
  const n2 = Math.max(
    -1,
    Math.min(1, vn(p[0] * 3.8 + 4.3, p[1] * 3.8 + 1.9, p[2] * 3.8 + 6.1) * 2.2),
  );
  const n3 = Math.max(
    -1,
    Math.min(1, vn(p[0] * 7.2 + 8.7, p[1] * 7.2 + 2.5, p[2] * 7.2 + 4.9) * 2.2),
  );
  return amp * (0.52 * n1 + 0.32 * n2 + 0.16 * n3);
}

/** Shared centreline bend for thick rods so growth seating follows the exact drawn axis. */
export function rodBend(p: number[], thick: boolean, u: number): number[] {
  const bend = thick ? 0.45 * Math.sin(u * Math.PI) : 0;
  if (bend === 0) return p;
  return add(p, [
    bend * vn(p[0] * 0.3, p[1] * 0.3, 5),
    bend * vn(p[1] * 0.3, p[2] * 0.3, 9),
    bend * vn(p[2] * 0.3, p[0] * 0.3, 2),
  ]);
}

/**
 * Position, unit normal and edge for every corner of every triangle, seven numbers each. When `crust > 0`,
 * rods are cut finely and displaced radially with multi-scale world-space noise so outlines are knobbly along
 * their whole length. All of it is placed by noise, not by the random stream.
 */
export function detailMesh(tubes: Tube[], bare = false, crust = 0): number[] {
  const m = rods();
  const EDGE = 0.35;
  const pt = (p: number[], n: number[]) =>
    m.v.push(p[0], p[1], p[2], n[0], n[1], n[2], EDGE);

  for (const t of tubes) {
    if (t.fitting) {
      m.tube(t.a, t.b, t.radius, t.flare ?? t.radius, 10);
      // Its end, closed, unless it is a mouth.
      if (!t.flare) m.ball(t.b, t.radius, 0.35);
      continue;
    }
    const thick = !bare && t.radius > 0.2,
      run = sub(t.b, t.a),
      long = len(run),
      // Finely subdivide overgrown rods so multi-scale lumps shape the actual silhouette.
      step =
        !bare && crust > 0 ? (t.radius > 0.14 ? 0.2 : 0.28) : thick ? 1.2 : 2.4,
      pieces = Math.max(1, Math.min(80, Math.round(long / step))),
      seg = !bare && crust > 0 ? (t.radius > 0.14 ? 16 : 10) : thick ? 12 : 4;
    const baseWidth = (p: number[], u: number) =>
      t.radius *
        (thick ? 1.25 - 0.55 * u : 1) *
        (1 +
          (crust > 0 ? 0.18 : 0.3) * vn(p[0] * 1.9, p[1] * 1.9, p[2] * 1.9)) +
      crust * (t.grown ? 0.48 : 0.22);
    const along = (u: number) => rodBend(add(t.a, run, u), thick, u);

    if (bare || crust <= 0) {
      for (let i = 0; i < pieces; i++) {
        const a = along(i / pieces),
          b = along((i + 1) / pieces);
        m.tube(
          a,
          b,
          baseWidth(a, i / pieces),
          baseWidth(b, (i + 1) / pieces),
          seg,
        );
        const n = vn(a[0] * 3.1 + 7, a[1] * 3.1, a[2] * 3.1);
        if (bare || t.radius < 0.085 || n < -0.15) continue;
        const lump = add(a, [n * 0.2, 0.05, -n * 0.15]);
        m.ball(lump, t.radius * (0.9 + Math.abs(n)) + 0.05, 0.8);
      }
      continue;
    }

    // Overgrown knobbly tube: build displaced rings with recomputed smooth normals.
    const d = norm(run),
      side = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      up = cross(side, d);
    const rings: { p: number[]; n: number[] }[][] = [];
    for (let i = 0; i <= pieces; i++) {
      const u = i / pieces,
        c = along(u),
        r0 = baseWidth(c, u),
        ring: { p: number[]; n: number[] }[] = [];
      for (let j = 0; j < seg; j++) {
        const th = (j / seg) * Math.PI * 2,
          dir = add(
            [
              side[0] * Math.cos(th),
              side[1] * Math.cos(th),
              side[2] * Math.cos(th),
            ],
            up,
            Math.sin(th),
          ),
          raw = add(c, dir, r0),
          dr = rodCrustBump(raw, t.radius, crust, t.grown),
          p = add(c, dir, Math.max(0.015, r0 + dr));
        ring.push({ p, n: dir });
      }
      rings.push(ring);
    }
    // Recompute smooth vertex normals from neighbouring displaced points so shading matches the real knobs.
    for (let i = 0; i <= pieces; i++) {
      const i0 = Math.max(0, i - 1),
        i1 = Math.min(pieces, i + 1);
      for (let j = 0; j < seg; j++) {
        const j0 = (j + seg - 1) % seg,
          j1 = (j + 1) % seg;
        const ta = sub(rings[i1][j].p, rings[i0][j].p),
          tt = sub(rings[i][j1].p, rings[i][j0].p);
        const n = cross(ta, tt);
        const l = len(n);
        if (l > 1e-6) {
          const out = rings[i][j].n;
          const sign =
            n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0 ? -1 : 1;
          rings[i][j].n = [
            (n[0] * sign) / l,
            (n[1] * sign) / l,
            (n[2] * sign) / l,
          ];
        }
      }
    }
    for (let i = 0; i < pieces; i++) {
      for (let j = 0; j < seg; j++) {
        const j1 = (j + 1) % seg;
        const A = rings[i][j],
          B = rings[i][j1],
          C = rings[i + 1][j1],
          D = rings[i + 1][j];
        pt(A.p, A.n);
        pt(B.p, B.n);
        pt(C.p, C.n);
        pt(A.p, A.n);
        pt(C.p, C.n);
        pt(D.p, D.n);
      }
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
  grow: (seat: S, dome: number[]) => void,
): void {
  const taken = new Set<string>();
  for (const seat of seats) {
    const { p, n } = seat;
    const pick = (vn(p[0] * 2.7 + 3, p[1] * 2.7, p[2] * 2.7) + 1) / 2;
    const cell = `${p.map((x) => Math.floor(x / every))}`;
    if (pick < bare || taken.has(cell)) continue;
    if (patchy && vn(p[0] * 0.3 + 7, p[1] * 0.3, p[2] * 0.3) < -0.05) continue;
    taken.add(cell);
    const size = (vn(p[0] * 5.3, p[1] * 5.3 + 9, p[2] * 5.3) + 1) / 2,
      radius = least + (most - least) * size * size,
      side = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      other = cross(side, n),
      around = 6,
      rings = 2;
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
    const out: number[] = [];
    for (let k = 0; k < rings; k++)
      for (let i = 0; i < around; i++) {
        const next = (i + 1) % around,
          low = k * around,
          high = low + around;
        const q = [low + i, low + next, high + next, high + i];
        // The top ring closes to one point, so it takes one triangle a side.
        for (const v of k === rings - 1 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3])
          out.push(...points[q[v]]);
      }
    grow(seat, out);
  }
}
