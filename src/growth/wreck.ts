// What grows on a wreck: turf, encrusting coral and sponge, hydroids, barrel and tube sponges, sea fans, black
// and whip corals, on the faces that see the light, on rails and on the guns. All of it from its own seeded
// stream, so nothing else moves. Nothing reaches into a way through, over a hatch or into a doorway.
import type { Site } from "../config/parse";
import { hex } from "../maths/colour";
import { vn } from "../maths/noise";
import { add, cross, len, norm, sub } from "../maths/vec";
import type { Vec3 } from "../maths/types";
import type { Terrain } from "../terrain/mesh";
import {
  slabCrustSwell,
  slabMesh,
  slabPoint,
  type RimSeat,
} from "../terrain/slab";
import { rodBend, rodCrustBump } from "../terrain/wreck-detail";
import type { WreckShape } from "../terrain/wreck";
import { REEF_STRIDE } from "./builder";
import { STRIDE } from "./geometry";
import type { Growth } from "./place";
import { rng, type Rng } from "./rng";
import {
  amount,
  grows,
  siteCoral,
  SOFT,
  speciesIndex,
  speciesOf,
  SPECIES,
} from "./zoo";

/** Where a piece can stand: the hull's own surface, a face of a thin plate, or the top of a rod. */
type On = "hull" | "plate" | "rod";

interface Kind {
  id: string;
  /** How many are wanted on each sort of seat. */
  want: Partial<Record<On, number>>;
  /** Placed size, m. */
  size: [number, number];
  /** How far its colour is turned to the olive and tan round it. */
  mute: number;
  /** A sheet or mound that lies along the face. May overlap the things that stand up. */
  sheet?: boolean;
  /** Sunk slightly into the surface so crust mounds fuse onto rods and rims. */
  sink?: number;
  /** Not drawn from farther off than this, m. */
  within?: number;
}

/**
 * Recorded at Tulamben (iNaturalist within 0.5 km): hydroids, the giant barrel sponge, knotted fan corals and
 * encrusting hard corals. The rest is a guess, after the owner's photo of how thickly the ship is grown over.
 */
const KINDS: Kind[] = [
  {
    id: "porites",
    want: { hull: 2400, plate: 3200, rod: 3600 },
    size: [0.07, 0.2],
    mute: 0.9,
    sheet: true,
    sink: 0.06,
    within: 24,
  },
  {
    id: "dipsastraea",
    want: { hull: 1600, plate: 2200, rod: 2800 },
    size: [0.06, 0.17],
    mute: 0.9,
    sheet: true,
    sink: 0.055,
    within: 22,
  },
  {
    id: "turf",
    want: { hull: 5500, plate: 6000, rod: 1800 },
    size: [0.3, 0.7],
    mute: 0.55,
    sheet: true,
    within: 26,
  },
  {
    id: "encrusting-coral",
    want: { hull: 800, plate: 1100, rod: 200 },
    size: [0.3, 0.8],
    mute: 0.8,
    sheet: true,
    within: 34,
  },
  {
    id: "monanchora-clathrata",
    want: { hull: 380, plate: 420, rod: 260 },
    size: [0.22, 0.55],
    mute: 0.65,
    sheet: true,
    within: 32,
  },
  {
    id: "hydroid",
    want: { hull: 1600, plate: 2200, rod: 1500 },
    size: [0.32, 0.72],
    mute: 0.35,
    sheet: true,
    within: 30,
  },
  {
    id: "xestospongia-testudinaria",
    want: { hull: 34 },
    size: [0.5, 1.1],
    mute: 0.65,
  },
  {
    id: "tube-sponge",
    want: { hull: 240, plate: 280, rod: 140 },
    size: [0.22, 0.55],
    mute: 0.55,
    within: 32,
  },
  {
    id: "acanthella-cavernosa",
    want: { hull: 240, plate: 320, rod: 260 },
    size: [0.09, 0.24],
    mute: 0.45,
    sheet: true,
    sink: 0.05,
    within: 26,
  },
  {
    id: "anthogorgia-caerulea",
    want: { hull: 220, plate: 240, rod: 160 },
    size: [0.4, 0.92],
    mute: 0.45,
    within: 38,
  },
  {
    id: "junceella",
    want: { hull: 160, plate: 90, rod: 110 },
    size: [0.55, 1.2],
    mute: 0.45,
    within: 36,
  },
  {
    id: "antipathes",
    want: { hull: 220, plate: 220, rod: 160 },
    size: [0.48, 1.1],
    mute: 0.25,
    within: 36,
  },
];

