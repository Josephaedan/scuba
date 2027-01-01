// Measures a built wreck site: every number here is read off the surface mesh and the distance field, never off
// the site file. scripts/accuracy.mjs writes them beside the researched values, and the tests check them.
import { hypot2, hypot3 } from "../maths/hypot";
import type { Terrain } from "./mesh";
import { MATERIAL } from "./mesh";

export interface Spread {
  /** Shallowest, middle and deepest depth, m, and how many mesh vertices they come from. */
  min: number;
  median: number;
  max: number;
  count: number;
}

export interface Measurements {
  /** Compass direction of the bow, degrees. */
  heading: number;
  /**
   * End to end as it lies, the lengths of the separate pieces of hull added up, and the widest open water seen
   * from the side across a break (less than the break where torn edges overlap).
   */
  overallLength: number;
  gap: number;
  hullLength: number;
  beam: number;
  hullDepth: number;
  /** Degrees from upright, and the side it has rolled onto. */
  lean: number;
  leanTo: "starboard" | "port";
  shallowest: number;
  deepest: number;
  /** The floor beside the wreck: degrees below level and the compass direction it falls. */
  slopeSeaward: number;
  slopeShoreward: number;
  slopeBearing: number;
  /** Metres from the highest point of the wreck, up the slope, to the waterline. */
  shore: number;
  parts: Record<string, Spread>;
  /** Width of the narrowest place on each way through, m. */
  clearances: Record<string, number>;
}

const DEG = 180 / Math.PI;
const bearingOf = (x: number, z: number) =>
  (Math.atan2(x, -z) * DEG + 360) % 360;
const middle = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  return s[s.length >> 1];
};
const spread = (depths: number[]): Spread => ({
  min: depths.reduce((a, b) => Math.min(a, b), Infinity),
  median: middle(depths),
  max: depths.reduce((a, b) => Math.max(a, b), -Infinity),
  count: depths.length,
});

