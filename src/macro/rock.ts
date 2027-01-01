// One macro rock per site:
// - On reef sites: a broad rounded coral bommie built from an SDF (smooth union of squashed spheres, minus
//   smooth holes/crevices, plus rounded knobs from smooth noise), meshed with surface nets at ~3.8 cm cells
//   plus small rubble stones half-sunk around its foot, registered into the terrain query.
// - On wreck sites: a stretch of the EXISTING wreck surface (zero new geometry, nothing added to the terrain
//   query) carrying dense small growth, animals, the marker, and the closer camera limit.
import { hypot2, hypot3 } from "../maths/hypot";
import type { Site } from "../config/parse";
import type { Growth } from "../growth/place";
import { amount, grows, speciesIndex, SPECIES } from "../growth/zoo";
import { hex } from "../maths/colour";
import { vn } from "../maths/noise";
import { namedStream } from "../maths/random";
import type { Vec, Vec3 } from "../maths/types";
import { add, dot, len, norm, sub } from "../maths/vec";
import type { Field } from "../terrain/field";
import type { Terrain } from "../terrain/mesh";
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

/** The built macro rock: its placement, optional SDF/mesh, Surface and small growth. */
export interface MacroRock extends MacroRockSolid {
  kind: "rock" | "wreck";
  /** True when the rock adds geometry and an SDF to the terrain query (false on wreck sites). */
  hasMesh: boolean;
  /** Named existing wreck part when `kind === "wreck"`. */
  part?: string;
  /** Highest point of the rock / macro stretch, m. */
  top: Vec3;
  /** Anchor for the soft floating marker above the rock. */
  marker: Vec3;
  /** High-detail vertex buffer (8 floats: pos, normal, ao, sun) and triangle indices (empty on wreck sites). */
  V: Float32Array;
  I: Uint32Array;
  /** Hull coordinates (empty on wreck sites since no geometry is drawn). */
  hull?: Float32Array;
  /** Vertex count in `V` usable as animal seats. */
  count: number;
  /** Own Surface for placeMacro and createMacro. */
  surface: Surface;
  /** Dense small growth framing the rock, clear of animal perches. */
  growth: Growth[];
}

/** Smooth-min of two signed distances. */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k));
  return b + (a - b) * h - k * h * (1 - h);
}

/** Smooth subtraction: a minus b. */
function ssub(a: number, b: number, k: number): number {
  const h = Math.max(0, Math.min(1, 0.5 - (0.5 * (a + b)) / k));
  return a + (-b - a) * h + k * h * (1 - h);
}

/** Closest point on segment ab to p. */
function closestOnSegment(p: Vec3, a: Vec3, b: Vec3): Vec3 {
  const ab = sub(b, a);
  const L2 = dot(ab, ab) || 1;
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / L2));
  return add(a, ab, t);
}

