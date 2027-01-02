// What grows on a wreck: turf, encrusting coral and sponge, hydroids, barrel and tube sponges, sea fans, black
// and whip corals, on the faces that see the light, on rails and on the guns. All of it from its own seeded
// stream, so nothing else moves. Nothing reaches into a way through, over a hatch or into a doorway.
import { hypot2, hypot3 } from "../maths/hypot";
import type { Site } from "../config/parse";
import { hex } from "../maths/colour";
import { Crowd, cubeKey } from "../maths/cells";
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
import { hash, stands } from "./stands";
import {
  amount,
  grows,
  siteCoral,
  SOFT,
  speciesIndex,
  speciesOf,
  SPECIES,
} from "./zoo";

const apart = (a: number[], b: number[]): number =>
  hypot3(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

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
  /** Multiplies its colour. */
  tint?: number[];
  /** Placed even where something else already stands. */
  over?: boolean;
  /** Keeps its own colour, where a mound otherwise takes the crust's. */
  own?: boolean;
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
    want: { hull: 160, plate: 60, rod: 20 },
    size: [0.4, 0.92],
    mute: 0.7,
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

/** The largest garden piece that stands on a gun. */
const ON_GUN = 0.35;
/** The share of a wreck's seats tried for the natural look. */
const SEATED = 0.58;

/** The families that lie along the face they grow on. */
const LIES = new Set([
  "massive",
  "crust",
  "sponge",
  "knobs",
  "ridges",
  "hillocks",
  "mushroom",
  "cupCluster",
]);

/** How far a species stands and spreads, in units of a piece's size. */
const reaches: { top: number; radius: number }[] = [];
export function reach(
  sp: number,
  natural = false,
): { top: number; radius: number } {
  // the natural look has shapes of its own
  const key = natural ? sp + SPECIES.length : sp;
  let r = reaches[key];
  if (r) return r;
  r = reaches[key] = { top: 0, radius: 0 };
  const { data } = SPECIES[sp],
    stride = sp < SOFT.length ? STRIDE : REEF_STRIDE,
    // a piece is drawn at its size times one of these, by the light on it
    most = Math.max(...data.habitat.sunShade);
  for (let v = 0; v < data.variants; v++) {
    const m = SPECIES[sp].mesh(v, 2, false, natural).v;
    for (let i = 0; i < m.length; i += stride) {
      r.top = Math.max(r.top, m[i + 1] * most);
      r.radius = Math.max(r.radius, hypot2(m[i], m[i + 2]) * most);
    }
  }
  return r;
}

/** True where all of a piece keeps out of the ways through, the hatches and the doorways. */
export function fits(ships: WreckShape[], o: Growth, seat?: Seat): boolean {
  const { top, radius } = reach(speciesOf(o), !!o.own),
    r = radius * o.s,
    ox = o.p[0],
    oy = o.p[1],
    oz = o.p[2],
    roomy =
      !!seat &&
      hypot3(ox - seat.p[0], oy - seat.p[1], oz - seat.p[2]) +
        top * o.s +
        r +
        1e-6 <
        (seat.room ??= Math.min(...ships.map((s) => s.roomAt(seat.p))));
  const ux = o.u[0] * top * o.s,
    uy = o.u[1] * top * o.s,
    uz = o.u[2] * top * o.s,
    p: Vec3 = [ox, oy, oz];
  for (let k = 0; k < 3; k++) {
    const t = k * 0.5;
    p[0] = ox + ux * t;
    p[1] = oy + uy * t;
    p[2] = oz + uz * t;
    for (let i = 0; i < ships.length; i++)
      if (!ships[i].keepsClear(p, r, roomy)) return false;
  }
  return true;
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
  /** ship.edge(p), once it has been asked for. */
  edge?: number;
  /** ship.roomAt(p), once it has been asked for. */
  room?: number;
  /** Whether the seat is within 3.8 m of a quiet zone (cached). */
  quiet?: boolean;
  /** The smallest piece found not to fit beside what stands here, for what stands up and for sheets. */
  full?: [number, number];
}

/**
 * A seat with all its fields, set or not, from the start: hundreds of thousands are tried millions of times over, and
 * seats of one shape are read several times faster than seats of many.
 */
const seatOf = (
  on: On,
  ship: WreckShape,
  p: number[],
  n: number[],
  l?: number[],
  most?: number,
  rimLean?: number[],
): Seat => ({
  on,
  ship,
  p,
  n,
  l,
  most,
  rimLean: rimLean as Vec3 | undefined,
  edge: undefined,
  room: undefined,
  quiet: undefined,
  full: undefined,
});

/** How near a seat is to an edge of its ship. A seat is tried many times over. */
const edgeAt = (seat: Seat): number =>
  (seat.edge ??= seat.ship.edge(seat.p as Vec3));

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

/** The least light by which growth in the shade is drawn. */
const DIM = 0.35;

/** Places on the skin of an old wreck's thin parts, about one in each quarter of a metre: faces, and rims. */
function crustSeats(
  T: Terrain,
  { first, count }: NonNullable<Terrain["crust"]>,
  out: Seat[],
  shade: Seat[],
): void {
  const { ships, floorHeight } = T.field,
    ship = ships.find((s) => s.overgrowth > 0.6)!,
    taken = new Set<number>(),
    dark = new Set<number>();
  for (let i = first; i < first + count; i++) {
    const at = i * 8,
      { V } = T,
      cell = cubeKey(V[at] / 0.25, V[at + 1] / 0.25, V[at + 2] / 0.25);
    if (taken.has(cell)) continue;
    const long = hypot3(V[at + 3], V[at + 4], V[at + 5]),
      p = [V[at], V[at + 1], V[at + 2]],
      n = [V[at + 3] / long, V[at + 4] / long, V[at + 5] / long],
      light = V[at + 6],
      rim = long - 3 > 0.6;
    // growth on a face needs the light; what hangs from a rim is fed by the current through the opening
    const dim = n[1] < (rim ? -0.95 : -0.5) || light < (rim ? 0.12 : 0.3);
    if (light < 0.04) continue;
    if (p[1] > -1 || p[1] - floorHeight(p[0], p[2]) < 0.4) continue;
    if (dim) {
      // what grows there would otherwise be drawn black
      const lit = Math.max(DIM, light);
      if (dark.has(cell)) continue;
      dark.add(cell);
      shade.push(seatOf("plate", ship, p, n, [lit, V[at + 7]]));
      continue;
    }
    taken.add(cell);
    out.push(
      seatOf(
        "plate",
        ship,
        p,
        n,
        [light, V[at + 7]],
        rim ? 0.6 : undefined,
        rim ? n : undefined,
      ),
    );
  }
}

/**
 * Every place on the wreck that faces up or out and sees the daylight, and apart from those (`shade`) the walls
 * and undersides that only a little light reaches.
 */
function seats(T: Terrain, R: Rng): Record<On | "shade", Seat[]> {
  const { ships, floorHeight } = T.field,
    out: Record<On | "shade", Seat[]> = {
      hull: [],
      plate: [],
      rod: [],
      shade: [],
    };
  const open = (on: On, ship: WreckShape, p: number[], n: number[]) =>
    n[1] > (ship.underGrowth ? -0.85 : -0.2) &&
    p[1] < -1 &&
    p[1] - floorHeight(p[0], p[2]) > 0.4 &&
    ship.daylight(p) > 0.9;
  /** In a hold where a little light is left for what lies there: that light feeds nothing. */
  const lamplit = (p: number[]) =>
    ships.some(
      (s) => s.daylight(p) < 0.9 && s.glows.some((g) => len(sub(p, g.c)) < g.r),
    );
  for (let i = 0; i < T.reefN; i++) {
    const at = i * 8,
      { V } = T,
      long = hypot3(V[at + 3], V[at + 4], V[at + 5]);
    if (long < 2.5) continue;
    const p = [V[at], V[at + 1], V[at + 2]],
      n = [V[at + 3] / long, V[at + 4] / long, V[at + 5] / long];
    const ship = ships.find((s) => s.distance(p[0], p[1], p[2]) < 0.4);
    if (ship && open("hull", ship, p, n))
      out.hull.push(seatOf("hull", ship, p, n, [V[at + 6], V[at + 7]]));
    else if (
      ship &&
      V[at + 6] > 0.04 &&
      p[1] < -1 &&
      p[1] - floorHeight(p[0], p[2]) > 0.4
    )
      out.shade.push(
        seatOf("hull", ship, p, n, [Math.max(DIM, V[at + 6]), V[at + 7]]),
      );
  }
  if (T.crust) {
    crustSeats(T, T.crust, out.plate, out.shade);
    out.plate = out.plate.filter((s) => !lamplit(s.p));
  }
  out.hull = out.hull.filter((s) => !lamplit(s.p));
  for (const ship of ships) {
    // all that is thin on an old wreck is under the one skin
    if (T.crust && ship.overgrowth > 0.6) continue;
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
            out.plate.push(seatOf("plate", ship, p, n, undefined, most));
        }
      }
    }
    for (const t of ship.tubes) {
      // rails and wires are too slight to bear anything
      if (!t.grown && t.radius < 0.06) continue;
      const run = sub(t.b, t.a),
        along = norm(run),
        count = Math.floor(len(run) * 3 + R.next());
      for (let k = 0; k < count; k++) {
        // Up from the rod, a little to one side or the other.
        const side = norm(cross(along, [0, 1, 0])),
          over = norm(cross(side, along)),
          turn = R.range(-0.9, 0.9);
        const n = norm(
            add(
              over.map((x) => x * Math.cos(turn)) as Vec3,
              side,
              Math.sin(turn),
            ),
          ),
          p = add(add(t.a, run, R.next()), n, t.radius * 0.7);
        if (open("rod", ship, p, n))
          out.rod.push(
            seatOf("rod", ship, p, n, undefined, Math.max(0.3, 4 * t.radius)),
          );
      }
    }
  }
  return out;
}

