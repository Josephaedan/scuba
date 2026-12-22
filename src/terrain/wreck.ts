// A sunken ship, built from the data of a `wreck` terrain piece. Pure: it gives the distance from any point to the
// ship, and lists the thin parts to draw as extra mesh. It draws no numbers from the random stream, so it cannot
// change the look of anything else.
//
// The ship is described upright, in its own coordinates: `aft` metres back from the bow, `starboard` metres to the
// right of the centreline and `above` metres over the keel. It is then turned to its heading, rolled by its lean
// and set down with its lowest side at `bottom`.
import type { Wreck } from "../config/parse";
import { vn } from "../maths/noise";
import { clamp, ss } from "../maths/util";
import { add, cross, dot, len, norm, sub } from "../maths/vec";
import type { Vec3 } from "../maths/types";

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
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) +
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
    Math.hypot(Math.max(qa, 0), Math.max(qr, 0)) + Math.min(Math.max(qa, qr), 0)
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
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - r;
}
const toBox = (lo: Vec3, hi: Vec3, x: number, y: number, z: number) =>
  Math.hypot(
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

/** `floorY` is the height of the sea floor, for the parts that lie on it. */
export function createWreck(
  w: Wreck,
  floorY: (x: number, z: number) => number,
) {
  const L = w.length,
    B = w.beam,
    H = w.hullDepth,
    T = w.plate ?? 1,
    collapse = w.collapse ?? 0;
  // The counter overhangs the rudder, and ends just short of the full length.
  const LH = L - 1,
    BOW = 0.22 * L,
    STERN = 0.14 * L;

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
  const halfBeam = (a: number) => {
    let k = 1;
    if (a < BOW) {
      // Comes to a point at the stem, full a little way aft.
      const t = Math.max(a, 0) / BOW;
      k = 1 - (1 - t) ** 2;
    } else if (a > LH - STERN) k = 1 - 0.5 * ((a - LH + STERN) / STERN) ** 3;
    return Math.max(0.5, (B / 2) * k);
  };
  // The keel sweeps up under the stern, leaving room below for the rudder.
  const keel = (a: number) => 0.72 * H * ss(LH - 13, LH - 5, a);
  // A raised forecastle and poop.
  const deck = (a: number) =>
    H +
    2.2 * (1 - ss(0.13 * L, 0.13 * L + 4, a)) +
    1.6 * ss(0.87 * L, 0.87 * L + 4, a);
  /** How far aft of the stem head the stem has curved back, this high over the keel: most at the forefoot. */
  const rake = (h: number) => 0.09 * L * (1 - clamp(h / H, 0, 1)) ** 2;
  /** Distance outside the hull's outline, never too large where it tapers. */
  function outline(a: number, s: number, h: number): number {
    const stem = rake(h),
      low = keel(a),
      high = deck(a),
      // Aft, the sides draw in towards the keel.
      pinch =
        0.65 *
        clamp((a - LH + 18) / 12, 0, 1) *
        (1 - clamp((h - low) / (high - low), 0, 1)) ** 2,
      half = halfBeam(a - stem) * (1 - pinch),
      mid = (low + high) / 2,
      tall = (high - low) / 2,
      bilge = h < mid ? Math.min(2.4, half * 0.8, tall * 0.8) : 0.2;
    const qs = Math.abs(s) - half + bilge,
      qh = Math.abs(h - mid) - tall + bilge;
    const across =
      Math.hypot(Math.max(qs, 0), Math.max(qh, 0)) +
      Math.min(Math.max(qs, qh), 0) -
      bilge;
    const tapers = a < BOW + 2 || a > LH - 20;
    // The stem's curve is steep, so its distance is taken short.
    return Math.max(across * (tapers ? 0.72 : 1), (stem - a) * 0.45, a - LH);
  }

  /** The bulwark: a wall standing above the edge of the deck all the way round, which draws the ship's line. */
  function bulwark(a: number, s: number, h: number): number {
    const tapers = a < BOW + 2 || a > LH - 16,
      stem = rake(h),
      plan = Math.max(
        (Math.abs(s) - halfBeam(a - stem)) * (tapers ? 0.72 : 1),
        (stem - a) * 0.45,
        a - LH,
      ),
      top = deck(a);
    return Math.max(plan, -(plan + 0.9), h - top - 1.2, top - 1 - h);
  }

  const holes = w.holes ?? [];
  /** Cuts the listed openings out of a solid at ship coordinates. */
  function cut(d: number, a: number, s: number, h: number): number {
    for (const hole of holes) {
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
          -(q + (hole.rim ? 0 : 0.55 * vn(a * 0.9, s * 0.9, h * 0.9))),
        );
    }
    return d;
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
      if (d > 2) return d;
      if (sec.collapse > 0) {
        const top = deck(a) - T - 0.6 - h,
          port = s - (-halfBeam(a) + T + 0.6),
          region = Math.min(top, port);
        if (-region > d)
          d = Math.max(d, -Math.max(region, fallen(sec.collapse, a, s, h)));
      }
      d = cut(d, a, s, h);
      // Deck beams stay where the plating has gone, so the openings show the ship's framing.
      if (sec.collapse > 0 && a > 9 && a < LH - 8) {
        const along = Math.abs((((a % 4.4) + 4.4) % 4.4) - 2.2) - 0.45;
        const beam = Math.max(
          along,
          Math.abs(h - deck(a) + 0.5) - 0.45,
          Math.abs(s) - halfBeam(a) + 0.4,
        );
        // Some have broken away.
        if (beam < d && vn(Math.floor(a / 4.4) * 3.7, s * 0.25, 2.5) < 0.42)
          d = beam;
      }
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
      // Coamings: added after the crust, so that their lines stay straight.
      for (const hole of hatches) {
        const da = Math.abs(a - hole.at.aft) - hole.size[0] / 2,
          ds = Math.abs(s - hole.at.starboard) - hole.size[1] / 2,
          out = Math.max(da, ds);
        if (out > 3) continue;
        const rim = Math.max(
          out - 0.8,
          -out,
          h - deck(a) - 1.1,
          deck(a) - 0.5 - h,
        );
        if (rim < d && vn(a * 0.45, s * 0.45, 4.2) < 0.72) d = rim;
      }
      // Beams and torn edges are broken back where a diver goes through.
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
  /** Distance to the nearest route's centre line. */
  const toRoute = (x: number, y: number, z: number) =>
    routes.reduce(
      (d, r) =>
        r.points.reduce(
          (e, b, i) =>
            i ? Math.min(e, capsule(x, y, z, r.points[i - 1], b, 0)) : e,
          d,
        ),
      1e3,
    );
  /** How far from a route's centre line the hull is broken back, so that it swims 2.5 m wide or more. */
  const PASSAGE = 1.85;

  /* ---------- the pieces ---------- */
  const solids: Solid[] = sections.map((sec) => {
    const corners: Vec3[] = [];
    for (const a of [sec.a0, Math.min(sec.a1, LH)])
      for (const s of [-B / 2, B / 2])
        for (const h of [0, H + 2.2])
          corners.push(
            add(add(add(sec.c, sec.f, L / 2 - a), sec.r, s), sec.u, h - H / 2),
          );
    return { id: "hull", ...around(corners, 2), sdf: hull(sec) };
  });
  const tubes: Tube[] = [];
  const openings: Opening[] = [];
  /** Spheres where nothing grows, so that the ways through stay open. */
  const clearings: { c: Vec3; r: number }[] = [];

  for (const { at, size } of hatches)
    clearings.push({
      c: onShip(at.aft, at.starboard, deck(at.aft)),
      r: Math.max(size[0], size[1]) / 2 + 1.6,
    });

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
      for (const [ds, dh] of [
        [-1.4, -1],
        [-1.4, 1.4],
        [-3, 0.4],
      ])
        d = Math.max(
          d,
          0.55 -
            Math.hypot(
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
    clearings.push({
      c: place(at),
      r: Math.max(door.width, door.height) + 0.6,
    });
  }

  /** A house on deck: a hollow box, partly fallen in. `at` is the middle of its floor. */
  function deckhouse(p: Part, fr: Frame) {
    if ((p.decks ?? 1) > 1) return bridge(p, fr);
    const [along, across, tall] = p.size ?? [10, 10, 3];
    const at = "aft" in p.at ? p.at : undefined;
    local(p.id, fr, Math.hypot(along, across, tall * 2) / 2 + 2, (l, up, v) => {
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
   * A bridge: stacked storeys under thin decks that overhang them, with rows of windows, doorways through the
   * lowest, one upper corner gone and a bent rail along each forward edge.
   */
  function bridge(p: Part, fr: Frame) {
    const [along, across, tall] = p.size ?? [15, 13, 4.5];
    const at = "aft" in p.at ? p.at : undefined;
    const storeys: {
      long: number;
      wide: number;
      base: number;
      high: number;
    }[] = [];
    for (let k = 0, base = 0; k < p.decks!; k++) {
      const high = k ? 3.3 : tall;
      storeys.push({
        long: along * (1 - 0.23 * k),
        wide: across * (1 - 0.23 * k),
        base,
        high,
      });
      base += high;
    }
    const top = storeys[storeys.length - 1],
      height = top.base + top.high;
    /** How far into a row of openings, one every 2.6 m, from the middle of the nearest. */
    const row = (x: number) => (((x % 2.6) + 2.6) % 2.6) - 1.3;
    local(
      p.id,
      fr,
      Math.hypot(along, across, height * 2) / 2 + 3,
      (l, up, v) => {
        let d = 1e3;
        for (const [k, { long, wide, base, high }] of storeys.entries()) {
          const mid = base + high / 2;
          // The deck over it, wider than its walls.
          d = Math.min(
            d,
            box(l, up - base - high, v, long / 2 + 1.1, 0.4, wide / 2 + 1.1),
          );
          // The lowest storey's walls run a little way down, so that its own bottom is never the floor inside.
          const sunk = k ? 0 : 1.5;
          const o = box(
            l,
            up - mid + sunk,
            v,
            long / 2,
            high / 2 + sunk,
            wide / 2,
          );
          let wall = Math.max(o, -(o + 0.8));
          if (!k) wall = Math.max(wall, -0.4 - up);
          if (wall < 2) {
            const sill = up - base - (k ? 1.7 : 2.6);
            // Windows along the sides, and across the front and back.
            if (Math.abs(l) < long / 2 - 1)
              wall = Math.max(
                wall,
                -box(row(l), sill, Math.abs(v) - wide / 2, 0.7, 0.75, 1.3),
              );
            if (Math.abs(v) < wide / 2 - 1 && (k || Math.abs(v) > 3))
              wall = Math.max(
                wall,
                -box(Math.abs(l) - long / 2, sill, row(v), 1.3, 0.75, 0.7),
              );
            // Two doorways: one right through the lowest storey, one beside it in the front.
            if (!k) {
              wall = Math.max(
                wall,
                -box(Math.abs(l) - long / 2, up - 2, v, 4.5, 2.3, 2.3),
                -box(l - long / 2, up - 1.6, v - wide / 2 + 2.4, 1.5, 1.7, 1),
              );
            }
          }
          d = Math.min(d, wall);
        }
        if (d > 2) return d;
        // The upper forward corner has fallen away.
        const lost = box(
          l - storeys[1].long / 2 - 1,
          up - height,
          v + storeys[1].wide / 2 + 1,
          4,
          height - storeys[1].base - 0.8,
          4,
        );
        d = Math.max(d, -(lost + 0.9 * vn(l * 0.7, up * 0.7, v * 0.7)));
        if (d < 1) d -= 0.1 * Math.max(0, vn(l * 1.15, up * 1.15, v * 1.15));
        // The ship's holes go through its houses too.
        if (at) d = cut(d, at.aft - l, at.starboard + v, at.above + up);
        return d;
      },
    );
    clearings.push({
      c: point(fr, 0, height / 2, 0),
      r: Math.hypot(along, across, height) / 2 + 1,
    });
    // Rails along the forward edge of each deck. Towards one side they are bent down and outwards.
    for (const [k, { long, wide, base, high }] of storeys.entries()) {
      const half = wide / 2 + 0.8,
        posts = Math.round((half * 2) / 2.2);
      const head = (i: number): Vec3 => {
        const v = -half + (i / posts) * half * 2,
          bent = k === 0 ? Math.max(0, 1 - Math.abs(v - half * 0.45) / 3) : 0;
        return point(
          fr,
          long / 2 + 0.8 + 2.2 * bent,
          base + high + 1.6 - 1.7 * bent,
          v,
        );
      };
      for (let i = 0; i <= posts; i++) {
        const v = -half + (i / posts) * half * 2;
        // The top deck's rail is gone where the corner is.
        if (k && v < -half * 0.3) continue;
        tubes.push({
          id: p.id,
          a: point(fr, long / 2 + 0.8, base + high, v),
          b: head(i),
          radius: 0.14,
        });
        if (i < posts)
          tubes.push({
            id: p.id,
            a: head(i),
            b: head(i + 1),
            radius: 0.17,
            solid: 0.35,
          });
      }
    }
  }

  /** A flat blade on a post under the counter. `at` is the middle of the blade, and the gap is above it. */
  function rudder(p: Part, fr: Frame) {
    const [long, thick, tall] = p.size ?? [5, 1, 4];
    local(p.id, fr, long + tall + 4, (l, up, v) =>
      Math.min(
        box(l, up, v, long / 2, tall / 2, thick / 2),
        // The post runs up into the hull.
        cylinder(up - 2, Math.hypot(l + long / 2, v), tall / 2 + 2, 0.55),
      ),
    );
    openings.push({
      id: p.id,
      from: point(fr, 0.6, tall / 2 + 1.85, -5),
      to: point(fr, 0.6, tall / 2 + 1.85, 5),
    });
    clearings.push({ c: point(fr, 0.6, tall / 2 + 1.85, 0), r: tall });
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
      tubes.push({ id: p.id, a: foot, b: head, radius: 0.08 });
      if (i < posts)
        tubes.push({
          id: p.id,
          a: head,
          b: add(head, sub(b, a), 1 / posts),
          radius: 0.09,
          solid: 0.3,
        });
    }
  }

  /** A chain from `at`, hanging down to the floor and running out along it to `to`. */
  function chain(p: Part) {
    const a = place(p.at),
      b = place(p.to ?? p.at),
      length = Math.hypot(b[0] - a[0], b[2] - a[2]) + Math.abs(b[1] - a[1]),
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

  function gun(p: Part, fr: Frame) {
    const long = p.size?.[0] ?? 5;
    local(p.id, fr, 3.5, (l, up, v) =>
      Math.min(
        cylinder(up - 0.55, Math.hypot(l, v), 0.55, 1.3),
        box(l - 0.45, up - 1.9, v, 0.45, 0.95, 1.25),
        box(l + 0.7, up - 1.75, v, 0.8, 0.55, 0.6),
      ),
    );
    tubes.push({
      id: p.id,
      a: point(fr, 0.5, 1.8, 0),
      b: point(fr, long, 2.2, 0),
      radius: p.radius ?? 0.28,
      solid: 0.45,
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
    const fr = frameAt(p);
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
      case "boom":
        thin(p, p.radius ?? 0.38, (p.radius ?? 0.38) + 0.12);
        break;
      case "column":
        // Thick enough for the field itself, so it is meshed with the hull.
        {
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
      case "boiler": {
        const [long, wide] = p.size ?? [6, 4.4],
          radius = wide / 2;
        local(p.id, fr, long / 2 + radius + 1, (l, up, v) => {
          const out = Math.hypot(up, v);
          let d = cylinder(l, out, long / 2, radius);
          // Furnace mouths in the forward end, and valves on top.
          for (const x of [-radius * 0.45, radius * 0.45])
            d = Math.max(
              d,
              -cylinder(
                l - long / 2,
                Math.hypot(up + radius * 0.3, v - x),
                1.2,
                0.6,
              ),
            );
          for (const x of [-long * 0.25, long * 0.2])
            d = Math.min(d, Math.hypot(l - x, up - radius - 0.2, v) - 0.55);
          // Riveted bands.
          return Math.min(
            d,
            cylinder(Math.abs(l) - long * 0.3, out, 0.3, radius + 0.2),
          );
        });
        break;
      }
      case "winch": {
        const [long, wide, tall] = p.size ?? [2.6, 3.4, 1.8],
          radius = tall / 2;
        local(p.id, fr, long + wide + tall, (l, up, v) => {
          const out = Math.hypot(l, up - radius - 0.5);
          return Math.min(
            box(l, up - 0.4, v, long / 2, 0.45, wide / 2),
            cylinder(v, out, wide / 2, radius * 0.65),
            cylinder(Math.abs(v) - wide * 0.42, out, 0.45, radius),
          );
        });
        break;
      }
      case "drum": {
        // A cable drum lying on its side: a core between ribbed flanges, its axis across the frame.
        const [wide, , tall] = p.size ?? [4, 4, 3.6],
          radius = tall / 2;
        local(p.id, fr, wide + tall, (l, up, v) => {
          const out = Math.hypot(l, up);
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
      case "bollard": {
        const tall = p.size?.[2] ?? 1.2;
        local(p.id, fr, 3 + tall, (l, up, v) =>
          Math.min(
            box(l, up - 0.2, v, 0.8, 0.45, 1.4),
            cylinder(
              up - tall / 2,
              Math.hypot(l, Math.abs(v) - 0.75),
              tall / 2 + 0.3,
              0.5,
            ),
            cylinder(
              up - tall - 0.2,
              Math.hypot(l, Math.abs(v) - 0.75),
              0.25,
              0.75,
            ),
          ),
        );
        break;
      }
      case "gear": {
        const radius = (p.size?.[0] ?? 3.4) / 2;
        local(p.id, fr, radius + 2, (l, up, v) => {
          const out = Math.hypot(l, v),
            teeth = 0.18 * Math.max(0, Math.cos(Math.atan2(v, l) * 16));
          return Math.min(
            Math.hypot(out - radius + 0.3, up - 0.5) - 0.5 - teeth,
            cylinder(up - 0.5, out, 0.55, radius * 0.3),
            box(l, up - 0.5, v, radius - 0.3, 0.45, 0.45),
            box(l, up - 0.5, v, 0.45, 0.45, radius - 0.3),
          );
        });
        break;
      }
    }
  }

  const stops = tubes.filter((t) => t.solid);
  const all = around(
    [
      ...solids.flatMap((s) => [s.lo, s.hi]),
      ...tubes.flatMap((t) => [t.a, t.b]),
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
    if (d < 1.2)
      d =
        (d -
          // Lumps along the edges.
          0.14 * edge([x, y, z]) * Math.max(0, vn(x * 1.3, y * 1.3, z * 1.3)) -
          0.11 -
          0.13 * vn(x * 0.9, y * 0.9, z * 0.9) -
          0.06 * vn(x * 2.3, y * 2.3, z * 2.3)) *
        0.9;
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
      if (a < sec.a0 - 2 || a > Math.min(sec.a1, LH) + 2) continue;
      const off = Math.hypot(Math.abs(s) - halfBeam(a), h - deck(a));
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
      const d = sub(p, sec.c),
        a = L / 2 - dot(d, sec.f),
        outside = Math.max(sec.a0 - a, a - Math.min(sec.a1, L), 0);
      if (outside < least) {
        least = outside;
        best = [a, dot(d, sec.r), dot(d, sec.u) + H / 2];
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

  return {
    holes: named,
    coords,
    edge,
    centre,
    bounds: all,
    sections,
    solids,
    tubes,
    stops,
    openings,
    routes,
    clearings,
    distance,
    /** Distance to the nearest stand-in for a thin part. */
    standIn: (x: number, y: number, z: number) =>
      stops.reduce(
        (d, t) => Math.min(d, capsule(x, y, z, t.a, t.b, t.solid!)),
        1e3,
      ),
    /** The world position of a point given in ship or floor terms. */
    place,
    onShip,
    /** Which part of the wreck is nearest to p, and how far it is. */
    nearest(p: number[]): [string, number] {
      let id = "hull",
        d = 1e3;
      for (const s of solids) {
        const q = s.sdf(p[0], p[1], p[2]);
        if (q < d) [id, d] = [s.id, q];
      }
      for (const t of tubes) {
        const q = capsule(p[0], p[1], p[2], t.a, t.b, t.radius);
        if (q < d) [id, d] = [t.id, q];
      }
      return [id, d];
    },
    /** True where a point of the ship is exposed enough to bear growth. */
    mayGrow: (p: number[]) =>
      toRoute(p[0], p[1], p[2]) > 2 &&
      !clearings.some((c) => dot(sub(p, c.c), sub(p, c.c)) < c.r * c.r),
  };
}
