// One macro rock per site: a coral rubble bommie on reef sites, or a fallen piece of encrusted plating on
// wreck sites. It has its own high-detail mesh and Surface for small animals, belongs to the terrain query,
// and carries small growth from its own seeded stream so nothing else moves.
import type { Site } from "../config/parse";
import type { Growth } from "../growth/place";
import { amount, grows, speciesIndex, SPECIES } from "../growth/zoo";
import { hex } from "../maths/colour";
import { vn } from "../maths/noise";
import { namedStream } from "../maths/random";
import type { Vec, Vec3 } from "../maths/types";
import { add, cross, dot, len, norm, sub } from "../maths/vec";
import type { Field } from "../terrain/field";
import { MATERIAL } from "../terrain/mesh";
import { meshSurface, type Surface } from "./surface";

/** A solid SDF handle registered into Field so collision, fish, torch shadows and sightlines see it. */
export interface MacroRockSolid {
  centre: Vec3;
  /** Bounding sphere radius around `centre`, m. */
  radius: number;
  distance: (p: Vec) => number;
}

/** The built macro rock: its placement, SDF, high-detail mesh, Surface and small growth. */
export interface MacroRock extends MacroRockSolid {
  kind: "rock" | "wreck";
  /** Highest point of the rock, m. */
  top: Vec3;
  /** Anchor for the soft floating marker above the rock. */
  marker: Vec3;
  /** High-detail vertex buffer (8 floats: pos, normal, ao, sun) and triangle indices. */
  V: Float32Array;
  I: Uint32Array;
  /** Hull coordinates (3 floats/vert) when `kind === "wreck"`. */
  hull?: Float32Array;
  /** Vertex count in `V` (all vertices are usable as animal seats). */
  count: number;
  /** Own Surface for placeMacro and createMacro. */
  surface: Surface;
  /** Small growth framing the rock, clear of animal perches. */
  growth: Growth[];
}

/** Rough rock surface displacement around a unit direction, deterministic from a seed offset. */
function rockShape(dir: Vec3, seed: number): number {
  const n1 = vn(dir[0] * 1.9 + seed, dir[1] * 2.1 + 3, dir[2] * 1.9 + 7);
  const n2 = vn(dir[0] * 4.3 + seed + 19, dir[1] * 4.8 + 11, dir[2] * 4.3 + 23);
  const n3 = vn(dir[0] * 9.5 + seed + 41, dir[1] * 9.5 + 31, dir[2] * 9.5 + 53);
  // Layered ledges and small pockets, richer on the sides and flatter on the top shelf.
  const ledge = 0.08 * Math.sin(dir[1] * 9.0 + n1 * 4.5);
  return 0.86 + 0.24 * n1 + 0.11 * n2 + 0.045 * n3 + ledge;
}

/** Smooth-min of two signed distances. */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k));
  return b + (a - b) * h - k * h * (1 - h);
}

/** Distance from point p to an axis-aligned box centred at origin with half-extents h. */
function sdBox(
  x: number,
  y: number,
  z: number,
  hx: number,
  hy: number,
  hz: number,
): number {
  const dx = Math.abs(x) - hx,
    dy = Math.abs(y) - hy,
    dz = Math.abs(z) - hz;
  return (
    Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) +
    Math.min(Math.max(dx, dy, dz), 0)
  );
}

/** Checks that a line between two points stays in open water (distance > minClear). */
function lineClear(
  distance: (p: Vec) => number,
  from: Vec3,
  to: Vec3,
  minClear = 0.35,
): boolean {
  const d = sub(to, from),
    L = len(d);
  if (L < 0.1) return true;
  const steps = Math.ceil(L / 0.35);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (distance(add(from, d, t)) < minClear) return false;
  }
  return true;
}

/**
 * Resolves where the macro rock rests on the ground. Uses `site.macroRock` when clear and reachable,
 * otherwise searches deterministically near the start point (within ~5 m).
 */