/**
 * The corals that cover a sunlit deck edge to edge, where a site asks for them: species, share of the pieces,
 * size range in m, and the colour forms taken (all of them where none are named).
 */
const COVER: [string, number, [number, number], number[]?][] = [
  ["sarcophyton", 0.27, [0.7, 1.3]],
  ["porites", 0.13, [0.55, 1.25], [0, 0, 2]],
  ["dipsastraea", 0.05, [0.45, 0.9]],
  ["gardineroseris-planulata", 0.06, [0.45, 0.9]],
  ["acropora-table", 0.12, [0.6, 1.2], [0, 1]],
  ["acropora-staghorn", 0.17, [0.6, 1.1]],
  ["pocillopora", 0.07, [0.4, 0.7], [2]],
  ["pavona-explanulata", 0.08, [0.5, 1]],
  ["parasphaerasclera", 0.05, [0.3, 0.5]],
];

/**
 * The guns and the telegraph are to be seen, so nothing large lies on them: says whether a place is on one.
 */
function toBeSeen(
  ships: WreckShape[],
): (p: number[], ship: Seat["ship"]) => boolean {
  const shy = /gun|telegraph/,
    // The boxes round them, to leave out the places that are nowhere near one.
    boxes = ships.flatMap((s) => [
      ...s.solids.filter((x) => shy.test(x.id)),
      ...s.tubes
        .filter((t) => shy.test(t.id))
        .map((t) => ({
          lo: t.a.map((a, i) => Math.min(a, t.b[i]) - t.radius),
          hi: t.a.map((a, i) => Math.max(a, t.b[i]) + t.radius),
        })),
      ...s.slabs
        .filter((t) => shy.test(t.id))
        .map((t) => {
          const reach = t.hx + t.hz + t.hy;
          return {
            lo: t.o.map((x) => x - reach),
            hi: t.o.map((x) => x + reach),
          };
        }),
    ]);
  return (p, ship) => {
    if (
      !boxes.some(({ lo, hi }) =>
        p.every((x, k) => x > lo[k] - 0.7 && x < hi[k] + 0.7),
      )
    )
      return false;
    const [id, d] = ship.nearest(p);
    return d < 0.6 && shy.test(id);
  };
}

