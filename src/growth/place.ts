// Growth placement: scatters corals, fans, anemones, hard coral, sun coral and turf over the reef by habitat.
import { hex } from "../maths/colour";
import { R } from "../maths/random";
import { rr } from "../maths/util";
import { add, norm } from "../maths/vec";
import { vn } from "../maths/noise";
import type { Terrain } from "../terrain/mesh";
import { grows, siteCoral, SOFT, speciesIndex, suits } from "./zoo";
import { fits } from "./wreck";
import type { Site } from "../config/parse";
import type { Habitat } from "./species";

/**
 * One placed piece of growth. Kind k: 0 soft coral, 1 sea fan, 2 anemone, 3 hard coral, 4 sun coral, 5 turf,
 * 6 the ones added since (growth/extras), which carry their species.
 */
export interface Growth {
  k: number;
  p: number[];
  r: number;
  s: number;
  u: number[];
  y: number;
  c: number[];
  l: number[];
  f: number;
  /** The reef mesh vertex it stands on, if it stands on one. */
  at?: number;
  /** How far the drawn rock under it moves: the coarse part's x, y, z, one spare, then the fine part's. */
  seat?: Float32Array;
  sp?: number;
  /** Its colour form, where that is not chosen from its place. */
  morph?: number;
  /** On a wreck: how far its colour is turned to the olive and tan of the crust round it, 0 to 1. */
  mute?: number;
  /** Multiplies its colour, for water or a clump that darkens it. */
  tint?: number[];
  /** Lies on the face it was placed on: `u` is that face's normal. */
  seated?: boolean;
  /** Not drawn from farther off than this, m. */
  within?: number;
}

/** A point on the reef: position, normal and the baked light there. */
export interface SurfacePoint {
  p: number[];
  n: number[];
  l: number[];
  i: number;
}

export interface Placement {
  inst: Growth[];
  vtx: () => SurfacePoint;
}

const listOf = (...c: string[]) => c.map(hex);
/** Colours of hard coral and of turf. Sun coral is green, or orange. */
export const HARD = listOf("#6a5530", "#4d5a30", "#735c40", "#5a3a2a"),
  SUNCORAL = listOf("#1f3a24", "#e8791c"),
  ANEMONE = listOf("#b9a06a", "#a98fc0"),
  TURF = listOf(
    "#7a6a34",
    "#5c6636",
    "#8a7440",
    "#4c5a4a",
    "#6a7c86",
    "#94804e",
    "#7a4c56",
    "#a8925a",
    "#3f5234",
  );

