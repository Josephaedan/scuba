// One macro rock per site: a detailed coral rubble bommie on reef sites, or a fallen piece of encrusted
// riveted plating anchored to the wreck near the start on wreck sites. It has its own high-detail mesh and
// Surface for small animals, belongs to the terrain query, and carries dense small growth from its own seeded
// stream so nothing else moves.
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
  /** Axis-aligned bounding box written into the terrain block, for exact equivalence checks outside it. */
  bounds: { lo: Vec3; hi: Vec3 };
  distance: (p: Vec) => number;
}

/** The built macro rock: its placement, SDF, high-detail mesh, Surface and small growth. */
export interface MacroRock extends MacroRockSolid {
  kind: "rock" | "wreck";
  /** Highest point of the rock's macro shelf, m. */
  top: Vec3;
  /** Anchor for the soft floating marker above the rock. */
  marker: Vec3;
  /** High-detail vertex buffer (8 floats: pos, normal, ao, sun) and triangle indices. */
  V: Float32Array;
  I: Uint32Array;
  /** Hull coordinates (3 floats/vert) when `kind === "wreck"`. */
  hull?: Float32Array;
  /** Vertex count in `V` usable as animal seats (crown and upper sides). */
  count: number;
  /** Own Surface for placeMacro and createMacro. */
  surface: Surface;
  /** Dense small growth framing the rock, clear of animal perches. */
  growth: Growth[];
}

/** Multi-scale rock displacement around a unit direction: knobs, ledges, pockets at 2–10 cm scale. */
function rockShape(dir: Vec3, seed: number): number {
  const n1 = vn(dir[0] * 2.2 + seed, dir[1] * 2.4 + 3, dir[2] * 2.2 + 7);
  const n2 = vn(dir[0] * 5.1 + seed + 19, dir[1] * 5.6 + 11, dir[2] * 5.1 + 23);
  const n3 = vn(
    dir[0] * 11.5 + seed + 41,
    dir[1] * 11.8 + 31,
    dir[2] * 11.5 + 53,
  );
  const n4 = vn(
    dir[0] * 23.0 + seed + 67,
    dir[1] * 23.0 + 71,
    dir[2] * 23.0 + 83,
  );
  // Crisp horizontal reef ledges + pitted cavities.
  const ledge = 0.085 * Math.sin(dir[1] * 11.5 + n1 * 4.8);
  const pit = (-0.055 * Math.max(0, 0.25 - Math.abs(n2 + 0.15 * n3))) / 0.25;
  return 0.85 + 0.22 * n1 + 0.11 * n2 + 0.05 * n3 + 0.025 * n4 + ledge + pit;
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

/** Closest point on segment ab to p. */
function closestOnSegment(p: Vec3, a: Vec3, b: Vec3): Vec3 {
  const ab = sub(b, a);
  const L2 = dot(ab, ab) || 1;
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / L2));
  return add(a, ab, t);
}

/**
 * Resolves where the macro rock sits so its top is within 6 m in 3D of `start` and visibly supported:
 * - On reef sites: grounded solidly into the sand floor with a multi-tier rubble bommie rising toward the diver.
 * - On wreck sites: anchored to the nearest wreck tube/mast near the start (or resting on the floor if close).
 */