export function resolveMacroRock(
  site: Site,
  field: Field,
): { centre: Vec3; kind: "rock" | "wreck"; seed: number; yaw: number } {
  const kind: "rock" | "wreck" = field.ships.length > 0 ? "wreck" : "rock";
  const start: Vec3 = [site.start.x, -site.start.depth, site.start.z];
  const maxR = Math.max(4, site.boundary.radius - 2.5);
  const seed = namedStream(`macro-rock:${site.id}`)() * 100 + 5;
  const yaw = site.start.yaw + Math.PI * 0.15;

  const isGood = (
    x: number,
    z: number,
  ): { ok: boolean; score: number; centre: Vec3 } => {
    if (Math.hypot(x, z) > maxR)
      return {
        ok: false,
        score: -1e9,
        centre: [x, field.floorHeight(x, z), z],
      };
    const floor = field.floorHeight(x, z);
    const centre: Vec3 = [x, floor + (kind === "wreck" ? 0.12 : 0.08), z];
    const above: Vec3 = [x, floor + 1.05, z];
    const farFromStart = Math.hypot(x - start[0], z - start[2]);
    // Clear of pinnacles/wreck hulls and reachable from start.
    const dAbove = field.distance(above);
    const dSide = Math.min(
      field.distance([x + 1.15, floor + 0.85, z]),
      field.distance([x - 1.15, floor + 0.85, z]),
      field.distance([x, floor + 0.85, z + 1.15]),
      field.distance([x, floor + 0.85, z - 1.15]),
    );
    const reachable = lineClear(
      field.distance,
      start,
      [x, floor + 1.25, z],
      0.3,
    );
    // Keep away from immediate start spawn so diver never starts inside it.
    const notOnStart = farFromStart >= 2.1;
    // Also ensure water surface headroom.
    const underWater = floor + 1.6 < -1.0;
    const ok =
      notOnStart && underWater && dAbove > 0.7 && dSide > 0.25 && reachable;
    // Prefer spots close to 3.8-4.8 m ahead of the start, with generous open water.
    const idealDist = 4.2;
    const distPenalty = Math.abs(farFromStart - idealDist) * 1.2;
    const score =
      Math.min(dAbove, 2.5) +
      Math.min(dSide, 1.5) * 0.6 -
      distPenalty +
      (reachable ? 2 : -10);
    return { ok, score, centre };
  };

  // First try the configured (or default) macroRock coordinates.
  const cand0 = isGood(site.macroRock.x, site.macroRock.z);
  if (cand0.ok) return { centre: cand0.centre, kind, seed, yaw };

  // Otherwise search rings within ~2.6 to 5.4 m around start, sweeping out from the starting heading.
  let best = cand0;
  const radii = [3.6, 4.4, 3.0, 5.0, 5.5, 2.5];
  const angles = 24;
  for (const r of radii) {
    for (let i = 0; i < angles; i++) {
      // Alternate left and right of start.yaw so the rock stays roughly ahead of the diver.
      const k = i % 2 === 0 ? i / 2 : -(i + 1) / 2;
      const a = site.start.yaw + (k / angles) * Math.PI * 2;
      const x = start[0] + r * Math.sin(a);
      const z = start[2] - r * Math.cos(a);
      const c = isGood(x, z);
      if (c.ok && c.score > best.score) {
        best = c;
      } else if (!best.ok && c.score > best.score) {
        best = c;
      }
    }
    if (best.ok) break;
  }
  return { centre: best.centre, kind, seed, yaw };
}

