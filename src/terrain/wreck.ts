// A sunken ship, built from the data of a `wreck` terrain piece. Pure: it gives the distance from any point to the
// ship, and lists the thin parts to draw as extra mesh. It draws no numbers from the random stream, so it cannot
// change the look of anything else.
//
// The ship is described upright, in its own coordinates: `aft` metres back from the bow, `starboard` metres to the
// right of the centreline and `above` metres over the keel. It is then turned to its heading, rolled by its lean
// and set down with its lowest side at `bottom`.
import { hypot2, hypot3 } from "../maths/hypot";
import type { Wreck } from "../config/parse";
import { vn } from "../maths/noise";
import { clamp, ss } from "../maths/util";
import { add, cross, dot, len, norm, sub } from "../maths/vec";
import type { Vec3 } from "../maths/types";
import { slabBlocksXYZ, slabDistance, type Slab } from "./slab";
import { CRISP_KINDS, crispPart, type Crisp } from "./wreck-crisp";
import { hullPlates } from "./wreck-plates";

type Part = NonNullable<Wreck["parts"]>[number];
type Place = Part["at"];
type Sdf = (x: number, y: number, z: number) => number;

/** One piece of the ship, with a box that holds all of it. */
export interface Solid {
  /** "hull", or the id of a part. */
  id: string;
  lo: Vec3;
  hi: Vec3;
  sdf: Sdf;
}

/** A rod or bar. Drawn as extra mesh, and given a simple round stand-in so that a diver bumps into it. */
export interface Tube {
  /** A fitting's radius at its far end, where that opens out. */
  flare?: number;
  /** Part of a machine: drawn straight and even, with its end closed. */
  fitting?: boolean;
  /** Fine machinery or vehicle part kept out of the coarse 0.17 m crust field so its silhouette stays crisp. */
  crisp?: boolean;
  /** Distinct material tone for cargo vehicles and tyres so they read clearly against rusty hold walls and floor. */
  surface?: "cargo" | "tyre" | "alloy";
  /** Lit as a thing out in the open whatever overhangs it. */
  lit?: boolean;
  /** Growth builds up thickly along it. */
  grown?: boolean;
  id: string;
  a: Vec3;
  b: Vec3;
  radius: number;
  /** Radius of the stand-in. None when the tube is too slight to stop anyone. */
  solid?: number;
}

/** A way through the ship: swim the straight line from `from` to `to`. */
export interface Opening {
  id: string;
  from: Vec3;
  to: Vec3;
}

interface Frame {
  o: Vec3;
  /** Along the part (forward, on a ship). */
  ex: Vec3;
  /** Up: away from the deck on a ship. */
  ey: Vec3;
  /** Across (starboard, on a ship). */
  ez: Vec3;
}

/** One unbroken length of hull, between the breaks at `a0` and `a1` metres aft of the bow. */
interface Section {
  a0: number;
  a1: number;
  /** The middle of the hull box, carried along with the section. */
  c: Vec3;
  f: Vec3;
  u: Vec3;
  r: Vec3;
  /** How far this length of the ship has fallen in. */
  collapse: number;
  /** How far lumps of growth stand out from it. */
  crust: number;
}

const RAD = Math.PI / 180;
const UP: Vec3 = [0, 1, 0];
/** How far the drawn surface may stand off the plates: growth and silt. */
const CRUST = 0.3;

const scale = (v: Vec3, s: number): Vec3 => [v[0] * s, v[1] * s, v[2] * s];
const compass = (deg: number): Vec3 => [
  Math.sin(deg * RAD),
  0,
  -Math.cos(deg * RAD),
];
/** Turns v clockwise, seen from above, by deg. */
const swung = (v: Vec3, deg: number): Vec3 => {
  const c = Math.cos(deg * RAD),
    s = Math.sin(deg * RAD);
  return [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c];
};

/** Distance to a box with half sizes hx, hy, hz, from a point relative to its middle. */
function box(
  x: number,
  y: number,
  z: number,
  hx: number,
  hy: number,
  hz: number,
): number {
  const qx = Math.abs(x) - hx,
    qy = Math.abs(y) - hy,
    qz = Math.abs(z) - hz;
  return (
    hypot3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) +
    Math.min(Math.max(qx, qy, qz), 0)
  );
}
/** Distance to a flat-ended cylinder: `along` its axis from the middle, `out` from the axis. */
function cylinder(
  along: number,
  out: number,
  half: number,
  radius: number,
): number {
  const qa = Math.abs(along) - half,
    qr = out - radius;
  return (
    hypot2(Math.max(qa, 0), Math.max(qr, 0)) + Math.min(Math.max(qa, qr), 0)
  );
}
function capsule(
  x: number,
  y: number,
  z: number,
  a: Vec3,
  b: Vec3,
  r: number,
): number {
  const px = x - a[0],
    py = y - a[1],
    pz = z - a[2],
    bx = b[0] - a[0],
    by = b[1] - a[1],
    bz = b[2] - a[2];
  const t = clamp(
    (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1),
    0,
    1,
  );
  return hypot3(px - bx * t, py - by * t, pz - bz * t) - r;
}
const toBox = (lo: Vec3, hi: Vec3, x: number, y: number, z: number) =>
  hypot3(
    Math.max(lo[0] - x, 0, x - hi[0]),
    Math.max(lo[1] - y, 0, y - hi[1]),
    Math.max(lo[2] - z, 0, z - hi[2]),
  );
function around(points: Vec3[], pad: number): { lo: Vec3; hi: Vec3 } {
  const at = (i: number, f: (...n: number[]) => number) =>
    f(...points.map((p) => p[i]));
  return {
    lo: [at(0, Math.min) - pad, at(1, Math.min) - pad, at(2, Math.min) - pad],
    hi: [at(0, Math.max) + pad, at(1, Math.max) + pad, at(2, Math.max) + pad],
  };
}

export type WreckShape = ReturnType<typeof createWreck>;

/** A line drawn straight between the pairs given, and level beyond its ends. */
function curve(points: [number, number][]): (x: number) => number {
  return (x) => {
    let i = 1;
    while (i < points.length - 1 && x > points[i][0]) i++;
    const [x0, y0] = points[i - 1],
      [x1, y1] = points[i];
    return y0 + (y1 - y0) * clamp((x - x0) / (x1 - x0), 0, 1);
  };
}

/** f read every 5 cm from `from` to `to`, and straight between; level beyond. */
function tabled(
  f: (x: number) => number,
  from: number,
  to: number,
): (x: number) => number {
  const n = Math.ceil((to - from) * 20),
    v = Float64Array.from({ length: n + 1 }, (_, i) => f(from + i / 20));
  return (x) => {
    const t = Math.min(Math.max((x - from) * 20, 0), n - 1e-6),
      i = t | 0;
    return v[i] + (v[i + 1] - v[i]) * (t - i);
  };
}

/** The lines of a plain cargo hull, for a wreck whose plans are not to hand. */
function plainForm(
  L: number,
  B: number,
  H: number,
): NonNullable<Wreck["form"]> {
  const half = B / 2,
    plan = (fine: number): [number, number][] => [
      [0, 0],
      [0.07 * L * fine, half * 0.55],
      [0.2 * L, half * (1.1 - 0.15 * fine)],
      [0.3 * L, half],
      [0.8 * L, half],
      [0.94 * L, half * (0.95 - 0.3 * fine)],
      [L, fine > 1 ? 0 : half * 0.3],
    ];
  return {
    deck: plan(1),
    bottom: plan(1.6),
    sheer: [
      [0, H + 2],
      [0.25 * L, H],
      [0.8 * L, H],
      [L, H + 1],
    ],
    islands: [
      { from: 0, to: 0.1 * L, rise: 2.4 },
      { from: 0.86 * L, to: L, rise: 2.4 },
    ],
    stem: [
      [0, 0.04 * L],
      [H / 2, 0],
    ],
    stern: [
      [0, L - 7],
      [H * 0.7, L - 5],
      [H, L],
    ],
    bulwarks: [[0.1 * L, 0.86 * L]],
    source: "a plain cargo hull",
    guess: true,
  };
}