export function resolveMacroRock(
  site: Site,
  field: Field,
): {
  base: Vec3;
  crownY: number;
  kind: "rock" | "wreck";
  seed: number;
  yaw: number;
  anchor?: Vec3;
} {
  const kind: "rock" | "wreck" = field.ships.length > 0 ? "wreck" : "rock";
  const start: Vec3 = [site.start.x, -site.start.depth, site.start.z];
  const maxR = Math.max(4, site.boundary.radius - 2.5);
  const seed = namedStream(`macro-rock:${site.id}`)() * 100 + 5;
  const yaw = site.start.yaw + Math.PI * 0.15;

  if (kind === "wreck") {
    // Find closest point on any wreck tube (e.g. main-mast on USAT Liberty) so the broken plate is visibly anchored.
    let bestAnchor: Vec3 | undefined;
    let bestD = Infinity;
    for (const ship of field.ships) {
      for (const t of ship.tubes) {
        if (t.radius < 0.08) continue;
        const c = closestOnSegment(start, t.a, t.b);
        const d = len(sub(c, start));
        if (d < bestD) {
          bestD = d;
          bestAnchor = c;
        }
      }
    }
    const tx = site.macroRock.x,
      tz = site.macroRock.z;
    const floor = field.floorHeight(tx, tz);
    // If floor is close enough (< 6.5 m down), rest directly on the floor; otherwise lodge against the nearest mast/boom.
    if (start[1] - floor < 6.5) {
      return {
        base: [tx, floor + 0.15, tz],
        crownY: floor + 0.55,
        kind,
        seed,
        yaw,
      };
    }
    // Place plate along the line from start toward the mast anchor, ~4.7 m from start in 3D.
    const anchor = bestAnchor ?? [tx, start[1] - 1.2, tz];
    const toAnchor = norm(sub(anchor, start));
    const platePos: Vec3 = [
      start[0] + toAnchor[0] * 4.4,
      start[1] + toAnchor[1] * 4.4 - 0.55,
      start[2] + toAnchor[2] * 4.4,
    ];
    return {
      base: platePos,
      crownY: platePos[1] + 0.25,
      kind,
      seed,
      yaw: Math.atan2(anchor[0] - platePos[0], -(anchor[2] - platePos[2])),
      anchor,
    };
  }

  // Reef site: pick clear horizontal spot within ~3.0–4.4 m ahead of start, grounded on floorHeight.
  const isClear = (x: number, z: number) =>
    Math.hypot(x, z) <= maxR &&
    Math.hypot(x - start[0], z - start[2]) >= 2.4 &&
    field.distance([x, field.floorHeight(x, z) + 1.2, z]) > 0.6;

  let bx = site.macroRock.x,
    bz = site.macroRock.z;
  if (!isClear(bx, bz)) {
    const radii = [3.6, 3.0, 4.2, 4.6];
    outer: for (const r of radii) {
      for (let i = 0; i < 20; i++) {
        const k = i % 2 === 0 ? i / 2 : -(i + 1) / 2;
        const a = site.start.yaw + (k / 20) * Math.PI * 2;
        const x = start[0] + r * Math.sin(a);
        const z = start[2] - r * Math.cos(a);
        if (isClear(x, z)) {
          bx = x;
          bz = z;
          break outer;
        }
      }
    }
  }
  const floor = field.floorHeight(bx, bz);
  const horiz = Math.hypot(bx - start[0], bz - start[2]);
  // Ensure the bommie's top shelf sits within ~5.1 m in 3D of start while rising smoothly from the seabed.
  const maxDrop = Math.sqrt(Math.max(1, 5.1 * 5.1 - horiz * horiz));
  const targetCrownY = Math.max(floor + 1.05, start[1] - maxDrop);
  const crownY = Math.min(targetCrownY, -2.5);
  return {
    base: [bx, floor, bz],
    crownY,
    kind,
    seed,
    yaw,
  };
}

/** Appends a displaced angular rubble boulder resting firmly on the floor. */
function appendBoulder(
  V: number[],
  I: number[],
  centre: Vec3,
  r: Vec3,
  seed: number,
  field: Field,
): void {
  const segU = 18,
    segV = 12;
  const first = V.length / 8;
  const grid: Vec3[] = [];
  for (let j = 0; j <= segV; j++) {
    const phi = (j / segV) * Math.PI * 0.68;
    const sp = Math.sin(phi),
      cp = Math.cos(phi);
    for (let i = 0; i <= segU; i++) {
      const th = (i / segU) * Math.PI * 2;
      const dir: Vec3 = [sp * Math.cos(th), cp, sp * Math.sin(th)];
      const k =
        0.8 + 0.35 * vn(dir[0] * 3.1 + seed, dir[1] * 3.4, dir[2] * 3.1 + seed);
      const wx = centre[0] + dir[0] * r[0] * k;
      const wz = centre[2] + dir[2] * r[2] * k;
      const floor = field.floorHeight(wx, wz);
      let wy = centre[1] + cp * r[1] * k;
      if (j === segV) wy = Math.min(wy, floor - 0.06);
      grid.push([wx, wy, wz]);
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
      let n = cross(
        sub(grid[idx(i, jd)], grid[idx(i, ju)]),
        sub(grid[idx(ir, j)], grid[idx(il, j)]),
      );
      n = len(n) < 1e-6 ? [0, 1, 0] : norm(n);
      if (dot(n, sub(p, [centre[0], centre[1] - 0.1, centre[2]])) < 0)
        n = [-n[0], -n[1], -n[2]];
      const [ao, sun] = field.bakeLight(add(p, n, 0.06), n);
      V.push(p[0], p[1], p[2], n[0], n[1], n[2], ao * 0.82, sun);
    }
  }
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = first + idx(i, j),
        b = first + idx(i + 1, j),
        c = first + idx(i, j + 1),
        d = first + idx(i + 1, j + 1);
      I.push(a, c, b, b, c, d);
    }
  }
}