/** Builds a detailed coral rubble bommie mesh + matching analytic SDF. */
function buildCoralRock(
  centre: Vec3,
  seed: number,
  field: Field,
): {
  V: Float32Array;
  I: Uint32Array;
  solid: MacroRockSolid;
  top: Vec3;
} {
  // Bommie dimensions: ~1.9 m wide, ~1.55 m deep, ~0.95 m tall above floor.
  const rx = 0.92,
    ry = 0.72,
    rz = 0.78;
  const radiusAtDir = (dir: Vec3): [number, number, number] => {
    const theta = Math.atan2(dir[2], dir[0]);
    const sp = Math.hypot(dir[0], dir[2]);
    const cp = dir[1];
    const k = rockShape(dir, seed);
    const lobeBias =
      1 +
      0.16 * Math.cos(theta * 2 + 0.5) * sp +
      0.1 * Math.sin(theta * 3 - 0.8) * sp * sp;
    const crownFlat = cp > 0.72 ? 1 - (cp - 0.72) * 0.42 : 1;
    return [
      rx * 1.18 * k * lobeBias,
      ry * 1.12 * k * crownFlat,
      rz * 1.15 * k * lobeBias,
    ];
  };
  const midY = centre[1] + 0.18;
  const distance = (p: Vec): number => {
    const lx = p[0] - centre[0],
      ly = p[1] - midY,
      lz = p[2] - centre[2];
    const L = Math.hypot(lx, ly, lz);
    if (L < 1e-5) return -0.7;
    const dir: Vec3 = [lx / L, ly / L, lz / L];
    const [sx, sy, sz] = radiusAtDir(dir);
    // Radial SDF scaled by the ellipsoid surface distance in direction `dir`.
    const surfR = 1 / Math.hypot(dir[0] / sx, dir[1] / sy, dir[2] / sz);
    // Scale slightly to stay conservative (Lipschitz <= 1) for raymarching/collision.
    return (L - surfR) * 0.82;
  };
  const radius = 1.65;

  // High-resolution deformed sphere dome (no holes underneath, extends slightly below floor).
  const segU = 68,
    segV = 40;
  const V: number[] = [];
  const I: number[] = [];
  const samplePt = (u: number, v: number): Vec3 => {
    const theta = u * Math.PI * 2;
    // phi from top (0) to slightly below equator (0.64 * PI)
    const phi = v * Math.PI * 0.64;
    const sp = Math.sin(phi),
      cp = Math.cos(phi);
    const dir: Vec3 = [sp * Math.cos(theta), cp, sp * Math.sin(theta)];
    const [sx, sy, sz] = radiusAtDir(dir);
    const wx = centre[0] + dir[0] * sx,
      wz = centre[2] + dir[2] * sz;
    let y = midY + dir[1] * sy;
    const floor = field.floorHeight(wx, wz);
    if (v > 0.86) {
      const sink = (v - 0.86) / 0.14;
      y = Math.min(y, floor - 0.08 * sink);
    }
    return [wx, y, wz];
  };

  // Generate grid of positions first so normals come from exact neighbor slopes.
  const grid: Vec3[] = [];
  let maxY = -1e9,
    top: Vec3 = [centre[0], centre[1] + 0.9, centre[2]];
  for (let j = 0; j <= segV; j++) {
    const v = j / segV;
    for (let i = 0; i <= segU; i++) {
      const u = i / segU;
      const p = samplePt(u, v);
      grid.push(p);
      if (p[1] > maxY) {
        maxY = p[1];
        top = p;
      }
    }
  }
  const idx = (i: number, j: number) => j * (segU + 1) + i;
  for (let j = 0; j <= segV; j++) {
    for (let i = 0; i <= segU; i++) {
      const p = grid[idx(i, j)];
      const il = (i + segU - 1) % segU,
        ir = (i + 1) % segU;
      const jd = Math.min(segV, j + 1),
        ju = Math.max(0, j - 1);
      const du = sub(grid[idx(ir, j)], grid[idx(il, j)]);
      const dv = sub(grid[idx(i, jd)], grid[idx(i, ju)]);
      let n = cross(dv, du);
      if (len(n) < 1e-6) n = [0, 1, 0];
      else n = norm(n);
      // Ensure outward normal points away from interior centre.
      if (dot(n, sub(p, [centre[0], centre[1] - 0.2, centre[2]])) < 0)
        n = [-n[0], -n[1], -n[2]];
      const [ao, sun] = field.bakeLight(add(p, n, 0.08), n);
      // Extra local darkening near the floor joint.
      const heightAbove = Math.max(0, p[1] - field.floorHeight(p[0], p[2]));
      const localAo = ao * (0.65 + 0.35 * Math.min(1, heightAbove / 0.35));
      V.push(p[0], p[1], p[2], n[0], n[1], n[2], localAo, sun);
    }
  }
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = idx(i, j),
        b = idx(i + 1, j),
        c = idx(i, j + 1),
        d = idx(i + 1, j + 1);
      I.push(a, c, b, b, c, d);
    }
  }
  return {
    V: new Float32Array(V),
    I: new Uint32Array(I),
    solid: { centre, radius, distance },
    top,
  };
}

