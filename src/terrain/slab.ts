// Thin flat parts of a wreck: plates, flanges and frames, too thin for the distance block's 0.45 m cells. Each is
// drawn as triangles of its own and given a slightly thicker stand-in, which a diver bumps into.
import { vn } from "../maths/noise";
import { clamp } from "../maths/util";
import { add, cross, dot, len, norm, sub } from "../maths/vec";
import type { Vec3 } from "../maths/types";

export interface Slab {
  id: string;
  o: Vec3;
  /** Unit axes: along the plate, through it and across it. */
  ex: Vec3;
  ey: Vec3;
  ez: Vec3;
  /** Half sizes along the three axes, m. */
  hx: number;
  hy: number;
  hz: number;
  /** How far a free edge wanders, m: 0 for a clean one. */
  rag?: number | ((u: number, w: number) => number);
  /** A plate of any outline, star-shaped about its middle, in metres along ex and ez, in place of the box's. */
  poly?: [number, number][];
  /** True where there is no plate, in metres from its middle along ex and ez. */
  hole?: (u: number, w: number) => boolean;
  /** Of those, the doorways and windows it was built with. */
  door?: (u: number, w: number) => boolean;
  /** Stops a diver and darkens what is behind it. */
  solid?: boolean;
  /** Size of the pieces it is drawn in, m. */
  cell?: number;
}

/** A sampled point along a slab's hole or free-edge rim, used to drape bushy growth into openings. */
export interface RimSeat {
  p: Vec3;
  /** Outward face normal (up/side of the slab). */
  n: Vec3;
  /** Unit vector pointing inward into the opening. */
  into: Vec3;
}

export const slabPoint = (s: Slab, u: number, t: number, w: number): Vec3 =>
  add(add(add(s.o, s.ex, u), s.ey, t), s.ez, w);

/** A diver's stand-in is never thinner than this either side of the middle: the field would miss it. */
const BODY = 0.3;

export function slabDistance(s: Slab, x: number, y: number, z: number): number {
  const d = sub([x, y, z], s.o),
    u = dot(d, s.ex),
    w = dot(d, s.ez);
  const qu = Math.abs(u) - s.hx,
    qt = Math.abs(dot(d, s.ey)) - Math.max(s.hy, BODY),
    qw = Math.abs(w) - s.hz;
  const q =
    Math.hypot(Math.max(qu, 0), Math.max(qt, 0), Math.max(qw, 0)) +
    Math.min(Math.max(qu, qt, qw), 0);
  // Far enough out that a way through an opening is not measured as running up to the plate that is not there.
  if (q < 2 && s.hole?.(clamp(u, -s.hx, s.hx), clamp(w, -s.hz, s.hz)))
    return 1e3;
  return q;
}

/** True where a ray from p along the unit vector v passes through the slab within `far` metres. */
export function slabBlocks(
  s: Slab,
  p: number[],
  v: number[],
  far: number,
): boolean {
  const d = sub(p, s.o),
    across = dot(v as Vec3, s.ey);
  if (Math.abs(across) < 1e-4) return false;
  const t = -dot(d, s.ey) / across;
  if (t < 0 || t > far) return false;
  const u = dot(d, s.ex) + t * dot(v as Vec3, s.ex),
    w = dot(d, s.ez) + t * dot(v as Vec3, s.ez);
  return Math.abs(u) < s.hx && Math.abs(w) < s.hz && !s.hole?.(u, w);
}

/**
 * Shared multi-scale crust swell for slab faces and edges, matched to mesh resolution so lumps read cleanly
 * without aliasing. Used by both `slabMesh` and growth seating.
 */
export function slabCrustSwell(p: Vec3, edge: number, crust: number): number {
  if (crust <= 0) return 0;
  const b =
    0.62 * vn(p[0] * 1.65 + 1.3, p[1] * 1.65 + 4.7, p[2] * 1.65 + 9.2) +
    0.38 * vn(p[0] * 3.55 + 5.1, p[1] * 3.55 + 2.3, p[2] * 3.55 + 7.4);
  return crust * (0.28 + 0.65 * edge) + b * crust * (0.65 + 0.9 * edge);
}