/** Builds a high-detail coral rubble bommie tower with flared base, overhangs, crevices and foot rubble. */
function buildCoralRock(
  base: Vec3,
  crownY: number,
  seed: number,
  field: Field,
): {
  V: Float32Array;
  I: Uint32Array;
  solid: MacroRockSolid;
  top: Vec3;
  seatCount: number;
} {
  const height = Math.max(1.05, crownY - base[1]);
  const topRx = 0.86,
    topRz = 0.74;
  // Base flares naturally outward so the bommie sits solidly on the seabed.
  const flare = 1 + Math.min(1.15, (height - 0.8) * 0.42);
  const midY = base[1] + height * 0.48;
  const centre: Vec3 = [base[0], midY, base[2]];

  const radiusAtDir = (dir: Vec3): [number, number, number] => {
    const theta = Math.atan2(dir[2], dir[0]);
    const sp = Math.hypot(dir[0], dir[2]);
    const cp = dir[1];
    const k = rockShape(dir, seed);
    // Wider pedestal near the bottom, stepped shelves and overhangs going up.
    const tLow = Math.max(0, Math.min(1, (0.45 - cp) / 1.1));
    const widthMul = 1 + (flare - 1) * tLow * tLow;
    const lobeBias =
      1 +
      0.16 * Math.cos(theta * 2 + 0.5) * sp +
      0.1 * Math.sin(theta * 3 - 0.8) * sp * sp +
      0.045 * Math.cos(theta * 5 + cp * 3.0);
    // Broad rounded coral-bommie shelf on top rather than a pointy spire.
    const crownFlat = cp > 0.45 ? 1 - (cp - 0.45) * 0.42 : 1;
    const crownWide = cp > 0.45 ? 1 + (cp - 0.45) * 0.45 : 1;
    return [
      topRx * widthMul * crownWide * k * lobeBias,
      height * 0.58 * k * crownFlat,
      topRz * widthMul * crownWide * k * lobeBias,
    ];
  };

  const distance = (p: Vec): number => {
    const lx = p[0] - centre[0],
      ly = p[1] - midY,
      lz = p[2] - centre[2];
    const L = Math.hypot(lx, ly, lz);
    if (L < 1e-5) return -0.7;
    const dir: Vec3 = [lx / L, ly / L, lz / L];
    const [sx, sy, sz] = radiusAtDir(dir);
    const surfR = 1 / Math.hypot(dir[0] / sx, dir[1] / sy, dir[2] / sz);
    return (L - surfR) * 0.82;
  };
  const maxHoriz = Math.max(topRx, topRz) * flare * 1.45;
  const radius = Math.hypot(maxHoriz, height * 0.65);
  const bounds: { lo: Vec3; hi: Vec3 } = {
    lo: [base[0] - maxHoriz - 0.6, base[1] - 0.5, base[2] - maxHoriz - 0.6],
    hi: [base[0] + maxHoriz + 0.6, crownY + 0.6, base[2] + maxHoriz + 0.6],
  };

  // High-resolution mesh (~112 x 64 ≈ 14k tris, ~2–4 cm spacing across the crown).
  const segU = 112,
    segV = 64;
  const V: number[] = [];
  const I: number[] = [];
  const samplePt = (u: number, v: number): Vec3 => {
    const theta = u * Math.PI * 2;
    const phi = v * Math.PI * 0.72;
    const sp = Math.sin(phi),
      cp = Math.cos(phi);
    const dir: Vec3 = [sp * Math.cos(theta), cp, sp * Math.sin(theta)];
    const [sx, sy, sz] = radiusAtDir(dir);
    const wx = centre[0] + dir[0] * sx,
      wz = centre[2] + dir[2] * sz;
    let y = midY + dir[1] * sy;
    const floor = field.floorHeight(wx, wz);
    if (v > 0.82) {
      const sink = (v - 0.82) / 0.18;
      y = Math.min(y, floor - 0.18 * sink);
    }
    return [wx, y, wz];
  };

  const grid: Vec3[] = [];
  let maxY = -1e9,
    top: Vec3 = [base[0], crownY, base[2]];
  for (let j = 0; j <= segV; j++) {
    const v = j / segV;
    for (let i = 0; i <= segU; i++) {
      const p = samplePt(i / segU, v);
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
      let n = cross(
        sub(grid[idx(i, jd)], grid[idx(i, ju)]),
        sub(grid[idx(ir, j)], grid[idx(il, j)]),
      );
      n = len(n) < 1e-6 ? [0, 1, 0] : norm(n);
      if (dot(n, sub(p, [centre[0], base[1] + height * 0.25, centre[2]])) < 0)
        n = [-n[0], -n[1], -n[2]];
      const [ao, sun] = field.bakeLight(add(p, n, 0.08), n);
      const heightAbove = Math.max(0, p[1] - field.floorHeight(p[0], p[2]));
      const localAo = ao * (0.58 + 0.42 * Math.min(1, heightAbove / 0.45));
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
  const seatCount = V.length / 8;

  // Scatter 10 angular coral rubble boulders around the foot so the bommie blends naturally into the sand.
  const R = namedStream(`macro-rock:rubble:${seed.toFixed(2)}`);
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + (R() - 0.5) * 0.45;
    const dist = Math.max(topRx, topRz) * flare * (0.95 + R() * 0.4);
    const rx = base[0] + Math.cos(a) * dist;
    const rz = base[2] + Math.sin(a) * dist;
    const ry = field.floorHeight(rx, rz) + 0.02;
    const br = 0.14 + R() * 0.2;
    appendBoulder(
      V,
      I,
      [rx, ry, rz],
      [br * (1 + R() * 0.5), br * 0.65, br * (0.8 + R() * 0.5)],
      seed + k * 13,
      field,
    );
  }

  return {
    V: new Float32Array(V),
    I: new Uint32Array(I),
    solid: { centre, radius, bounds, distance },
    top,
    seatCount,
  };
}

/** Appends a riveted steel girder/brace connecting the broken wreck plate solidly to the wreck anchor. */
function appendBrace(
  V: number[],
  I: number[],
  hull: number[],
  from: Vec3,
  to: Vec3,
  halfW: number,
  field: Field,
): void {
  const dir = norm(sub(to, from));
  const length = len(sub(to, from));
  const ref: Vec3 = Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const side = norm(cross(dir, ref));
  const up = norm(cross(side, dir));
  const first = V.length / 8;
  const corners: [number, number][] = [
    [-halfW, -halfW],
    [halfW, -halfW],
    [halfW, halfW],
    [-halfW, halfW],
  ];
  const segs = 12;
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const c = add(from, dir, t * length);
    for (let k = 0; k < 4; k++) {
      const [u, w] = corners[k];
      const p = add(add(c, side, u), up, w);
      const n = norm(add(add([0, 0, 0], side, Math.sign(u)), up, Math.sign(w)));
      const [ao, sun] = field.bakeLight(add(p, n, 0.08), n);
      const mat = MATERIAL.edge;
      V.push(p[0], p[1], p[2], n[0] * mat, n[1] * mat, n[2] * mat, ao, sun);
      hull.push(t * length, k * halfW * 2, 0);
    }
  }
  for (let s = 0; s < segs; s++) {
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      const a = first + s * 4 + k,
        b = first + s * 4 + k2,
        c = first + (s + 1) * 4 + k,
        d = first + (s + 1) * 4 + k2;
      I.push(a, b, c, b, d, c);
    }
  }
}