/**
 * Builds a piece of fallen encrusted wreck plating resting tilted on the volcanic sand slope.
 * Encodes material normal length (MATERIAL.wreck to MATERIAL.edge) and hull coordinates for `terrainLayered`.
 */
function buildWreckDebris(
  centre: Vec3,
  yaw: number,
  seed: number,
  field: Field,
): {
  V: Float32Array;
  I: Uint32Array;
  hull: Float32Array;
  solid: MacroRockSolid;
  top: Vec3;
} {
  // Local frame tilted slightly along the sand slope so it sits firmly without floating.
  const floorN = field.floorNormal?.(centre[0], centre[2]) ?? [0, 1, 0];
  const fwd: Vec3 = norm([Math.sin(yaw), 0, -Math.cos(yaw)]);
  const side: Vec3 = norm(cross(fwd, floorN));
  const up: Vec3 = norm(cross(side, fwd));
  // Roll slightly so one corner rises off the sand.
  const roll = 0.24;
  const ex: Vec3 = norm(add(fwd, up, 0.08));
  const ez: Vec3 = norm(add(side, up, Math.sin(roll)));
  const ey: Vec3 = norm(cross(ez, ex));

  const hx = 1.05,
    hy = 0.085,
    hz = 0.72;
  const toWorld = (lx: number, ly: number, lz: number): Vec3 => [
    centre[0] + ex[0] * lx + ey[0] * ly + ez[0] * lz,
    centre[1] + ex[1] * lx + ey[1] * ly + ez[1] * lz,
    centre[2] + ex[2] * lx + ey[2] * ly + ez[2] * lz,
  ];
  const toLocal = (p: Vec): Vec3 => {
    const dx = p[0] - centre[0],
      dy = p[1] - centre[1],
      dz = p[2] - centre[2];
    return [
      dx * ex[0] + dy * ex[1] + dz * ex[2],
      dx * ey[0] + dy * ey[1] + dz * ey[2],
      dx * ez[0] + dy * ez[1] + dz * ez[2],
    ];
  };
  const distance = (p: Vec): number => {
    const [lx, ly, lz] = toLocal(p);
    // Main broken plate plus a raised structural frame rib along one edge.
    const plate = sdBox(lx, ly - 0.22, lz, hx, hy, hz);
    const rib = sdBox(lx, ly - 0.36, lz + 0.32, hx * 0.92, 0.11, 0.08);
    return smin(plate, rib, 0.04);
  };
  const radius = 1.45;

  const V: number[] = [];
  const I: number[] = [];
  const hull: number[] = [];
  let maxY = -1e9,
    top: Vec3 = [centre[0], centre[1] + 0.55, centre[2]];

  const pushVert = (p: Vec3, n: Vec3, mat: number, hu: number, hv: number) => {
    const un = norm(n);
    const [ao, sun] = field.bakeLight(add(p, un, 0.08), un);
    V.push(p[0], p[1], p[2], un[0] * mat, un[1] * mat, un[2] * mat, ao, sun);
    hull.push(hu, hv, 0);
    if (p[1] > maxY) {
      maxY = p[1];
      top = p;
    }
  };

  // Top face of the broken plate: subtle warp + crust relief + raised rib.
  const nx = 44,
    nz = 30;
  const grid: Vec3[] = [];
  const edgeOf: number[] = [];
  for (let j = 0; j <= nz; j++) {
    const vz = j / nz;
    for (let i = 0; i <= nx; i++) {
      const vx = i / nx;
      let lx = (vx * 2 - 1) * hx;
      let lz = (vz * 2 - 1) * hz;
      // Slightly ragged broken hull contour along the edges.
      const edgeX = Math.abs(vx * 2 - 1),
        edgeZ = Math.abs(vz * 2 - 1);
      const isEdge = Math.max(edgeX, edgeZ);
      const rag = (vn(vx * 5 + seed, 1.3, vz * 5 + seed) - 0.5) * 0.12 * isEdge;
      lx += rag;
      lz += (vn(vx * 5 + 9 + seed, 3.1, vz * 5 + seed) - 0.5) * 0.12 * isEdge;
      const warp = 0.06 * Math.sin(lx * 1.4 + seed) + 0.03 * Math.cos(lz * 2.3);
      // Raised steel angle-iron rib running across the plate.
      const ribDist = Math.abs(lz + 0.32);
      const ribH = ribDist < 0.08 ? 0.14 * (1 - (ribDist / 0.08) ** 2) : 0;
      const crust =
        0.045 * vn(lx * 4.5 + seed, 7, lz * 4.5 + seed) * (0.5 + 0.5 * isEdge);
      const ly = 0.22 + hy + warp + ribH + crust;
      grid.push(toWorld(lx, ly, lz));
      edgeOf.push(
        Math.min(1, Math.max((isEdge - 0.8) / 0.2, ribH > 0.04 ? 0.85 : 0)),
      );
    }
  }
  const idx = (i: number, j: number) => j * (nx + 1) + i;
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const p = grid[idx(i, j)];
      const du = sub(
        grid[idx(Math.min(nx, i + 1), j)],
        grid[idx(Math.max(0, i - 1), j)],
      );
      const dv = sub(
        grid[idx(i, Math.min(nz, j + 1))],
        grid[idx(i, Math.max(0, j - 1))],
      );
      let n = cross(dv, du);
      if (len(n) < 1e-6) n = ey;
      else n = norm(n);
      if (dot(n, ey) < 0) n = [-n[0], -n[1], -n[2]];
      const mat = MATERIAL.wreck + edgeOf[idx(i, j)];
      pushVert(p, n, mat, (i / nx) * hx * 2, (j / nz) * hz * 2);
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = idx(i, j),
        b = idx(i + 1, j),
        c = idx(i, j + 1),
        d = idx(i + 1, j + 1);
      I.push(a, c, b, b, c, d);
    }
  }
  // Drop skirt around all 4 edges straight down into the sand floor so it reads as solid thick steel plate.
  const baseStart = V.length / 8;
  const ring: number[] = [];
  for (let i = 0; i <= nx; i++) ring.push(idx(i, 0));
  for (let j = 1; j <= nz; j++) ring.push(idx(nx, j));
  for (let i = nx - 1; i >= 0; i--) ring.push(idx(i, nz));
  for (let j = nz - 1; j >= 1; j--) ring.push(idx(0, j));
  for (let k = 0; k < ring.length; k++) {
    const ti = ring[k];
    const tp: Vec3 = [V[ti * 8], V[ti * 8 + 1], V[ti * 8 + 2]];
    const floorY = field.floorHeight(tp[0], tp[2]);
    const bp: Vec3 = [tp[0], Math.min(tp[1] - 0.14, floorY - 0.08), tp[2]];
    const out = norm([tp[0] - centre[0], 0, tp[2] - centre[2]]);
    pushVert(tp, out, MATERIAL.edge, k * 0.15, 0.25);
    pushVert(bp, out, MATERIAL.wreck, k * 0.15, 0);
  }
  for (let k = 0; k < ring.length; k++) {
    const k2 = (k + 1) % ring.length;
    const a = baseStart + k * 2,
      b = a + 1,
      c = baseStart + k2 * 2,
      d = c + 1;
    I.push(a, b, c, b, d, c);
  }

  return {
    V: new Float32Array(V),
    I: new Uint32Array(I),
    hull: new Float32Array(hull),
    solid: { centre, radius, distance },
    top,
  };
}