/** Surface-nets mesher for an SDF inside `[lo, hi]` with uniform cell size `cell`. */
function surfaceNets(
  sdf: (x: number, y: number, z: number) => number,
  lo: Vec3,
  hi: Vec3,
  cell: number,
  field: Field,
  pushV: number[],
  pushI: number[],
): void {
  const nx = Math.max(4, Math.ceil((hi[0] - lo[0]) / cell) + 1);
  const ny = Math.max(4, Math.ceil((hi[1] - lo[1]) / cell) + 1);
  const nz = Math.max(4, Math.ceil((hi[2] - lo[2]) / cell) + 1);
  const nxy = nx * ny;
  const D = new Float32Array(nxy * nz);
  for (let k = 0, i = 0; k < nz; k++) {
    const z = lo[2] + k * cell;
    for (let j = 0; j < ny; j++) {
      const y = lo[1] + j * cell;
      for (let a = 0; a < nx; a++, i++) D[i] = sdf(lo[0] + a * cell, y, z);
    }
  }
  const id = new Int32Array(D.length).fill(-1);
  const lightCache = new Map<string, number[]>();
  const C = [0, 1, nx, nx + 1, nxy, nxy + 1, nxy + nx, nxy + nx + 1];
  const E = [
    [0, 1],
    [2, 3],
    [4, 5],
    [6, 7],
    [0, 2],
    [1, 3],
    [4, 6],
    [5, 7],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  const gradAt = (x: number, y: number, z: number): Vec3 => {
    const e = cell * 0.45;
    return norm([
      sdf(x + e, y, z) - sdf(x - e, y, z),
      sdf(x, y + e, z) - sdf(x, y - e, z),
      sdf(x, y, z + e) - sdf(x, y, z - e),
    ]);
  };
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let a = 0; a < nx - 1; a++) {
        const i = a + j * nx + k * nxy;
        let m = 0;
        for (let c = 0; c < 8; c++) if (D[i + C[c]] < 0) m |= 1 << c;
        if (m === 0 || m === 255) continue;
        let sx = 0,
          sy = 0,
          sz = 0,
          n = 0;
        for (const [p, q] of E) {
          if (((m >> p) & 1) === ((m >> q) & 1)) continue;
          const u = D[i + C[p]],
            w = D[i + C[q]],
            t = u / (u - w);
          sx += (p & 1) + ((q & 1) - (p & 1)) * t;
          sy += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t;
          sz += (p >> 2) + ((q >> 2) - (p >> 2)) * t;
          n++;
        }
        let px = lo[0] + (a + sx / n) * cell,
          py = lo[1] + (j + sy / n) * cell,
          pz = lo[2] + (k + sz / n) * cell;
        // Pull vertex onto the SDF zero-crossing with one Newton step.
        const d0 = sdf(px, py, pz);
        const gn = gradAt(px, py, pz);
        px -= gn[0] * d0 * 0.85;
        py -= gn[1] * d0 * 0.85;
        pz -= gn[2] * d0 * 0.85;
        // Cache bakeLight per 25 cm cube so meshing stays well under 60 ms.
        const lk = `${Math.round(px * 4)},${Math.round(py * 4)},${Math.round(pz * 4)}`;
        let lit = lightCache.get(lk);
        if (!lit) {
          lit = field.bakeLight(
            [px + gn[0] * 0.1, py + gn[1] * 0.1, pz + gn[2] * 0.1],
            gn,
          );
          lightCache.set(lk, lit);
        }
        const [ao, sun] = lit;
        const hAbove = Math.max(0, py - field.floorHeight(px, pz));
        const localAo = ao * (0.62 + 0.38 * Math.min(1, hAbove / 0.35));
        id[i] = pushV.length / 8;
        pushV.push(px, py, pz, gn[0], gn[1], gn[2], localAo, sun);
        if (a && j && k) {
          const s = D[i] < 0;
          const q4 = (
            A: number,
            B: number,
            CC: number,
            DD: number,
            flip: boolean,
          ) => {
            if (A < 0 || B < 0 || CC < 0 || DD < 0) return;
            if (flip) pushI.push(A, B, CC, A, CC, DD);
            else pushI.push(A, CC, B, A, DD, CC);
          };
          if (s !== D[i + 1] < 0)
            q4(id[i], id[i - nx], id[i - nx - nxy], id[i - nxy], s);
          if (s !== D[i + nx] < 0)
            q4(id[i], id[i - nxy], id[i - nxy - 1], id[i - 1], s);
          if (s !== D[i + nxy] < 0)
            q4(id[i], id[i - 1], id[i - 1 - nx], id[i - nx], s);
        }
      }
}

/**
 * Extracts a stretch (~1.5 m) of the EXISTING wreck mesh triangles around the named/nearest wreck part.
 * Adds no geometry and touches nothing in the terrain query.
 */