const neg = (v: Vec3): Vec3 => [-v[0], -v[1], -v[2]];
const MIN_ISLAND_AREA = 0.08;

/** Accumulate displaced triangle normals per shared position key and overwrite vertex normals smoothly. */
function recomputeSmoothNormals(
  out: number[],
  start: number,
  faceSign: Vec3 | null,
): void {
  const acc = new Map<string, [number, number, number]>();
  const key = (i: number) =>
    `${Math.round(out[i] * 500)},${Math.round(out[i + 1] * 500)},${Math.round(out[i + 2] * 500)}`;
  for (let i = start; i < out.length; i += 21) {
    const a: Vec3 = [out[i], out[i + 1], out[i + 2]],
      b: Vec3 = [out[i + 7], out[i + 8], out[i + 9]],
      c: Vec3 = [out[i + 14], out[i + 15], out[i + 16]];
    let fn = cross(sub(b, a), sub(c, a));
    const fl = len(fn);
    if (fl < 1e-8) continue;
    fn = [fn[0] / fl, fn[1] / fl, fn[2] / fl];
    const ref: Vec3 = faceSign ?? [out[i + 3], out[i + 4], out[i + 5]];
    if (dot(fn, ref) < 0) fn = neg(fn);
    for (let k = 0; k < 3; k++) {
      const vi = i + k * 7,
        vk = key(vi);
      let sum = acc.get(vk);
      if (!sum) acc.set(vk, (sum = [0, 0, 0]));
      sum[0] += fn[0];
      sum[1] += fn[1];
      sum[2] += fn[2];
    }
  }
  for (let i = start; i < out.length; i += 7) {
    const sum = acc.get(key(i));
    if (!sum) continue;
    const l = Math.hypot(sum[0], sum[1], sum[2]);
    if (l > 1e-6) {
      out[i + 3] = sum[0] / l;
      out[i + 4] = sum[1] / l;
      out[i + 5] = sum[2] / l;
    }
  }
}

/** Bisect a hole boundary crossing between solid point `a` and open point `b`. */
function bisectHole(
  hole: (u: number, w: number) => boolean,
  u0: number,
  w0: number,
  s0: boolean,
  u1: number,
  w1: number,
): [number, number] {
  let ax = u0,
    az = w0,
    bx = u1,
    bz = w1;
  for (let k = 0; k < 6; k++) {
    const mx = (ax + bx) * 0.5,
      mz = (az + bz) * 0.5;
    if (!hole(mx, mz) === s0) {
      ax = mx;
      az = mz;
    } else {
      bx = mx;
      bz = mz;
    }
  }
  return [(ax + bx) * 0.5, (az + bz) * 0.5];
}

interface Pt2 {
  u: number;
  w: number;
  edge: boolean;
}

interface Tri2 {
  a: number;
  b: number;
  c: number;
}

/**
 * Position, unit normal and edge (0 to 1) for every corner of every triangle, seven numbers each. When `crust` > 0:
 * - Slabs with holes use marching squares + bisection for smooth ragged contours (no staircase spikes).
 * - Disconnected islands below `0.08 m²` are removed.
 * - Free edges carry a swollen rounded pillow rim.
 * - All faces recompute smooth normals from the displaced triangles so lumps catch light.
 * If `rims` is passed, collects evenly spaced rim seats along interior hole contours for hanging growth.
 */