/** Places small corals, sponges, hydroids and turf on the macro rock, clear of animal perches. */
function placeRockGrowth(
  surface: Surface,
  count: number,
  site: Site,
  kind: "rock" | "wreck",
  needAnemone: boolean,
): Growth[] {
  const R = namedStream(`macro-rock:growth:${site.id}`);
  const out: Growth[] = [];
  const wants: [string, number, [number, number]][] =
    kind === "wreck"
      ? [
          ["turf", 14, [0.1, 0.24]],
          ["hydroid", 6, [0.12, 0.26]],
          ["tube-sponge", 4, [0.12, 0.24]],
          ["monanchora-clathrata", 3, [0.12, 0.22]],
        ]
      : [
          ["turf", 18, [0.1, 0.24]],
          ["tube-sponge", 5, [0.12, 0.26]],
          ["hydroid", 5, [0.12, 0.26]],
          ["encrusting-coral", 4, [0.12, 0.24]],
          ["acanthella-cavernosa", 3, [0.1, 0.22]],
        ];

  const isClear = (p: Vec3, r: number) =>
    out.every((o) => len(sub(o.p, p)) > (o.r + r) * 0.72);

  // If the selected macro species needs an anemone host (e.g. Thor amboinensis), place one near the top.
  if (needAnemone) {
    const sp = SPECIES.findIndex((s) => s.data.kind === "anemone");
    if (sp >= 0 && grows(site, sp)) {
      const { data } = SPECIES[sp];
      for (let t = 0; t < 200; t++) {
        const w = surface.point(R());
        if (w.n[1] < 0.75) continue;
        const s = 0.28 + R() * 0.1;
        out.push({
          k: 2,
          sp,
          p: add(w.p, w.n, -0.02),
          r: s * 0.4,
          s,
          u: norm(add(w.n, [0, 0.4, 0])),
          y: R() * 6.283,
          c: hex(data.morphs[0].polyp),
          l: [w.light, w.light],
          f: data.sway,
          seated: true,
        });
        break;
      }
    }
  }

  for (const [id, want, sizeRange] of wants) {
    const sp = speciesIndex(id);
    if (sp < 0 || !grows(site, sp)) continue;
    const { data } = SPECIES[sp];
    const target = Math.max(
      1,
      Math.round(want * Math.min(amount(site, sp), 1.5)),
    );
    let placed = 0;
    for (let t = 0; t < target * 60 && placed < target; t++) {
      const w = surface.point(R());
      const rawN = kind === "wreck" ? norm(w.n) : w.n;
      if (
        rawN[1] < 0.15 ||
        rawN[1] < data.habitat.normalY[0] ||
        rawN[1] > data.habitat.normalY[1]
      )
        continue;
      const s = sizeRange[0] + R() * (sizeRange[1] - sizeRange[0]);
      const r = s * 0.35;
      if (!isClear(w.p, r)) continue;
      // Leave the very center of the top clear for nudibranchs & shrimp to stand clearly visible.
      if (count > 0 && rawN[1] > 0.85 && R() < 0.55) continue;
      const morph = Math.floor(R() * data.morphs.length);
      out.push({
        k: id === "turf" ? 5 : 6,
        sp,
        morph,
        p: add(w.p, rawN, id === "turf" ? 0.01 : -0.015),
        r,
        s,
        u: id === "turf" ? rawN : norm(add(rawN, [0, 0.5, 0])),
        y: R() * 6.283,
        c: hex(data.morphs[morph].polyp),
        l: [w.light, w.light],
        f: data.sway,
        seated: true,
        within: 26,
      });
      placed++;
    }
  }
  return out;
}