/**
 * Packs large corals over the upward faces that see the open water: the biggest first, then smaller ones into
 * what is left. A piece needs a face under most of it, so that none is balanced on a rail.
 */
function cover(
  T: Terrain,
  all: Record<On, Seat[]>,
  avoid: number[][],
): Growth[] {
  const R = rng("wreck coral cover"),
    { ships, bakeLight } = T.field,
    out: Growth[] = [];
  const cube = (p: number[], by: number) =>
    cubeKey(p[0] / by, p[1] / by, p[2] / by);
  const faces = [...all.hull, ...all.plate].filter(
    (s) => s.ship.coralCover > 0 && s.n[1] > 0.7,
  );
  // where there is deck to stand on, by the half metre
  const under = new Set(faces.map((s) => cube(s.p, 0.5)));
  const held = (p: number[], r: number): boolean =>
    [
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
    ].filter(([x, z]) =>
      [-0.4, 0, 0.4].some((y) =>
        under.has(cube([p[0] + x, p[1] + y, p[2] + z], 0.5)),
      ),
    ).length >= 3;
  const onIt = toBeSeen(ships),
    isBare: (boolean | undefined)[] = [],
    bare = (i: number): boolean =>
      (isBare[i] ??= onIt(faces[i].p, faces[i].ship));
  const order = faces.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = R.int(0, i);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const shown = ships.flatMap((s) =>
    s.crispStops.filter((t) => t.id.includes("telegraph")),
  );
  const crowd = new Crowd();
  const clear = (p: number[], r: number): boolean =>
    crowd.clear(p, r, 0.8, hypot3) &&
    avoid.every((a) => apart(a, p) > r + 0.4) &&
    shown.every((t) => apart(t.a, p) > r + 1.1);
  for (const [pass, scale] of [1, 0.68, 0.45].entries())
    for (const i of order) {
      const seat = faces[i],
        { p, n, ship } = seat;
      // none down a hatch
      if (ship.daylight(p) < 0.9) continue;
      // bare patches, in the share the site leaves uncovered
      if (
        (vn(p[0] * 0.45, p[1] * 0.45, p[2] * 0.45 + 31) + 1) / 2 >
        ship.coralCover
      )
        continue;
      if (pass < 1 && bare(i)) continue;
      // one kind tends to hold a patch a couple of metres across
      let x =
        R.next() < 0.45
          ? // the noise keeps near its middle: spread over the whole list
            Math.abs(vn(p[0] * 0.4 + 5, p[1] * 0.4, p[2] * 0.4) * 2.7) % 1
          : R.next();
      const [id, , size, forms] =
        COVER.find((c) => (x -= c[1]) < 0) ?? COVER[0];
      const sp = speciesIndex(id),
        { data } = SPECIES[sp],
        s = R.range(...size) * scale * (bare(i) ? 0.6 : 1),
        r = s * 0.42;
      if (p[1] > -data.habitat.minDepth || !clear(p, r) || !held(p, r * 0.8))
        continue;
      // under the open water, not under a deck
      if (ship.shaded(add(p as Vec3, n as Vec3, 0.2), [0, 1, 0], 9)) continue;
      const morph = forms
          ? forms[R.int(0, forms.length - 1)]
          : R.int(0, data.morphs.length - 1),
        o: Growth = {
          k: 6,
          sp,
          morph,
          p: add(p as Vec3, n as Vec3, -0.05),
          r,
          s,
          u: norm(add(n as Vec3, [0, 1.2, 0])),
          y: R.range(0, 6.28),
          c: hex(data.morphs[morph].polyp),
          l: seat.l ?? bakeLight(p, n),
          f: data.sway,
          seated: true,
          mute: 0.25,
        };
      if (!fits(ships, o, seat)) continue;
      out.push(o);
      crowd.add(o.p, o.r);
    }
  return out;
}