function buildWreckStretch(site: Site, T: Terrain): MacroRock {
  const { field } = T;
  const start: Vec3 = [site.start.x, -site.start.depth, site.start.z];
  const wantPart = site.macroRock.part;
  let anchor: Vec3 = [site.macroRock.x, start[1] - 0.5, site.macroRock.z];
  let partName = wantPart ?? "hull";
  let bestD = Infinity;

  for (const ship of field.ships) {
    for (const t of ship.tubes) {
      if (wantPart && t.id !== wantPart) continue;
      if (t.radius < 0.08) continue;
      const c = closestOnSegment(start, t.a, t.b);
      const d = len(sub(c, start));
      if (d < bestD) {
        bestD = d;
        anchor = c;
        partName = t.id;
      }
    }
  }

  // The part's own faces within reach of there, and not those of the rails and stays that touch it. A mast is drawn
  // with few, long triangles, so they are cut small here: every corner is a place to stand on.
  const reach = 1.65,
    FACE = 0.06;
  const named = field.ships
      .flatMap((s) => s.tubes)
      .filter((o) => o.id === partName),
    stoutest = Math.max(...named.map((o) => o.radius)),
    own = named.filter((o) => o.radius > stoutest / 2);
  const onPart = (p: Vec3) =>
    own.some(
      (o) =>
        len(sub(p, closestOnSegment(p, o.a, o.b))) < o.radius * 1.35 + 0.02,
    );
  const V: number[] = [];
  const I: number[] = [];
  let maxY = -1e9,
    top: Vec3 = [...anchor] as Vec3;
  const middle = (a: number[], b: number[]) => a.map((x, k) => (x + b[k]) / 2);
  const cut = (a: number[], b: number[], c: number[]): void => {
    const far = (p: number[], q: number[]) =>
      hypot3(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const ab = far(a, b),
      bc = far(b, c),
      ca = far(c, a),
      longest = Math.max(ab, bc, ca);
    // nothing of it can be within reach
    if (far(a, anchor) - longest > reach) return;
    if (longest > FACE) {
      // across its longest side, so that no sliver is left
      if (longest === ab) {
        const m = middle(a, b);
        cut(a, m, c);
        cut(m, b, c);
      } else if (longest === bc) {
        const m = middle(b, c);
        cut(a, b, m);
        cut(a, m, c);
      } else {
        const m = middle(c, a);
        cut(a, b, m);
        cut(m, b, c);
      }
      return;
    }
    if (far(a, anchor) > reach) return;
    for (const v of [a, b, c]) {
      I.push(V.length / 8);
      const n = norm([v[3], v[4], v[5]]);
      V.push(v[0], v[1], v[2], n[0], n[1], n[2], v[6], v[7]);
      if (v[1] > maxY) {
        maxY = v[1];
        top = [v[0], v[1], v[2]];
      }
    }
  };
  const apart = (o: number, q: number) =>
    hypot3(T.V[o] - T.V[q], T.V[o + 1] - T.V[q + 1], T.V[o + 2] - T.V[q + 2]);
  for (let t = 0; t + 2 < T.I.length; t += 3) {
    // Nearly every face of the ship is out of reach, as cut() would find for itself.
    const [p, q, r] = [T.I[t] * 8, T.I[t + 1] * 8, T.I[t + 2] * 8],
      longest = Math.max(apart(p, q), apart(q, r), apart(r, p));
    if (
      hypot3(
        T.V[p] - anchor[0],
        T.V[p + 1] - anchor[1],
        T.V[p + 2] - anchor[2],
      ) -
        longest >
      reach
    )
      continue;
    const [a, b, c] = [0, 1, 2].map((k) => {
      const o = T.I[t + k] * 8;
      const n = norm([T.V[o + 3], T.V[o + 4], T.V[o + 5]]);
      return [T.V[o], T.V[o + 1], T.V[o + 2], ...n, T.V[o + 6], T.V[o + 7]];
    });
    if ([a, b, c].every((v) => onPart([v[0], v[1], v[2]]))) cut(a, b, c);
  }
  const seatCount = V.length / 8;
  // Build surface from the extracted wreck triangles, or fallback point on anchor if tube has sparse vertices.
  const surface =
    seatCount >= 3
      ? meshSurface(new Float32Array(V), new Uint32Array(I), seatCount)
      : {
          point: (r: number) => {
            const a = r * Math.PI * 2;
            const n: Vec3 = norm([Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4]);
            return { p: add(anchor, n, 0.35), n, light: 0.7 };
          },
          patches: () => [],
        };

  const growth = placeRockGrowth(surface, site, "wreck", () => false);
  const marker: Vec3 = [top[0], top[1] + 0.85, top[2]];
  return {
    kind: "wreck",
    hasMesh: false,
    part: partName,
    centre: anchor,
    radius: reach,
    bounds: {
      lo: [anchor[0] - reach, anchor[1] - reach, anchor[2] - reach],
      hi: [anchor[0] + reach, anchor[1] + reach, anchor[2] + reach],
    },
    distance: (p: Vec) => len(sub(p as Vec3, anchor)) - 0.5,
    top,
    marker,
    V: new Float32Array(0),
    I: new Uint32Array(0),
    count: seatCount,
    surface,
    growth,
  };
}

/** Builds a broad rounded coral rubble bommie via SDF + Surface Nets (~3.8 cm cells) and smooth foot rubble. */
function buildCoralBommie(site: Site, field: Field): MacroRock {
  const t0 = performance.now();
  const start: Vec3 = [site.start.x, -site.start.depth, site.start.z];
  const maxR = Math.max(4, site.boundary.radius - 2.5);
  const R = namedStream(`macro-rock:${site.id}`);

  // Pick a clear position on the reef floor or slope within reach of start.
  const isClear = (x: number, z: number) =>
    hypot2(x, z) <= maxR &&
    hypot2(x - start[0], z - start[2]) >= 2.2 &&
    field.distance([x, field.floorHeight(x, z) + 0.8, z]) > 0.5;

  let bx = site.macroRock.x,
    bz = site.macroRock.z;
  // Pull an auto-generated macro rock closer when the floor drops steeply so dist3 stays <= 6 m.
  if (site.macroRock.guess) {
    const fl = field.floorHeight(bx, bz);
    if (hypot3(bx - start[0], fl + 0.9 - start[1], bz - start[2]) > 5.8) {
      const dx = bx - start[0],
        dz = bz - start[2];
      const h = hypot2(dx, dz) || 1;
      bx = start[0] + (dx / h) * 2.4;
      bz = start[2] + (dz / h) * 2.4;
    }
  }
  if (!isClear(bx, bz)) {
    for (const r of [3.4, 2.8, 4.0, 4.6]) {
      let found = false;
      for (let i = 0; i < 20; i++) {
        const k = i % 2 === 0 ? i / 2 : -(i + 1) / 2;
        const a = site.start.yaw + (k / 20) * Math.PI * 2;
        const x = start[0] + r * Math.sin(a);
        const z = start[2] - r * Math.cos(a);
        if (isClear(x, z)) {
          bx = x;
          bz = z;
          found = true;
          break;
        }
      }
      if (found) break;
    }
  }
  const floorY = field.floorHeight(bx, bz);
  const base: Vec3 = [bx, floorY - 0.12, bz];

  // 32 squashed spheres (0.15–0.50 m) stacked into a broad rounded mound (~1.6 m wide, ~1.05 m high, wider at foot).
  const spheres: { c: Vec3; r: Vec3; rm: number }[] = [];
  for (let i = 0; i < 32; i++) {
    const layer = i < 16 ? 0 : i < 26 ? 1 : 2;
    const rad =
      layer === 0
        ? 0.34 + R() * 0.16
        : layer === 1
          ? 0.24 + R() * 0.16
          : 0.15 + R() * 0.14;
    const spread = layer === 0 ? 0.56 : layer === 1 ? 0.38 : 0.24;
    const a = R() * Math.PI * 2;
    const rr = Math.sqrt(R()) * spread;
    const y =
      layer === 0
        ? 0.08 + R() * 0.16
        : layer === 1
          ? 0.32 + R() * 0.22
          : 0.58 + R() * 0.22;
    const sx = rad * (0.95 + R() * 0.35);
    const sy = rad * (0.62 + R() * 0.25);
    const sz = rad * (0.95 + R() * 0.35);
    spheres.push({
      c: [base[0] + Math.cos(a) * rr, base[1] + y, base[2] + Math.sin(a) * rr],
      r: [sx, sy, sz],
      rm: Math.min(sx, sy, sz),
    });
  }

  // 10 smooth holes and crevices (0.06–0.15 m) carved into the sides and upper shoulder.
  const holes: { c: Vec3; r: number }[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + (R() - 0.5) * 0.4;
    const dist = 0.58 + R() * 0.32;
    holes.push({
      c: [
        base[0] + Math.cos(a) * dist,
        base[1] + 0.22 + R() * 0.55,
        base[2] + Math.sin(a) * dist,
      ],
      r: 0.06 + R() * 0.09,
    });
  }

  // Smooth noise seed for rounded 2–5 cm knobs (no ridged noise, no spikes).
  const seed = R() * 50 + 3;
  const bommieSdf = (x: number, y: number, z: number): number => {
    let d = 1e6;
    for (let i = 0; i < spheres.length; i++) {
      const s = spheres[i];
      const qx = (x - s.c[0]) / s.r[0];
      const qy = (y - s.c[1]) / s.r[1];
      const qz = (z - s.c[2]) / s.r[2];
      const e = (hypot3(qx, qy, qz) - 1) * s.rm;
      d = i === 0 ? e : smin(d, e, 0.12);
    }
    for (let i = 0; i < holes.length; i++) {
      const h = holes[i];
      const e = hypot3(x - h.c[0], y - h.c[1], z - h.c[2]) - h.r;
      d = ssub(d, e, 0.04);
    }
    // Rounded knobs (2–5 cm) from smooth value noise only.
    if (d < 0.18 && d > -0.18) {
      d += 0.028 * vn(x * 7.5 + seed, y * 7.5 + 3, z * 7.5 + 9);
      d += 0.014 * vn(x * 16.0 + seed, y * 16.0 + 7, z * 16.0 + 13);
    }
    return d;
  };

  // Bounds around the bommie (~1.8 m wide, ~1.1 m high).
  const bounds: { lo: Vec3; hi: Vec3 } = {
    lo: [base[0] - 1.25, floorY - 0.15, base[2] - 1.25],
    hi: [base[0] + 1.25, floorY + 1.25, base[2] + 1.25],
  };

  const V: number[] = [];
  const I: number[] = [];
  // Surface nets at ~5 cm cell size (fast: < 60 ms, crisp smooth mound).
  surfaceNets(bommieSdf, bounds.lo, bounds.hi, 0.05, field, V, I);
  const seatCount = V.length / 8;

  // Find actual crown peak from the meshed vertices.
  let maxY = -1e9,
    top: Vec3 = [base[0], floorY + 0.9, base[2]];
  for (let i = 0; i < seatCount; i++) {
    const y = V[i * 8 + 1];
    if (y > maxY) {
      maxY = y;
      top = [V[i * 8], y, V[i * 8 + 2]];
    }
  }

  // 14 small rubble pieces (3–12 cm) half sunk in the sand around the foot, built from smooth spheres.
  const RR = namedStream(`macro-rock:rubble:${site.id}`);
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2 + (RR() - 0.5) * 0.4;
    const dist = 0.88 + RR() * 0.5;
    const rx = base[0] + Math.cos(a) * dist;
    const rz = base[2] + Math.sin(a) * dist;
    const r = 0.035 + RR() * 0.085;
    const ry = field.floorHeight(rx, rz) - r * 0.25;
    const sx = r * (0.9 + RR() * 0.45),
      sy = r * (0.55 + RR() * 0.25),
      sz = r * (0.9 + RR() * 0.45);
    const first = V.length / 8;
    const segU = 10,
      segV = 6;
    for (let j = 0; j <= segV; j++) {
      const phi = (j / segV) * Math.PI * 0.72;
      const sp = Math.sin(phi),
        cp = Math.cos(phi);
      for (let i = 0; i <= segU; i++) {
        const th = (i / segU) * Math.PI * 2;
        const dir: Vec3 = [sp * Math.cos(th), cp, sp * Math.sin(th)];
        const bump =
          0.9 + 0.18 * vn(dir[0] * 3 + k * 7, dir[1] * 3, dir[2] * 3 + k * 5);
        const px = rx + dir[0] * sx * bump,
          py = ry + dir[1] * sy * bump,
          pz = rz + dir[2] * sz * bump;
        const n = norm([dir[0] / sx, dir[1] / sy, dir[2] / sz]);
        const [ao, sun] = field.bakeLight(
          [px + n[0] * 0.05, py + n[1] * 0.05, pz + n[2] * 0.05],
          n,
        );
        V.push(px, py, pz, n[0], n[1], n[2], ao * 0.85, sun);
      }
    }
    const stride = segU + 1;
    for (let j = 0; j < segV; j++)
      for (let i = 0; i < segU; i++) {
        const a0 = first + j * stride + i,
          b0 = a0 + 1,
          c0 = a0 + stride,
          d0 = c0 + 1;
        I.push(a0, c0, b0, b0, c0, d0);
      }
  }

  console.log(
    `macro rock (${site.id}): built in ${(performance.now() - t0).toFixed(1)} ms, ${(I.length / 3) | 0} tris`,
  );

  const surface = meshSurface(
    new Float32Array(V),
    new Uint32Array(I),
    seatCount,
  );
  const growth = placeRockGrowth(
    surface,
    site,
    "rock",
    // the macro rock is not in the field yet: this is the reef it may lean on
    (p) => field.distance(p) < 0.01,
  );
  const centre: Vec3 = [base[0], floorY + 0.45, base[2]];
  const radius = 1.35;
  return {
    kind: "rock",
    hasMesh: true,
    centre,
    radius,
    bounds,
    distance: (p: Vec) => bommieSdf(p[0], p[1], p[2]),
    top,
    marker: [top[0], top[1] + 0.72, top[2]],
    V: new Float32Array(V),
    I: new Uint32Array(I),
    count: seatCount,
    surface,
    growth,
  };
}