/** How far a species stands and spreads, in units of a piece's size. */
const reaches: { top: number; radius: number }[] = [];
export function reach(sp: number): { top: number; radius: number } {
  let r = reaches[sp];
  if (r) return r;
  r = reaches[sp] = { top: 0, radius: 0 };
  const { data } = SPECIES[sp],
    stride = sp < SOFT.length ? STRIDE : REEF_STRIDE,
    // a piece is drawn at its size times one of these, by the light on it
    most = Math.max(...data.habitat.sunShade);
  for (let v = 0; v < data.variants; v++) {
    const m = SPECIES[sp].mesh(v, 2).v;
    for (let i = 0; i < m.length; i += stride) {
      r.top = Math.max(r.top, m[i + 1] * most);
      r.radius = Math.max(r.radius, Math.hypot(m[i], m[i + 2]) * most);
    }
  }
  return r;
}

/** True where all of a piece keeps out of the ways through, the hatches and the doorways. */
export function fits(ships: WreckShape[], o: Growth): boolean {
  const { top, radius } = reach(speciesOf(o));
  return [0, 0.5, 1].every((t) => {
    const p = add(o.p, o.u as Vec3, top * o.s * t);
    return ships.every((s) => s.keepsClear(p, radius * o.s));
  });
}

interface Seat {
  on: On;
  ship: WreckShape;
  p: number[];
  n: number[];
  /** Baked light, where the surface has it. */
  l?: number[];
  /** The largest piece a narrow face or a rod can bear, m. */
  most?: number;
  /** Inward vector when seated on an opening contour, so hanging growth leans into the blue water. */
  rimLean?: Vec3;
}

/** True where (u, w) is inside the outline. */
function within(outline: [number, number][], u: number, w: number): boolean {
  let inside = false;
  outline.forEach(([u0, w0], i) => {
    const [u1, w1] = outline[(i + 1) % outline.length];
    if (w0 > w !== w1 > w && u < u0 + ((w - w0) / (w1 - w0)) * (u1 - u0))
      inside = !inside;
  });
  return inside;
}