/** What grows on a wreck with the natural look: its seats, planted in stands, plus any recorded anemone beds. */
export function plantWreck(
  T: Terrain,
  site: Site,
  anemones: Growth[],
  avoid: number[][],
): Growth[] {
  const { ships, bakeLight } = T.field,
    all = seats(T, rng("wreck growth")),
    onGun = toBeSeen(ships),
    extraAnemones: Growth[] = [],
    piece = site.terrain.pieces.find((w) => w.type === "wreck");
  if (piece?.type === "wreck" && piece.garden) {
    const G = rng("wreck garden anemones"),
      every = [...all.hull, ...all.plate, ...all.rod],
      faces = {
        all: every,
        top: every.filter((s) => s.n[1] > 0.45),
        side: every.filter((s) => s.n[1] <= 0.45),
        shade: all.shade,
      };
    for (const bed of piece.garden) {
      const sp = speciesIndex(bed.species),
        { data } = SPECIES[sp];
      if (data.kind !== "anemone" || !grows(site, sp)) continue;
      const from = faces[bed.on ?? "all"];
      if (!from.length) continue;
      const crowd = new Crowd();
      for (const a of [...anemones, ...extraAnemones]) crowd.add(a.p, a.r);
      for (let t = 0, made = 0; t < bed.count * 60 && made < bed.count; t++) {
        const seat = from[Math.floor(G.next() * from.length)];
        if (onGun(seat.p, seat.ship)) continue;
        const s = G.range(...bed.size),
          r = s * 0.45;
        if (!crowd.clear(seat.p, r, 0.7, hypot3)) continue;
        if (
          avoid.some(
            (a) =>
              hypot3(a[0] - seat.p[0], a[1] - seat.p[1], a[2] - seat.p[2]) <
              r + 0.4,
          )
        )
          continue;
        const morph = G.int(0, data.morphs.length - 1),
          n = seat.n as Vec3,
          ux = n[0],
          uy = n[1] + 0.55,
          uz = n[2],
          ul = Math.hypot(ux, uy, uz) || 1,
          o: Growth = {
            k: 6,
            sp,
            morph,
            p: [
              seat.p[0] - n[0] * 0.03,
              seat.p[1] - n[1] * 0.03,
              seat.p[2] - n[2] * 0.03,
            ],
            r,
            s,
            u: [ux / ul, uy / ul, uz / ul],
            y: G.range(0, 6.28),
            c: hex(data.morphs[morph].polyp),
            l: seat.l ?? bakeLight(seat.p, seat.n),
            f: data.sway,
            seated: true,
            mute: bed.mute ?? 0.15,
          };
        if (!fits(ships, o, seat)) continue;
        extraAnemones.push(o);
        crowd.add(o.p, o.r);
        made++;
      }
    }
  }
  const places = [...all.hull, ...all.plate, ...all.rod, ...all.shade]
    // the hull's mesh is finer than growth needs: about as many as leave some of it bare
    .filter(({ p }) => hash(p[1], p[2], p[0] + 11) < SEATED)
    .map(({ p, n, l, ship }) => ({
      p,
      u: n,
      l: l ?? bakeLight(p, n),
      // a gun stays readable under what grows on it
      most: onGun(p, ship) ? ON_GUN : undefined,
    }));
  return [
    ...extraAnemones,
    ...stands(places, T.field, [...anemones, ...extraAnemones], avoid, (o) =>
      fits(ships, o),
    ),
  ];
}