/**
 * Packs small growth (2–12 cm) densely in patches of one kind (~70% coverage), leaving clear perches for
 * animals and avoiding rows of identical bright tube sponges.
 */
function placeRockGrowth(
  surface: Surface,
  site: Site,
  kind: "rock" | "wreck",
  /** Whether a place is inside the ground or a rock beside it. */
  buried: (p: Vec3) => boolean,
): Growth[] {
  const R = namedStream(`macro-rock:growth:${site.id}`);
  const out: Growth[] = [];
  const wants: [string, number, [number, number]][] =
    kind === "wreck"
      ? [
          ["turf", 130, [0.03, 0.1]],
          ["hydroid", 34, [0.04, 0.1]],
          ["monanchora-clathrata", 24, [0.04, 0.12]],
          ["encrusting-coral", 22, [0.04, 0.12]],
          ["tube-sponge", 4, [0.04, 0.09]],
        ]
      : [
          ["turf", 230, [0.03, 0.08]],
          ["encrusting-coral", 34, [0.05, 0.13]],
          ["monanchora-clathrata", 30, [0.05, 0.13]],
          ["hydroid", 46, [0.03, 0.08]],
          ["acanthella-cavernosa", 22, [0.03, 0.08]],
          ["tube-sponge", 6, [0.04, 0.08]],
        ];

  const isClear = (p: Vec3, r: number, sheet: boolean) =>
    out.every(
      (o) =>
        (sheet && o.k === 5) ||
        len(sub(o.p, p)) > (o.r + r) * (sheet ? 0.35 : 0.58),
    );

  // Small host anemone near the top when needed (e.g. Thor amboinensis).
  {
    const sp = SPECIES.findIndex((s) => s.data.kind === "anemone");
    if (sp >= 0 && grows(site, sp)) {
      const { data } = SPECIES[sp];
      for (let t = 0; t < 240; t++) {
        const w = surface.point(R());
        const n = kind === "wreck" ? norm(w.n) : w.n;
        if (n[1] < 0.65 || buried(w.p)) continue;
        const s = 0.24 + R() * 0.06;
        out.push({
          k: 2,
          sp,
          p: add(w.p, n, -0.015),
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
    const amt = amount(site, sp);
    if (amt <= 0) continue;
    const { data } = SPECIES[sp];
    const target = Math.max(1, Math.round(want * Math.min(amt, 1.5)));
    const sheet =
      id === "turf" ||
      id === "encrusting-coral" ||
      id === "monanchora-clathrata";
    // Grow in small natural clusters of one kind (patchy, leaving clear perches).
    let placed = 0;
    for (let t = 0; t < target * 40 && placed < target; t++) {
      const w = surface.point(R());
      const rawN = kind === "wreck" ? norm(w.n) : w.n;
      if (
        rawN[1] < 0.05 ||
        rawN[1] < data.habitat.normalY[0] ||
        rawN[1] > data.habitat.normalY[1]
      )
        continue;
      if (buried(w.p)) continue;
      const patch = vn(w.p[0] * 3.1 + sp * 7, w.p[1] * 3.1, w.p[2] * 3.1);
      if (patch < -0.15 && R() < 0.7) continue;
      const s = sizeRange[0] + R() * (sizeRange[1] - sizeRange[0]);
      const r = s * 0.32;
      if (!isClear(w.p, r, sheet)) continue;
      // Leave small open perches near the top for the small animals.
      if (!sheet && rawN[1] > 0.88 && R() < 0.55) continue;
      const morph = Math.floor(R() * data.morphs.length);
      out.push({
        k: id === "turf" ? 5 : 6,
        sp,
        morph,
        p: add(w.p, rawN, id === "turf" ? 0.006 : -0.01),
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
  // Hosts for the animals that ride on growth, from a stream of their own, so nothing above moves.
  const H = namedStream(`macro-rock:hosts:${site.id}`);
  for (const [id, s] of [
    ["anthogorgia-caerulea", 0.36],
    ["tubastraea-micranthus", 0.2],
    ["junceella", 0.3],
  ] as const) {
    const sp = speciesIndex(id);
    if (!grows(site, sp)) continue;
    const { data } = SPECIES[sp];
    for (let t = 0; t < 400; t++) {
      const w = surface.point(H()),
        n = kind === "wreck" ? norm(w.n) : w.n;
      if (n[1] < (t < 200 ? 0.6 : 0.25) || buried(w.p)) continue;
      if (out.some((o) => o.k !== 5 && len(sub(o.p, w.p)) < s * 0.4)) continue;
      const morph = Math.floor(H() * data.morphs.length);
      out.push({
        k: 6,
        sp,
        morph,
        p: add(w.p, n, -0.01),
        r: s * 0.3,
        s,
        u: norm(add(n, [0, 0.5, 0])),
        y: H() * 6.283,
        c: hex(data.morphs[morph].polyp),
        l: [w.light, w.light],
        f: data.sway,
        seated: true,
        within: 24,
      });
      break;
    }
  }
  return out;
}

/** Builds the site's macro rock (surface-nets SDF bommie on reef sites, existing wreck stretch on wreck sites). */
export function buildMacroRock(
  site: Site,
  T: Terrain,
  _needAnemone: boolean,
): MacroRock {
  if (T.field.ships.length > 0) return buildWreckStretch(site, T);
  return buildCoralBommie(site, T.field);
}

/**
 * Tiny vertex shader entry point reusing the site's terrain fragment shader for the macro rock mesh.
 * `b.w = -1.` suppresses the flat sand blend so the whole bommie uses the reef's exact rock material and scale.
 */
export const macroRockVs = (natural: boolean) => /*wgsl*/ `
@vertex fn vsMacroRock(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f)->O{
 // the baked shade holds for the afternoon sun it was baked for, as on the reef
 let baseW=1.-smoothstep(.005,.04,length(g.sun.xyz-vec3f(.35012,.88031,.32011)));
 let sh=select(mix(sunShadow(p+n*.35,g.sun.xyz),l.y,baseW),l.y,baseW>.999);
 return O(g.vp*vec4f(p,1.),p,n,vec2f(l.x,sh),vec4f(p,-1.)${natural ? ",vec4f(0.)" : ""});}
`;