/** Every place on the wreck that faces up or out and sees the daylight. */
function seats(T: Terrain, R: Rng): Record<On, Seat[]> {
  const { ships, floorHeight } = T.field,
    out: Record<On, Seat[]> = { hull: [], plate: [], rod: [] };
  const open = (
    on: On,
    ship: WreckShape,
    p: number[],
    n: number[],
    rim = false,
  ) =>
    n[1] > (rim ? -0.95 : -0.2) &&
    p[1] < -1 &&
    p[1] - floorHeight(p[0], p[2]) > 0.4 &&
    ship.daylight(p) > (rim ? 0.55 : 0.9);
  for (let i = 0; i < T.reefN; i++) {
    const v = T.V.subarray(i * 8, i * 8 + 8),
      long = Math.hypot(v[3], v[4], v[5]);
    if (long < 2.5) continue;
    const p = [v[0], v[1], v[2]],
      n = [v[3] / long, v[4] / long, v[5] / long];
    const ship = ships.find((s) => s.distance(p[0], p[1], p[2]) < 0.4);
    if (ship && open("hull", ship, p, n))
      out.hull.push({ on: "hull", ship, p, n, l: [v[6], v[7]] });
  }
  for (const ship of ships) {
    for (const s of ship.slabs) {
      const outline = s.poly,
        most = Math.max(0.3, 2.5 * Math.min(s.hx, s.hz));
      // Places in proportion to its area.
      const count = Math.floor(12 * s.hx * s.hz + R.next());
      for (let k = 0; k < count; k++) {
        const u = R.range(-s.hx, s.hx) * 0.85,
          w = R.range(-s.hz, s.hz) * 0.85;
        if (s.hole?.(u, w)) continue;
        // an outline of its own does not fill its box
        if (outline && !within(outline, u, w)) continue;
        for (const side of [1, -1]) {
          const n = [s.ey[0] * side, s.ey[1] * side, s.ey[2] * side],
            p0 = slabPoint(s, u, s.hy * side, w),
            p = add(
              p0,
              n as Vec3,
              slabCrustSwell(p0, 0.15, ship.overgrowth * 0.07),
            );
          if (!open("plate", ship, p, n)) continue;
          const off = add(p as Vec3, n as Vec3, 0.15);
          // open to the water above it, as a wall under an overhang is, or straight out from it
          if (
            !ship.shaded(off, norm(add(n as Vec3, [0, 1, 0])), 10) ||
            !ship.shaded(off, n as Vec3, 10)
          )
            out.plate.push({ on: "plate", ship, p, n, most });
        }
      }
      // Sample the exact marching-squares interior hole contour so bushy growth and sponges drape the opening rims.
      if (ship.overgrowth > 0.5 && s.hole && !outline) {
        const rims: RimSeat[] = [];
        slabMesh(s, [], ship.overgrowth * 0.07, rims);
        for (const rm of rims) {
          out.plate.push({
            on: "plate",
            ship,
            p: rm.p,
            n: rm.into,
            rimLean: rm.into,
            most: 0.36,
          });
        }
      }
      const ortho =
        Math.abs(s.ex[0] * s.ez[0] + s.ex[1] * s.ez[1] + s.ex[2] * s.ez[2]) <
        1e-3;
      if (
        ship.overgrowth > 0.5 &&
        !outline &&
        ortho &&
        s.hx > 0.08 &&
        s.hz > 0.08
      ) {
        const edgeCount = Math.min(
          28,
          Math.max(4, Math.floor((s.hx + s.hz) * 1.4)),
        );
        for (let k = 0; k < edgeCount; k++) {
          const alongU = R.next() < s.hx / (s.hx + s.hz);
          const sign = R.next() < 0.5 ? -1 : 1;
          const u = alongU ? R.range(-s.hx, s.hx) * 0.85 : sign * (s.hx - 0.05);
          const w = alongU ? sign * (s.hz - 0.05) : R.range(-s.hz, s.hz) * 0.85;
          if (s.hole?.(u * 0.92, w * 0.92)) continue;
          const n = alongU
            ? [s.ez[0] * sign, s.ez[1] * sign, s.ez[2] * sign]
            : [s.ex[0] * sign, s.ex[1] * sign, s.ex[2] * sign];
          const p = slabPoint(s, u, 0, w);
          if (open("plate", ship, p, n, true))
            out.plate.push({
              on: "plate",
              ship,
              p,
              n,
              most: Math.max(0.3, 1.4 * Math.min(s.hx, s.hz) + 0.25),
            });
        }
      }
    }
    for (const t of ship.tubes) {
      const ov = ship.overgrowth > 0.5;
      // rails and wires are too slight to bear anything unless the wreck is heavily overgrown
      if (!t.grown && t.radius < (ov ? 0.04 : 0.06)) continue;
      const run = sub(t.b, t.a),
        along = norm(run),
        count = Math.floor(len(run) * (ov ? 8 : 3) + R.next());
      for (let k = 0; k < count; k++) {
        // Wrap all the way round overgrown rods so both silhouetted edges against the water are lumpy.
        const side = norm(cross(along, [0, 1, 0])),
          over = norm(cross(side, along)),
          turn = ov ? R.range(-Math.PI, Math.PI) : R.range(-0.9, 0.9),
          u = R.next(),
          thick = t.radius > 0.2,
          crust = ov ? ship.overgrowth * 0.07 : 0;
        const n = norm(
            add(
              over.map((x) => x * Math.cos(turn)) as Vec3,
              side,
              Math.sin(turn),
            ),
          ),
          axis = rodBend(add(t.a, run, u), thick, u),
          r0 =
            t.radius *
              (thick ? 1.25 - 0.55 * u : 1) *
              (1 +
                (crust > 0 ? 0.18 : 0.3) *
                  vn(axis[0] * 1.9, axis[1] * 1.9, axis[2] * 1.9)) +
            crust * (t.grown ? 0.48 : 0.22),
          raw = add(axis as Vec3, n, r0),
          dr = rodCrustBump(raw, t.radius, crust, t.grown),
          p = add(axis as Vec3, n, Math.max(0.015, r0 + dr));
        if (open("rod", ship, p, n, ov))
          out.rod.push({
            on: "rod",
            ship,
            p,
            n,
            most: Math.max(0.11, 1.35 * t.radius),
          });
      }
    }
  }
  return out;
}