export function slabMesh(
  s: Slab,
  out: number[],
  crust = 0,
  rims?: RimSeat[],
): void {
  if (s.poly) return polyMesh(s, s.poly, out, crust);
  const rawCell = s.cell ?? 0.4,
    // Cut finer on overgrown narrow beams/rims/posts so lumps bulge in silhouette without exploding huge decks.
    cell =
      crust > 0 && Math.min(s.hx, s.hz) <= 0.85
        ? Math.min(rawCell, 0.28)
        : rawCell,
    nx = Math.max(1, Math.ceil((2 * s.hx) / cell - 0.01)),
    nz = Math.max(1, Math.ceil((2 * s.hz) / cell - 0.01)),
    du = (2 * s.hx) / nx,
    dw = (2 * s.hz) / nz;

  if (crust <= 0 || !s.hole) {
    // Clean grid path (used for bare as-built ship and slabs without holes).
    const kept: boolean[] = [];
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++)
        kept[i + j * nx] = !s.hole?.(
          -s.hx + (i + 0.5) * du,
          -s.hz + (j + 0.5) * dw,
        );
    const has = (i: number, j: number) =>
      i >= 0 && j >= 0 && i < nx && j < nz && kept[i + j * nx];
    const lumpOut = (p: Vec3, n: Vec3, edge: number): Vec3 =>
      crust <= 0 ? p : add(p, n, slabCrustSwell(p, edge, crust));
    const corner = (i: number, j: number) => {
      let u = -s.hx + i * du,
        w = -s.hz + j * dw;
      const free = !(
        has(i - 1, j - 1) &&
        has(i, j - 1) &&
        has(i - 1, j) &&
        has(i, j)
      );
      const rag = typeof s.rag === "function" ? s.rag(u, w) : s.rag;
      if (free && (rag || crust > 0)) {
        const p = slabPoint(s, u, 0, w),
          amp = (rag ?? 0) * 1.4 + crust * 0.9;
        u += amp * vn(p[0] * 1.7, p[1] * 1.7, p[2] * 1.7);
        w += amp * vn(p[2] * 1.7 + 5, p[0] * 1.7, p[1] * 1.7);
      }
      return { u, w, edge: free ? 0.85 : 0.15 };
    };
    const push = (p: Vec3, n: Vec3, edge: number) =>
      out.push(p[0], p[1], p[2], n[0], n[1], n[2], edge);
    const topStart = out.length;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        if (!has(i, j)) continue;
        const c = [
          corner(i, j),
          corner(i + 1, j),
          corner(i + 1, j + 1),
          corner(i, j + 1),
        ];
        for (const k of [0, 1, 2, 0, 2, 3])
          push(
            lumpOut(slabPoint(s, c[k].u, s.hy, c[k].w), s.ey, c[k].edge),
            s.ey,
            c[k].edge,
          );
      }
    const botStart = out.length;
    const down = neg(s.ey);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        if (!has(i, j)) continue;
        const c = [
          corner(i, j),
          corner(i + 1, j),
          corner(i + 1, j + 1),
          corner(i, j + 1),
        ];
        for (const k of [0, 2, 1, 0, 3, 2])
          push(
            lumpOut(slabPoint(s, c[k].u, -s.hy, c[k].w), down, c[k].edge),
            down,
            c[k].edge,
          );
      }
    const rimStart = out.length;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        if (!has(i, j)) continue;
        const c = [
          corner(i, j),
          corner(i + 1, j),
          corner(i + 1, j + 1),
          corner(i, j + 1),
        ];
        for (const [a, b, di, dj] of [
          [0, 1, 0, -1],
          [1, 2, 1, 0],
          [2, 3, 0, 1],
          [3, 0, -1, 0],
        ]) {
          if (has(i + di, j + dj)) continue;
          const n = norm(add(add([0, 0, 0], s.ex, di), s.ez, dj)),
            t0 = lumpOut(slabPoint(s, c[a].u, s.hy, c[a].w), s.ey, 0.85),
            t1 = lumpOut(slabPoint(s, c[b].u, s.hy, c[b].w), s.ey, 0.85),
            b1 = lumpOut(slabPoint(s, c[b].u, -s.hy, c[b].w), down, 0.85),
            b0 = lumpOut(slabPoint(s, c[a].u, -s.hy, c[a].w), down, 0.85);
          if (crust > 0) {
            const m0 = lumpOut(slabPoint(s, c[a].u, 0, c[a].w), n, 0.95),
              m1 = lumpOut(slabPoint(s, c[b].u, 0, c[b].w), n, 0.95),
              nTop = norm(add(n, s.ey, 0.6)),
              nBot = norm(add(n, down, 0.6));
            for (const [p, nr] of [
              [t0, nTop],
              [t1, nTop],
              [m1, n],
              [t0, nTop],
              [m1, n],
              [m0, n],
              [m0, n],
              [m1, n],
              [b1, nBot],
              [m0, n],
              [b1, nBot],
              [b0, nBot],
            ] as [Vec3, Vec3][])
              push(p, nr, 0.9);
          } else {
            const q = [t0, t1, b1, b0];
            for (const k of [0, 1, 2, 0, 2, 3]) push(q[k], n, 0.85);
          }
        }
      }
    if (crust > 0) {
      // Recompute top and bottom independently without corrupting the rim's beveled normals.
      const topEnd = botStart,
        botEnd = rimStart;
      const topSlice = out.slice(topStart, topEnd);
      recomputeSmoothNormals(topSlice, 0, s.ey);
      for (let k = 0; k < topSlice.length; k++) out[topStart + k] = topSlice[k];
      const botSlice = out.slice(botStart, botEnd);
      recomputeSmoothNormals(botSlice, 0, down);
      for (let k = 0; k < botSlice.length; k++) out[botStart + k] = botSlice[k];
    }
    return;
  }

  // Marching-squares path for overgrown slabs with holes: real bisected contours, island pruning, smooth rims.
  const hole = s.hole;
  const pts: Pt2[] = [];
  const ptMap = new Map<string, number>();
  const getPt = (u: number, w: number, edge: boolean): number => {
    const k = `${Math.round(u * 1000)},${Math.round(w * 1000)}`;
    const found = ptMap.get(k);
    if (found !== undefined) {
      if (edge) pts[found].edge = true;
      return found;
    }
    const id = pts.length;
    pts.push({ u, w, edge });
    ptMap.set(k, id);
    return id;
  };
  const gridSolid = new Uint8Array((nx + 1) * (nz + 1));
  const U = (i: number) => -s.hx + i * du;
  const W = (j: number) => -s.hz + j * dw;
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++)
      gridSolid[i + j * (nx + 1)] = hole(U(i), W(j)) ? 0 : 1;
  const isSolid = (i: number, j: number) => gridSolid[i + j * (nx + 1)] === 1;

  // Cache bisected edge crossings so adjacent cells share the exact same vertex index.
  const edgeCache = new Map<string, number>();
  const edgeCross = (i0: number, j0: number, i1: number, j1: number) => {
    const k =
      i0 < i1 || (i0 === i1 && j0 < j1)
        ? `${i0},${j0}-${i1},${j1}`
        : `${i1},${j1}-${i0},${j0}`;
    const found = edgeCache.get(k);
    if (found !== undefined) return found;
    const [cu, cw] = bisectHole(
      hole,
      U(i0),
      W(j0),
      isSolid(i0, j0),
      U(i1),
      W(j1),
    );
    const id = getPt(cu, cw, true);
    edgeCache.set(k, id);
    return id;
  };

  const tris: Tri2[] = [];
  const fan = (poly: number[]) => {
    for (let k = 1; k + 1 < poly.length; k++)
      tris.push({ a: poly[0], b: poly[k], c: poly[k + 1] });
  };
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const s0 = isSolid(i, j),
        s1 = isSolid(i + 1, j),
        s2 = isSolid(i + 1, j + 1),
        s3 = isSolid(i, j + 1);
      const mask = (s0 ? 1 : 0) | (s1 ? 2 : 0) | (s2 ? 4 : 0) | (s3 ? 8 : 0);
      if (mask === 0) continue;
      if (mask === 15) {
        const p0 = getPt(U(i), W(j), i === 0 || j === 0),
          p1 = getPt(U(i + 1), W(j), i + 1 === nx || j === 0),
          p2 = getPt(U(i + 1), W(j + 1), i + 1 === nx || j + 1 === nz),
          p3 = getPt(U(i), W(j + 1), i === 0 || j + 1 === nz);
        tris.push({ a: p0, b: p1, c: p2 }, { a: p0, b: p2, c: p3 });
        continue;
      }
      // Build CCW solid polygon(s) by walking corners and inserting bisected crossings on mixed edges.
      const corners: [number, number, boolean][] = [
        [i, j, s0],
        [i + 1, j, s1],
        [i + 1, j + 1, s2],
        [i, j + 1, s3],
      ];
      // Saddle cases (opposite corners solid): resolve using the cell centre.
      if (mask === 5 || mask === 10) {
        const centreSolid = !hole(U(i) + du * 0.5, W(j) + dw * 0.5);
        const e01 = edgeCross(i, j, i + 1, j),
          e12 = edgeCross(i + 1, j, i + 1, j + 1),
          e23 = edgeCross(i + 1, j + 1, i, j + 1),
          e30 = edgeCross(i, j + 1, i, j);
        const p0 = getPt(U(i), W(j), true),
          p1 = getPt(U(i + 1), W(j), true),
          p2 = getPt(U(i + 1), W(j + 1), true),
          p3 = getPt(U(i), W(j + 1), true);
        if (mask === 5) {
          if (centreSolid) fan([p0, e01, e12, p2, e23, e30]);
          else {
            fan([p0, e01, e30]);
            fan([p2, e23, e12]);
          }
        } else {
          if (centreSolid) fan([p1, e12, e23, p3, e30, e01]);
          else {
            fan([p1, e12, e01]);
            fan([p3, e30, e23]);
          }
        }
        continue;
      }
      const poly: number[] = [];
      for (let k = 0; k < 4; k++) {
        const c0 = corners[k],
          c1 = corners[(k + 1) % 4];
        if (c0[2]) {
          const isOuter =
            c0[0] === 0 || c0[0] === nx || c0[1] === 0 || c0[1] === nz;
          poly.push(getPt(U(c0[0]), W(c0[1]), isOuter));
        }
        if (c0[2] !== c1[2]) poly.push(edgeCross(c0[0], c0[1], c1[0], c1[1]));
      }
      if (poly.length >= 3) fan(poly);
    }
  }
  if (!tris.length) return;

  // Prune disconnected tiny islands / shards smaller than MIN_ISLAND_AREA.
  const triArea = (t: Tri2) => {
    const a = pts[t.a],
      b = pts[t.b],
      c = pts[t.c];
    return (
      0.5 * Math.abs((b.u - a.u) * (c.w - a.w) - (b.w - a.w) * (c.u - a.u))
    );
  };
  const byVert = new Map<number, number[]>();
  tris.forEach((t, ti) => {
    for (const v of [t.a, t.b, t.c]) {
      let l = byVert.get(v);
      if (!l) byVert.set(v, (l = []));
      l.push(ti);
    }
  });
  const keepTri = new Uint8Array(tris.length);
  const visited = new Uint8Array(tris.length);
  for (let start = 0; start < tris.length; start++) {
    if (visited[start]) continue;
    const comp: number[] = [];
    const stack = [start];
    visited[start] = 1;
    let area = 0;
    while (stack.length) {
      const ti = stack.pop()!;
      comp.push(ti);
      area += triArea(tris[ti]);
      const t = tris[ti];
      for (const v of [t.a, t.b, t.c])
        for (const nb of byVert.get(v) ?? [])
          if (!visited[nb]) {
            visited[nb] = 1;
            stack.push(nb);
          }
    }
    if (area >= MIN_ISLAND_AREA) for (const ti of comp) keepTri[ti] = 1;
  }
  const keptTris = tris.filter((_, i) => keepTri[i] === 1);
  if (!keptTris.length) return;

  // Collect boundary directed edges (half-edges appearing only once).
  const edgeUse = new Map<string, { a: number; b: number; n: number }>();
  const ek = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const t of keptTris) {
    for (const [a, b] of [
      [t.a, t.b],
      [t.b, t.c],
      [t.c, t.a],
    ]) {
      const k = ek(a, b);
      const e = edgeUse.get(k);
      if (e) e.n++;
      else edgeUse.set(k, { a, b, n: 1 });
    }
  }
  const rimEdges: [number, number][] = [];
  const adj = new Map<number, number[]>();
  const isOuter = (v: number) =>
    Math.abs(pts[v].u) >= s.hx - 0.04 || Math.abs(pts[v].w) >= s.hz - 0.04;
  for (const e of edgeUse.values()) {
    if (e.n !== 1) continue;
    rimEdges.push([e.a, e.b]);
    if (!isOuter(e.a) || !isOuter(e.b)) {
      if (!isOuter(e.a)) {
        let la = adj.get(e.a);
        if (!la) adj.set(e.a, (la = []));
        la.push(e.b);
      }
      if (!isOuter(e.b)) {
        let lb = adj.get(e.b);
        if (!lb) adj.set(e.b, (lb = []));
        lb.push(e.a);
      }
    }
  }
  // Smooth interior hole contours (6 gentle passes) so every turn angle stays well below 75°.
  for (let pass = 0; pass < 6; pass++) {
    const next = new Map<number, [number, number]>();
    for (const [v, nbs] of adj) {
      if (nbs.length !== 2) continue;
      const p = pts[v],
        a = pts[nbs[0]],
        b = pts[nbs[1]];
      next.set(v, [
        p.u * 0.4 + (a.u + b.u) * 0.3,
        p.w * 0.4 + (a.w + b.w) * 0.3,
      ]);
    }
    for (const [v, [nu, nw]] of next) {
      pts[v].u = nu;
      pts[v].w = nw;
    }
  }

  const down = neg(s.ey);
  const posAt = (v: number, t: number, n: Vec3): Vec3 => {
    const p = pts[v];
    const base = slabPoint(s, p.u, t, p.w);
    return add(base, n, slabCrustSwell(base, p.edge ? 0.85 : 0.15, crust));
  };
  const push = (p: Vec3, n: Vec3, edge: number) =>
    out.push(p[0], p[1], p[2], n[0], n[1], n[2], edge);

  // Top face (with smooth displaced normals).
  const topBuf: number[] = [];
  for (const t of keptTris) {
    for (const v of [t.a, t.b, t.c]) {
      const p = posAt(v, s.hy, s.ey);
      topBuf.push(
        p[0],
        p[1],
        p[2],
        s.ey[0],
        s.ey[1],
        s.ey[2],
        pts[v].edge ? 0.85 : 0.15,
      );
    }
  }
  recomputeSmoothNormals(topBuf, 0, s.ey);
  for (let k = 0; k < topBuf.length; k++) out.push(topBuf[k]);

  // Bottom face (with smooth displaced normals).
  const botBuf: number[] = [];
  for (const t of keptTris) {
    for (const v of [t.a, t.c, t.b]) {
      const p = posAt(v, -s.hy, down);
      botBuf.push(
        p[0],
        p[1],
        p[2],
        down[0],
        down[1],
        down[2],
        pts[v].edge ? 0.85 : 0.15,
      );
    }
  }
  recomputeSmoothNormals(botBuf, 0, down);
  for (let k = 0; k < botBuf.length; k++) out.push(botBuf[k]);

  // Rounded swollen pillow rim along every contour edge, plus RimSeat collection on interior hole edges.
  for (const [a, b] of rimEdges) {
    const pa = pts[a],
      pb = pts[b];
    const du_ = pb.u - pa.u,
      dw_ = pb.w - pa.w;
    const edgeLen = Math.hypot(du_, dw_);
    if (edgeLen < 1e-5) continue;
    // Outward normal in slab (ex, ez) plane for CCW top-face half-edge (a -> b).
    const n2u = dw_ / edgeLen,
      n2w = -du_ / edgeLen;
    const rimN = norm(add(add([0, 0, 0], s.ex, n2u), s.ez, n2w));
    const t0 = posAt(a, s.hy, s.ey),
      t1 = posAt(b, s.hy, s.ey),
      b1 = posAt(b, -s.hy, down),
      b0 = posAt(a, -s.hy, down),
      m0 = posAt(a, 0, rimN),
      m1 = posAt(b, 0, rimN),
      nTop = norm(add(rimN, s.ey, 0.6)),
      nBot = norm(add(rimN, down, 0.6));
    for (const [p, nr] of [
      [t0, nTop],
      [t1, nTop],
      [m1, rimN],
      [t0, nTop],
      [m1, rimN],
      [m0, rimN],
      [m0, rimN],
      [m1, rimN],
      [b1, nBot],
      [m0, rimN],
      [b1, nBot],
      [b0, nBot],
    ] as [Vec3, Vec3][])
      push(p, nr, 0.9);
    if (rims && !isOuter(a) && !isOuter(b)) {
      const steps = Math.max(1, Math.round(edgeLen / 0.25));
      for (let k = 0; k < steps; k++) {
        const f = (k + 0.5) / steps;
        const p: Vec3 = [
          m0[0] + (m1[0] - m0[0]) * f,
          m0[1] + (m1[1] - m0[1]) * f,
          m0[2] + (m1[2] - m0[2]) * f,
        ];
        rims.push({ p, n: rimN, into: rimN });
      }
    }
  }
}

