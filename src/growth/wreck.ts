// What grows on a wreck: turf, encrusting coral and sponge, hydroids, barrel and tube sponges, sea fans, black
// and whip corals, on the faces that see the light, on rails and on the guns. All of it from its own seeded
// stream, so nothing else moves. Nothing reaches into a way through, over a hatch or into a doorway.
import type { Site } from "../config/parse";
import { hex } from "../maths/colour";
import { vn } from "../maths/noise";
import { add, cross, len, norm, sub } from "../maths/vec";
import type { Vec3 } from "../maths/types";
import type { Terrain } from "../terrain/mesh";
import { slabPoint } from "../terrain/slab";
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
    size: [0.07, 0.21],
    mute: 0.88,
    sheet: true,
    sink: 0.035,
    within: 24,
  },
  {
    id: "dipsastraea",
    want: { hull: 1600, plate: 2200, rod: 2800 },
    size: [0.06, 0.18],
    mute: 0.88,
    sheet: true,
    sink: 0.03,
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
    size: [0.1, 0.28],
    mute: 0.45,
    sheet: true,
    sink: 0.03,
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
            p = slabPoint(s, u, s.hy * side, w);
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
      // Also seat growth along the rims/edges of beams, frames and openings so bushy growth stands out against the water.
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
          turn = ov ? R.range(-Math.PI, Math.PI) : R.range(-0.9, 0.9);
        const n = norm(
            add(
              over.map((x) => x * Math.cos(turn)) as Vec3,
              side,
              Math.sin(turn),
            ),
          ),
          p = add(add(t.a, run, R.next()), n, t.radius * (ov ? 0.55 : 0.7));
        if (open("rod", ship, p, n, ov))
          out.rod.push({
            on: "rod",
            ship,
            p,
            n,
            most: Math.max(0.16, 2.2 * t.radius),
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
  /** Makes a piece of species `sp` on a seat, if all of it fits there. */
  const stand = (kind: Kind, sp: number, seat: Seat, s: number): boolean => {
    const { data } = SPECIES[sp],
      sheet = kind.sheet ? 1 : 0,
      r = s * (sheet ? 0.3 : 0.35);
    if (!clear(sheet, seat.p, r)) return false;
    const listed = siteCoral(site, sp)?.morphs,
      morph = listed
        ? listed[R.int(0, listed.length - 1)]
        : R.int(0, data.morphs.length - 1),
      n = seat.n as Vec3;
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
      // what stands up turns to the light; a sheet lies as the face does
      u: sheet ? seat.n : norm(add(n, [0, 0.55, 0])),
      y: R.range(0, 6.28),
      c: hex(data.morphs[morph].polyp),
      l: [1, 1],
      f: data.sway,
      seated: true,
      within: kind.within,
      // here and there one keeps its own colour
      mute: R.next() < 0.06 ? kind.mute * 0.4 : kind.mute,
    };
    if (!fits(ships, o)) return false;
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
      scale = ov > 0.5 ? (bushy ? 1.45 : mound ? 1.25 : 1.18) : 1,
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