/**
 * Builds a bent, ragged, riveted wreck deck/hull plate with raised angle-iron ribs, beveled steel edges,
 * and a structural steel girder brace anchored to the wreck's mast/hull so it is visibly supported.
 */
function buildWreckDebris(
  base: Vec3,
  yaw: number,
  seed: number,
  field: Field,
  anchor?: Vec3,
): {
  V: Float32Array;
  I: Uint32Array;
  hull: Float32Array;
  solid: MacroRockSolid;
  top: Vec3;
  seatCount: number;
} {
  const fwd: Vec3 = norm([Math.sin(yaw), 0, -Math.cos(yaw)]);
  const side: Vec3 = norm(cross(fwd, [0, 1, 0]));
  const up: Vec3 = norm(cross(side, fwd));
  const roll = 0.2;
  const ex: Vec3 = norm(add(fwd, up, 0.06));
  const ez: Vec3 = norm(add(side, up, Math.sin(roll)));
  const ey: Vec3 = norm(cross(ez, ex));

  const hx = 1.0,
    hy = 0.075,
    hz = 0.68;
  const toWorld = (lx: number, ly: number, lz: number): Vec3 => [
    base[0] + ex[0] * lx + ey[0] * ly + ez[0] * lz,
    base[1] + ex[1] * lx + ey[1] * ly + ez[1] * lz,
    base[2] + ex[2] * lx + ey[2] * ly + ez[2] * lz,
  ];
  const toLocal = (p: Vec): Vec3 => {
    const dx = p[0] - base[0],
      dy = p[1] - base[1],
      dz = p[2] - base[2];
    return [
      dx * ex[0] + dy * ex[1] + dz * ex[2],
      dx * ey[0] + dy * ey[1] + dz * ey[2],
      dx * ez[0] + dy * ez[1] + dz * ez[2],
    ];
  };
  const distance = (p: Vec): number => {
    const [lx, ly, lz] = toLocal(p);
    const plate = sdBox(lx, ly, lz, hx, hy, hz);
    const rib1 = sdBox(lx, ly - 0.12, lz + 0.3, hx * 0.94, 0.085, 0.065);
    const rib2 = sdBox(lx, ly - 0.12, lz - 0.26, hx * 0.88, 0.075, 0.06);
    return smin(smin(plate, rib1, 0.03), rib2, 0.03);
  };
  const radius = 1.4;
  const bounds: { lo: Vec3; hi: Vec3 } = {
    lo: [base[0] - 1.5, base[1] - 0.6, base[2] - 1.5],
    hi: [base[0] + 1.5, base[1] + 0.7, base[2] + 1.5],
  };

  const V: number[] = [];
  const I: number[] = [];
  const hull: number[] = [];
  let maxY = -1e9,
    top: Vec3 = [base[0], base[1] + 0.2, base[2]];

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

  const nx = 56,
    nz = 38;
  const topGrid: Vec3[] = [];
  const botGrid: Vec3[] = [];
  const edgeOf: number[] = [];
  for (let j = 0; j <= nz; j++) {
    const vz = j / nz;
    for (let i = 0; i <= nx; i++) {
      const vx = i / nx;
      const sx = vx * 2 - 1,
        sz = vz * 2 - 1;
      const isEdge = Math.max(Math.abs(sx), Math.abs(sz));
      const ragX =
        (vn(vx * 6 + seed, 1.3, vz * 6 + seed) - 0.5) * 0.16 * isEdge ** 2;
      const ragZ =
        (vn(vx * 6 + 9 + seed, 3.1, vz * 6 + seed) - 0.5) * 0.16 * isEdge ** 2;
      const lx = sx * hx + ragX;
      const lz = sz * hz + ragZ;
      const warp =
        0.075 * Math.sin(lx * 1.55 + seed) +
        0.04 * Math.cos(lz * 2.4 - seed * 0.5) +
        0.04 * isEdge * isEdge * Math.sin(lx * 3.1 + lz * 2.2);
      // Two raised riveted angle-iron ribs running lengthwise across the plate.
      const r1 = Math.abs(lz + 0.3);
      const r2 = Math.abs(lz - 0.26);
      const ribH =
        (r1 < 0.065 ? 0.12 * (1 - (r1 / 0.065) ** 2) : 0) +
        (r2 < 0.06 ? 0.1 * (1 - (r2 / 0.06) ** 2) : 0);
      // Fine lumpy coralline crust & rivet rows across the plate.
      const crust =
        0.032 * vn(lx * 7.5 + seed, 7, lz * 7.5 + seed) +
        0.015 * vn(lx * 18 + seed, 13, lz * 18 + seed);
      const lyTop = hy + warp + ribH + crust;
      const lyBot = -hy + warp - 0.018 * crust;
      topGrid.push(toWorld(lx, lyTop, lz));
      botGrid.push(toWorld(lx, lyBot, lz));
      edgeOf.push(
        Math.min(1, Math.max((isEdge - 0.78) / 0.22, ribH > 0.03 ? 0.85 : 0)),
      );
    }
  }

  const idx = (i: number, j: number) => j * (nx + 1) + i;
  // Top face (seats for macro animals).
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const p = topGrid[idx(i, j)];
      const du = sub(
        topGrid[idx(Math.min(nx, i + 1), j)],
        topGrid[idx(Math.max(0, i - 1), j)],
      );
      const dv = sub(
        topGrid[idx(i, Math.min(nz, j + 1))],
        topGrid[idx(i, Math.max(0, j - 1))],
      );
      let n = cross(dv, du);
      n = len(n) < 1e-6 ? ey : norm(n);
      if (dot(n, ey) < 0) n = [-n[0], -n[1], -n[2]];
      pushVert(
        p,
        n,
        MATERIAL.wreck + edgeOf[idx(i, j)],
        (i / nx) * hx * 2.2,
        (j / nz) * hz * 2.2,
      );
    }
  }
  const seatCount = V.length / 8;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = idx(i, j),
        b = idx(i + 1, j),
        c = idx(i, j + 1),
        d = idx(i + 1, j + 1);
      I.push(a, c, b, b, c, d);
    }
  }
  // Underside face (real thickness, never a hollow black skirt).
  const botStart = V.length / 8;
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const p = botGrid[idx(i, j)];
      pushVert(
        p,
        [-ey[0], -ey[1], -ey[2]],
        MATERIAL.wreck,
        (i / nx) * hx * 2.2,
        (j / nz) * hz * 2.2,
      );
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = botStart + idx(i, j),
        b = botStart + idx(i + 1, j),
        c = botStart + idx(i, j + 1),
        d = botStart + idx(i + 1, j + 1);
      I.push(a, b, c, b, d, c);
    }
  }
  // Beveled steel rim connecting top and underside cleanly with outward normals.
  const rimStart = V.length / 8;
  const ring: number[] = [];
  for (let i = 0; i <= nx; i++) ring.push(idx(i, 0));
  for (let j = 1; j <= nz; j++) ring.push(idx(nx, j));
  for (let i = nx - 1; i >= 0; i--) ring.push(idx(i, nz));
  for (let j = nz - 1; j >= 1; j--) ring.push(idx(0, j));
  for (let k = 0; k < ring.length; k++) {
    const ti = ring[k];
    const tp = topGrid[ti];
    const bp = botGrid[ti];
    const out = norm([tp[0] - base[0], 0, tp[2] - base[2]]);
    pushVert(tp, out, MATERIAL.edge, k * 0.14, 0.22);
    pushVert(bp, out, MATERIAL.edge, k * 0.14, 0.04);
  }
  for (let k = 0; k < ring.length; k++) {
    const k2 = (k + 1) % ring.length;
    const a = rimStart + k * 2,
      b = a + 1,
      c = rimStart + k2 * 2,
      d = c + 1;
    I.push(a, b, c, b, d, c);
  }

  // Visible steel support brace connecting the plate solidly to the wreck's mast/hull when elevated above sand.
  if (anchor) {
    appendBrace(V, I, hull, toWorld(0.45, -0.04, 0), anchor, 0.11, field);
    appendBrace(V, I, hull, toWorld(-0.4, -0.06, 0.2), anchor, 0.075, field);
  }

  return {
    V: new Float32Array(V),
    I: new Uint32Array(I),
    hull: new Float32Array(hull),
    solid: { centre: base, radius, bounds, distance },
    top,
    seatCount,
  };
}