export function measure(T: Terrain): Measurements {
  const { V, I, reefN, field } = T,
    ship = field.ships[0];
  const point = (i: number) => [V[i * 8], V[i * 8 + 1], V[i * 8 + 2]];
  // which part each point belongs to takes most of the time here, and is asked for twice
  const found: [string, number][] = [];
  const partAt = (i: number) => (found[i] ??= ship.nearest(point(i)));
  const isWreck = (i: number) =>
    hypot3(V[i * 8 + 3], V[i * 8 + 4], V[i * 8 + 5]) > MATERIAL.wreck - 0.5;

  /* ---------- the hull: the large connected pieces of wreck surface ---------- */
  const count = V.length / 8,
    parent = new Int32Array(count).map((_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const sand = reefN + 101 * 101; // thin parts come after the coarse sand sheet, and are left out here
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
    if (a >= reefN || !isWreck(a) || !isWreck(b) || !isWreck(c)) continue;
    parent[root(b)] = root(a);
    parent[root(c)] = root(a);
  }
  const sizes = new Map<number, number>();
  for (let i = 0; i < reefN; i++)
    if (isWreck(i)) sizes.set(root(i), (sizes.get(root(i)) ?? 0) + 1);
  const big = Math.max(...sizes.values());
  const hull: number[][] = [];
  for (let i = 0; i < reefN; i++)
    if (isWreck(i) && sizes.get(root(i))! > 0.1 * big) hull.push(point(i));

  /* ---------- its axis, ends and length ---------- */
  const mean = [0, 2].map(
    (k) => hull.reduce((a, p) => a + p[k], 0) / hull.length,
  );
  let xx = 0,
    zz = 0,
    xz = 0;
  for (const p of hull) {
    const x = p[0] - mean[0],
      z = p[2] - mean[1];
    xx += x * x;
    zz += z * z;
    xz += x * z;
  }
  const turn = 0.5 * Math.atan2(2 * xz, xx - zz);
  let ax = [Math.cos(turn), Math.sin(turn)];
  const along = (p: number[]) =>
    (p[0] - mean[0]) * ax[0] + (p[2] - mean[1]) * ax[1];
  const ends = () => {
    let lo = Infinity,
      hi = -Infinity;
    for (const p of hull) {
      lo = Math.min(lo, along(p));
      hi = Math.max(hi, along(p));
    }
    return [lo, hi];
  };
  // The bow is the narrower end (measured by cross-section area so a rolled stern does not look wider).
  {
    const [lo, hi] = ends();
    const perp = [-ax[1], ax[0]];
    const girth = (from: number, to: number) => {
      let lowY = Infinity,
        highY = -Infinity,
        lowR = Infinity,
        highR = -Infinity;
      for (const p of hull) {
        const a = along(p);
        if (a < from || a > to) continue;
        const r = (p[0] - mean[0]) * perp[0] + (p[2] - mean[1]) * perp[1];
        lowY = Math.min(lowY, p[1]);
        highY = Math.max(highY, p[1]);
        lowR = Math.min(lowR, r);
        highR = Math.max(highR, r);
      }
      return (highY - lowY) * (highR - lowR);
    };
    const length = hi - lo;
    const atHi = girth(hi - 0.07 * length, hi - 0.05 * length),
      atLo = girth(lo + 0.05 * length, lo + 0.07 * length);
    if (atLo < atHi) ax = [-ax[0], -ax[1]];
  }
  const [aft, fore] = ends(),
    overallLength = fore - aft;
  const filled = new Uint8Array(Math.ceil(overallLength / 0.5) + 1);
  for (const p of hull) filled[Math.floor((along(p) - aft) / 0.5)] = 1;
  let gap = 0,
    run = 0;
  for (const f of filled) {
    run = f ? 0 : run + 0.5;
    gap = Math.max(gap, run);
  }
  // What stands on the hull or hangs from it, such as a bridge or a chain, is not part of its size or its lie.
  const own = new Uint8Array(reefN);
  for (let i = 0; i < reefN; i++)
    if (isWreck(i) && sizes.get(root(i))! > 0.1 * big)
      own[i] = partAt(i)[0] === "hull" ? 1 : 0;
  // Each separate piece of hull from end to end, leaving out any that lies wholly beside another.
  const span = new Map<number, [number, number]>();
  for (let i = 0; i < reefN; i++) {
    if (!own[i]) continue;
    const a = along(point(i)),
      s = span.get(root(i)) ?? [a, a];
    span.set(root(i), [Math.min(s[0], a), Math.max(s[1], a)]);
  }
  const spans = [...span.values()];
  const hullLength = spans
    .filter(
      (s, i) =>
        !spans.some((o, j) => j !== i && o[0] <= s[0] + 1 && o[1] >= s[1] - 1),
    )
    .reduce((total, [from, to]) => total + to - from, 0);
  const heading = bearingOf(ax[0], ax[1]);
  // Starboard is a quarter turn clockwise from the bow.
  const right = [-ax[1], ax[0]];

  /* ---------- cross-sections: the smallest rectangle round each ---------- */
  const beams: number[] = [],
    depths: number[] = [],
    leans: number[] = [];
  const centres: number[] = [];
  const plain: number[][] = [];
  for (let i = 0; i < reefN; i++) if (own[i]) plain.push(point(i));
  for (let s = 0.22; s <= 0.8; s += 0.03) {
    const at = aft + s * overallLength;
    const slice = plain
      .filter((p) => Math.abs(along(p) - at) < 0.8)
      .map((p) => [
        (p[0] - mean[0]) * right[0] + (p[2] - mean[1]) * right[1],
        p[1],
      ]);
    if (slice.length < 50) continue;
    let best = { area: Infinity, long: 0, short: 0, angle: 0, v0: 0, v1: 0 };
    for (let deg = 0; deg < 180; deg++) {
      const c = Math.cos(deg / DEG),
        n = Math.sin(deg / DEG);
      let u0 = Infinity,
        u1 = -Infinity,
        v0 = Infinity,
        v1 = -Infinity;
      for (const [x, y] of slice) {
        const u = x * c + y * n,
          v = y * c - x * n;
        u0 = Math.min(u0, u);
        u1 = Math.max(u1, u);
        v0 = Math.min(v0, v);
        v1 = Math.max(v1, v);
      }
      const du = u1 - u0,
        dv = v1 - v0;
      // Keep the rectangle whose long side is at `deg`.
      if (du < dv || du * dv >= best.area) continue;
      best = { area: du * dv, long: du, short: dv, angle: deg, v0, v1 };
    }
    beams.push(best.long);
    const c = Math.cos(best.angle / DEG),
      n = Math.sin(best.angle / DEG);
    depths.push(best.short);
    leans.push(best.angle);
    const u = slice.reduce((t, [x, y]) => t + x * c + y * n, 0) / slice.length;
    centres.push(u * c - ((best.v0 + best.v1) / 2) * n);
  }

  // Masts, houses and rails stand out from the deck, and nothing stands out from the keel.
  const axisAt = middle(centres),
    far = middle(depths) / 2 + 1.5;
  let toStarboard = 0;
  for (let i = 0; i < count; i++) {
    if (!isWreck(i)) continue;
    const p = point(i);
    // Only well clear of the floor, where wreckage lies on both sides.
    if (
      along(p) < aft ||
      along(p) > fore ||
      field.floorHeight(p[0], p[2]) > p[1] - 5
    )
      continue;
    const off =
      (p[0] - mean[0]) * right[0] + (p[2] - mean[1]) * right[1] - axisAt;
    if (Math.abs(off) > far) toStarboard += Math.sign(off);
  }

  // Upright or nearly, the rectangle gives the lean. On its side it cannot tell a deck tipped a little up from
  // one tipped as far down, and the side the deck faces settles that.
  const tilt = middle(leans.map((a) => Math.min(a, 180 - a))),
    leaning =
      tilt > 45
        ? middle(leans.map((a) => (toStarboard > 0 ? 180 - a : a)))
        : tilt;

  /* ---------- depths ---------- */
  const all: number[] = [];
  const parts: Record<string, number[]> = {};
  for (let i = 0; i < count; i++) {
    if ((i >= reefN && i < sand) || !isWreck(i)) continue;
    const p = point(i),
      depth = -p[1];
    const [id, d] = partAt(i);
    // A line run up to the surface is made fast to the wreck, not part of her.
    if (id === "mooring-line") continue;
    all.push(depth);
    if (id !== "hull" && d < 0.6) (parts[id] ||= []).push(depth);
  }
  // parts that are sheets and rods of their own are not solids: measured by what stops a diver
  for (const t of ship.crispStops) (parts[t.id] ||= []).push(-t.a[1], -t.b[1]);
  // Openings in the hull that have a name: the rim round each.
  for (const hole of ship.holes) {
    const rim = hull.filter(hole.rim).map((p) => -p[1]);
    if (rim.length) parts[hole.id] = rim;
  }

  /* ---------- the sea floor ---------- */
  /** Depth of the first solid thing under (x, z), found in the field. */
  const floor = (x: number, z: number) => {
    let y = -0.6;
    while (y > -60) {
      const d = field.distance([x, y, z]);
      if (d < 0.001) break;
      y -= Math.max(0.02, d * 0.5);
    }
    return -y;
  };
  /** Least-squares plane through the floor beside the hull, between two distances to starboard of its axis. */
  const fit = (from: number, to: number) => {
    let n = 0,
      sx = 0,
      sz = 0,
      sd = 0;
    const pts: number[][] = [];
    for (let a = aft + 5; a < fore - 5; a += 3)
      for (let w = from; w <= to; w += 1.5) {
        const x = mean[0] + ax[0] * a + right[0] * w,
          z = mean[1] + ax[1] * a + right[1] * w;
        // Something standing on the floor is not the floor.
        const depth = floor(x, z);
        // Something standing on the floor, or the flat deep bed past the slope, is not the slope.
        if (ship.distance(x, -depth, z) < 1 || depth >= -field.sand - 0.5)
          continue;
        pts.push([x, z, depth]);
        n++;
        sx += x;
        sz += z;
        sd += depth;
      }
    let a = 0,
      b = 0,
      c = 0,
      p = 0,
      q = 0;
    for (const [x, z, d] of pts) {
      const u = x - sx / n,
        v = z - sz / n;
      a += u * u;
      b += u * v;
      c += v * v;
      p += u * (d - sd / n);
      q += v * (d - sd / n);
    }
    const det = a * c - b * b,
      gx = (c * p - b * q) / det,
      gz = (a * q - b * p) / det;
    return { angle: Math.atan(hypot2(gx, gz)) * DEG, gx, gz };
  };
  // Seaward is the side that falls away; try both and see which.
  const one = fit(18, 30),
    two = fit(-30, -18);
  const starboardIsDeeper = one.gx * right[0] + one.gz * right[1] > 0;
  const seaward = starboardIsDeeper ? one : two,
    shoreward = starboardIsDeeper ? two : one;

  const top = [...Array(reefN).keys()]
    .filter(isWreck)
    .reduce((a, b) => (V[b * 8 + 1] > V[a * 8 + 1] ? b : a));
  const up = [-seaward.gx, -seaward.gz].map(
    (g) => g / hypot2(seaward.gx, seaward.gz),
  );
  const [hx, , hz] = point(top);
  const bed = (x: number, z: number) => -field.floorHeight(x, z);
  let shore = 0;
  while (shore < 150 && bed(hx + up[0] * shore, hz + up[1] * shore) > 3)
    shore += 0.5;
  // The floor levels off into a shallow shelf, so carry the slope on to the surface.
  const at = bed(hx + up[0] * shore, hz + up[1] * shore),
    before = bed(hx + up[0] * (shore - 5), hz + up[1] * (shore - 5));
  shore += (at / Math.max(before - at, 0.1)) * 5;

  /* ---------- ways through ---------- */
  const clearances: Record<string, number> = {};
  const narrowest = (path: number[][]) => {
    let least = Infinity;
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]],
        steps = Math.ceil(hypot3(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.2);
      for (let k = 0; k <= steps; k++)
        least = Math.min(
          least,
          field.distance(a.map((x, j) => x + ((b[j] - x) * k) / steps)),
        );
    }
    return 2 * least;
  };
  for (const o of ship.openings) clearances[o.id] = narrowest([o.from, o.to]);
  for (const r of ship.routes) clearances[r.id] = narrowest(r.points);

  return {
    heading,
    overallLength,
    gap,
    hullLength,
    beam: middle(beams),
    hullDepth: middle(depths),
    lean: leaning,
    leanTo: toStarboard > 0 ? "starboard" : "port",
    ...(({ min, max }) => ({ shallowest: min, deepest: max }))(spread(all)),
    slopeSeaward: seaward.angle,
    slopeShoreward: shoreward.angle,
    slopeBearing: bearingOf(seaward.gx, seaward.gz),
    shore,
    parts: Object.fromEntries(
      Object.entries(parts).map(([id, d]) => [id, spread(d)]),
    ),
    clearances,
  };
}