/** `avoid` are places where an animal rests. */
export function placeWreckGrowth(
  T: Terrain,
  site: Site,
  inst: Growth[],
  avoid: number[][],
): Growth[] {
  const R = rng("wreck growth"),
    { ships, bakeLight, floorHeight } = T.field,
    out: Growth[] = [],
    all = seats(T, R);
  // What stands up and what lies flat are kept apart from their own sort only.
  const crowds = [new Crowd(), new Crowd()],
    note = (sheet: number, o: Growth) => crowds[sheet].add(o.p, o.r);
  for (const o of inst) if (o.k !== 5) note(0, o);
  // Large corals first, so that the small growth fills in round them.
  for (const o of cover(T, all, avoid)) {
    out.push(o);
    note(0, o);
    note(1, o);
  }
  const clear = (sheet: number, p: number[], r: number): boolean => {
    if (!crowds[sheet].clear(p, r, 0.62, hypot3)) return false;
    const lim = r + 0.4,
      lim2 = lim * lim,
      px = p[0],
      py = p[1],
      pz = p[2];
    for (let i = 0, n = avoid.length; i < n; i++) {
      const a = avoid[i],
        dx = a[0] - px,
        dy = a[1] - py,
        dz = a[2] - pz;
      if (dx * dx + dy * dy + dz * dz <= lim2) return false;
    }
    return true;
  };
  // Pre-parsed crust-matching colours and species morph palettes (avoids 185k+ hex() calls).
  const CRUST_COLOURS = (
    site.waterColour === "channel"
      ? [
          "#4f462c",
          "#5e5335",
          "#473923",
          "#685c3c",
          "#3e3321",
          "#574229",
          "#625638",
          "#4c3c26",
        ]
      : [
          "#5a241b",
          "#742d26",
          "#4a1f1b",
          "#6b3b28",
          "#3f2a1d",
          "#843c32",
          "#522224",
          "#643422",
        ]
  ).map(hex);
  const OLIVE_COLOURS = (
    site.waterColour === "channel"
      ? ["#6d6543", "#776d49"]
      : ["#5c5e3c", "#6e5c3e"]
  ).map(hex);
  const siteMorphs = SPECIES.map((_, sp) => siteCoral(site, sp)?.morphs);
  const morphHex = SPECIES.map((s) => s.data.morphs.map((m) => hex(m.polyp)));
  // Turquoise water: the crust is dark blue-green, and yellow-green on what faces the surface.
  const moundTint = site.terrain.pieces.find(
      (w) => w.type === "wreck",
    )?.moundTint,
    turquoise = site.waterColour === "turquoise",
    under = ships.some((s) => s.underGrowth);
  /** Makes a piece of species `sp` on a seat, if all of it fits there. */
  const stand = (
    kind: Kind,
    sp: number,
    seat: Seat,
    s: number,
    from = R,
    forms?: number[],
  ): boolean => {
    const { data } = SPECIES[sp],
      sheet = kind.sheet ? 1 : 0,
      isMound = kind.id === "porites" || kind.id === "dipsastraea";
    let r = s * (sheet ? 0.3 : 0.35);
    // round a gun's gear no big sponges or fans, and what else grows is small and grey-green
    let quiet = seat.quiet;
    if (quiet === undefined) {
      const qs = seat.ship.quiet;
      quiet = false;
      if (qs.length) {
        const px = seat.p[0],
          py = seat.p[1],
          pz = seat.p[2];
        for (let i = 0; i < qs.length; i++) {
          const q = qs[i],
            dx = px - q[0],
            dy = py - q[1],
            dz = pz - q[2];
          if (dx * dx + dy * dy + dz * dz < 14.44) {
            quiet = true;
            break;
          }
        }
      }
      seat.quiet = quiet;
    }
    if (quiet) {
      if (
        kind.id === "xestospongia-testudinaria" ||
        kind.id === "tube-sponge" ||
        kind.id === "anthogorgia-caerulea" ||
        kind.id === "junceella"
      )
        return false;
      if (kind.id === "hydroid" || kind.id === "acanthella-cavernosa") {
        s *= 0.5;
        r *= 0.5;
        kind = { ...kind, tint: [0.55, 0.68, 0.55] };
      }
    }
    if (!kind.over) {
      // Growth is only ever added, so a seat too full for one piece stays too full for any as large.
      const full = (seat.full ??= [Infinity, Infinity]);
      if (r >= full[sheet]) return false;
      if (!clear(sheet, seat.p, r)) {
        full[sheet] = r;
        return false;
      }
    }
    const listed = forms ?? siteMorphs[sp],
      morph = listed
        ? listed[from.int(0, listed.length - 1)]
        : from.int(0, data.morphs.length - 1),
      n = seat.n as Vec3,
      col =
        isMound && !kind.own && seat.ship.overgrowth > 0.5
          ? R.next() < 0.96
            ? CRUST_COLOURS[R.int(0, CRUST_COLOURS.length - 1)]
            : OLIVE_COLOURS[R.int(0, OLIVE_COLOURS.length - 1)]
          : morphHex[sp][morph];
    const off = kind.sink !== undefined ? -kind.sink : sheet ? 0.02 : -0.03;
    let u: number[];
    if (sheet) u = seat.n;
    else if (seat.rimLean) {
      const rx = seat.rimLean[0],
        ry = seat.rimLean[1] - 0.2,
        rz = seat.rimLean[2],
        rl = Math.hypot(rx, ry, rz) || 1;
      u = [rx / rl, ry / rl, rz / rl];
    } else {
      const ux = n[0],
        uy = n[1] + 0.55,
        uz = n[2],
        ul = Math.hypot(ux, uy, uz) || 1;
      u = [ux / ul, uy / ul, uz / ul];
    }
    const o: Growth = {
      k: 6,
      sp,
      morph,
      // what stands up or is a mound is sunk a little; a flat sheet lies just proud of the face, or the plating hides it
      p: [
        seat.p[0] + n[0] * off,
        seat.p[1] + n[1] * off,
        seat.p[2] + n[2] * off,
      ],
      r,
      s,
      // what stands up turns to the light (or leans into the opening on rim seats); a sheet lies as the face does
      u,
      y: from.range(0, 6.28),
      c: col,
      l: seat.l ?? (null as unknown as number[]),
      f: data.sway,
      seated: true,
      within: kind.within,
      // Turquoise water: the growth is dark blue-green, and yellow-green on what faces the surface.
      tint:
        kind.tint ??
        (isMound && !kind.own && moundTint
          ? moundTint
          : turquoise
            ? n[1] > 0.6
              ? [0.55, 0.76, 0.4]
              : [0.34, 0.56, 0.62]
            : undefined),
      // here and there one keeps its own colour
      mute: from.next() < 0.06 ? kind.mute * 0.4 : kind.mute,
    };
    if (!fits(ships, o, seat)) return false;
    if (!seat.l) o.l = bakeLight(seat.p, seat.n);
    out.push(o);
    note(sheet, o);
    return true;
  };

  // Sea fans a site asks for, on the high parts, before the small growth so that it fills in round them.
  const piece = site.terrain.pieces.find((w) => w.type === "wreck"),
    wanted = piece?.type === "wreck" ? (piece.gorgonians ?? []) : [],
    without = new Set(piece?.type === "wreck" ? piece.without : []);
  if (wanted.length) {
    const F = rng("wreck gorgonians"),
      high = [...all.hull, ...all.plate, ...all.rod].filter(
        (s) => s.n[1] > -0.2 && s.p[1] - floorHeight(s.p[0], s.p[2]) > 1.5,
      ),
      top = high.reduce((y, s) => Math.max(y, s.p[1]), -1e9),
      floor = high.reduce((y, s) => Math.min(y, s.p[1]), 0);
    for (const fan of wanted) {
      const sp = speciesIndex(fan.species),
        kind: Kind = {
          id: fan.species,
          want: {},
          size: fan.size,
          mute: 0,
          tint: fan.tint && [...fan.tint],
        };
      const at = fan.near,
        from = at
          ? [...all.hull, ...all.plate, ...all.rod].filter(
              (s) => len(sub(s.p as Vec3, [at.x, -at.depth, at.z])) < at.radius,
            )
          : high;
      if (!grows(site, sp) || !from.length) continue;
      for (let t = 0, made = 0; t < fan.count * 60 && made < fan.count; t++) {
        const seat = from[Math.floor(F.next() * from.length)],
          { p } = seat,
          up = (p[1] - floor) / Math.max(1, top - floor),
          // most on the highest parts and along edges, in patches
          chance =
            (0.08 + up * up) *
            (seat.rimLean || seat.on === "rod" || edgeAt(seat) > 0.6
              ? 1
              : 0.3) *
            Math.max(
              0.1,
              0.5 + 1.6 * vn(p[0] * 0.3 + sp, p[1] * 0.3, p[2] * 0.3),
            );
        if (!at && F.next() > chance) continue;
        // the listed colour forms only, whatever the site's entry says
        const size = F.range(...fan.size);
        if (!stand(kind, sp, seat, size, F, fan.morphs)) continue;
        made++;
        // the rest of a clump stands close round the first, each turned its own way
        for (let k = 1; k < (fan.clump ?? 1) && made < fan.count; k++) {
          const beside = add(seat.p as Vec3, [
              F.range(-0.2, 0.2),
              F.range(-0.1, 0.1),
              F.range(-0.2, 0.2),
            ]),
            next = size * F.range(0.6, 0.95);
          const close = { ...kind, over: true };
          if (
            stand(
              close,
              sp,
              {
                ...seat,
                p: beside,
                edge: undefined,
                room: undefined,
                full: undefined,
              },
              next,
              F,
              fan.morphs,
            )
          )
            made++;
        }
      }
    }
  }

  // What makes a reef of the ship: larger pieces in their own colours, in patches over its decks and sides. Before
  // the small growth, so that it fills in round them.
  if (piece?.type === "wreck" && piece.garden) {
    const G = rng("wreck garden"),
      onGun = toBeSeen(ships),
      every = [...all.hull, ...all.plate, ...all.rod],
      faces = {
        all: every,
        top: every.filter((s) => s.n[1] > 0.45),
        side: every.filter((s) => s.n[1] <= 0.45),
        shade: all.shade,
      };
    for (const bed of piece.garden) {
      const sp = speciesIndex(bed.species),
        { data } = SPECIES[sp],
        family = "family" in data ? data.family : "",
        from = faces[bed.on ?? "all"],
        lies = LIES.has(family),
        kind: Kind = {
          id: bed.species,
          want: {},
          size: bed.size,
          mute: bed.mute ?? 0.15,
          sheet: lies,
          own: true,
        };
      if (!grows(site, sp))
        throw new Error(
          `garden: "${bed.species}" must be listed in the site's corals`,
        );
      if (!from.length) continue;
      for (let t = 0, made = 0; t < bed.count * 30 && made < bed.count; t++) {
        const seat = from[Math.floor(G.next() * from.length)],
          { p } = seat;
        if (p[1] > -data.habitat.minDepth) continue;
        // each kind holds patches a few metres across, and edges are the thickest grown
        const patch =
          0.45 + 1.5 * vn(p[0] * 0.3 + sp * 7, p[1] * 0.3, p[2] * 0.3);
        if (G.next() > Math.max(0.06, patch) * (edgeAt(seat) > 0.6 ? 1.5 : 1))
          continue;
        // more small ones than large
        const s = bed.size[0] + (bed.size[1] - bed.size[0]) * G.next() ** 1.7,
          size = Math.min(
            s,
            seat.most ?? 1e3,
            // a gun stays readable under what grows on it
            onGun(p, seat.ship) ? ON_GUN : 1e3,
          );
        // the small ones are lost in the haze long before the large ones are
        kind.within = 16 + 26 * size;
        if (lies) kind.sink = family === "massive" ? 0.12 * size : -0.02;
        if (stand(kind, sp, seat, size, G, bed.morphs)) made++;
      }
    }
  }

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

  // Along the rims of the openings: sponges, mounds, and bushes that lean out into the water.
  const rimSeats = all.plate.filter((s) => s.rimLean);
  // In the Channel, and on any algae wreck, the rims are left to the tufts of growth/shag.ts.
  const bareRims =
    site.waterColour === "channel" ||
    site.terrain.pieces.some(
      (w) => w.type === "wreck" && w.growthKind === "algae",
    );
  const rimKinds = bareRims
    ? []
    : [
        {
          kind: KINDS.find((k) => k.id === "hydroid")!,
          chance: 0.6,
          size: [0.22, 0.52] as [number, number],
        },
        {
          kind: KINDS.find((k) => k.id === "antipathes")!,
          chance: 0.32,
          size: [0.28, 0.62] as [number, number],
        },
        {
          kind: KINDS.find((k) => k.id === "anthogorgia-caerulea")!,
          chance: 0.03,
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
  const rimKindsResolved = rimKinds.map((rk) => {
    const sp = speciesIndex(rk.kind.id);
    return {
      ...rk,
      sp,
      ok: grows(site, sp) && !without.has(rk.kind.id),
    };
  });
  for (const seat of rimSeats) {
    for (const rk of rimKindsResolved) {
      if (R.next() > rk.chance) continue;
      if (!rk.ok) continue;
      stand(rk.kind, rk.sp, seat, R.range(...rk.size));
    }
  }

  // Most seats are turned down by what never changes about them. Read side by side, that is found far sooner than by
  // going to each seat, which are tried millions of times over.
  const facts = (from: Seat[]) => ({
    up: Float64Array.from(from, (s) => s.n[1]),
    height: Float64Array.from(from, (s) => s.p[1]),
    heavy: Uint8Array.from(from, (s) => (s.ship.overgrowth > 0.5 ? 1 : 0)),
  });
  const sorts = {
    hull: facts(all.hull),
    plate: facts(all.plate),
    rod: facts(all.rod),
  };

  // Among larger corals the smallest growth is not missed from as far off.
  const planted = piece?.type === "wreck" && !!piece.garden;
  for (const known of KINDS) {
    const kind =
        planted && known.within
          ? { ...known, within: known.within * 0.62 }
          : known,
      sp = speciesIndex(kind.id),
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
      // What also grows on the undersides of a hull grown down to the sand.
      low =
        under &&
        (bushy
          ? kind.id !== "hydroid" && kind.id !== "anthogorgia-caerulea"
          : [
              "turf",
              "encrusting-coral",
              "monanchora-clathrata",
              "tube-sponge",
            ].includes(kind.id)),
      much = Math.min(amount(site, sp) * scale, 2.2) * (low ? 1.3 : 1);
    if (!grows(site, sp) || without.has(kind.id)) continue;
    for (const on of ["hull", "plate", "rod"] as const) {
      const from = all[on],
        { up, height, heavy } = sorts[on],
        want = Math.round(
          // rods are under the same skin as the plates there
          ((kind.want[on] ?? 0) +
            (T.crust && on === "plate" ? (kind.want.rod ?? 0) : 0)) *
            much,
        );
      let made = 0;
      // How thickly this kind grows on each seat, once it has been asked for, or NOWHERE: a seat is tried many
      // times over, and to look at the seat itself each time is slow.
      const thickness = new Float32Array(from.length).fill(-1),
        NOWHERE = -2;
      for (let t = 0; t < want * 40 && made < want && from.length; t++) {
        const which = Math.floor(R.next() * from.length);
        if (thickness[which] === NOWHERE) continue;
        if (thickness[which] < 0) {
          const lowN =
            heavy[which] && (bushy || (mound && on === "rod"))
              ? -1.01
              : low
                ? -0.85
                : h.normalY[0];
          if (
            up[which] <= lowN ||
            up[which] >= h.normalY[1] ||
            height[which] > -h.minDepth
          ) {
            thickness[which] = NOWHERE;
            continue;
          }
          const seat = from[which],
            { p, n } = seat;
          // Thickest where light and current reach: on what faces up, along edges, and in patches.
          thickness[which] =
            (0.35 + 0.65 * Math.max(0, n[1])) *
            (edgeAt(seat) > 0.6 ? 1.6 : 1) *
            (seat.l ? 0.3 + 0.7 * seat.l[1] : 0.8) *
            Math.max(
              0.12,
              0.6 + 1.3 * vn(p[0] * 0.35 + sp, p[1] * 0.35, p[2] * 0.35),
            );
        }
        if (R.next() > thickness[which]) continue;
        const seat = from[which],
          size = Math.min(R.range(...kind.size), seat.most ?? 1e3);
        if (stand(kind, sp, seat, size)) made++;
      }
    }
  }
  // Where the underside is grown, so is the ridge: bushes of dark soft coral and rounded mounds, in clumps along
  // what faces the surface. A stream of its own, so that nothing placed above moves.
  if (under) {
    // The ridge is what stands within 1.5 m of the highest point, metre by metre along the ship.
    const C = rng("wreck ridge growth"),
      piece = site.terrain.pieces.find((w) => w.type === "wreck")!,
      bow = ((piece.type === "wreck" ? piece.heading : 0) * Math.PI) / 180,
      station = (p: number[]) =>
        Math.round(p[0] * Math.sin(bow) - p[2] * Math.cos(bow)),
      up = [...all.hull, ...all.plate].filter(
        (s) => s.ship.underGrowth && s.n[1] > 0.3,
      ),
      tops = new Map<number, number>();
    for (const { p } of up)
      tops.set(station(p), Math.max(p[1], tops.get(station(p)) ?? -1e9));
    const ridge = up.filter((s) => s.p[1] > tops.get(station(s.p))! - 1.5);
    // the bushes of the photos are a deep blue-violet, nearly black
    const dark = [0.045, 0.15, 0.3];
    for (const [id, want, size, tint] of [
      ["porites", 200, [0.4, 0.85], undefined],
      ["dendronephthya", 520, [0.45, 0.85], dark],
    ] as const) {
      const sp = speciesIndex(id);
      if (!grows(site, sp) || !ridge.length) continue;
      const kind: Kind = {
        id,
        want: {},
        size: [size[0], size[1]],
        mute: 0.4,
        tint: tint && [...tint],
        over: !!tint,
      };
      for (let t = 0, made = 0; t < want * 40 && made < want; t++) {
        const seat = ridge[Math.floor(C.next() * ridge.length)],
          { p } = seat;
        if (vn(p[0] * 0.5 + sp, p[1] * 0.5, p[2] * 0.5) < 0.42) continue;
        if (stand(kind, sp, seat, C.range(...kind.size))) made++;
      }
    }
  }
  return out;
}