/** `floorY` is the height of the sea floor, for the parts that lie on it. */
export function createWreck(
  w: Wreck,
  floorY: (x: number, z: number) => number,
  /** False for a ship that is only asked about, whose fine parts need no triangles. */
  drawn = true,
) {
  const L = w.length,
    B = w.beam,
    H = w.hullDepth,
    T = w.plate ?? 1,
    collapse = w.collapse ?? 0;
  /* ---------- where the hull is ---------- */
  const lean = w.lean * RAD,
    trim = (w.trim ?? 0) * RAD,
    flat = compass(w.heading),
    right0 = compass(w.heading + 90);
  // Trim pitches the bow down, then lean rolls the deck over toward starboard.
  const f0 = add(scale(flat, Math.cos(trim)), UP, -Math.sin(trim)),
    u0 = add(scale(UP, Math.cos(trim)), flat, Math.sin(trim)),
    r = add(scale(right0, Math.cos(lean)), u0, -Math.sin(lean)),
    u = add(scale(u0, Math.cos(lean)), right0, Math.sin(lean));
  // `bottom` is the lowest point of the cross-section amidships.
  /** How far the middle of the hull box is above its lowest side. */
  const rise = (roll: number) =>
    (B / 2) * Math.abs(Math.sin(roll)) + (H / 2) * Math.abs(Math.cos(roll));
  const centreY = -w.bottom + rise(lean);
  const centre: Vec3 = [w.position.x, centreY, w.position.z];

  const breaks = [...(w.breaks ?? [])].sort((a, b) => a.aft - b.aft);
  const sections: Section[] = [];
  {
    let c = centre,
      ff = f0,
      uu = u,
      rr = r;
    let a1 = L;
    // From the stern forward: each break moves everything ahead of it.
    for (let i = breaks.length - 1; i >= -1; i--) {
      const a0 = i < 0 ? 0 : breaks[i].aft;
      // The hull forward of a break may be in a different state from the rest.
      const state = breaks[i + 1]?.collapse ?? collapse;
      const crust = breaks[i + 1]?.crust ?? 0;
      // One part may have rolled further than the rest, about its own length.
      const roll = ((breaks[i + 1]?.lean ?? w.lean) - w.lean) * RAD,
        cos = Math.cos(roll),
        sin = Math.sin(roll);
      sections.push({
        a0,
        a1,
        c,
        f: ff,
        u: add(scale(uu, cos), rr, sin),
        r: add(scale(rr, cos), uu, -sin),
        collapse: state,
        crust,
      });
      if (i < 0) break;
      const b = breaks[i],
        swing = b.swing ?? 0,
        pivot = add(c, ff, L / 2 - b.aft);
      c = add(pivot, swung(sub(c, pivot), swing));
      ff = swung(ff, swing);
      uu = swung(uu, swing);
      rr = swung(rr, swing);
      c = add(
        add(add(c, flat, b.gap), right0, b.shift ?? 0),
        UP,
        -(b.drop ?? 0),
      );
      a1 = a0;
    }
    sections.reverse();
  }
  const sectionAt = (aft: number) =>
    sections.find((s) => aft < s.a1) ?? sections[sections.length - 1];
  const onShip = (aft: number, starboard: number, above: number): Vec3 => {
    const s = sectionAt(aft);
    return add(
      add(add(s.c, s.f, L / 2 - aft), s.r, starboard),
      s.u,
      above - H / 2,
    );
  };
  const place = (p: Place): Vec3 =>
    "aft" in p
      ? onShip(p.aft, p.starboard, p.above)
      : [p.x, floorY(p.x, p.z) + (p.above ?? 0), p.z];
  const frameAt = (p: Part): Frame => {
    if ("aft" in p.at) {
      const s = sectionAt(p.at.aft);
      return { o: place(p.at), ex: s.f, ey: s.u, ez: s.r };
    }
    const heading = p.heading ?? 0;
    return {
      o: place(p.at),
      ex: compass(heading),
      ey: UP,
      ez: compass(heading + 90),
    };
  };

  /* ---------- the hull's shape ---------- */
  const form = w.form ?? plainForm(L, B, H);
  // A field sample is taken millions of times, so the lines are read from tables.
  const along = (f: (a: number) => number) => tabled(f, -12, L + 12),
    upward = (points: [number, number][]) => tabled(curve(points), -4, 36);
  const deckHalf = along(curve(form.deck)),
    lowHalf = along(curve(form.bottom)),
    sheer = along(curve(form.sheer)),
    rake = upward(form.stem),
    end = upward(form.stern);
  /** The deck, raised over the islands: forecastle, bridge and poop. */
  const deck = along((a) =>
    form.islands.reduce(
      (h, i) =>
        h +
        i.rise * ss(i.from - 0.3, i.from, a) * (1 - ss(i.to, i.to + 0.3, a)),
      sheer(a),
    ),
  );
  /** Half the width of the deck. */
  const halfBeam = (a: number) => Math.max(0.35, deckHalf(a));
  /** Half the width of the hull at this place and height: fine low down, flaring out to the deck. */
  const halfAt = (a: number, h: number) => {
    const back = rake(h),
      t = clamp(h / (0.85 * sheer(a)), 0, 1),
      low = lowHalf(a - back),
      high = deckHalf(a - back);
    return Math.max(0.2, low + (high - low) * t * t);
  };
  // The keel is flat from end to end: the stern's overhang is in the stern's own line.
  const keel = () => 0;
  /** Distance outside the hull's outline, never too large where it tapers. */
  function outline(a: number, s: number, h: number): number {
    const high = deck(a),
      half = halfAt(a, h),
      mid = high / 2,
      bilge = h < mid ? Math.min(2.4, half * 0.8, mid * 0.8) : 0.2;
    const qs = Math.abs(s) - half + bilge,
      qh = Math.abs(h - mid) - mid + bilge;
    const across =
      hypot2(Math.max(qs, 0), Math.max(qh, 0)) +
      Math.min(Math.max(qs, qh), 0) -
      bilge;
    const tapers = a < 32 || a > L - 28;
    // Where the lines are steep the distance is taken short.
    return Math.max(
      across * (tapers ? 0.72 : 1),
      (rake(h) - a) * 0.45,
      // Under the counter the after end is upright; above, it slopes.
      (a - end(h)) * (h < 6.8 ? 1 : 0.4),
    );
  }

  /** The bulwark: a wall standing above the edge of the deck along the wells, which draws the ship's line. */
  function bulwark(a: number, s: number, h: number): number {
    const walled = form.bulwarks.reduce(
      (d, [from, to]) => Math.min(d, Math.max(from - a, a - to)),
      1e3,
    );
    const top = sheer(a),
      plan = Math.abs(s) - halfBeam(a);
    return Math.max(
      walled,
      plan * 0.72,
      -(plan + 0.9),
      h - top - 1.2,
      top - 1 - h,
    );
  }

  const holes = w.holes ?? [];
  /** Cuts the listed openings out of a solid at ship coordinates. */
  /** The holes near each 4 m stretch of the hull, so that each point is not tried against every one. */
  const stretches = new Map<number, typeof holes>();
  function near(a: number) {
    const k = Math.floor(a / 4);
    let list = stretches.get(k);
    if (!list)
      stretches.set(
        k,
        (list = holes.filter(
          (hole) =>
            hole.at.aft + hole.size[0] / 2 > 4 * k - 1 &&
            hole.at.aft - hole.size[0] / 2 < 4 * k + 5,
        )),
      );
    return list;
  }
  function cut(d: number, a: number, s: number, h: number): number {
    for (const hole of near(a)) {
      const [along, across, tall] = hole.size;
      const da = a - hole.at.aft,
        ds = s - hole.at.starboard,
        dh = h - hole.at.above;
      // Most holes are too far off to matter, which is quicker to see than to measure.
      const out = 0.4 - d;
      if (
        Math.abs(da) - along / 2 >= out ||
        Math.abs(ds) - across / 2 >= out ||
        Math.abs(dh) - tall / 2 >= out
      )
        continue;
      const q = box(da, ds, dh, along / 2, across / 2, tall / 2);
      if (-q > d - 0.4)
        d = Math.max(
          d,
          -(
            q +
            (hole.rim ? 0 : eaten(hole.ragged, a, s, h)) +
            // a blast leaves a far rougher edge than rust does
            (hole.torn
              ? 0.7 * vn(a * 1.9, h * 1.9, 3) + 0.35 * vn(h * 4.3, a * 4.3, 8)
              : 0)
          ),
        );
    }
    return d;
  }
  /** How far the edge of a hole without a rim is moved inward at a place on the ship. */
  function eaten(ragged: number | undefined, a: number, s: number, h: number) {
    if (!ragged) return 0.55 * vn(a * 0.9, s * 0.9, h * 0.9);
    // One long wavy edge with a little bite to it: finer noise tears pieces off that hang in the water.
    const broad = vn(a * 0.4, s * 0.4, h * 0.4) - 0.5,
      fine = vn(a * 1.3 + 5, s * 1.3, h * 1.3) - 0.5;
    return ragged * (1.6 * broad + 0.3 * fine);
  }
  const hatches = holes.filter((hole) => hole.rim);
  /** Where the deck and the upper (port) side have rusted through and fallen in. */
  const fallen = (collapse: number, a: number, s: number, h: number) =>
    (0.72 - 0.8 * collapse - vn(a * 0.14 + 3.1, s * 0.17, h * 0.17 + 7.3)) * 2;

  function hull(sec: Section): Sdf {
    const jag = (s: number, h: number, k: number) =>
      1.7 * vn(s * 0.4 + k, h * 0.4, 9.5) + 0.7 * vn(s * 1.2, h * 1.2 + k, 4.5);
    return (x, y, z) => {
      const dx = x - sec.c[0],
        dy = y - sec.c[1],
        dz = z - sec.c[2];
      const a = L / 2 - (dx * sec.f[0] + dy * sec.f[1] + dz * sec.f[2]),
        s = dx * sec.r[0] + dy * sec.r[1] + dz * sec.r[2],
        h = dx * sec.u[0] + dy * sec.u[1] + dz * sec.u[2] + H / 2;
      const o = outline(a, s, h);
      let d = Math.min(Math.max(o, -(o + T)), bulwark(a, s, h));
      const well = w.well;
      if (well && a > well.from - 1) {
        // Solid wing walls and floor, then the dock cut out of them, rough-faced.
        d = Math.min(d, Math.max(o, well.from - a));
        const rough = d < 1.5 ? 0.22 * vn(a * 1.3, s * 1.3, h * 1.3) : 0;
        d = Math.max(
          d,
          -(
            Math.max(
              Math.abs(s) - well.width / 2,
              well.floor - h,
              well.from - a,
              a < well.open ? h - (deck(a) - T) : -1e3,
            ) + rough
          ),
        );
      }
      if (d > 2) return d;
      if (sec.collapse > 0) {
        const top = deck(a) - T - 0.6 - h,
          port = s - (-halfBeam(a) + T + 0.6),
          region = Math.min(top, port);
        if (-region > d)
          d = Math.max(d, -Math.max(region, fallen(sec.collapse, a, s, h)));
      }
      d = cut(d, a, s, h);
      // Torn edges where the hull broke.
      if (sec.a0 > 0) d = Math.max(d, (sec.a0 + jag(s, h, 1) - a) * 0.6);
      if (sec.a1 < L) d = Math.max(d, (a - sec.a1 + jag(s, h, 5)) * 0.6);
      // A thick uneven crust, which breaks up every line.
      if (sec.crust && d < 1.5)
        d =
          (d -
            sec.crust *
              (Math.max(0, vn(x * 1.15, y * 1.15, z * 1.15) + 0.15) +
                0.45 * vn(x * 2.6 + 5, y * 2.6, z * 2.6))) *
          0.9;
      // Torn edges are broken back where a diver goes through.
      if (d < PASSAGE) d = Math.max(d, PASSAGE - toRoute(x, y, z));
      return d;
    };
  }

  /* ---------- the ways through ---------- */
  const routes = (w.routes ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    points: r.points.map((p) => onShip(p.aft, p.starboard, p.above)),
  }));
  /** Every leg of the routes: where it starts, and the way and the length squared to its end. */
  const legs = routes.flatMap((r) =>
    r.points.slice(1).map((b, i) => {
      const a = r.points[i],
        run = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      return [
        ...a,
        ...run,
        run[0] * run[0] + run[1] * run[1] + run[2] * run[2] || 1,
      ];
    }),
  );
  /** Distance to the nearest route's centre line. */
  const toRoute = (x: number, y: number, z: number) => {
    let d = 1e3;
    for (const [ax, ay, az, bx, by, bz, long] of legs) {
      const px = x - ax,
        py = y - ay,
        pz = z - az,
        t = clamp((px * bx + py * by + pz * bz) / long, 0, 1),
        qx = px - bx * t,
        qy = py - by * t,
        qz = pz - bz * t;
      // Most legs are farther than the nearest so far, which their squares tell without a root.
      if (qx * qx + qy * qy + qz * qz > d * d * 1.000001) continue;
      d = Math.min(d, hypot3(qx, qy, qz));
    }
    return d;
  };
  /** How far from a route's centre line the hull is broken back, so that it swims 2.5 m wide or more. */
  const PASSAGE = 1.85;

  /* ---------- the pieces ---------- */
  const solids: Solid[] = sections.map((sec) => {
    const corners: Vec3[] = [];
    for (const a of [sec.a0, sec.a1])
      for (const s of [-B / 2, B / 2])
        for (const h of [0, H + 6])
          corners.push(
            add(add(add(sec.c, sec.f, L / 2 - a), sec.r, s), sec.u, h - H / 2),
          );
    return { id: "hull", ...around(corners, 2), sdf: hull(sec) };
  });
  const tubes: Tube[] = [];
  const slabs: Slab[] = [];
  const openings: Opening[] = [];
  /** Sheets and rods drawn as they are: see wreck-crisp.ts. */
  const crisp: Crisp[] = [];
  /** Where a little light is left in a hold, so that what lies there can be made out. */
  const glows: { c: Vec3; r: number }[] = [];
  /** Spheres where nothing grows, so that the ways through stay open. */
  const clearings: { c: Vec3; r: number }[] = [];
  /**
   * For each wall with doorways or windows: true where a ball of radius r round p would stand across one. `on` is
   * coords(p).
   */
  const doorways: ((p: number[], r: number, on: number[]) => boolean)[] = [];

  for (const { at, size } of hatches)
    clearings.push({
      c: onShip(at.aft, at.starboard, deck(at.aft)),
      r: Math.max(size[0], size[1]) / 2 + 1.6,
    });

  // Round a hole marked `smooth`, nothing stands up from the edge.
  for (const { at, size, smooth } of w.holes ?? [])
    if (smooth)
      clearings.push({
        c: onShip(at.aft, at.starboard, at.above),
        r: hypot3(size[0], size[1], size[2]) / 2 + 1,
      });

  // The lid of a hatch in the deck, hinged along its upper edge and left standing open, with its stiffeners.
  for (const { at, size, lid } of w.holes ?? []) {
    if (!lid) continue;
    const [long, wide] = size,
      hinge = onShip(at.aft, at.starboard + wide / 2, at.above + 0.3),
      out = norm(
        sub(
          onShip(at.aft, at.starboard, at.above + 1),
          onShip(at.aft, at.starboard, at.above),
        ),
      ),
      high = norm(
        sub(
          onShip(at.aft, at.starboard + 1, at.above),
          onShip(at.aft, at.starboard, at.above),
        ),
      ),
      along = norm(cross(out, high)),
      swung = norm(add(scale(out, 0.7), high, 0.7)),
      ey = cross(swung, along),
      o = add(hinge, swung, wide / 2);
    slabs.push({
      id: "hatch-lid",
      o,
      ex: along,
      ey,
      ez: swung,
      hx: long / 2,
      hy: 0.1,
      hz: wide / 2,
      rag: 0.05,
      solid: true,
      crisp: true,
      cell: 0.3,
    });
    for (const u of [-0.45, -0.15, 0.15, 0.45]) {
      const foot = add(add(hinge, along, u * long), ey, 0.14);
      bar({ id: "hatch-lid" } as Part, foot, add(foot, swung, wide), 0.09);
    }
  }

  /** A part given in its own frame: `reach` bounds it, sdf takes (along, up, across). */
  function local(
    id: string,
    { o, ex, ey, ez }: Frame,
    reach: number,
    sdf: (l: number, u: number, v: number) => number,
  ) {
    solids.push({
      id,
      lo: [o[0] - reach, o[1] - reach, o[2] - reach],
      hi: [o[0] + reach, o[1] + reach, o[2] + reach],
      sdf: (x, y, z) => {
        const dx = x - o[0],
          dy = y - o[1],
          dz = z - o[2];
        return sdf(
          dx * ex[0] + dy * ex[1] + dz * ex[2],
          dx * ey[0] + dy * ey[1] + dz * ey[2],
          dx * ez[0] + dy * ez[1] + dz * ez[2],
        );
      },
    });
  }
  const point = ({ o, ex, ey, ez }: Frame, l: number, up: number, v: number) =>
    add(add(add(o, ex, l), ey, up), ez, v);

  /** A transverse wall with a doorway and portholes. `at` is the middle of the doorway. */
  function bulkhead(p: Part) {
    if (!("aft" in p.at)) return;
    const at = p.at,
      [, standing, height] = p.size ?? [T, B, H],
      door = p.door ?? { width: 3.2, height: 3.2 },
      sec = sectionAt(at.aft);
    const ports =
      p.portholes === false
        ? []
        : [
            [-1.4, -1],
            [-1.4, 1.4],
            [-3, 0.4],
          ];
    const sdf: Sdf = (x, y, z) => {
      const dx = x - sec.c[0],
        dy = y - sec.c[1],
        dz = z - sec.c[2];
      const a = L / 2 - (dx * sec.f[0] + dy * sec.f[1] + dz * sec.f[2]),
        s = dx * sec.r[0] + dy * sec.r[1] + dz * sec.r[2],
        h = dx * sec.u[0] + dy * sec.u[1] + dz * sec.u[2] + H / 2;
      // It still stands `standing` metres up from the starboard side, with a ragged upper edge.
      let d = Math.max(
        Math.abs(a - at.aft) - T / 2,
        outline(a, s, h),
        halfBeam(a) - standing + 1.1 * vn(h * 0.7, a, 2.5) - s,
        h - height,
      );
      d = Math.max(
        d,
        -box(
          0,
          s - at.starboard,
          h - at.above,
          // Right through: the wall is what bounds the doorway fore and aft.
          10,
          door.width / 2,
          door.height / 2,
        ),
      );
      for (const [ds, dh] of ports)
        d = Math.max(
          d,
          0.55 -
            hypot2(
              s - (at.starboard - door.width / 2 + ds),
              h - (at.above + dh),
            ),
        );
      return d;
    };
    const c = onShip(at.aft, 0, H / 2);
    solids.push({ id: p.id, ...around([c], Math.max(B, H) / 2 + 2), sdf });
    openings.push({
      id: p.id,
      from: onShip(at.aft - 5, at.starboard, at.above),
      to: onShip(at.aft + 5, at.starboard, at.above),
    });
    // The doorway and the three round ports beside it.
    doorways.push((_, r, [a, s, h]) => {
      if (Math.abs(a - at.aft) > T / 2 + 0.5 + r) return false;
      return (
        (Math.abs(s - at.starboard) < door.width / 2 + r &&
          Math.abs(h - at.above) < door.height / 2 + r) ||
        ports.some(
          ([ds, dh]) =>
            hypot2(
              s - (at.starboard - door.width / 2 + ds),
              h - (at.above + dh),
            ) <
            0.55 + r,
        )
      );
    });
  }

  /** A house on deck: a hollow box, partly fallen in. `at` is the middle of its floor. */
  function deckhouse(p: Part, fr: Frame) {
    const [along, across, tall] = p.size ?? [10, 10, 3];
    const at = "aft" in p.at ? p.at : undefined;
    local(p.id, fr, hypot3(along, across, tall * 2) / 2 + 2, (l, up, v) => {
      const o = box(l, up - tall / 2, v, along / 2, tall / 2, across / 2);
      let d = Math.max(o, -(o + 0.95));
      if (d > 2) return d;
      // Windows along both long sides.
      const gap = (((l + along / 2) % 3) + 3) % 3;
      d = Math.max(
        d,
        -box(
          gap - 1.5,
          up - tall / 2,
          Math.abs(v) - across / 2,
          0.6,
          0.85,
          1.4,
        ),
      );
      if (collapse > 0)
        d = Math.max(
          d,
          -Math.max(
            tall - 1.6 - up,
            fallen(collapse, (at?.aft ?? 0) + l * 1.9 + 20, v * 1.9, up),
          ),
        );
      // The ship's holes go through its houses too.
      if (at) d = cut(d, at.aft - l, at.starboard + v, at.above + up);
      return d;
    });
  }

  /**
   * A house on deck made of thin plates, so that it keeps its lines: storeys one on another, each with its own
   * walls, openings and the deck over it, pipe rails round the open parts, and narrow open bridge wings.
   */
  function house(p: Part, fr: Frame) {
    const storeys = p.storeys ?? [];
    let height = 0;
    const floors = storeys.map((k) => (height += k.height) - k.height);
    /** The upper forward corner to port has fallen away. */
    const lost = (l: number, up: number, v: number) =>
      !!p.broken &&
      ((v < -storeys[0].width * 0.18 &&
        l > 1 &&
        up >
          floors[storeys.length - 1] +
            0.5 +
            1.1 * vn(l * 0.5, up * 0.5, v * 0.5)) ||
        // And rust has eaten through a long low house in places.
        (storeys.length === 1 &&
          up > 0.4 &&
          vn(l * 0.35, up * 0.35, v * 0.35 + 7) > 0.36));
    /** How far x is from the middle of the nearest of a row of openings, `every` metres apart. */
    const row = (x: number, every: number) =>
      Math.abs((((x % every) + every) % every) - every / 2);
    /** One of a row of tall openings with a round head, along a wall `high` metres up. */
    const arch = (u: number, w: number, span: number, high: number) => {
      const x = row(u + span, 1.7) / 0.56,
        head = Math.max(0, w - (high / 2 - 0.95)) / 0.56;
      return (
        Math.abs(u) < span - 0.7 && w > -high / 2 + 0.8 && hypot2(x, head) < 1
      );
    };

    /** Thin posts left of a wall `high` metres up: true in the open water between them. */
    const posts = (u: number, w: number, span: number, high: number) => {
      const up = w + high / 2;
      if (Math.abs(u) > span - 0.4 || up < 0.4 || w > high / 2 - 0.3)
        return false;
      const chance = (k: number, n: number) => {
        const s = Math.sin(k * 127.1 + n * 311.7) * 43758.5453;
        return s - Math.floor(s);
      };
      const every = 1.55,
        near = Math.round(u / every);
      for (let k = near - 1; k <= near + 1; k++) {
        const foot = (k + (chance(k, 1) - 0.5) * 0.55) * every,
          lean = (chance(k, 2) - 0.5) * (chance(k, 3) > 0.6 ? 0.7 : 0.12),
          // some have snapped off short
          top = chance(k, 4) > 0.75 ? high * (0.3 + 0.4 * chance(k, 5)) : high,
          x = u - foot - lean * up;
        if (up < top && Math.abs(x) < 0.09 + 0.07 * chance(k, 6)) return false;
      }
      // Here and there a window's frame is left, its bars across and down.
      const bay = Math.floor(u / every);
      if (chance(bay, 7) > 0.7) {
        const x = Math.abs(u - (bay + 0.5) * every);
        if (Math.abs(up - high * 0.55) < 0.07 || (up < high * 0.55 && x < 0.06))
          return false;
      }
      return true;
    };

    /** A plate in the house's frame: its middle, which of the frame's axes it spans, and its half sizes. */
    function plate(
      l: number,
      up: number,
      v: number,
      axis: "floor" | "front" | "side",
      hx: number,
      hz: number,
      hole?: (u: number, w: number) => boolean,
      thick = 0.16,
      cell = 0.22,
    ) {
      const [ex, ey, ez] =
        axis === "floor"
          ? [fr.ex, fr.ey, fr.ez]
          : axis === "front"
            ? [fr.ez, fr.ex, fr.ey]
            : [fr.ex, fr.ez, fr.ey];
      const at = (u: number, w: number): Vec3 =>
        axis === "floor"
          ? [l + u, up, v + w]
          : axis === "front"
            ? [l, up + w, v + u]
            : [l + u, up + w, v];
      const o = point(fr, l, up, v);
      // What is cut here by design is a doorway or a window: nothing grows across it.
      if (hole)
        doorways.push((q, r) => {
          const x = q[0] - o[0],
            y = q[1] - o[1],
            z = q[2] - o[2];
          if (Math.abs(x * ey[0] + y * ey[1] + z * ey[2]) > r + 0.5)
            return false;
          const u = x * ex[0] + y * ex[1] + z * ex[2],
            w = x * ez[0] + y * ez[1] + z * ez[2];
          if (Math.abs(u) > hx + r + 1e-6 || Math.abs(w) > hz + r + 1e-6)
            return false;
          for (let di = -1; di <= 1; di++) {
            const uu = u + di * r;
            if (Math.abs(uu) > hx) continue;
            for (let dj = -1; dj <= 1; dj++) {
              const ww = w + dj * r;
              if (Math.abs(ww) <= hz && hole(uu, ww)) return true;
            }
          }
          return false;
        });
      slabs.push({
        id: p.id,
        o,
        ex,
        ey,
        ez,
        hx,
        hy: thick / 2,
        hz,
        hole: (u, w) => lost(...at(u, w)) || !!hole?.(u, w),
        door: hole,
        solid: true,
        cell,
        rag: (u, w) => {
          const step = cell * 1.2;
          // Where the corner fell away, the edge is torn: far rougher than a window's.
          const torn = [-step, step].some((du) =>
            [-step, step].some((dw) => lost(...at(u + du, w + dw))),
          );
          return torn ? cell * 0.75 : axis === "floor" ? 0.06 : 0.035;
        },
      });
    }
    function rail(from: [number, number], to: [number, number], up: number) {
      const a = point(fr, from[0], up, from[1]),
        b = point(fr, to[0], up, to[1]),
        posts = Math.max(1, Math.round(len(sub(b, a)) / 1.5));
      for (let i = 0; i <= posts; i++) {
        const t = i / posts,
          l = from[0] + (to[0] - from[0]) * t,
          v = from[1] + (to[1] - from[1]) * t,
          foot = add(a, sub(b, a), t);
        if (lost(l, up, v) || (p.broken && vn(l * 0.4, up, v * 0.4) > 0.4))
          continue;
        tubes.push({
          id: p.id,
          a: foot,
          b: add(foot, fr.ey, 1.05),
          radius: 0.05,
        });
        if (i === posts) continue;
        const next = add(a, sub(b, a), (i + 1) / posts);
        for (const [rise, radius] of [
          [1.05, 0.065],
          [0.55, 0.04],
        ])
          tubes.push({
            id: p.id,
            a: add(foot, fr.ey, rise),
            b: add(next, fr.ey, rise),
            radius,
            solid: rise > 1 ? 0.3 : undefined,
          });
      }
    }

    for (const [k, s] of storeys.entries()) {
      const {
          length: long,
          width: wide,
          height: high,
          forward = 0,
          windows,
          aft = [],
        } = s,
        base = floors[k],
        mid = base + high / 2;
      /** Square windows whose edges have rotted: no two the same size, and none straight. */
      const worn = (span: number) => (u: number, w: number) => {
        const n = Math.floor((u + span) / 6.4),
          size = vn(n * 2.7 + 0.4, k * 3.1, span),
          eaten =
            (vn(u * 1.6, w * 1.6 + k * 9, span) - 0.5) * 0.6 +
            (vn(u * 4.3 + 7, w * 4.3, k) - 0.5) * 0.25;
        return (
          Math.abs(u) < span - 0.6 &&
          row(u + span, 6.4) + eaten < 0.6 + 0.55 * size &&
          Math.abs(w + 0.3 * (size - 0.5)) + eaten < 0.55 + 0.35 * size
        );
      };
      /** Round ports, or rounded-corner panes with posts between. */
      const openings = (span: number) => (u: number, w: number) =>
        windows === "worn"
          ? worn(span)(u, w)
          : windows === "square"
            ? Math.abs(u) < span - 0.6 &&
              row(u + span, 6.4) < 0.9 &&
              Math.abs(w) < 0.8
            : windows === "ports"
              ? hypot2(row(u + span, 2.2), w - 0.25) < 0.27 &&
                Math.abs(u) < span - 0.6
              : windows === "panes" &&
                Math.abs(u) < span - 0.3 &&
                hypot2(row(u + span, 1.05) / 0.36, (w - 0.35) / 0.4) < 1.08;
      for (const side of [1, -1]) {
        // The doorways a diver goes through, fore and aft in the lowest storey.
        const door = (u: number, w: number) =>
          k === 0 && Math.abs(u) < 1.6 && w < -high / 2 + 2.2;
        plate(
          forward + (side * long) / 2,
          mid,
          0,
          "front",
          wide / 2,
          high / 2,
          (u, w) =>
            door(u, w) ||
            (side < 0 &&
              aft.some(
                ([v, up, across, tall]) =>
                  Math.hypot(
                    Math.max(0, Math.abs(u - v) - across * 0.2) /
                      (across * 0.3),
                    Math.max(0, Math.abs(w + high / 2 - up) - tall * 0.2) /
                      (tall * 0.3),
                  ) < 1,
              )) ||
            // Panes look forward.
            (!(side < 0 && (aft.length || windows === "panes")) &&
              openings(wide / 2)(u, w)),
        );
        plate(
          forward,
          mid,
          (side * wide) / 2,
          "side",
          long / 2,
          high / 2,
          windows === "openings"
            ? (u, w) => arch(u, w, long / 2, high)
            : windows === "posts"
              ? (u, w) => posts(u, w, long / 2, high)
              : openings(long / 2),
          0.16,
          windows === "posts" ? 0.13 : undefined,
        );
      }
      // The deck over it.
      const over = s.deck ?? wide + 0.5,
        x = long / 2 + 0.3;
      plate(
        forward,
        base + high,
        0,
        "floor",
        x,
        over / 2,
        undefined,
        0.18,
        0.4,
      );
      const top = k === storeys.length - 1,
        y = over / 2 - 0.12;
      // The stanchions that hold the deck up over the walk past the openings.
      if (windows === "openings")
        for (const side of [-y + 0.1, y - 0.1])
          for (let l = forward - x + 0.5; l < forward + x; l += 3.4) {
            if (lost(l, base + high, side)) continue;
            tubes.push({
              id: p.id,
              a: point(fr, l, base, side),
              b: point(fr, l, base + high, side),
              radius: 0.13,
              solid: 0.3,
              grown: true,
            });
          }
      for (const side of [-y, y])
        rail(
          [forward - x, side],
          [forward + x - (top ? 0.4 : 0), side],
          base + high,
        );
      if (!top) rail([forward - x, -y], [forward - x, y], base + high);
    }
    // The wings: a narrow open walk from the top storey out to each side, with a plate dodger at its end.
    const top = storeys[storeys.length - 1],
      base = floors[storeys.length - 1];
    if (p.wings && top) {
      const x = (top.forward ?? 0) + top.length / 2 - 0.9;
      for (const side of [-1, 1]) {
        const from = (side * top.width) / 2,
          to = side * p.wings,
          mid = (from + to) / 2,
          half = Math.abs(to - from) / 2;
        plate(x, base, mid, "floor", 0.8, half, undefined, 0.16, 0.35);
        plate(x + 0.8, base + 0.6, mid, "front", half, 0.6);
        plate(x, base + 0.6, to, "side", 0.8, 0.6);
        rail([x - 0.8, from], [x - 0.8, to], base);
      }
    }
  }

  /** A funnel standing on `at`: a thin round casing with a band round its open top. size is [across, topAcross, tall]. */
  function funnel(p: Part, fr: Frame) {
    const [across, topAcross, tall] = p.size ?? [3.6, 3.6, 8],
      radius = across / 2,
      taper = topAcross > 0 && topAcross < across,
      topRadius = taper ? topAcross / 2 : radius,
      sides = 16;
    if (taper) {
      // A tankship's funnel, narrowing to a domed cap. Thin plates, so that it keeps its smooth outline, and
      // stands on a house whose plates are not part of the hull's field.
      const round = 24,
        lean = radius - topRadius,
        half = hypot2(tall, lean) / 2,
        wide = Math.tan(Math.PI / round);
      for (let i = 0; i < round; i++) {
        const turn = (i / round) * 6.2832,
          out = add(scale(fr.ex, Math.cos(turn)), fr.ez, Math.sin(turn)),
          ex = add(scale(fr.ez, Math.cos(turn)), fr.ex, -Math.sin(turn)),
          ez = norm(add(scale(fr.ey, tall), out, -lean));
        slabs.push({
          id: p.id,
          o: add(point(fr, 0, tall / 2, 0), out, (radius + topRadius) / 2),
          ex,
          ey: norm(cross(ez, ex)),
          ez,
          hx: radius * wide,
          hy: 0.08,
          hz: half,
          poly: [
            [-radius * wide, -half],
            [radius * wide, -half],
            [topRadius * wide, half],
            [-topRadius * wide, half],
          ],
          solid: true,
        });
      }
      // The band round its top, and the cap.
      for (const [up, r] of [
        [tall - 0.3, topRadius + 0.14],
        [tall, topRadius + 0.14],
        [tall + 0.18, topRadius * 0.7],
      ])
        slabs.push({
          id: p.id,
          o: point(fr, 0, up, 0),
          ex: fr.ex,
          ey: fr.ey,
          ez: fr.ez,
          hx: r,
          hy: 0.1,
          hz: r,
          poly: wheel(r, 0, round),
          solid: true,
        });
      return;
    }
    for (let i = 0; i < sides; i++) {
      const turn = ((i + 0.5) / sides) * 6.2832,
        c = Math.cos(turn),
        s = Math.sin(turn),
        half = radius * Math.tan(Math.PI / sides) + 0.03,
        ex: Vec3 = sub(scale(fr.ez, c), scale(fr.ex, s)),
        out = add(scale(fr.ex, c), fr.ez, s);
      for (const [up, high, r] of [
        [tall / 2, tall / 2, radius],
        [tall - 0.35, 0.35, radius + 0.14],
      ])
        slabs.push({
          id: p.id,
          o: add(point(fr, 0, up, 0), out, r),
          ex,
          ey: out,
          ez: fr.ey,
          hx: half,
          hy: 0.08,
          hz: high,
          solid: true,
          cell: 0.45,
          rag: up === tall / 2 ? undefined : 0.02,
        });
    }
  }

  /** A cowl ventilator: a pipe from `at`, `size[2]` tall, its wide mouth turned forward. size[0] is its width. */
  function ventilator(p: Part, fr: Frame) {
    const [wide, , tall] = p.size ?? [0.9, 0.9, 2.6],
      r = wide / 2,
      elbow = point(fr, 0, tall - r, 0),
      mouth = point(fr, r * 1.5, tall, 0);
    bar(p, point(fr, 0, 0, 0), elbow, r * 0.6);
    bar(p, elbow, point(fr, r * 0.5, tall - r * 0.2, 0), r * 0.75);
    tubes.push({
      id: p.id,
      a: point(fr, r * 0.4, tall - r * 0.25, 0),
      b: mouth,
      radius: r * 0.75,
      flare: r * 1.3,
      fitting: true,
    });
  }

  /** A davit: a stout bar up from `at`, hooked over toward `to`. */
  function davit(p: Part) {
    const a = place(p.at),
      b = place(p.to ?? p.at),
      tall = p.size?.[2] ?? 3.4,
      up = sectionAt("aft" in p.at ? p.at.aft : 0).u,
      out = sub(b, a);
    let from = a;
    for (const [rise, reach] of [
      [0.62, 0],
      [0.86, 0.12],
      [0.98, 0.4],
      [1, 0.75],
      [0.93, 1],
    ]) {
      const to = add(add(a, up, tall * rise), out, reach);
      bar(p, from, to, p.radius ?? 0.11);
      from = to;
    }
  }

  /** A ship's boat, keel on `at`. size is [long, wide, deep]. */
  function boat(p: Part, fr: Frame) {
    const [long, wide, deep] = p.size ?? [7.6, 2.4, 1.1],
      stations = 7;
    const rim = (i: number, side: number): Vec3 => {
      const t = (i / stations) * 2 - 1;
      return point(
        fr,
        (t * long) / 2,
        deep + 0.12 * t * t,
        side * (wide / 2) * (1 - t * t * t * t) ** 0.8,
      );
    };
    const foot = (i: number): Vec3 => {
      const t = (i / stations) * 2 - 1;
      return point(fr, t * long * 0.46, 0.25 * t * t * t * t, 0);
    };
    for (let i = 0; i < stations; i++)
      for (const side of [-1, 1]) {
        const a = foot(i),
          b = foot(i + 1),
          c = rim(i + 1, side),
          d = rim(i, side),
          o = scale(add(add(add(a, b), c), d), 0.25),
          ex = norm(sub(add(b, c), add(a, d))),
          lean = sub(add(c, d), add(a, b)),
          ez = norm(add(lean, ex, -dot(lean, ex))),
          ey = norm(cross(ex, ez)),
          in2 = (q: Vec3): [number, number] => [
            dot(sub(q, o), ex),
            dot(sub(q, o), ez),
          ],
          poly = [a, b, c, d].map(in2);
        slabs.push({
          id: p.id,
          o,
          ex,
          ey,
          ez,
          hx: Math.max(...poly.map(([u]) => Math.abs(u))),
          hy: 0.05,
          hz: Math.max(...poly.map(([, w]) => Math.abs(w))),
          poly,
          solid: true,
        });
        bar(p, d, c, 0.08);
      }
  }

  /** A flat flange from `at` to `to`, with a row of cut-outs, so that what is left looks like teeth. */
  function girder(p: Part, fr: Frame) {
    const a = place(p.at),
      b = place(p.to ?? p.at),
      [wide, thick, every] = p.size ?? [2, 0.2, 1.4],
      long = len(sub(b, a)),
      ex = norm(sub(b, a)),
      // Its width lies fore and aft, unless it runs that way itself: then it lies athwart. Taken from a direction
      // it runs along, there is no width to take, and the plate would be a wall without end.
      across = Math.abs(dot(fr.ex, ex)) < 0.7 ? fr.ex : fr.ez,
      ez = norm(add(across, ex, -dot(across, ex))),
      ey = norm(cross(ex, ez));
    const flat: Slab = {
      id: p.id,
      o: scale(add(a, b), 0.5),
      ex,
      ey,
      ez,
      hx: long / 2,
      hy: thick / 2,
      hz: wide / 2,
      solid: true,
      cell: 0.18,
      hole: (u, w) =>
        Math.abs((((u % every) + every) % every) - every / 2) < every * 0.3 &&
        Math.abs(w) < wide / 2 - 0.35,
    };
    slabs.push(flat);
    // A web under each edge.
    for (const side of [-1, 1])
      slabs.push({
        ...flat,
        o: add(add(flat.o, ez, side * (wide / 2 - 0.1)), fr.ey, -0.3),
        ey: ez,
        ez: ey,
        hy: 0.06,
        hz: 0.3,
        hole: undefined,
        solid: false,
        cell: 0.4,
      });
  }

  /**
   * A four-bladed propeller: a boss, the tailshaft running forward into the hull and broad rounded blades, each
   * built of thin plates twisted more steeply towards the boss. size is [diameter, hubRadius, bladeThickness].
   */
  function propeller(p: Part, fr: Frame) {
    const [diam, hubR, thick] = p.size ?? [3.8, 0.5, 0.14],
      R = diam / 2;
    bar(p, point(fr, -0.55, 0, 0), point(fr, 0.65, 0, 0), hubR);
    bar(p, point(fr, 0.65, 0, 0), point(fr, 2.8, 0, 0), hubR * 0.52);
    // How far out and half as wide, both as shares of the radius.
    const outline = [
      [0.16, 0.12],
      [0.3, 0.2],
      [0.45, 0.31],
      [0.62, 0.37],
      [0.77, 0.36],
      [0.89, 0.28],
      [0.96, 0.18],
      [1, 0.05],
    ];
    const blades = p.blades ?? 4;
    for (let i = 0; i < blades; i++) {
      const turn = (i * 2 * Math.PI) / blades + 0.12,
        out = add(scale(fr.ey, Math.cos(turn)), fr.ez, Math.sin(turn)),
        round = add(scale(fr.ez, Math.cos(turn)), fr.ey, -Math.sin(turn));
      for (let k = 1; k < outline.length; k++) {
        const [r0, w0] = outline[k - 1],
          [r1, w1] = outline[k],
          pitch = (52 - 30 * ((r0 + r1) / 2)) * RAD,
          chord = add(scale(round, Math.cos(pitch)), fr.ex, Math.sin(pitch)),
          half = ((r1 - r0) / 2) * R + 0.01;
        slabs.push({
          id: p.id,
          o: add(fr.o, out, ((r0 + r1) / 2) * R),
          ex: out,
          ey: norm(cross(chord, out)),
          ez: chord,
          hx: half,
          hy: thick / 2,
          hz: Math.max(w0, w1) * R,
          poly: [
            [-half, -w0 * R],
            [half, -w1 * R],
            [half, w1 * R],
            [-half, w0 * R],
          ],
          solid: true,
        });
      }
    }
  }

  /**
   * A steep ship's stairway from its foot at `at` to its head at `to`, forward or aft of it: two side plates, flat
   * steps between them and a handrail over each side. size[1] is its width.
   */
  function stairs(p: Part, fr: Frame) {
    const a = place(p.at),
      b = place(p.to ?? p.at),
      wide = p.size?.[1] ?? 1.2,
      run = sub(b, a),
      long = len(run),
      up = norm(run),
      steps = Math.max(2, Math.round(dot(run, fr.ey) / 0.36));
    for (const side of [-1, 1]) {
      const v = (side * wide) / 2,
        foot = add(a, fr.ez, v),
        head = add(b, fr.ez, v);
      slabs.push({
        id: p.id,
        o: add(foot, run, 0.5),
        ex: up,
        ey: fr.ez,
        ez: norm(cross(fr.ez, up)),
        hx: long / 2,
        hy: 0.05,
        hz: 0.17,
        solid: true,
        cell: 0.17,
      });
      const rail = (x: Vec3) => add(x, fr.ey, 1);
      tubes.push({
        id: p.id,
        a: rail(foot),
        b: rail(head),
        radius: 0.09,
        grown: true,
      });
      for (const t of [0, 0.5, 1]) {
        const at = add(foot, run, t);
        tubes.push({ id: p.id, a: at, b: rail(at), radius: 0.085 });
      }
    }
    for (let i = 1; i <= steps; i++)
      slabs.push({
        id: p.id,
        o: add(a, run, (i - 0.5) / steps),
        ex: fr.ex,
        ey: fr.ey,
        ez: fr.ez,
        hx: 0.17,
        hy: 0.05,
        hz: wide / 2,
        solid: true,
        cell: 0.17,
      });
  }

  /** A mooring capstan: a base ring, a broad step, the waisted drum and its flanged head. size is [across, _, tall]. */
  function capstan(p: Part, fr: Frame) {
    const [across, , tall] = p.size ?? [2, 2, 2],
      r = across / 2;
    for (const [from, to, radius] of [
      [0, 0.16, r],
      [0.16, 0.42, r * 0.82],
      [0.42, 0.52, r * 0.9],
      [0.52, 0.9, r * 0.42],
      [0.9, 1, r * 0.62],
    ])
      bar(p, point(fr, 0, from * tall, 0), point(fr, 0, to * tall, 0), radius);
  }

  /**
   * A blade close behind its post under the counter, and the heel of the keel running forward from the post's
   * foot to the hull. `at` is the middle of the blade. The gap is between the post and the hull.
   */
  function rudder(p: Part, fr: Frame) {
    const [long, thick, tall] = p.size ?? [3, 0.8, 5.6],
      // `l` runs forward, so the post stands just ahead of the blade.
      post = long / 2 + 0.35,
      reach = 3.5,
      heel = 0.3 - tall / 2;
    local(p.id, fr, post + reach + tall, (l, up, v) =>
      Math.min(
        box(l, up, v, long / 2, tall / 2, thick / 2),
        // The post runs up into the hull, and the pintles hold the blade to it.
        cylinder(up - 1.2, hypot2(l - post, v), tall / 2 + 1.4, 0.42),
        box(l - long / 2, Math.abs(up) - tall * 0.32, v, 0.4, 0.22, 0.3),
        box(l - post - reach / 2, up - heel, v, reach / 2 + 0.2, 0.42, 0.42),
      ),
    );
    const at = (v: number) => point(fr, post + 1.8, -0.4, v);
    openings.push({ id: p.id, from: at(-5), to: at(5) });
    clearings.push({ c: at(0), r: tall * 0.7 });
  }

  /** A flat plate of any outline, round (l, up) in the frame's upright plane across `v`, or flat at `up`. */
  function sheet(
    p: Part,
    fr: Frame,
    at: number[],
    poly: [number, number][],
    thick: number,
    flat = false,
  ) {
    slabs.push({
      id: p.id,
      o: point(fr, at[0], at[1], at[2]),
      ex: fr.ex,
      ey: flat ? fr.ey : fr.ez,
      ez: flat ? fr.ez : fr.ey,
      hx: Math.max(...poly.map(([u]) => Math.abs(u))),
      hy: thick / 2,
      hz: Math.max(...poly.map(([, w]) => Math.abs(w))),
      poly,
      solid: true,
    });
  }

  /** The pale silted skin of the lorries, as a surface tone: see shaders/terrain. */
  const SILTED = 4;

  /**
   * A road tractor and its trailer, its wheels' lowest point on `at` and rolled about its length by `tilt`. size is
   * [long, wide, tall]. The trailer's plates sag, are dented and are torn open; with `broken` it has lost most of
   * them and its frame of slats is left.
   */
  function lorry(p: Part, base: Frame) {
    const [long, wide, tall] = p.size ?? [12, 2.5, 3.4],
      roll = (p.tilt ?? 0) * RAD,
      fr: Frame = {
        o: base.o,
        ex: base.ex,
        ey: add(scale(base.ey, Math.cos(roll)), base.ez, Math.sin(roll)),
        ez: add(scale(base.ez, Math.cos(roll)), base.ey, -Math.sin(roll)),
      },
      nose = long / 2,
      cab = 2.5,
      bed = 1.25,
      half = wide / 2,
      front = nose - cab - 0.5,
      seed = fr.o[0] * 3.1 + fr.o[2] * 1.7;
    // Sag along the trailer's upper parts, dents a metre or so across and the roughness of what has grown on it.
    const bend = (q: Vec3): Vec3 => {
      const d = sub(q, fr.o),
        l = dot(d, fr.ex),
        high = clamp((dot(d, fr.ey) - bed) / (tall - bed), 0, 1),
        t = clamp((l + nose) / (front + nose), 0, 1),
        sag = 0.45 * Math.sin(Math.PI * t) * high,
        // The cab is of stouter stuff than the trailer's skin, and keeps its shape.
        stout = clamp((l - front) / 0.5, 0, 1),
        dent = (k: number) =>
          (0.34 - 0.24 * stout) *
            vn(q[0] * 0.8 + k, q[1] * 0.8, q[2] * 0.8 + seed) +
          0.07 * vn(q[0] * 4.3, q[1] * 4.3 + k, q[2] * 4.3);
      return add(
        [q[0] + dent(11), q[1] + dent(37), q[2] + dent(71)],
        fr.ey,
        -sag,
      );
    };
    const panel = (
      l: number,
      up: number,
      v: number,
      flat: "floor" | "side" | "front",
      hx: number,
      hz: number,
      hole?: (u: number, w: number) => boolean,
    ) =>
      slabs.push({
        id: p.id,
        o: point(fr, l, up, v),
        ex: flat === "front" ? fr.ez : fr.ex,
        ey: flat === "floor" ? fr.ey : flat === "side" ? fr.ez : fr.ex,
        ez: flat === "floor" ? fr.ez : fr.ey,
        hx,
        hy: 0.08,
        hz,
        hole,
        solid: true,
        cell: 0.16,
        rag: 0.05,
        bend,
        lit: true,
        tone: SILTED,
      });
    /** A rod that follows the bent plates, in short lengths. */
    const rod = (a: Vec3, b: Vec3, radius: number) => {
      const parts = Math.max(1, Math.round(len(sub(b, a)) / 1.2));
      let from = bend(a);
      for (let i = 1; i <= parts; i++) {
        const to = bend(add(a, sub(b, a), i / parts));
        tubes.push({
          id: p.id,
          a: from,
          b: to,
          radius,
          // Only the stout ones stop a diver; the plates stop the diver elsewhere.
          solid: radius > 0.12 ? radius : undefined,
          fitting: true,
          lit: true,
        });
        from = to;
      }
    };
    const at = (l: number, up: number, v: number) => point(fr, l, up, v);

    // The cab, rounded at its corners: its outline seen from the side, as [along, up].
    const back = nose - cab,
      floor = 0.7,
      outline: [number, number][] = [
        [back, floor],
        [back, tall - 0.4],
        [back + 0.12, tall - 0.12],
        [back + 0.4, tall],
        [nose - 0.85, tall],
        [nose - 0.5, tall - 0.1],
        [nose - 0.28, tall - 0.42],
        [nose, 1.95],
        [nose + 0.06, 1.6],
        [nose + 0.06, floor],
      ];
    const within = (l: number, up: number) => {
      let inside = false;
      outline.forEach(([a, b], i) => {
        const [c, d] = outline[(i + 1) % outline.length];
        if (b > up !== d > up && l < a + ((up - b) / (d - b)) * (c - a))
          inside = !inside;
      });
      return inside;
    };
    // Each side has its window, the arch over the front wheel and a place where it is rusted through.
    const wheelAt = nose - cab / 2 - 0.15,
      mid = (floor + tall) / 2;
    for (const v of [-half, half]) {
      panel(
        back + cab / 2,
        mid,
        v,
        "side",
        cab / 2 + 0.1,
        (tall - floor) / 2,
        (u, w) => {
          const l = back + cab / 2 + u,
            up = mid + w;
          return (
            !within(l, up) ||
            (Math.abs(l - (nose - 1.05)) < 0.55 &&
              Math.abs(up - (tall - 0.8)) < 0.4) ||
            hypot2(l - wheelAt, up - 0.9) < 0.9 ||
            hypot2(l - back - 0.55, (up - 1.7) * 1.5) <
              0.25 + 0.3 * vn(l * 3, up * 3, seed + v)
          );
        },
      );
      // Its rounded edge, and the lip of the arch.
      outline.forEach(([a, b], i) => {
        const [c, d] = outline[(i + 1) % outline.length];
        if (i < outline.length - 1) rod(at(a, b, v), at(c, d, v), 0.08);
      });
      for (let i = 0; i < 8; i++) {
        const lip = (k: number) =>
          at(
            wheelAt + 0.96 * Math.cos((k * Math.PI) / 8),
            0.9 + 0.96 * Math.sin((k * Math.PI) / 8),
            v * 1.02,
          );
        rod(lip(i), lip(i + 1), 0.085);
      }
      // The door's seam.
      rod(
        at(nose - 1.75, 1.0, v * 1.05),
        at(nose - 1.75, tall - 0.3, v * 1.05),
        0.04,
      );
    }
    outline.forEach(([a, b], i) => {
      const [c, d] = outline[(i + 1) % outline.length],
        dl = c - a,
        du = d - b,
        span = hypot2(dl, du),
        ex = norm(add(scale(fr.ex, dl), fr.ey, du));
      if (i === outline.length - 1) return;
      slabs.push({
        id: p.id,
        o: at((a + c) / 2, (b + d) / 2, 0),
        ex,
        ey: norm(cross(fr.ez, ex)),
        ez: fr.ez,
        hx: span / 2 + 0.04,
        hy: 0.07,
        hz: half,
        // The windscreen, gone.
        hole:
          i === 6
            ? (u, w) => Math.abs(Math.abs(w) - half / 2) < half * 0.38
            : undefined,
        solid: true,
        cell: 0.16,
        rag: 0.04,
        bend,
        lit: true,
        tone: SILTED,
      });
    });
    panel(back + cab / 2, floor, 0, "floor", cab / 2, half);
    panel(back + cab / 2, 1.5, 0, "side", cab / 2 - 0.15, 0.75);
    rod(at(nose - 0.9, 1.0, 0), at(nose - 0.3, 1.0, 0), 0.45);
    for (let up = 0.95; up < 1.6; up += 0.16)
      rod(
        at(nose + 0.14, up, -half * 0.65),
        at(nose + 0.14, up, half * 0.65),
        0.045,
      );
    rod(at(nose + 0.2, 0.62, -half), at(nose + 0.2, 0.62, half), 0.17);
    for (const side of [-1, 1]) {
      rod(
        at(nose + 0.1, 0.9, side * half * 0.82),
        at(nose + 0.22, 0.9, side * half * 0.82),
        0.17,
      );
      // The mirror on its arm, bent.
      rod(
        at(nose - 0.15, 1.9, side * half),
        at(nose + 0.2, 2.1, side * (half + 0.45)),
        0.04,
      );
      rod(
        at(nose + 0.2, 2.1, side * (half + 0.45)),
        at(nose + 0.2, 2.55, side * (half + 0.45)),
        0.1,
      );
    }
    // The chassis, its tanks, the coupling and the wheels.
    for (const v of [-0.55, 0.55]) {
      rod(at(-nose, 0.85, v), at(nose - 0.4, 0.85, v), 0.13);
      rod(at(back - 1.6, 0.72, v * 1.55), at(back - 0.3, 0.72, v * 1.55), 0.36);
    }
    for (let l = -nose + 0.3; l < nose - 1; l += 1.4)
      rod(
        at(l, 0.85, -0.55),
        at(l + (l % 2.8 > 1.4 ? 0.7 : 0), 0.85, 0.55),
        0.07,
      );
    rod(at(back - 0.9, 1.05, -0.3), at(back - 0.9, 1.05, 0.3), 0.22);
    for (const l of [wheelAt, back - 0.9, -nose + 3.3, -nose + 2, -nose + 0.7])
      for (const side of [-1, 1]) {
        const out = (v: number) => at(l, 0.8, side * v),
          ring = (v: number, radius: number, i: number) => {
            const turn = (i / 10) * 6.2832;
            return add(
              add(out(v), fr.ex, radius * Math.cos(turn)),
              fr.ey,
              radius * Math.sin(turn),
            );
          };
        // A fat tyre with a sunk disc and the hub standing in it.
        for (const [v, radius, thick] of [
          [half - 0.3, 0.55, 0.16],
          [half - 0.05, 0.24, 0.1],
        ])
          slabs.push({
            id: p.id,
            o: out(v),
            ex: fr.ex,
            ey: fr.ez,
            ez: fr.ey,
            hx: radius,
            hy: thick,
            hz: radius,
            poly: wheel(radius, 0, 18),
            solid: true,
            lit: true,
            tone: SILTED,
          });
        for (let i = 0; i < 10; i++)
          for (const v of [half - 0.3, half - 0.04])
            tubes.push({
              id: p.id,
              a: ring(v, 0.54, i),
              b: ring(v, 0.54, i + 1),
              radius: 0.19,
              fitting: true,
              surface: "alloy",
              lit: true,
            });
        for (let i = 0; i < 6; i++)
          tubes.push({
            id: p.id,
            a: ring(half - 0.14, 0.36, i * (10 / 6)),
            b: ring(half - 0.02, 0.36, i * (10 / 6)),
            radius: 0.06,
            fitting: true,
            surface: "alloy",
            lit: true,
          });
      }
    // The trailer: its bed, then its sides, roof and ends over a frame of slats.
    const middle = (front - nose) / 2,
      reach = (front + nose) / 2,
      deep = (tall - bed) / 2;
    /** A rent with a ragged edge, `a` long and `b` across about (l, up). */
    const rent =
      (l: number, up: number, a: number, b: number) => (x: number, y: number) =>
        hypot2((x - l) / a, (y - up) / b) +
          0.55 * vn(x * 1.7, y * 1.7, seed) +
          0.3 * vn(x * 5, y * 5, seed) <
        1;
    const lost = p.broken;
    panel(middle, bed, 0, "floor", reach, half);
    if (!lost)
      panel(
        middle,
        bed + deep * 0.5,
        0,
        "side",
        reach - 0.2,
        deep * 0.5,
        (u, w) => w > 0.8 * vn(u * 0.9, seed, 7),
      );
    for (const v of [-half, half]) {
      const holes = [
        rent(reach * (v < 0 ? 0.35 : -0.4), deep * 0.3, reach * 0.3, deep),
        rent(-reach * (v < 0 ? 0.7 : -0.6), -deep * 0.4, 0.9, 0.7),
      ];
      // A broken trailer keeps only scraps of its sides, low down.
      if (!lost || v > 0)
        panel(middle, bed + deep, v, "side", reach, deep, (u, w) =>
          lost
            ? w > deep * 1.1 * vn(u * 0.7, seed, 3) - deep * 0.35
            : holes.some((h) => h(u, w)),
        );
      for (let l = -nose; l <= front + 0.01; l += reach / 4)
        rod(at(l, bed, v * 1.05), at(l, tall, v * 1.05), 0.065);
      for (const up of [bed, tall])
        rod(at(-nose, up, v), at(front, up, v), 0.08);
      if (lost) rod(at(-nose, bed + deep, v), at(front, bed + deep, v), 0.05);
    }
    for (let l = -nose; l <= front + 0.01; l += reach / 6)
      rod(at(l, tall, -half), at(l, tall, half), 0.055);
    if (lost)
      rod(at(-nose, tall, -half * 0.3), at(front, tall, half * 0.3), 0.055);
    else {
      const torn = rent(-reach * 0.15, half * 0.3, reach * 0.34, half);
      panel(middle, tall, 0, "floor", reach, half, torn);
    }
    panel(front, bed + deep, 0, "front", half, deep);
    // Its rear doors, one of them hanging.
    panel(-nose, bed + deep, -half / 2, "front", half / 2, deep);
    slabs.push({
      id: p.id,
      o: at(-nose - 0.35, bed + deep * 0.75, half * 0.95),
      ex: norm(add(scale(fr.ez, 0.6), fr.ex, -0.8)),
      ey: norm(add(scale(fr.ex, 0.6), fr.ez, 0.8)),
      ez: fr.ey,
      hx: half / 2,
      hy: 0.06,
      hz: deep * 0.95,
      cell: 0.16,
      rag: 0.08,
      bend,
      lit: true,
      tone: SILTED,
    });
  }

  /**
   * A bare pipe from `at` to `to`, with nothing standing on it; one of 0.4 m radius or more is a flange, a flat
   * round plate facing along the line.
   */
  function pipe(p: Part) {
    const a = place(p.at),
      b = place(p.to ?? p.at),
      radius = p.radius ?? 0.15,
      run = sub(b, a);
    // A stalk too slim to matter keeps nothing off the plate round it.
    for (let i = 0; radius >= 0.1 && i <= Math.ceil(len(run)); i++)
      clearings.push({
        c: add(a, run, i / Math.ceil(len(run))),
        r: radius + 0.6,
      });
    // The slimmest are stalks of hydroids: ragged and lumpy, not a smooth bar.
    if (radius < 0.1) {
      tubes.push({ id: p.id, a, b, radius: radius * 1.5, lit: true });
      // Its side shoots, placed by noise.
      for (let i = 1; i <= 7; i++) {
        const from = add(a, run, i / 8),
          turn = i * 2.4 + 6 * vn(from[0], from[2], 3),
          reach = 0.22 + 0.3 * Math.abs(vn(from[2] * 2, from[0] * 2, 9)),
          to = add(from, [
            reach * Math.cos(turn),
            reach * 0.8,
            reach * Math.sin(turn),
          ]);
        tubes.push({ id: p.id, a: from, b: to, radius: 0.045, lit: true });
      }
      return;
    }
    if (radius < 0.4) return bar(p, a, b, radius);
    const ey = norm(run),
      ex = norm(cross(ey, UP));
    slabs.push({
      id: p.id,
      o: a,
      ex,
      ey,
      ez: cross(ex, ey),
      hx: radius,
      hy: 0.07,
      hz: radius,
      poly: wheel(radius, 0, 14),
      solid: true,
      // Rusted orange.
      tone: 5,
    });
  }

  /** A short stout bar of a fitting: straight and even, unlike a fallen spar. */
  function bar(p: Part, a: Vec3, b: Vec3, radius: number) {
    tubes.push({ id: p.id, a, b, radius, solid: radius, fitting: true });
  }

  const wheel = (radius: number, teeth = 0, sides = 12): [number, number][] =>
    Array.from({ length: teeth ? teeth * 2 : sides }, (_, i) => {
      const turn = (i / (teeth ? teeth * 2 : sides)) * 6.2832,
        r = radius * (teeth && i % 2 ? 0.8 : 1);
      return [Math.cos(turn) * r, Math.sin(turn) * r];
    });
  const plate = (u: number, w: number): [number, number][] => [
    [-u, -w],
    [u, -w],
    [u, w],
    [-u, w],
  ];

  /** A cargo winch: a bed, two side frames, the drum between them, its gear and the warping heads outside. */
  function winch(p: Part, fr: Frame) {
    const [long, wide, tall] = p.size ?? [2.2, 3.2, 1.7],
      axle = tall * 0.64;
    sheet(p, fr, [0, 0.12, 0], plate(long / 2, wide * 0.42), 0.24, true);
    for (const side of [-1, 1]) {
      const v = side * wide * 0.32;
      sheet(
        p,
        fr,
        [0, 0.1, v],
        [
          [-long / 2, 0],
          [long / 2, 0],
          [long * 0.18, axle + 0.25],
          [-long * 0.18, axle + 0.25],
        ],
        0.16,
      );
      // The drum's flanges.
      sheet(p, fr, [0, axle, v * 0.78], wheel(tall * 0.42), 0.1);
      bar(p, point(fr, 0, axle, v), point(fr, 0, axle, side * wide * 0.5), 0.2);
    }
    bar(
      p,
      point(fr, 0, axle, -wide * 0.25),
      point(fr, 0, axle, wide * 0.25),
      tall * 0.24,
    );
    sheet(p, fr, [0, axle, wide * 0.4], wheel(tall * 0.5, 11), 0.14);
    if (p.to) cables(p, fr, place(p.to), wide);
  }

  /** A windlass: a second gear, and its two anchor cables lying along the deck to `end`. */
  function cables(p: Part, fr: Frame, end: Vec3, wide: number) {
    const tall = p.size?.[2] ?? 1.7;
    sheet(p, fr, [0, tall * 0.64, -wide * 0.4], wheel(tall * 0.5, 11), 0.14);
    for (const side of [-1, 1]) {
      const a = point(fr, 0, 0.2, side * wide * 0.22),
        b = add(add(end, fr.ez, side * 0.6), fr.ey, 0.2),
        links = Math.ceil(len(sub(b, a)) / 0.5),
        d = norm(sub(b, a)),
        flat = norm(cross(d, fr.ey)),
        over = scale(d, 0.14);
      for (let i = 0; i < links; i++) {
        const from = add(a, sub(b, a), i / links),
          to = add(a, sub(b, a), (i + 1) / links),
          // Every other link stands on edge.
          across = i % 2 ? flat : fr.ey;
        for (const v of [-0.15, 0.15])
          tubes.push({
            id: p.id,
            a: add(sub(from, over), across, v),
            b: add(add(to, over), across, v),
            radius: 0.09,
            solid: v > 0 ? 0.3 : undefined,
          });
      }
    }
  }

  /** A pair of mooring posts on their plate. */
  function bollard(p: Part, fr: Frame) {
    const tall = p.size?.[2] ?? 1.2,
      r = p.radius ?? 0.2;
    sheet(p, fr, [0, 0.1, 0], plate(r * 2.25, r * 4.75), 0.2, true);
    for (const v of [-r * 2.4, r * 2.4]) {
      bar(p, point(fr, 0, 0, v), point(fr, 0, tall, v), r);
      bar(p, point(fr, 0, tall, v), point(fr, 0, tall + 0.14, v), r + 0.09);
    }
  }

  function thin(p: Part, radius: number, solid?: number) {
    tubes.push({
      id: p.id,
      a: place(p.at),
      b: place(p.to ?? p.at),
      radius,
      solid,
    });
  }

  /** Wire stays from the head of a mast or derrick down to the deck, slack with growth. */
  function rigging(p: Part) {
    // Only a stout spar has stays left to it.
    if (
      !p.to ||
      !("aft" in p.to) ||
      !("aft" in p.at) ||
      (p.radius ?? 0.38) < 0.35
    )
      return;
    const head = place(p.to),
      { aft } = p.to;
    for (const [da, s] of [
      [-9, -6],
      [8, -7],
      [6, 6],
    ]) {
      const foot = onShip(aft + da, s, deck(aft + da));
      let from = head;
      for (let i = 1; i <= 8; i++) {
        const t = i / 8,
          to = add(
            add(head, sub(foot, head), t),
            UP,
            -1.3 * Math.sin(t * Math.PI),
          );
        tubes.push({ id: p.id, a: from, b: to, radius: 0.045 });
        from = to;
      }
    }
  }

  function ladder(p: Part, fr: Frame) {
    const a = place(p.at),
      b = place(p.to ?? p.at),
      side = fr.ex,
      rungs = Math.floor(len(sub(b, a)) / 0.45);
    for (const v of [-0.45, 0.45])
      tubes.push({
        id: p.id,
        a: add(a, side, v),
        b: add(b, side, v),
        radius: 0.09,
        solid: 0.35,
      });
    for (let i = 1; i < rungs; i++) {
      const m = add(a, sub(b, a), i / rungs);
      tubes.push({
        id: p.id,
        a: add(m, side, -0.45),
        b: add(m, side, 0.45),
        radius: 0.05,
      });
    }
  }

  function railing(p: Part, fr: Frame) {
    const a = place(p.at),
      b = place(p.to ?? p.at),
      posts = Math.max(1, Math.round(len(sub(b, a)) / 2.2));
    for (let i = 0; i <= posts; i++) {
      const foot = add(a, sub(b, a), i / posts);
      // Some posts and lengths of rail are gone.
      if (vn(foot[2] * 0.37, foot[0] * 0.37, 11) > 0.45) continue;
      const head = add(foot, fr.ey, 1.1);
      tubes.push({ id: p.id, a: foot, b: head, radius: 0.06 });
      if (i < posts)
        tubes.push({
          id: p.id,
          a: add(foot, fr.ey, 0.58),
          b: add(add(foot, fr.ey, 0.58), sub(b, a), 1 / posts),
          radius: 0.045,
        });
      if (i < posts)
        tubes.push({
          id: p.id,
          a: head,
          b: add(head, sub(b, a), 1 / posts),
          radius: 0.09,
          solid: 0.3,
          grown: true,
        });
    }
  }

  /** A chain from `at`, hanging down to the floor and running out along it to `to`. */
  function chain(p: Part) {
    const a = place(p.at),
      b = place(p.to ?? p.at),
      length = hypot2(b[0] - a[0], b[2] - a[2]) + Math.abs(b[1] - a[1]),
      links = Math.ceil(length / 0.55);
    const along = (t: number): Vec3 => {
      const x = a[0] + (b[0] - a[0]) * t,
        z = a[2] + (b[2] - a[2]) * t,
        fall = Math.min(1, t * 2.4);
      return [
        x,
        Math.max(floorY(x, z) + 0.25, a[1] + (b[1] - a[1]) * fall * fall),
        z,
      ];
    };
    let from = along(0);
    for (let i = 1; i <= links; i++) {
      const to = along(i / links),
        d = norm(sub(to, from)),
        side = norm(cross(d, Math.abs(d[1]) < 0.9 ? UP : [1, 0, 0])),
        flip = i % 2 ? side : cross(side, d),
        over = scale(d, 0.14);
      for (const v of [-0.17, 0.17])
        tubes.push({
          id: p.id,
          a: add(sub(from, over), flip, v),
          b: add(add(to, over), flip, v),
          radius: 0.08,
          solid: v > 0 ? 0.35 : undefined,
        });
      from = to;
    }
  }

  /**
   * A deck gun that has lain on the bottom for generations. All of it is grown into the skin, like the hull, so it is
   * rusty and lumpy and coral grows on it; its parts are thick and stand well apart, so that pedestal, breech, barrel
   * and muzzle still read. One marked `encrusted` carries so much growth that its mount is one mound.
   */
  function gun(p: Part, fr: Frame) {
    const long = p.size?.[0] ?? 5.2,
      rad = p.radius ?? 0.22;
    const part = (
      from: [number, number, number],
      to: [number, number, number],
      radius: number,
      solid?: number,
    ) =>
      tubes.push({
        id: p.id,
        a: point(fr, ...from),
        b: point(fr, ...to),
        radius,
        solid,
        // straight and even, whatever the growth on it does
        fitting: true,
        grown: true,
      });
    // the barrel first, in two tapered lengths, and the muzzle's swollen mouth
    part([0, 2.02, 0], [long * 0.55, 2.15, 0], rad * 1.1, 0.42);
    part([long * 0.55, 2.15, 0], [long, 2.25, 0], rad * 0.7, 0.35);
    part([long - 0.25, 2.24, 0], [long, 2.25, 0], rad * 1.25);
    // the recoil cylinder slung under its root
    part([0, 1.62, 0], [long * 0.34, 1.73, 0], 0.13);
    // pedestal and its turntable, breech, and the two cheeks that carry the trunnions
    part([0, 0.2, 0], [0, 1.1, 0], 0.6, 0.9);
    for (const side of [-1, 1]) {
      part([-0.6, 1.2, side * 0.6], [0.6, 1.2, side * 0.6], 0.2);
      part([-0.35, 1.45, side * 0.55], [0.15, 2, side * 0.55], 0.24, 0.5);
    }
    part([-1, 1.98, 0], [0.2, 2.02, 0], 0.36, 0.6);
    // the elevating handwheel on one side
    part([0.25, 1.75, -0.95], [0.25, 1.75, -0.7], 0.25);
    if (!p.encrusted) return;
    for (const side of [-1, 1])
      part([-0.45, 1.6, side * 0.6], [0.35, 1.7, side * 0.6], 0.45, 0.7);
    part([-0.3, 2.45, -0.45], [-0.1, 2.45, 0.45], 0.42, 0.6);
    // the clump on the muzzle, and what hangs below the barrel
    part([long * 0.9, 2.2, 0], [long * 0.93, 2.25, 0], rad * 1.5);
    part([long * 0.72, 2.05, 0], [long * 0.75, 1.55, 0.08], 0.16);
  }

  /**
   * A twin anti-aircraft mount in its round splinter tub: a chunky carriage with two raised barrels, each inside a
   * ribbed recoil spring. size is [barrel length, between the barrels, tub radius]; tilt is their elevation.
   */
  function twinGun(p: Part, fr: Frame) {
    const [long, apart, tub] = p.size ?? [3, 1.2, 2.4],
      up = (p.tilt ?? 70) * RAD;
    local(p.id, fr, tub + 3, (l, y, v) => {
      const out = Math.hypot(l, v);
      return Math.min(
        cylinder(y - 0.35, out, 0.35, 1.25),
        // The carriage, its side cheeks and the loaders' boxes behind.
        box(l, y - 1.05, v, 0.8, 0.5, 0.75),
        box(l + 0.2, y - 1.55, Math.abs(v) - apart / 2 - 0.4, 0.55, 0.75, 0.18),
        box(l + 1.05, y - 1.2, v, 0.3, 0.45, 0.95),
        // Seats, sights and ammunition boxes stuck about it.
        box(l - 0.75, y - 1.45, Math.abs(v) - 0.95, 0.22, 0.2, 0.2),
        box(l + 0.6, y - 2, Math.abs(v) - 0.7, 0.18, 0.3, 0.14),
        box(l - 0.1, y - 0.95, Math.abs(v) - 1.55, 0.35, 0.25, 0.22),
        box(l + 1.45, y - 0.8, v - 0.5, 0.22, 0.35, 0.3),
        // The tub, open aft.
        Math.max(Math.abs(out - tub) - 0.14, y - 1, -y, -l - tub * 0.75),
      );
    });
    const along = (t: number, v: number) =>
      point(fr, 0.1 + Math.cos(up) * t, 1.7 + Math.sin(up) * t, v);
    for (const v of [-apart / 2, apart / 2]) {
      tubes.push({
        id: p.id,
        a: along(-0.7, v),
        b: along(0.3, v),
        radius: 0.3,
        solid: 0.45,
        fitting: true,
        crisp: true,
      });
      bar(p, along(0, v), along(long, v), 0.11);
      tubes.push({
        id: p.id,
        a: along(0.3, v),
        b: along(long * 0.8, v),
        radius: 0.17,
        fitting: true,
        crisp: true,
      });
      for (let t = 0.45; t < long * 0.8; t += 0.22)
        tubes.push({
          id: p.id,
          a: along(t, v),
          b: along(t + 0.1, v),
          radius: 0.27,
          fitting: true,
          crisp: true,
        });
      bar(p, along(long - 0.12, v), along(long + 0.1, v), 0.17);
    }
    bar(p, along(0, -apart / 2 - 0.5), along(0, apart / 2 + 0.5), 0.12);
    // The boxes, levers and pipe ends crowding the carriage: a fixed scatter.
    for (let i = 0; i < 34; i++) {
      const pick = (k: number) =>
        (((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1) + 1) % 1;
      const l = -0.9 + 2.3 * pick(1),
        y = 0.7 + 1.6 * pick(2),
        v = (pick(3) < 0.5 ? -1 : 1) * (0.45 + 0.75 * pick(4)),
        out = 0.3 + 0.5 * pick(5);
      tubes.push({
        id: p.id,
        a: point(fr, l, y, v),
        b: point(
          fr,
          l + (i % 3 === 0 ? out : 0),
          y + (i % 3 === 1 ? out : 0),
          v + (i % 3 === 2 ? Math.sign(v) * out : 0),
        ),
        radius: 0.035 + 0.055 * pick(6),
        fitting: true,
        crisp: true,
      });
    }
    // A handwheel on each side, and the crooked rods and brackets of the gear.
    for (const side of [-1, 1]) {
      const v = side * (apart / 2 + 0.85);
      const rim = (i: number) => {
        const turn = (i / 12) * 6.2832;
        return point(
          fr,
          0.2 + Math.cos(turn) * 0.4,
          1.35 + Math.sin(turn) * 0.4,
          v,
        );
      };
      for (let i = 0; i < 12; i++) bar(p, rim(i), rim(i + 1), 0.045);
      for (let i = 0; i < 12; i += 4) bar(p, rim(i), rim(i + 6), 0.03);
      bar(p, point(fr, 0.2, 1.35, v), point(fr, 0.2, 1.35, v * 0.55), 0.07);
      bar(p, point(fr, -0.9, 1.9, v * 0.8), point(fr, 0.5, 2.3, v * 0.7), 0.06);
      bar(
        p,
        point(fr, -1.1, 0.6, v * 0.9),
        point(fr, -0.9, 1.9, v * 0.8),
        0.06,
      );
      bar(p, point(fr, 0.9, 0.5, v * 0.7), point(fr, 0.5, 2.3, v * 0.7), 0.05);
    }
  }

  /** A hose or cable reel on deck: two holed flanges on a drum, braced across. size is [across, wide, _]. */
  function reel(p: Part, fr: Frame) {
    const [across, wide] = p.size ?? [1.8, 1.4, 1.8],
      r = across / 2;
    const holes = Array.from({ length: 10 }, (_, i) => {
      const turn = (i / 10) * 6.2832 + 0.2;
      return [Math.cos(turn) * r * 0.72, Math.sin(turn) * r * 0.72];
    });
    for (const side of [-1, 1])
      slabs.push({
        id: p.id,
        o: point(fr, 0, r + 0.05, (side * wide) / 2),
        ex: fr.ex,
        ey: fr.ez,
        ez: fr.ey,
        hx: r,
        hy: 0.085,
        hz: r,
        hole: (u, w) =>
          Math.hypot(u, w) > r ||
          holes.some(([x, y]) => Math.hypot(u - x, w - y) < r * 0.13),
        solid: true,
        cell: 0.035,
        crisp: true,
      });
    // Round bars on the rims and in the holes, so that neither reads as cut from squares.
    const ring = (
      side: number,
      x: number,
      y: number,
      radius: number,
      thick: number,
      sides: number,
    ) => {
      const on = (i: number) => {
        const turn = (i / sides) * 6.2832;
        return point(
          fr,
          x + Math.cos(turn) * radius,
          r + 0.05 + y + Math.sin(turn) * radius,
          (side * wide) / 2,
        );
      };
      for (let i = 0; i < sides; i++)
        tubes.push({
          id: p.id,
          a: on(i),
          b: on(i + 1),
          radius: thick,
          fitting: true,
          crisp: true,
        });
    };
    for (const side of [-1, 1]) {
      ring(side, 0, 0, r, 0.075, 28);
      for (const [x, y] of holes) ring(side, x, y, r * 0.13, 0.04, 10);
    }
    tubes.push({
      id: p.id,
      a: point(fr, 0, r + 0.05, -wide / 2),
      b: point(fr, 0, r + 0.05, wide / 2),
      radius: r * 0.45,
      solid: r * 0.45,
      fitting: true,
      crisp: true,
    });
    crisp.push(crispPart(p, fr));
  }

  /**
   * A deck crane: a round house on `at` and a lattice jib from its head to `to`, with a hoist wire hanging.
   * size is [house width, house height, jib width].
   */
  function crane(p: Part, fr: Frame) {
    const [across, tall, wide] = p.size ?? [4.2, 5, 1.6];
    local(p.id, fr, across + tall, (l, y, v) => {
      const out = Math.hypot(l, v);
      return Math.min(
        cylinder(y - tall / 2, out, tall / 2, across / 2),
        cylinder(y - tall * 0.72, out, 0.15, across / 2 + 0.3),
        box(l, y - tall - 0.4, v, across * 0.28, 0.55, across * 0.28),
      );
    });
    const a = point(fr, 0, tall + 0.6, 0),
      b = place(p.to ?? p.at),
      d = norm(sub(b, a)),
      side = norm(cross(d, fr.ey)),
      top = norm(cross(side, d)),
      bays = Math.max(2, Math.round(len(sub(b, a)) / (wide * 0.9)));
    const chord = (i: number, x: number, y: number) => {
      // Narrowing to its foot and its head.
      const t = i / bays,
        w = (wide / 2) * Math.min(1, 0.35 + 3 * t, 0.45 + 1.6 * (1 - t));
      return add(add(add(a, sub(b, a), t), side, x * w), top, y * w);
    };
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    const rod = (from: Vec3, to: Vec3, radius: number) =>
      tubes.push({ id: p.id, a: from, b: to, radius, solid: 0.2, crisp: true });
    for (let i = 0; i < bays; i++)
      corners.forEach(([x, y], k) => {
        const [x1, y1] = corners[(k + 1) % 4];
        rod(chord(i, x, y), chord(i + 1, x, y), 0.12);
        rod(chord(i + (i % 2), x, y), chord(i + 1 - (i % 2), x1, y1), 0.07);
        rod(chord(i + 1, x, y), chord(i + 1, x1, y1), 0.06);
      });
    rod(b, add(b, UP, -3.5), 0.03);
    rod(point(fr, -across / 2, tall + 0.6, 0), b, 0.035);
  }

  /**
   * An American flag on a grown pole standing on `at`, streaming forward with the current. size is [fly, hoist,
   * pole]. The cloth is drawn as it is, in wreck-crisp.
   */
  function flag(p: Part, fr: Frame) {
    const [, , pole] = p.size ?? [3, 1.8, 3.6];
    tubes.push({
      id: p.id,
      a: point(fr, 0, 0, 0),
      b: point(fr, 0, pole, 0),
      radius: 0.2,
      solid: 0.25,
      grown: true,
    });
    crisp.push(crispPart(p, fr));
  }

  /** A stern gate lying open: a thick ribbed plate from its hinge at `at` down to `to`. size[1] is its width. */
  function gate(p: Part, fr: Frame) {
    const [, wide, thick] = p.size ?? [6, 14, 0.5],
      a = place(p.at),
      b = place(p.to ?? p.at),
      ex = norm(sub(b, a)),
      ey = norm(cross(fr.ez, ex));
    slabs.push({
      id: p.id,
      o: scale(add(a, b), 0.5),
      ex,
      ey,
      ez: fr.ez,
      hx: len(sub(b, a)) / 2,
      hy: thick / 2,
      hz: wide / 2,
      solid: true,
      cell: 0.45,
      crisp: true,
    });
    for (let v = -wide / 2; v <= wide / 2; v += wide / 5)
      tubes.push({
        id: p.id,
        a: add(a, fr.ez, v),
        b: add(b, fr.ez, v),
        radius: Math.min(0.22, thick * 0.4),
        grown: thick > 0.4,
        crisp: thick <= 0.4,
      });
  }

  function debris(p: Part, fr: Frame) {
    const spread = (p.size?.[0] ?? 10) / 2,
      count = 11;
    // A fixed scatter: the same on every visit, and no random numbers drawn.
    const pick = (i: number, k: number) =>
      (((Math.sin(i * 127.1 + k * 311.7 + p.id.length * 74.7) * 43758.5453) %
        1) +
        1) %
      1;
    for (let i = 0; i < count; i++) {
      const o = point(
        fr,
        (pick(i, 1) - 0.5) * 2 * spread,
        0,
        (pick(i, 2) - 0.5) * 2 * spread,
      );
      const hx = 0.5 + 1.3 * pick(i, 3),
        hy = 0.25 + 0.45 * pick(i, 4),
        hz = 0.45 + 0.6 * pick(i, 5),
        turn = pick(i, 6) * 180;
      o[1] = floorY(o[0], o[2]) + hy * 0.7;
      local(
        p.id,
        { o, ex: compass(turn), ey: UP, ez: compass(turn + 90) },
        hx + hy + hz,
        (l, up, v) => box(l, up, v, hx, hy, hz) - 0.1,
      );
    }
  }

  for (const p of w.parts ?? []) {
    if (p.only === "as-built") continue;
    const fr = frameAt(p);
    if ((CRISP_KINDS as readonly string[]).includes(p.kind)) {
      // a part on the floor has its heading in its frame already
      crisp.push(
        crispPart("aft" in p.at ? p : { ...p, heading: 0 }, fr, drawn),
      );
      // a lit compartment is lit all through; a gun in the open needs no help
      if (p.kind !== "gun-gear")
        glows.push({ c: fr.o, r: p.kind === "bridge" ? 10 : 6 });
      continue;
    }
    const tubed = tubes.length,
      slabbed = slabs.length;
    switch (p.kind) {
      case "bulkhead":
        bulkhead(p);
        break;
      case "deckhouse":
        deckhouse(p, fr);
        break;
      case "rudder":
        rudder(p, fr);
        break;
      case "lorry":
        lorry(p, fr);
        break;
      case "propeller":
        propeller(p, fr);
        break;
      case "stairs":
        stairs(p, fr);
        break;
      case "capstan":
        capstan(p, fr);
        break;
      case "boom":
        thin(p, p.radius ?? 0.38, (p.radius ?? 0.38) + 0.12);
        rigging(p);
        break;
      case "girder":
        girder(p, fr);
        break;
      case "column":
        // Thick enough for the field itself, so it is meshed with the hull. A `crisp` one is a pipe too slim for
        // that, drawn as it is.
        if (p.crisp) pipe(p);
        else {
          const a = place(p.at),
            b = place(p.to ?? p.at),
            radius = p.radius ?? 0.5;
          solids.push({
            id: p.id,
            ...around([a, b], radius + 0.5),
            sdf: (x, y, z) => capsule(x, y, z, a, b, radius),
          });
        }
        break;
      case "chain":
        chain(p);
        break;
      case "ladder":
        ladder(p, fr);
        break;
      case "railing":
        railing(p, fr);
        break;
      case "gun":
        gun(p, fr);
        break;
      case "debris":
        debris(p, fr);
        break;
      case "twin-gun":
        twinGun(p, fr);
        break;
      case "reel":
        reel(p, fr);
        break;
      case "crane":
        crane(p, fr);
        break;
      case "flag":
        flag(p, fr);
        break;
      case "gate":
        gate(p, fr);
        break;
      case "boiler": {
        const [long, wide] = p.size ?? [6, 4.4],
          radius = wide / 2;
        local(p.id, fr, long / 2 + radius + 1, (l, up, v) => {
          const out = hypot2(up, v);
          let d = cylinder(l, out, long / 2, radius);
          // Furnace mouths in the forward end, and valves on top.
          for (const x of [-radius * 0.45, radius * 0.45])
            d = Math.max(
              d,
              -cylinder(
                l - long / 2,
                hypot2(up + radius * 0.3, v - x),
                1.2,
                0.6,
              ),
            );
          for (const x of [-long * 0.25, long * 0.2])
            d = Math.min(d, hypot3(l - x, up - radius - 0.2, v) - 0.55);
          // Riveted bands.
          return Math.min(
            d,
            cylinder(Math.abs(l) - long * 0.3, out, 0.3, radius + 0.2),
          );
        });
        break;
      }
      case "house":
        house(p, fr);
        break;
      case "funnel":
        funnel(p, fr);
        break;
      case "ventilator":
        ventilator(p, fr);
        break;
      case "davit":
        davit(p);
        break;
      case "boat":
        boat(p, fr);
        break;
      case "winch":
        winch(p, fr);
        break;
      case "drum": {
        // A cable drum lying on its side: a core between ribbed flanges, its axis across the frame.
        const [wide, , tall] = p.size ?? [4, 4, 3.6],
          radius = tall / 2;
        local(p.id, fr, wide + tall, (l, up, v) => {
          const out = hypot2(l, up);
          let d = cylinder(v, out, wide / 2, radius * 0.55);
          for (const k of [-0.5, -0.17, 0.17, 0.5])
            d = Math.min(
              d,
              cylinder(
                v - k * wide,
                out,
                0.26,
                radius * (k === 0.5 || k === -0.5 ? 1 : 0.8),
              ),
            );
          return d;
        });
        break;
      }
      case "plate": {
        // A sheet of fallen plating, propped on one edge, with a torn outline.
        const [long, wide, thick] = p.size ?? [8, 5, 1],
          c = Math.cos((p.tilt ?? 0) * RAD),
          n = Math.sin((p.tilt ?? 0) * RAD);
        local(p.id, fr, long + wide, (l, up, v) => {
          const raised = up - (wide / 2) * Math.abs(n),
            across = v * c - raised * n,
            off = raised * c + v * n;
          return (
            box(
              l,
              off,
              across,
              long / 2 + 1.3 * vn(across * 0.45, long, 3.5),
              thick / 2,
              wide / 2 + 1.3 * vn(l * 0.4, wide, 7.5),
            ) * 0.7
          );
        });
        break;
      }
      case "anchor": {
        const long = p.size?.[0] ?? 5,
          wide = p.size?.[1] ?? 3.6;
        local(p.id, fr, long + wide, (l, up, v) =>
          Math.min(
            // Shank, stock and the two broad flukes of a Danforth.
            box(l, up - 0.55, v, long / 2, 0.45, 0.45),
            box(l - long / 2 + 0.45, up - 0.55, v, 0.45, 0.45, wide / 2),
            box(
              l - long * 0.22,
              up - 0.45 - 0.18 * (long / 2 - l),
              Math.abs(v) - wide * 0.33,
              long * 0.28,
              0.45,
              0.5,
            ),
          ),
        );
        break;
      }
      case "bollard":
        bollard(p, fr);
        break;
      case "gear": {
        const radius = (p.size?.[0] ?? 3.4) / 2;
        local(p.id, fr, radius + 2, (l, up, v) => {
          const out = hypot2(l, v),
            teeth = 0.18 * Math.max(0, Math.cos(Math.atan2(v, l) * 16));
          return Math.min(
            hypot2(out - radius + 0.3, up - 0.5) - 0.5 - teeth,
            cylinder(up - 0.5, out, 0.55, radius * 0.3),
            box(l, up - 0.5, v, radius - 0.3, 0.45, 0.45),
            box(l, up - 0.5, v, 0.45, 0.45, radius - 0.3),
          );
        });
        break;
      }
      case "truck": {
        // Wartime open-bed cargo lorry (Bedford / Morris): grounded chassis, four wheels, bonnet, hollowed cab, open bed with hoop bows.
        const [long, wide, tall] = p.size ?? [5.4, 2.2, 2.4];
        const wR = Math.max(0.45, tall * 0.22);
        const bedY = wR * 1.15;
        local(p.id, fr, long + wide + tall, (l, up, v) => {
          // Hollowed cab with windscreen and side window openings
          const cabOuter = box(
            l - long * 0.22,
            up - (bedY + tall * 0.36),
            v,
            long * 0.14,
            tall * 0.36,
            wide * 0.44,
          );
          const cabWin = Math.min(
            // Side windows
            box(
              l - long * 0.22,
              up - (bedY + tall * 0.48),
              v,
              long * 0.09,
              tall * 0.16,
              wide * 0.6,
            ),
            // Windscreen
            box(
              l - long * 0.26,
              up - (bedY + tall * 0.48),
              v,
              long * 0.18,
              tall * 0.14,
              wide * 0.34,
            ),
          );
          // Open cargo bed: flat floor + low side boards + tailgate (NO solid filled cube)
          const bedFloor = box(
            l + long * 0.16,
            up - bedY,
            v,
            long * 0.32,
            0.22,
            wide * 0.48,
          );
          const sideWall = box(
            l + long * 0.16,
            up - (bedY + 0.45),
            Math.abs(v) - wide * 0.44,
            long * 0.32,
            0.35,
            0.12,
          );
          const tailGate = box(
            l + long * 0.46,
            up - (bedY + 0.45),
            v,
            0.12,
            0.35,
            wide * 0.46,
          );
          return Math.min(
            // Lower chassis frame grounded into floor
            box(l, up - wR * 0.85, v, long * 0.46, 0.34, wide * 0.38),
            // Solid axles/undercarriage so nothing floats on the 0.45 m grid
            bedFloor,
            sideWall,
            tailGate,
            // Hollowed cab
            Math.max(cabOuter, -cabWin),
            // Distinct narrower bonnet / engine hood forward of cab
            box(
              l - long * 0.4,
              up - (bedY + tall * 0.2),
              v,
              long * 0.11,
              tall * 0.2,
              wide * 0.32,
            ),
            // Four stout wheels (solid discs thick enough for the grid)
            cylinder(
              Math.abs(v) - wide * 0.42,
              hypot2(l - long * 0.32, up - wR),
              0.28,
              wR,
            ),
            cylinder(
              Math.abs(v) - wide * 0.42,
              hypot2(l + long * 0.28, up - wR),
              0.28,
              wR,
            ),
          );
        });
        // Crisp canvas hoop bows over the open cargo bed + windscreen frame + front bumper + wheel tyres
        const topY = bedY + tall * 0.7;
        for (const frac of [-0.02, 0.18, 0.38]) {
          const lx = -long * frac;
          tubes.push(
            {
              id: p.id,
              a: point(fr, lx, bedY + 0.45, -wide * 0.46),
              b: point(fr, lx, topY - 0.12, -wide * 0.42),
              radius: 0.06,
              fitting: true,
              crisp: true,
              surface: "cargo",
            },
            {
              id: p.id,
              a: point(fr, lx, topY - 0.12, -wide * 0.42),
              b: point(fr, lx, topY, 0),
              radius: 0.06,
              fitting: true,
              crisp: true,
              surface: "cargo",
            },
            {
              id: p.id,
              a: point(fr, lx, topY, 0),
              b: point(fr, lx, topY - 0.12, wide * 0.42),
              radius: 0.06,
              fitting: true,
              crisp: true,
              surface: "cargo",
            },
            {
              id: p.id,
              a: point(fr, lx, topY - 0.12, wide * 0.42),
              b: point(fr, lx, bedY + 0.45, wide * 0.46),
              radius: 0.06,
              fitting: true,
              crisp: true,
              surface: "cargo",
            },
          );
        }
        // Distinct windscreen frame bars and front bumper
        tubes.push(
          {
            id: p.id,
            a: point(fr, long * 0.36, bedY + tall * 0.35, -wide * 0.42),
            b: point(fr, long * 0.36, bedY + tall * 0.68, -wide * 0.4),
            radius: 0.055,
            fitting: true,
            crisp: true,
            surface: "cargo",
          },
          {
            id: p.id,
            a: point(fr, long * 0.36, bedY + tall * 0.35, wide * 0.42),
            b: point(fr, long * 0.36, bedY + tall * 0.68, wide * 0.4),
            radius: 0.055,
            fitting: true,
            crisp: true,
            surface: "cargo",
          },
          {
            id: p.id,
            a: point(fr, long * 0.36, bedY + tall * 0.68, -wide * 0.4),
            b: point(fr, long * 0.36, bedY + tall * 0.68, wide * 0.4),
            radius: 0.055,
            fitting: true,
            crisp: true,
            surface: "cargo",
          },
          {
            id: p.id,
            a: point(fr, long * 0.5, bedY, -wide * 0.48),
            b: point(fr, long * 0.5, bedY, wide * 0.48),
            radius: 0.08,
            fitting: true,
            crisp: true,
            surface: "cargo",
          },
        );
        // Tyre-black outer wheel rings for crisp contrast against floor
        for (const side of [-1, 1]) {
          for (const fx of [long * 0.32, -long * 0.28]) {
            tubes.push({
              id: p.id,
              a: point(fr, fx, wR, side * wide * 0.38),
              b: point(fr, fx, wR, side * wide * 0.51),
              radius: wR * 1.02,
              fitting: true,
              crisp: true,
              surface: "tyre",
            });
          }
        }
        break;
      }
      case "motorcycle": {
        // Wartime motorbike (Norton 16H / BSA M20) built entirely from crisp tubes with tyre-black wheels & dark metal frame.
        const [long, wide, tall] = p.size ?? [2.1, 0.78, 1.08];
        const wR = Math.max(0.32, tall * 0.31);
        const fWheelX = long * 0.34;
        const rWheelX = -long * 0.34;
        const addWheel = (cx: number) => {
          const segs = 10;
          for (let i = 0; i < segs; i++) {
            const a0 = (i / segs) * Math.PI * 2;
            const a1 = ((i + 1) / segs) * Math.PI * 2;
            tubes.push({
              id: p.id,
              a: point(fr, cx + Math.cos(a0) * wR, wR + Math.sin(a0) * wR, 0),
              b: point(fr, cx + Math.cos(a1) * wR, wR + Math.sin(a1) * wR, 0),
              radius: 0.072,
              fitting: true,
              crisp: true,
              surface: "tyre",
            });
          }
          // Hub & axle
          tubes.push({
            id: p.id,
            a: point(fr, cx, wR, -0.14),
            b: point(fr, cx, wR, 0.14),
            radius: 0.08,
            fitting: true,
            crisp: true,
            surface: "cargo",
          });
        };
        addWheel(fWheelX);
        addWheel(rWheelX);
        // Short mudguard arcs over front and rear wheels
        for (const [cx, startA, endA] of [
          [fWheelX, Math.PI * 0.2, Math.PI * 0.85],
          [rWheelX, Math.PI * 0.15, Math.PI * 0.85],
        ] as [number, number, number][]) {
          const mgR = wR + 0.085;
          for (let i = 0; i < 3; i++) {
            const a0 = startA + ((endA - startA) * i) / 3;
            const a1 = startA + ((endA - startA) * (i + 1)) / 3;
            tubes.push({
              id: p.id,
              a: point(fr, cx + Math.cos(a0) * mgR, wR + Math.sin(a0) * mgR, 0),
              b: point(fr, cx + Math.cos(a1) * mgR, wR + Math.sin(a1) * mgR, 0),
              radius: 0.055,
              fitting: true,
              crisp: true,
              surface: "cargo",
            });
          }
        }
        tubes.push(
          // Raked front forks (left & right)
          {
            id: p.id,
            a: point(fr, fWheelX, wR, -0.09),
            b: point(fr, fWheelX * 0.56, tall * 0.9, -0.08),
            radius: 0.048,
            fitting: true,
            crisp: true,
            surface: "cargo",
          },
          {
            id: p.id,
            a: point(fr, fWheelX, wR, 0.09),
            b: point(fr, fWheelX * 0.56, tall * 0.9, 0.08),
            radius: 0.048,
            fitting: true,
            crisp: true,
            surface: "cargo",
          },
          // Wide handlebars
          {
            id: p.id,
            a: point(fr, fWheelX * 0.54, tall * 0.94, -wide * 0.52),
            b: point(fr, fWheelX * 0.54, tall * 0.94, wide * 0.52),
            radius: 0.048,
            fitting: true,
            crisp: true,
            surface: "cargo",
          },
          // Top frame tube & fuel tank
          {
            id: p.id,
            a: point(fr, fWheelX * 0.56, tall * 0.8, 0),
            b: point(fr, rWheelX * 0.25, tall * 0.72, 0),
            radius: 0.135,
            fitting: true,
            crisp: true,
            surface: "cargo",
          },
          // Saddle
          {
            id: p.id,
            a: point(fr, rWheelX * 0.35, tall * 0.74, 0),
            b: point(fr, rWheelX * 0.82, tall * 0.7, 0),
            radius: 0.115,
            fitting: true,
            crisp: true,
            surface: "tyre",
          },
          // Down tube & engine cradle
          {
            id: p.id,
            a: point(fr, fWheelX * 0.56, tall * 0.78, 0),
            b: point(fr, 0, wR * 0.85, 0),
            radius: 0.06,
            fitting: true,
            crisp: true,
            surface: "cargo",
          },
          {
            id: p.id,
            a: point(fr, -0.1, wR * 1.15, 0),
            b: point(fr, 0.15, wR * 1.15, 0),
            radius: 0.18,
            fitting: true,
            crisp: true,
            surface: "cargo",
          },
          // Rear stays & exhaust pipe
          {
            id: p.id,
            a: point(fr, 0, wR * 0.85, 0),
            b: point(fr, rWheelX, wR, 0),
            radius: 0.05,
            fitting: true,
            crisp: true,
            surface: "cargo",
          },
          {
            id: p.id,
            a: point(fr, rWheelX * 0.35, tall * 0.7, 0),
            b: point(fr, rWheelX, wR, 0),
            radius: 0.045,
            fitting: true,
            crisp: true,
            surface: "cargo",
          },
          {
            id: p.id,
            a: point(fr, 0.12, wR * 0.9, 0.14),
            b: point(fr, rWheelX * 1.05, wR * 0.95, 0.14),
            radius: 0.05,
            fitting: true,
            crisp: true,
            surface: "cargo",
          },
          // Round headlight
          {
            id: p.id,
            a: point(fr, fWheelX * 0.58, tall * 0.84, 0),
            b: point(fr, fWheelX * 0.72, tall * 0.84, 0),
            radius: 0.1,
            fitting: true,
            crisp: true,
            surface: "cargo",
          },
        );
        break;
      }
      case "locomotive": {
        // LMS Stanier Class 8F steam locomotive: deeply grounded frame, long cylindrical boiler, smokebox door, stack, steam dome, hollowed cab, flanged wheels & rods.
        const [long, wide, tall] = p.size ?? [12.4, 2.8, 3.9];
        const bR = Math.max(0.95, wide * 0.36);
        const wR = Math.max(0.65, tall * 0.175);
        const deckY = wR * 1.55;
        const boilerY = deckY + bR * 1.02;
        local(p.id, fr, long + wide + tall, (l, up, v) => {
          // Grounded heavy base block running below wheel bottom so the underside is always buried in sand
          const base = box(
            l,
            up - wR * 0.52,
            v,
            long * 0.47,
            wR * 0.92,
            wide * 0.38,
          );
          const cabOuter = box(
            l + long * 0.34,
            up - (deckY + tall * 0.36),
            v,
            long * 0.135,
            tall * 0.36,
            wide * 0.46,
          );
          const cabCut = Math.min(
            // Wide side cab windows
            box(
              l + long * 0.34,
              up - (deckY + tall * 0.48),
              v,
              long * 0.095,
              tall * 0.17,
              wide * 0.65,
            ),
            // Open back of cab
            box(
              l + long * 0.42,
              up - (deckY + tall * 0.34),
              v,
              long * 0.12,
              tall * 0.28,
              wide * 0.34,
            ),
          );
          return Math.min(
            base,
            // Running plate / deck along full length
            box(l, up - deckY, v, long * 0.49, 0.2, wide * 0.48),
            // Long cylindrical boiler standing proud of the running plate
            cylinder(l - long * 0.07, hypot2(up - boilerY, v), long * 0.36, bR),
            // Slightly wider smokebox collar at front
            cylinder(
              l - long * 0.34,
              hypot2(up - boilerY, v),
              long * 0.11,
              bR * 1.09,
            ),
            // Domed smokebox door on the front face
            cylinder(
              l - long * 0.455,
              hypot2(up - boilerY, v),
              0.18,
              bR * 0.72,
            ),
            // Front cylinder saddle / steam chests grounded into the sand
            box(
              l - long * 0.36,
              up - wR * 0.85,
              v,
              long * 0.11,
              wR * 0.85,
              wide * 0.48,
            ),
            // Front bufferbeam
            box(
              l - long * 0.48,
              up - (deckY - 0.12),
              v,
              0.22,
              0.42,
              wide * 0.5,
            ),
            // Hollowed cab at rear
            Math.max(cabOuter, -cabCut),
          );
        });
        // Crisp tubes for smokestack, steam dome, flanged driving wheels, coupling rods & buffers
        const wheelFracs = [-0.28, -0.1, 0.07, 0.24];
        for (const side of [-1, 1]) {
          const vz = side * wide * 0.45;
          for (const f of wheelFracs) {
            const wx = -long * f;
            tubes.push({
              id: p.id,
              a: point(fr, wx, wR, vz - side * 0.12),
              b: point(fr, wx, wR, vz + side * 0.12),
              radius: wR * 0.96,
              fitting: true,
            });
          }
          // Side coupling rod linking driving wheels
          tubes.push({
            id: p.id,
            a: point(fr, -long * wheelFracs[0], wR * 0.62, vz + side * 0.16),
            b: point(fr, -long * wheelFracs[3], wR * 0.62, vz + side * 0.16),
            radius: 0.09,
            fitting: true,
          });
          // Front buffers
          tubes.push({
            id: p.id,
            a: point(fr, long * 0.48, deckY, side * wide * 0.32),
            b: point(fr, long * 0.56, deckY, side * wide * 0.32),
            radius: 0.18,
            fitting: true,
          });
        }
        // Smokestack & steam dome (crisp so the chimney and dome read clearly against the boiler cylinder)
        tubes.push(
          {
            id: p.id,
            a: point(fr, long * 0.34, boilerY + bR * 0.85, 0),
            b: point(fr, long * 0.34, boilerY + bR * 0.85 + 1.25, 0),
            radius: 0.28,
            flare: 0.4,
            fitting: true,
            crisp: true,
          },
          {
            id: p.id,
            a: point(fr, long * 0.04, boilerY + bR * 0.82, 0),
            b: point(fr, long * 0.04, boilerY + bR * 0.82 + 0.68, 0),
            radius: 0.42,
            fitting: true,
            crisp: true,
          },
        );
        break;
      }
      case "wagon": {
        // Railway wagon / water tender: grounded chassis, open-topped tank/coal body, visible flanged wheels & buffers.
        const [long, wide, tall] = p.size ?? [7.6, 2.55, 2.7];
        const wR = Math.max(0.48, tall * 0.19);
        const deckY = wR * 1.45;
        local(p.id, fr, long + wide + tall, (l, up, v) => {
          const outer = box(
            l,
            up - (deckY + tall * 0.34),
            v,
            long * 0.45,
            tall * 0.34,
            wide * 0.46,
          );
          const hollow = box(
            l,
            up - (deckY + tall * 0.52),
            v,
            long * 0.39,
            tall * 0.26,
            wide * 0.38,
          );
          return Math.min(
            // Grounded undercarriage
            box(l, up - wR * 0.8, v, long * 0.45, wR * 0.8, wide * 0.35),
            // Heavy chassis frame
            box(l, up - deckY, v, long * 0.48, 0.24, wide * 0.47),
            // Open-topped body
            Math.max(outer, -hollow),
          );
        });
        for (const side of [-1, 1]) {
          const vz = side * wide * 0.45;
          for (const f of [-0.32, 0, 0.32]) {
            tubes.push({
              id: p.id,
              a: point(fr, -long * f, wR, vz - side * 0.1),
              b: point(fr, -long * f, wR, vz + side * 0.1),
              radius: wR * 0.94,
              fitting: true,
            });
          }
          tubes.push({
            id: p.id,
            a: point(fr, long * 0.47, deckY, side * wide * 0.3),
            b: point(fr, long * 0.54, deckY, side * wide * 0.3),
            radius: 0.15,
            fitting: true,
          });
        }
        break;
      }
      case "crate": {
        // A heavy cargo crate, ammunition stack or armoured carrier hull.
        const [long, wide, tall] = p.size ?? [2.2, 1.4, 1.1];
        local(
          p.id,
          fr,
          long + wide + tall,
          (l, up, v) =>
            box(l, up - tall / 2, v, long / 2, tall / 2, wide / 2) - 0.08,
        );
        break;
      }
    }
    if (p.crisp)
      for (const made of [...tubes.slice(tubed), ...slabs.slice(slabbed)])
        made.crisp = true;
  }

  const shell = sections.map((_, i) => solids[i]);
  slabs.push(
    ...hullPlates({
      wreck: w,
      sections,
      onShip,
      halfAt,
      deck,
      keel,
      stem: rake,
      end,
      plated: (p) => shell.some((s) => s.sdf(p[0], p[1], p[2]) < 0.5),
    }),
  );
  // Nothing thin lies across a way through, or across a hole marked `clear`.
  const clearHoles = (w.holes ?? []).filter((h) => h.clear);
  for (const slab of slabs) {
    const { hole, o, ex, ez, id } = slab;
    slab.hole = (u, v) => {
      if (hole?.(u, v)) return true;
      const q = add(add(o, ex, u), ez, v);
      if (toRoute(q[0], q[1], q[2]) < 1.6) return true;
      if (id === "framing" && clearHoles.length) {
        const [a, s, h] = coords(q);
        for (const ch of clearHoles)
          if (
            Math.abs(a - ch.at.aft) < ch.size[0] / 2 + 0.5 &&
            Math.abs(s - ch.at.starboard) < ch.size[1] / 2 + 0.5 &&
            Math.abs(h - ch.at.above) < ch.size[2] / 2 + 0.5
          )
            return true;
      }
      return false;
    };
  }

  const stops = [
      ...tubes.filter((t) => t.solid),
      ...crisp.flatMap((c) => c.stops),
    ],
    walls = slabs.filter((s) => s.solid),
    wallR2 = walls.map((s) => s.hx * s.hx + s.hz * s.hz);
  // Flat BVH over solid walls so ray shading tests only nearby walls (exact same result as scanning all).
  const wallBox = walls.map((s) => {
    const sx =
        Math.abs(s.ex[0]) * s.hx +
        Math.abs(s.ey[0]) * s.hy +
        Math.abs(s.ez[0]) * s.hz,
      sy =
        Math.abs(s.ex[1]) * s.hx +
        Math.abs(s.ey[1]) * s.hy +
        Math.abs(s.ez[1]) * s.hz,
      sz =
        Math.abs(s.ex[2]) * s.hx +
        Math.abs(s.ey[2]) * s.hy +
        Math.abs(s.ez[2]) * s.hz;
    return [
      s.o[0] - sx,
      s.o[1] - sy,
      s.o[2] - sz,
      s.o[0] + sx,
      s.o[1] + sy,
      s.o[2] + sz,
    ] as const;
  });
  const bvhLoX: number[] = [],
    bvhLoY: number[] = [],
    bvhLoZ: number[] = [],
    bvhHiX: number[] = [],
    bvhHiY: number[] = [],
    bvhHiZ: number[] = [],
    bvhA: number[] = [],
    bvhB: number[] = [];
  const wallOrder = walls.map((_, i) => i);
  const buildWallBvh = (from: number, to: number): number => {
    let lx = 1e9,
      ly = 1e9,
      lz = 1e9,
      hx = -1e9,
      hy = -1e9,
      hz = -1e9;
    for (let k = from; k < to; k++) {
      const b = wallBox[wallOrder[k]];
      if (b[0] < lx) lx = b[0];
      if (b[1] < ly) ly = b[1];
      if (b[2] < lz) lz = b[2];
      if (b[3] > hx) hx = b[3];
      if (b[4] > hy) hy = b[4];
      if (b[5] > hz) hz = b[5];
    }
    const node = bvhLoX.length;
    bvhLoX.push(lx);
    bvhLoY.push(ly);
    bvhLoZ.push(lz);
    bvhHiX.push(hx);
    bvhHiY.push(hy);
    bvhHiZ.push(hz);
    bvhA.push(0);
    bvhB.push(0);
    const n = to - from;
    if (n <= 4) {
      bvhA[node] = -from - 1;
      bvhB[node] = n;
      return node;
    }
    const sx = hx - lx,
      sy = hy - ly,
      sz = hz - lz,
      axis = sx >= sy && sx >= sz ? 0 : sy >= sz ? 1 : 2;
    const mid = (from + to) >> 1;
    const slice = wallOrder
      .slice(from, to)
      .sort(
        (i, j) =>
          wallBox[i][axis] +
          wallBox[i][axis + 3] -
          (wallBox[j][axis] + wallBox[j][axis + 3]),
      );
    for (let k = 0; k < n; k++) wallOrder[from + k] = slice[k];
    bvhA[node] = buildWallBvh(from, mid);
    bvhB[node] = buildWallBvh(mid, to);
    return node;
  };
  if (walls.length) buildWallBvh(0, walls.length);
  const bvhStack = new Int32Array(64);
  const shadedXYZ = (
    px: number,
    py: number,
    pz: number,
    vx: number,
    vy: number,
    vz: number,
    far: number,
  ): boolean => {
    if (!walls.length) return false;
    const ix = vx ? 1 / vx : 1e30,
      iy = vy ? 1 / vy : 1e30,
      iz = vz ? 1 / vz : 1e30;
    let sp = 1;
    bvhStack[0] = 0;
    while (sp > 0) {
      const node = bvhStack[--sp];
      let t0 = 0,
        t1 = far;
      const ax0 = (bvhLoX[node] - px) * ix,
        ax1 = (bvhHiX[node] - px) * ix;
      if (ax0 < ax1) {
        if (ax0 > t0) t0 = ax0;
        if (ax1 < t1) t1 = ax1;
      } else {
        if (ax1 > t0) t0 = ax1;
        if (ax0 < t1) t1 = ax0;
      }
      if (t0 > t1) continue;
      const ay0 = (bvhLoY[node] - py) * iy,
        ay1 = (bvhHiY[node] - py) * iy;
      if (ay0 < ay1) {
        if (ay0 > t0) t0 = ay0;
        if (ay1 < t1) t1 = ay1;
      } else {
        if (ay1 > t0) t0 = ay1;
        if (ay0 < t1) t1 = ay0;
      }
      if (t0 > t1) continue;
      const az0 = (bvhLoZ[node] - pz) * iz,
        az1 = (bvhHiZ[node] - pz) * iz;
      if (az0 < az1) {
        if (az0 > t0) t0 = az0;
        if (az1 < t1) t1 = az1;
      } else {
        if (az1 > t0) t0 = az1;
        if (az0 < t1) t1 = az0;
      }
      if (t0 > t1) continue;
      const a = bvhA[node];
      if (a < 0) {
        const from = -a - 1,
          end = from + bvhB[node];
        for (let k = from; k < end; k++) {
          const i = wallOrder[k],
            s = walls[i],
            x = s.o[0] - px,
            y = s.o[1] - py,
            z = s.o[2] - pz,
            t = x * vx + y * vy + z * vz,
            r2 = wallR2[i];
          if (x * x + y * y + z * z - t * t > r2 + 0.01) continue;
          if (t * t > r2 && (t < 0 || (t - far) * (t - far) > r2)) continue;
          if (slabBlocksXYZ(s, px, py, pz, vx, vy, vz, far)) return true;
        }
      } else {
        bvhStack[sp++] = bvhB[node];
        bvhStack[sp++] = a;
      }
    }
    return false;
  };
  const all = around(
    [
      ...solids.flatMap((s) => [s.lo, s.hi]),
      ...tubes.flatMap((t) => [t.a, t.b]),
      ...crisp.flatMap((c) => c.stops.flatMap((t) => [t.a, t.b])),
      ...slabs.map((s) => s.o),
    ],
    CRUST + 0.5,
  );

  /* The hull's lengths come first and are always tried: they err short, so a box round one says nothing about
     how small its answer may be. */
  const hulls = solids.slice(0, sections.length),
    others = solids.slice(sections.length);
  /* A field sample is taken millions of times, so the other solids are sorted by where they are on the floor: each
     square lists those within REACH of it. None of the rest can be closer than that, so no answer is larger. */
  const SQUARE = 2,
    REACH = 3;
  const wide = Math.ceil((all.hi[0] - all.lo[0] + 4) / SQUARE) + 1;
  const squares: (Solid[] | undefined)[] = [];
  function square(x: number, z: number) {
    const i = Math.floor((x - all.lo[0] + 2) / SQUARE),
      k = Math.floor((z - all.lo[2] + 2) / SQUARE);
    let found = squares[i + k * wide];
    if (!found) {
      const x0 = all.lo[0] - 2 + i * SQUARE,
        z0 = all.lo[2] - 2 + k * SQUARE;
      found = squares[i + k * wide] = others.filter(
        (s) =>
          s.lo[0] - REACH < x0 + SQUARE &&
          s.hi[0] + REACH > x0 &&
          s.lo[2] - REACH < z0 + SQUARE &&
          s.hi[2] + REACH > z0,
      );
    }
    return found;
  }
  /** The nearer of d and the distance to any of the solids listed. */
  function nearer(
    list: Solid[],
    d: number,
    x: number,
    y: number,
    z: number,
  ): number {
    for (const { lo, hi, sdf } of list) {
      // Nothing in a box that is no closer than d can bring d down.
      const bx = Math.max(lo[0] - x, 0, x - hi[0]),
        by = Math.max(lo[1] - y, 0, y - hi[1]),
        bz = Math.max(lo[2] - z, 0, z - hi[2]);
      if (d <= 0 || bx * bx + by * by + bz * bz >= d * d) continue;
      const q = sdf(x, y, z);
      if (q < d) d = q;
    }
    return d;
  }

  /** Distance to the meshed ship: its hull and solid parts. Never much too large. */
  function distance(x: number, y: number, z: number): number {
    const far = toBox(all.lo, all.hi, x, y, z);
    if (far > 2) return far;
    let d = nearer(
      square(x, z),
      Math.min(nearer(hulls, 1e3, x, y, z), REACH),
      x,
      y,
      z,
    );
    if (d < 1.2) {
      const lump = Math.max(0, vn(x * 1.3, y * 1.3, z * 1.3));
      d =
        (d -
          // Lumps along the edges.
          (lump ? 0.08 * edge([x, y, z]) * lump : 0) -
          0.11 -
          0.025 * vn(x * 0.9, y * 0.9, z * 0.9) -
          0.04 * vn(x * 2.3, y * 2.3, z * 2.3)) *
        0.9;
    }
    return d;
  }

  /**
   * 1 along the edges of the deck and the rim of the keel, where growth builds up thickest and palest, falling to
   * 0 a metre or two away.
   */
  function edge(p: Vec3): number {
    let best = 0;
    for (const sec of sections) {
      const d = sub(p, sec.c),
        a = L / 2 - dot(d, sec.f),
        s = dot(d, sec.r),
        h = dot(d, sec.u) + H / 2;
      if (a < sec.a0 - 2 || a > sec.a1 + 2) continue;
      const off = hypot2(Math.abs(s) - halfBeam(a), h - deck(a));
      best = Math.max(best, 1 - ss(0.7, 1.9, off));
    }
    return best;
  }

  /**
   * Where a point is on the ship: metres aft of the bow, to starboard of the centreline and above the keel. A
   * surface material can lay plates along and around the hull with these.
   */
  function coords(p: number[]): Vec3 {
    let best: Vec3 = [0, 0, 0],
      least = Infinity;
    for (const sec of sections) {
      const { c, f, r, u } = sec,
        x = p[0] - c[0],
        y = p[1] - c[1],
        z = p[2] - c[2],
        a = L / 2 - (x * f[0] + y * f[1] + z * f[2]),
        outside = Math.max(sec.a0 - a, a - Math.min(sec.a1, L), 0);
      if (outside < least) {
        least = outside;
        best = [
          a,
          x * r[0] + y * r[1] + z * r[2],
          x * u[0] + y * u[1] + z * u[2] + H / 2,
        ];
      }
    }
    return best;
  }

  /** Openings with a name, and the test for a point on the rim of each. */
  const named = holes.flatMap((hole) => {
    const [along, across, tall] = hole.size,
      sec = sectionAt(hole.at.aft);
    return hole.id
      ? [
          {
            id: hole.id,
            rim: (p: number[]) => {
              const d = sub(p, sec.c);
              return (
                box(
                  L / 2 - dot(d, sec.f) - hole.at.aft,
                  dot(d, sec.r) - hole.at.starboard,
                  dot(d, sec.u) + H / 2 - hole.at.above,
                  along / 2,
                  across / 2,
                  tall / 2,
                ) < 0.8
              );
            },
          },
        ]
      : [];
  });

  /** True in the open part of a dock, or on one of its faces. */
  const inDock = (a: number, s: number, h: number) =>
    !!w.well &&
    a > w.well.open &&
    Math.abs(s) < w.well.width / 2 + 0.6 &&
    h > w.well.floor - 0.6;

  /** The share of the daylight that reaches p: less inside the hull, unless the deck there has fallen in. */
  function daylight(p: number[]): number {
    const [a, s, h] = coords(p);
    if (outline(a, s, h) > -0.5 || inDock(a, s, h)) return 1;
    return 0.3 + 0.6 * Math.min(1, sectionAt(a).collapse);
  }

  /** True on the outer face of the plating and on the deck, which the whole sea lights. */
  function skin(p: number[]): boolean {
    const [a, s, h] = coords(p),
      o = outline(a, s, h);
    // A solid-shaded hull counts its bottom too: rolled over, it is in plain view.
    return (
      (o > -0.45 && o < 0.7 && (!!w.solidShading || h > 0.8)) ||
      (o < 0 && inDock(a, s, h))
    );
  }

  /** True when the surface normal at p faces outward from the hull (not inward into a hold). */
  function outward(p: number[], n: number[]): boolean {
    let best = sections[0],
      least = Infinity;
    for (const sec of sections) {
      const d = sub(p, sec.c),
        a = L / 2 - dot(d, sec.f),
        outside = Math.max(sec.a0 - a, a - Math.min(sec.a1, L), 0);
      if (outside < least) {
        least = outside;
        best = sec;
      }
    }
    const d = sub(p, best.c),
      a = L / 2 - dot(d, best.f),
      s = dot(d, best.r),
      h = dot(d, best.u) + H / 2;
    const ns = dot(n, best.r),
      nu = dot(n, best.u),
      nf = dot(n, best.f);
    if (h > deck(a) - 1.2 && nu > 0.25) return true;
    if (w.solidShading && h < 2.5 && nu < -0.25) return true;
    if (Math.abs(s) > halfAt(a, h) - 1.2 && s * ns > 0.25) return true;
    if (a < 3 && nf > 0.25) return true;
    if (a > L - 3 && -nf > 0.25) return true;
    return false;
  }

  /** Returns 2 for truck body metal (cargo surface) at p, or 0 for ordinary hull/terrain. */
  const truckParts = (w.parts ?? []).filter((p) => p.kind === "truck");
  const truckSolids = truckParts.length
    ? solids.filter((s) => truckParts.some((p) => p.id === s.id))
    : [];
  function cargoAt(x: number, y: number, z: number): number {
    for (let i = 0; i < truckSolids.length; i++) {
      const s = truckSolids[i];
      if (
        x < s.lo[0] ||
        x > s.hi[0] ||
        y < s.lo[1] ||
        y > s.hi[1] ||
        z < s.lo[2] ||
        z > s.hi[2]
      )
        continue;
      if (s.sdf(x, y, z) < 0.45) return 2;
    }
    return 0;
  }

  let spheres: Float64Array | undefined;
  /** The middle and reach of a sphere round each tube, then round each slab, for nearest(). */
  const thinSpheres = (): Float64Array =>
    Float64Array.from([
      ...tubes.flatMap(({ a, b, radius }) => [
        (a[0] + b[0]) / 2,
        (a[1] + b[1]) / 2,
        (a[2] + b[2]) / 2,
        len(sub(b, a)) / 2 + radius,
      ]),
      ...slabs.flatMap((t) => [...t.o, t.hx + t.hz + 2 * Math.max(t.hy, 0.3)]),
    ]);
  return {
    holes: named,
    cargoAt,
    skin,
    outward,
    daylight,
    coords,
    edge,
    centre,
    bounds: all,
    bareFoot: !!w.bareFoot,
    /** Where the growth is kept low and dull, so that the gear it would bury is made out. */
    quiet: (w.parts ?? [])
      .filter((p) => p.kind === "gun-gear")
      .map((p) => place(p.at)),
    sections,
    solids,
    /** Boxes round the solid parts, when they are to stay though they stand only on thin decks. */
    fittings: w.keepFittings ? solids.slice(sections.length) : [],
    tubes,
    stops,
    slabs,
    walls,
    crisp: crisp.flatMap((c) => c.v),
    /** Stand-ins of the parts drawn as they are, by which they are measured. */
    crispStops: crisp.flatMap((c) => c.stops),
    glows,
    openings,
    routes,
    clearings,
    distance,
    /** Distance to the nearest stand-in for a thin part. */
    standIn: (x: number, y: number, z: number) =>
      walls.reduce(
        (d, s) => Math.min(d, slabDistance(s, x, y, z)),
        stops.reduce(
          (d, t) => Math.min(d, capsule(x, y, z, t.a, t.b, t.solid!)),
          1e3,
        ),
      ),
    /** True where a ray from (px, py, pz) along (vx, vy, vz) meets a thin wall or deck within `far` metres. */
    shadedXYZ,
    /** True where a ray from p along the unit vector v meets a thin wall or deck within `far` metres. */
    shaded: (p: number[], v: number[], far: number) =>
      shadedXYZ(p[0], p[1], p[2], v[0], v[1], v[2], far),
    /** The world position of a point given in ship or floor terms. */
    place,
    onShip,
    /** How thickly marine growth covers the hull (0..1). */
    overgrowth: w.overgrowth ?? 0.35,
    /** Share of the sunlit upper faces that large corals cover (0..1). */
    coralCover: w.coralCover ?? 0,
    /** How rusty red the exposed steel is (0..1). */
    rust: w.rust ?? 0.25,
    solidShading: w.solidShading ?? false,
    underGrowth: w.underGrowth ?? false,
    /** Which part of the wreck is nearest to p, and how far it is. */
    nearest(p: number[]): [string, number] {
      let id = "hull",
        d = 1e3;
      const px = p[0],
        py = p[1],
        pz = p[2];
      for (let i = 0; i < solids.length; i++) {
        const s = solids[i];
        // Non-hull solids have tight boxes: skip any that cannot beat d.
        if (i >= sections.length && d > 0) {
          const bx = Math.max(s.lo[0] - px, 0, px - s.hi[0]),
            by = Math.max(s.lo[1] - py, 0, py - s.hi[1]),
            bz = Math.max(s.lo[2] - pz, 0, pz - s.hi[2]);
          if (bx * bx + by * by + bz * bz >= d * d) continue;
        }
        const q = s.sdf(px, py, pz);
        if (q < d) [id, d] = [s.id, q];
      }
      // A thin part whose whole sphere is farther off than the best so far cannot be it.
      const at = (spheres ??= thinSpheres());
      for (let i = 0; i < at.length / 4; i++) {
        const x = px - at[i * 4],
          y = py - at[i * 4 + 1],
          z = pz - at[i * 4 + 2],
          far = Math.max(0, d + at[i * 4 + 3]);
        if (x * x + y * y + z * z > far * far) continue;
        const thin = i < tubes.length ? tubes[i] : slabs[i - tubes.length],
          q =
            "radius" in thin
              ? capsule(px, py, pz, thin.a, thin.b, thin.radius)
              : slabDistance(thin, px, py, pz) + 0.3 - thin.hy;
        if (q < d) [id, d] = [thin.id, q];
      }
      return [id, d];
    },
    /**
     * True where a ball of radius `r` round p stays out of the 2.5 m a diver swims through, from over every
     * hatch, and out of every doorway.
     */
    /**
     * How far round p there is neither a way through nor a clearing but those of the hatches. Less than 0 inside
     * one.
     */
    roomAt(p: number[]): number {
      let room = toRoute(p[0], p[1], p[2]) - 1.25;
      for (let i = hatches.length; i < clearings.length; i++) {
        const { c, r } = clearings[i];
        room = Math.min(
          room,
          hypot3(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - r,
        );
      }
      if (hatches.length) {
        const [a, s, h] = coords(p);
        for (const { at, size } of hatches) {
          const d = Math.max(
            Math.abs(a - at.aft) - size[0] / 2,
            Math.abs(s - at.starboard) - size[1] / 2,
            Math.abs(h - at.above) - (size[2] / 2 + 0.5),
          );
          if (d < room) room = d;
        }
      }
      return room;
    },
    /** With `roomy`, the ball is known to lie within what roomAt() gives. */
    keepsClear(p: number[], r: number, roomy = false): boolean {
      if (roomy && !doorways.length) return true;
      if (!roomy && toRoute(p[0], p[1], p[2]) < 1.25 + r) return false;
      const on = coords(p),
        [a, s, h] = on;
      if (!roomy) {
        for (const { at, size } of hatches)
          if (
            Math.abs(a - at.aft) < size[0] / 2 + r &&
            Math.abs(s - at.starboard) < size[1] / 2 + r &&
            Math.abs(h - at.above) < size[2] / 2 + 0.5 + r
          )
            return false;
        // The first of the clearings are the wide ones round the hatches, which the test above is closer about.
        for (let i = hatches.length; i < clearings.length; i++) {
          const c = clearings[i],
            off = sub(p, c.c);
          if (dot(off, off) < (c.r + r) ** 2) return false;
        }
      }
      for (const across of doorways) if (across(p, r, on)) return false;
      return true;
    },
    /** True where a point of the ship is exposed enough to bear growth. */
    mayGrow(p: number[]): boolean {
      if (toRoute(p[0], p[1], p[2]) <= 2) return false;
      for (const c of clearings) {
        const off = sub(p, c.c);
        if (dot(off, off) < c.r * c.r) return false;
      }
      const on = coords(p);
      return !doorways.some((across) => across(p, 0.35, on));
    },
  };
}