/** `avoid` are places where an animal rests. */
export function placeWreckGrowth(
  T: Terrain,
  site: Site,
  inst: Growth[],
  avoid: number[][],
): Growth[] {
  const R = rng("wreck growth"),
    { ships, bakeLight } = T.field,
    out: Growth[] = [],
    all = seats(T, R);
  // What stands up and what lies flat are kept apart from their own sort only.
  const grid = [new Map<string, Growth[]>(), new Map<string, Growth[]>()],
    key = (x: number, y: number, z: number) =>
      `${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`,
    note = (sheet: number, o: Growth) => {
      const k = key(o.p[0], o.p[1], o.p[2]);
      grid[sheet].get(k)?.push(o) ?? grid[sheet].set(k, [o]);
    };
  for (const o of inst) if (o.k !== 5) note(0, o);
  const clear = (sheet: number, p: number[], r: number): boolean => {
    for (let x = -1; x < 2; x++)
      for (let y = -1; y < 2; y++)
        for (let z = -1; z < 2; z++)
          for (const o of grid[sheet].get(key(p[0] + x, p[1] + y, p[2] + z)) ??
            [])
            if (len(sub(o.p, p)) < (o.r + r) * 0.62) return false;
    return avoid.every((a) => len(sub(a, p)) > r + 0.4);
  };
  // Spatial grid over drawn wreck triangles so every crust mound is guaranteed to sit firmly on the final
  // displaced mesh (never floating off a pinched rod or ragged slab edge).
  const triCell = 0.6,
    triGrid = new Map<string, number[]>(),
    TV = T.V,
    TI = T.I,
    triKey = (x: number, y: number, z: number) => `${x},${y},${z}`;
  for (let t = 0; t < TI.length; t += 3) {
    const a = TI[t] * 8,
      b = TI[t + 1] * 8,
      c = TI[t + 2] * 8;
    if (Math.hypot(TV[a + 3], TV[a + 4], TV[a + 5]) < 2.5) continue;
    const x0 = Math.floor(Math.min(TV[a], TV[b], TV[c]) / triCell),
      x1 = Math.floor(Math.max(TV[a], TV[b], TV[c]) / triCell),
      y0 = Math.floor(Math.min(TV[a + 1], TV[b + 1], TV[c + 1]) / triCell),
      y1 = Math.floor(Math.max(TV[a + 1], TV[b + 1], TV[c + 1]) / triCell),
      z0 = Math.floor(Math.min(TV[a + 2], TV[b + 2], TV[c + 2]) / triCell),
      z1 = Math.floor(Math.max(TV[a + 2], TV[b + 2], TV[c + 2]) / triCell);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const k = triKey(x, y, z);
          let list = triGrid.get(k);
          if (!list) triGrid.set(k, (list = []));
          list.push(t);
        }
  }
  const triDist = (p: number[], t: number): number => {
    const ai = TI[t] * 8,
      bi = TI[t + 1] * 8,
      ci = TI[t + 2] * 8;
    const ax = TV[ai],
      ay = TV[ai + 1],
      az = TV[ai + 2];
    const abx = TV[bi] - ax,
      aby = TV[bi + 1] - ay,
      abz = TV[bi + 2] - az;
    const acx = TV[ci] - ax,
      acy = TV[ci + 1] - ay,
      acz = TV[ci + 2] - az;
    const apx = p[0] - ax,
      apy = p[1] - ay,
      apz = p[2] - az;
    const d1 = abx * apx + aby * apy + abz * apz,
      d2 = acx * apx + acy * apy + acz * apz;
    if (d1 <= 0 && d2 <= 0) return Math.hypot(apx, apy, apz);
    const bpx = p[0] - TV[bi],
      bpy = p[1] - TV[bi + 1],
      bpz = p[2] - TV[bi + 2];
    const d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) return Math.hypot(bpx, bpy, bpz);
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      const v = d1 / (d1 - d3);
      return Math.hypot(apx - v * abx, apy - v * aby, apz - v * abz);
    }
    const cpx = p[0] - TV[ci],
      cpy = p[1] - TV[ci + 1],
      cpz = p[2] - TV[ci + 2];
    const d5 = abx * cpx + aby * cpy + abz * cpz,
      d6 = acx * cpx + acy * cpy + acz * cpz;
    if (d6 >= 0 && d5 <= d6) return Math.hypot(cpx, cpy, cpz);
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      const w = d2 / (d2 - d6);
      return Math.hypot(apx - w * acx, apy - w * acy, apz - w * acz);
    }
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
      return Math.hypot(
        bpx - w * (TV[ci] - TV[bi]),
        bpy - w * (TV[ci + 1] - TV[bi + 1]),
        bpz - w * (TV[ci + 2] - TV[bi + 2]),
      );
    }
    const denom = 1 / (va + vb + vc),
      v = vb * denom,
      w = vc * denom;
    return Math.hypot(
      apx - abx * v - acx * w,
      apy - aby * v - acy * w,
      apz - abz * v - acz * w,
    );
  };
  const nearSurface = (p: number[], maxD: number): boolean => {
    const cx = Math.floor(p[0] / triCell),
      cy = Math.floor(p[1] / triCell),
      cz = Math.floor(p[2] / triCell);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const list = triGrid.get(triKey(cx + dx, cy + dy, cz + dz));
          if (!list) continue;
          for (const t of list) if (triDist(p, t) <= maxD) return true;
        }
    return false;
  };

  // Crust-matching colours for overgrown wreck mounds: mostly rusty red, maroon, pink-red, brown and dark olive.
  const CRUST_COLOURS = [
    "#5a241b",
    "#742d26",
    "#4a1f1b",
    "#6b3b28",
    "#3f2a1d",
    "#843c32",
    "#522224",
    "#643422",
  ];
  const OLIVE_COLOURS = ["#5c5e3c", "#6e5c3e"];
  /** Makes a piece of species `sp` on a seat, if all of it fits there. */
  const stand = (kind: Kind, sp: number, seat: Seat, s: number): boolean => {
    const { data } = SPECIES[sp],
      sheet = kind.sheet ? 1 : 0,
      isMound = kind.id === "porites" || kind.id === "dipsastraea",
      r = s * (sheet ? 0.3 : 0.35);
    if (!clear(sheet, seat.p, r)) return false;
    const listed = siteCoral(site, sp)?.morphs,
      morph = listed
        ? listed[R.int(0, listed.length - 1)]
        : R.int(0, data.morphs.length - 1),
      n = seat.n as Vec3,
      col =
        isMound && seat.ship.overgrowth > 0.5
          ? hex(
              R.next() < 0.96
                ? CRUST_COLOURS[R.int(0, CRUST_COLOURS.length - 1)]
                : OLIVE_COLOURS[R.int(0, OLIVE_COLOURS.length - 1)],
            )
          : hex(data.morphs[morph].polyp);
    const o: Growth = {
      k: 6,
      sp,
      morph,
      // what stands up or is a mound is sunk a little; a flat sheet lies just proud of the face, or the plating hides it
      p: add(
        seat.p as Vec3,
        n,
        kind.sink !== undefined ? -kind.sink : sheet ? 0.02 : -0.03,
      ),
      r,
      s,
      // what stands up turns to the light (or leans into the opening on rim seats); a sheet lies as the face does
      u: sheet
        ? seat.n
        : seat.rimLean
          ? norm(add(seat.rimLean, [0, -0.2, 0]))
          : norm(add(n, [0, 0.55, 0])),
      y: R.range(0, 6.28),
      c: col,
      l: [1, 1],
      f: data.sway,
      seated: true,
      within: kind.within,
      // here and there one keeps its own colour
      mute: R.next() < 0.06 ? kind.mute * 0.4 : kind.mute,
    };
    if (!fits(ships, o)) return false;
    const isCrustMound = isMound || kind.id === "acanthella-cavernosa";
    if (
      isCrustMound
        ? !nearSurface(o.p, (kind.sink ?? 0.05) + 0.004)
        : seat.on !== "hull" && !nearSurface(o.p, 0.09)
    )
      return false;
    o.l = seat.l ?? bakeLight(seat.p, seat.n);
    out.push(o);
    note(sheet, o);
    return true;
  };

  // The barrel sponge on the breech of the foredeck gun (Tulamben dive map).
  const barrel = KINDS.find((k) => k.id === "xestospongia-testudinaria")!;
  for (const ship of ships) {
    const gun = ship.tubes.find((t) => t.id === "foredeck-gun");
    if (!gun) continue;
    // Its mounting is part of the hull's field: look down on the breech for it.
    const sp = speciesIndex(barrel.id),
      back = add(gun.a, norm(sub(gun.a, gun.b)), 0.5);
    let y = back[1] + 4;
    while (y > back[1] - 3 && T.field.distance([back[0], y, back[2]]) > 0.02)
      y -= 0.05;
    stand(
      barrel,
      sp,
      { on: "hull", ship, p: [back[0], y, back[2]], n: [0, 1, 0] },
      0.9,
    );
  }

  // Dedicated rim-draping pass: seat bright sponges, crust mounds and hanging bushy growth directly along
  // the marching-squares opening contours, per metre of rim, leaning inward into the blue water.
  const rimSeats = all.plate.filter((s) => s.rimLean);
  const rimKinds = [
    {
      kind: KINDS.find((k) => k.id === "hydroid")!,
      chance: 0.55,
      size: [0.22, 0.52] as [number, number],
    },
    {
      kind: KINDS.find((k) => k.id === "antipathes")!,
      chance: 0.25,
      size: [0.28, 0.62] as [number, number],
    },
    {
      kind: KINDS.find((k) => k.id === "anthogorgia-caerulea")!,
      chance: 0.22,
      size: [0.25, 0.55] as [number, number],
    },
    {
      kind: KINDS.find((k) => k.id === "acanthella-cavernosa")!,
      chance: 0.42,
      size: [0.1, 0.22] as [number, number],
    },
    {
      kind: KINDS.find((k) => k.id === "porites")!,
      chance: 0.5,
      size: [0.08, 0.17] as [number, number],
    },
  ];
  for (const seat of rimSeats) {
    for (const rk of rimKinds) {
      if (R.next() > rk.chance) continue;
      const sp = speciesIndex(rk.kind.id);
      if (!grows(site, sp)) continue;
      stand(rk.kind, sp, seat, R.range(...rk.size));
    }
  }

  for (const kind of KINDS) {
    const sp = speciesIndex(kind.id),
      { data } = SPECIES[sp],
      h = data.habitat,
      ov = ships.length ? Math.max(...ships.map((s) => s.overgrowth)) : 0.35,
      bushy =
        kind.id === "hydroid" ||
        kind.id === "antipathes" ||
        kind.id === "anthogorgia-caerulea" ||
        kind.id === "junceella",
      mound =
        kind.id === "porites" ||
        kind.id === "dipsastraea" ||
        kind.id === "acanthella-cavernosa",
      scale = ov > 0.5 ? (bushy ? 1.85 : mound ? 1.35 : 1.18) : 1,
      much = Math.min(amount(site, sp) * scale, 2.2);
    if (!grows(site, sp)) continue;
    for (const on of ["hull", "plate", "rod"] as const) {
      const from = all[on],
        want = Math.round((kind.want[on] ?? 0) * much);
      let made = 0;
      for (let t = 0; t < want * 40 && made < want && from.length; t++) {
        const seat = from[Math.floor(R.next() * from.length)],
          { p, n } = seat;
        const lowN =
          seat.ship.overgrowth > 0.5 && (bushy || (mound && on === "rod"))
            ? -1.01
            : h.normalY[0];
        if (n[1] <= lowN || n[1] >= h.normalY[1] || p[1] > -h.minDepth)
          continue;
        // Thickest where light and current reach: on what faces up, along edges, and in patches.
        const thick =
          (0.35 + 0.65 * Math.max(0, n[1])) *
          (seat.ship.edge(p as Vec3) > 0.6 ? 1.6 : 1) *
          (seat.l ? 0.3 + 0.7 * seat.l[1] : 0.8) *
          Math.max(
            0.12,
            0.6 + 1.3 * vn(p[0] * 0.35 + sp, p[1] * 0.35, p[2] * 0.35),
          );
        if (R.next() > thick) continue;
        const size = Math.min(R.range(...kind.size), seat.most ?? 1e3);
        if (stand(kind, sp, seat, size)) made++;
      }
    }
  }
  return out;
}