/** Places dense, small corals, sponges, hydroids, soft coral sprigs and turf covering the macro rock. */
function placeRockGrowth(
  surface: Surface,
  site: Site,
  kind: "rock" | "wreck",
  needAnemone: boolean,
): Growth[] {
  const R = namedStream(`macro-rock:growth:${site.id}`);
  const out: Growth[] = [];
  const wants: [string, number, [number, number]][] =
    kind === "wreck"
      ? [
          ["turf", 48, [0.06, 0.16]],
          ["hydroid", 22, [0.06, 0.18]],
          ["tube-sponge", 10, [0.07, 0.17]],
          ["monanchora-clathrata", 10, [0.07, 0.16]],
          ["encrusting-coral", 8, [0.07, 0.15]],
        ]
      : [
          ["turf", 62, [0.06, 0.16]],
          ["hydroid", 22, [0.06, 0.18]],
          ["encrusting-coral", 18, [0.07, 0.17]],
          ["tube-sponge", 12, [0.07, 0.18]],
          ["acanthella-cavernosa", 9, [0.06, 0.15]],
          ["anthogorgia-caerulea", 6, [0.09, 0.2]],
        ];

  const isClear = (p: Vec3, r: number, sheet: boolean) =>
    out.every(
      (o) =>
        (sheet && o.k === 5) ||
        len(sub(o.p, p)) > (o.r + r) * (sheet ? 0.45 : 0.62),
    );

  // Place a small host anemone near the top when the selected macro species needs one (e.g. Thor amboinensis).
  if (needAnemone) {
    const sp = SPECIES.findIndex((s) => s.data.kind === "anemone");
    if (sp >= 0 && grows(site, sp)) {
      const { data } = SPECIES[sp];
      for (let t = 0; t < 240; t++) {
        const w = surface.point(R());
        const n = kind === "wreck" ? norm(w.n) : w.n;
        if (n[1] < 0.72) continue;
        const s = 0.26 + R() * 0.08;
        out.push({
          k: 2,
          sp,
          p: add(w.p, n, -0.02),
          r: s * 0.4,
          s,
          u: norm(add(n, [0, 0.35, 0])),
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
      2,
      Math.round(want * Math.min(amount(site, sp), 1.5)),
    );
    const sheet =
      id === "turf" ||
      id === "encrusting-coral" ||
      id === "monanchora-clathrata";
    let placed = 0;
    for (let t = 0; t < target * 45 && placed < target; t++) {
      const w = surface.point(R());
      const rawN = kind === "wreck" ? norm(w.n) : w.n;
      if (
        rawN[1] < 0.1 ||
        rawN[1] < data.habitat.normalY[0] ||
        rawN[1] > data.habitat.normalY[1]
      )
        continue;
      const s = sizeRange[0] + R() * (sizeRange[1] - sizeRange[0]);
      const r = s * 0.32;
      if (!isClear(w.p, r, sheet)) continue;
      // Leave small open patches on the upper crown so nudibranchs & shrimps stay clearly visible.
      if (!sheet && rawN[1] > 0.88 && R() < 0.5) continue;
      const morph = Math.floor(R() * data.morphs.length);
      out.push({
        k: id === "turf" ? 5 : 6,
        sp,
        morph,
        p: add(w.p, rawN, id === "turf" ? 0.008 : -0.012),
        r,
        s,
        u: sheet ? rawN : norm(add(rawN, [0, 0.5, 0])),
        y: R() * 6.283,
        c: hex(data.morphs[morph].polyp),
        l: [w.light, w.light],
        f: data.sway,
        seated: true,
        within: 24,
      });
      placed++;
    }
  }
  return out;
}

/** Builds the site's macro rock, its high-detail Surface, its SDF, and its dense small growth. */
export function buildMacroRock(
  site: Site,
  field: Field,
  needAnemone: boolean,
): MacroRock {
  const { base, crownY, kind, seed, yaw, anchor } = resolveMacroRock(
    site,
    field,
  );
  const built =
    kind === "wreck"
      ? buildWreckDebris(base, yaw, seed, field, anchor)
      : buildCoralRock(base, crownY, seed, field);
  const surface = meshSurface(built.V, built.I, built.seatCount);
  const growth = placeRockGrowth(surface, site, kind, needAnemone);
  const marker: Vec3 = [built.top[0], built.top[1] + 0.72, built.top[2]];
  return {
    kind,
    centre: built.solid.centre,
    radius: built.solid.radius,
    bounds: built.solid.bounds,
    distance: built.solid.distance,
    top: built.top,
    marker,
    V: built.V,
    I: built.I,
    hull: "hull" in built ? (built.hull as Float32Array) : undefined,
    count: built.seatCount,
    surface,
    growth,
  };
}

/**
 * Tiny vertex shader entry point reusing the site's terrain fragment shader for the macro rock mesh.
 * `b.w = -1.` tells the shader this is the macro rock (no sand blend, finer close-up texture scale).
 */
export const MACRO_ROCK_VS = /*wgsl*/ `
@vertex fn vsMacroRock(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f)->O{
 return O(g.vp*vec4f(p,1.),p,n,l,vec4f(p,-1.));}
`;