/** Builds the site's macro rock, its high-detail Surface, its SDF, and its small growth. */
export function buildMacroRock(
  site: Site,
  field: Field,
  needAnemone: boolean,
): MacroRock {
  const { centre, kind, seed, yaw } = resolveMacroRock(site, field);
  const built =
    kind === "wreck"
      ? buildWreckDebris(centre, yaw, seed, field)
      : buildCoralRock(centre, seed, field);
  const count = built.V.length / 8;
  const surface = meshSurface(built.V, built.I, count);
  const growth = placeRockGrowth(surface, count, site, kind, needAnemone);
  const marker: Vec3 = [built.top[0], built.top[1] + 0.85, built.top[2]];
  return {
    kind,
    centre: built.solid.centre,
    radius: built.solid.radius,
    distance: built.solid.distance,
    top: built.top,
    marker,
    V: built.V,
    I: built.I,
    hull: "hull" in built ? (built.hull as Float32Array) : undefined,
    count,
    surface,
    growth,
  };
}

/**
 * Tiny vertex shader entry point reusing the site's terrain fragment shader for the macro rock mesh.
 * Appended to `surfaces.shader` (reef sites) so no material logic is duplicated.
 */
export const MACRO_ROCK_VS = /*wgsl*/ `
@vertex fn vsMacroRock(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f)->O{
 return O(g.vp*vec4f(p,1.),p,n,l,vec4f(p,-1.));}
`;