/** A surface point at random on the reef. */
export function placeGrowth(T: Terrain, site: Site): Placement {
  const { floorHeight: floorY, layered, ships } = T.field;
  const mix: NonNullable<Site["growth"]> = site.growth ?? {};
  /** How many of each kind to place, as the site asks. */
  const amount = [
    mix["soft-coral"],
    mix["sea-fan"],
    mix.anemone,
    mix["hard-coral"],
    mix["sun-coral"],
    mix.turf,
  ].map((m) => m ?? 1);
  // A wreck site shows no anemones or sun coral, and only part of its turf, so no time is spent looking for places
  // for the rest. Asking for more turf than fits is slow: every try for a full surface is wasted.
  if (ships.length) {
    amount[2] = amount[4] = 0;
    amount[5] *= 0.3;
    // A temperate wreck may want none of the loose tropical corals.
    if (
      site.terrain.pieces.some(
        (w) => w.type === "wreck" && w.looseCorals === false,
      )
    )
      amount[3] = 0;
  }
  const [soft, seaFan] = SOFT,
    purple = soft.data.morphs.map((m) => hex(m.polyp)),
    fans = seaFan.data.morphs.map((m) => hex(m.polyp));
  // Light chooses among the places too, unless the site keeps the prototype's. A wreck grows its own way.
  const byLight = site.growthLight !== false && !ships.length;
  // A species' depth, slope and light limits, from its data.
  const habitat = (h: Habitat, v: SurfacePoint): boolean =>
    v.n[1] > h.normalY[0] &&
    v.n[1] < h.normalY[1] &&
    v.p[1] < -h.minDepth &&
    (!byLight || suits(h, v.p, v.l[1]));
  const inst: Growth[] = [],
    hash = new Map<number, Growth[]>();
  // One number for each cubic metre. A wreck site makes millions of these lookups, too many to build text for.
  const key = (x: number, y: number, z: number) =>
    Math.floor(x) + 2048 + 4096 * (Math.floor(y) + 2048 + 4096 * Math.floor(z));
  const clear = (p: number[], r: number): boolean => {
    for (let x = -1; x < 2; x++)
      for (let y = -1; y < 2; y++)
        for (let z = -1; z < 2; z++) {
          const near = hash.get(key(p[0] + x, p[1] + y, p[2] + z));
          if (!near) continue;
          for (const o of near) {
            const dx = o.p[0] - p[0],
              dy = o.p[1] - p[1],
              dz = o.p[2] - p[2];
            if (Math.sqrt(dx * dx + dy * dy + dz * dz) < (r + o.r) * 0.62)
              return false;
          }
        }
    return true;
  };
  const tones = ["#6e4420", "#4e5020", "#94803e", "#5c3418"].map(hex);
  // By position, not by the random stream.
  const muted = (c: number[], p: number[]) => {
    const to = tones[Math.abs(Math.floor(p[0] * 7 + p[2] * 3 + p[1] * 5)) % 4];
    return c.map((x, i) => (x + (to[i] - x) * 0.92) * 0.72);
  };
  // The colour forms a wreck site records, by position and not by the random stream.
  // A soft coral or sea fan's kind is also its species' place in the list.
  const recorded = [0, 1].map((k) =>
    ships.length ? siteCoral(site, k)?.morphs : undefined,
  );
  const colour = (k: number, p: number[], c: number[]) => {
    const list = recorded[k];
    if (list) {
      const i = Math.floor(
        ((vn(p[0] * 5.7, p[1] * 5.7, p[2] * 5.7) + 1) / 2) * 97,
      );
      return hex(SOFT[k].data.morphs[list[i % list.length]].polyp);
    }
    // Growth on a wreck is muted toward the olive and tan of the crust it sits in.
    return ships.length ? muted(c, p) : c;
  };
  const vtx = () => {
    const i = Math.floor(R() * T.reefN) * 8,
      V = T.V;
    let n = [V[i + 3], V[i + 4], V[i + 5]];
    // Where the normal's length names the material, take the length back off.
    if (layered) n = norm(n);
    return {
      i: i / 8,
      p: [V[i], V[i + 1], V[i + 2]],
      n,
      l: [V[i + 6], V[i + 7]],
    };
  };
  const place = (
    k: number,
    want: number,
    size: number[],
    ok: (v: SurfacePoint) => boolean,
    up: (n: number[]) => number[],
    col: (p: number[]) => number[],
    flex: number,
  ) => {
    let c = 0;
    want = Math.round(want * amount[k]);
    for (let t = 0; t < want * 60 && c < want; t++) {
      const v = vtx();
      if (v.p[1] - floorY(v.p[0], v.p[2]) < 0.7 || !ok(v)) continue;
      // Ways through a wreck stay open.
      if (!ships.every((s) => s.mayGrow(v.p))) continue;
      // Corals and turf need light: the steel deep inside a wreck is bare but for its crust.
      if (ships.length && v.l[0] < 0.2) continue;
      const s = rr(size[0], size[1]),
        r = s * (k == 0 ? 0.27 : k == 5 ? 0.2 : 0.5);
      if (!clear(v.p, r)) continue;
      const o: Growth = {
        k,
        at: v.i,
        p: v.p,
        r,
        s,
        u: norm(up(v.n)),
        y: R() * 6.28,
        c: colour(k, v.p, col(v.p)),
        l: v.l,
        f: flex,
      };
      inst.push(o);
      const q = key(v.p[0], v.p[1], v.p[2]);
      hash.has(q) || hash.set(q, []);
      hash.get(q)!.push(o);
      c++;
    }
  };
  place(
    2,
    75,
    [0.7, 1.5],
    (v) => v.n[1] > 0.62 && v.p[1] > -27,
    (n) => add(n, [0, 1, 0]),
    () => ANEMONE[R() < 0.6 ? 0 : 1],
    0.22,
  );
  place(
    1,
    230,
    seaFan.data.size,
    (v) => habitat(seaFan.data.habitat, v),
    (n) => add(n, [0, 0.75, 0]),
    () => fans[(R() * 4) | 0],
    seaFan.data.sway,
  );
  place(
    4,
    230,
    [0.6, 1.3],
    (v) => v.n[1] < 0.45 && v.p[1] < -10,
    (n) => add(n, [0, 0.3, 0]),
    () => SUNCORAL[R() < 0.7 ? 0 : 1],
    0.03,
  );
  place(
    0,
    9000,
    soft.data.size,
    (v) =>
      habitat(soft.data.habitat, v) &&
      vn(v.p[0] * 0.16, v.p[1] * 0.2, v.p[2] * 0.16) + rr(-0.3, 0.3) > -0.2,
    (n) => add(n, [0, 0.35, 0]),
    (p) => {
      const q = vn(p[0] * 0.22 + 40, p[1] * 0.2, p[2] * 0.22);
      return purple[q > 0.32 ? 5 + ((R() * 3) | 0) : (R() * 5) | 0];
    },
    soft.data.sway,
  );
  place(
    3,
    420,
    [0.35, 1.0],
    (v) => v.n[1] > 0.35 && v.p[1] > -26,
    (n) => add(n, [0, 0.6, 0]),
    () => HARD[(R() * 4) | 0],
    0,
  );
  place(
    5,
    26000,
    [0.2, 0.55],
    (v) => v.n[1] > -0.55,
    (n) => add(n, [0, 0.3, 0]),
    () => TURF[(R() * 9) | 0],
    0.1,
  );
  /**
   * On a wreck: no boulders, anemones or sun coral, whose shapes spoil a ship's lines (its lumps of growth are
   * part of its mesh). Soft corals and sea fans stand mostly on what faces up, and very few inside.
   */
  const sparse = (o: Growth): boolean => {
    if (!ships.some((s) => s.distance(o.p[0], o.p[1], o.p[2]) < 0.6))
      return true;
    if (o.k > 1 && o.k < 5) return false;
    // No turf: its blades stand off the plate like loose leaves. The crust carries the growth.
    if (o.k === 5) return false;
    const pick = (vn(o.p[0] * 3.1, o.p[1] * 3.1, o.p[2] * 3.1) + 1) / 2;
    return pick < (o.u[1] > 0.8 && o.l[0] > 0.45 ? 0.33 : 0.18);
  };
  // Every kind is placed, so the random draws and the positions are the same on every site. Then soft corals
  // and sea fans (kinds 0 and 1) are kept only if the site lists them.
  // Soft corals and sea fans are the first species, in the same order as their kinds.
  const listed = [grows(site, 0), grows(site, 1)];
  const shown = inst.filter((o) => o.k > 1 || listed[o.k]);
  // Cold-water kelp reefs keep k=5 patches as turf rather than remapping them to tropical red sponge or lilac coral,
  // and mute them toward earthy brown, olive and dull red turf.
  if (site.waterColour === "kelp") {
    for (const o of shown)
      if (o.k === 5) {
        o.sp = speciesIndex("turf");
        o.mute = 0.65;
      }
  }
  if (!ships.length) return { inst: shown, vtx };
  const kept = shown.filter(sparse);
  for (const o of kept) {
    // Turf that stays stays turf: on a wreck it does not become sponge or hydroid.
    if (o.k === 5) o.sp = speciesIndex("turf");
    o.mute = o.k > 1 ? 0.8 : 0;
  }
  return { inst: kept.filter((o) => fits(ships, o)), vtx };
}