function polyMesh(
  s: Slab,
  poly: [number, number][],
  out: number[],
  crust = 0,
): void {
  const middle = poly.reduce(
    (m, [u, w]) => [m[0] + u / poly.length, m[1] + w / poly.length],
    [0, 0],
  );
  const bump = (p: Vec3, n: Vec3, edge: number): Vec3 =>
    crust <= 0 ? p : add(p, n, slabCrustSwell(p, edge, crust));
  const down: Vec3 = neg(s.ey);
  const topBuf: number[] = [],
    botBuf: number[] = [],
    sideBuf: number[] = [];
  poly.forEach(([u, w], i) => {
    const [u1, w1] = poly[(i + 1) % poly.length];
    const tp0 = bump(slabPoint(s, middle[0], s.hy, middle[1]), s.ey, 0.2),
      tp1 = bump(slabPoint(s, u, s.hy, w), s.ey, 0.85),
      tp2 = bump(slabPoint(s, u1, s.hy, w1), s.ey, 0.85);
    topBuf.push(
      tp0[0],
      tp0[1],
      tp0[2],
      s.ey[0],
      s.ey[1],
      s.ey[2],
      0.2,
      tp1[0],
      tp1[1],
      tp1[2],
      s.ey[0],
      s.ey[1],
      s.ey[2],
      0.85,
      tp2[0],
      tp2[1],
      tp2[2],
      s.ey[0],
      s.ey[1],
      s.ey[2],
      0.85,
    );
    const bp0 = bump(slabPoint(s, middle[0], -s.hy, middle[1]), down, 0.2),
      bp1 = bump(slabPoint(s, u, -s.hy, w), down, 0.85),
      bp2 = bump(slabPoint(s, u1, -s.hy, w1), down, 0.85);
    botBuf.push(
      bp0[0],
      bp0[1],
      bp0[2],
      down[0],
      down[1],
      down[2],
      0.2,
      bp2[0],
      bp2[1],
      bp2[2],
      down[0],
      down[1],
      down[2],
      0.85,
      bp1[0],
      bp1[1],
      bp1[2],
      down[0],
      down[1],
      down[2],
      0.85,
    );
    const side = norm(add(add([0, 0, 0], s.ex, w1 - w), s.ez, u - u1)),
      q = [
        bump(slabPoint(s, u, s.hy, w), s.ey, 0.85),
        bump(slabPoint(s, u1, s.hy, w1), s.ey, 0.85),
        bump(slabPoint(s, u1, -s.hy, w1), down, 0.85),
        bump(slabPoint(s, u, -s.hy, w), down, 0.85),
      ];
    for (const k of [0, 1, 2, 0, 2, 3])
      sideBuf.push(q[k][0], q[k][1], q[k][2], side[0], side[1], side[2], 0.85);
  });
  if (crust > 0) {
    recomputeSmoothNormals(topBuf, 0, s.ey);
    recomputeSmoothNormals(botBuf, 0, down);
    recomputeSmoothNormals(sideBuf, 0, null);
  }
  for (const buf of [topBuf, botBuf, sideBuf])
    for (let k = 0; k < buf.length; k++) out.push(buf[k]);
}
