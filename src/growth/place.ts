// Growth placement: scatters corals, fans, anemones, hard coral, sun coral and turf over the reef by habitat.
import { hex } from "../maths/colour";
import { R } from "../maths/random";
import { rr } from "../maths/util";
import { add, len, norm, sub } from "../maths/vec";
import { vn } from "../maths/noise";
import type { Terrain } from "../terrain/mesh";
import { VB } from "../render/gpu";
import { CORALS, siteCoral } from "./zoo";
import type { Site } from "../config/parse";
import type { Habitat } from "./species";

/** One placed piece of growth. Kind k: 0 soft coral, 1 sea fan, 2 anemone, 3 hard coral, 4 sun coral, 5 turf. */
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
  row?: Float32Array;
  /** The reef mesh vertex it stands on, if it stands on one. */
  at?: number;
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
  const { floorHeight: floorY } = T.field;
  const [soft, seaFan] = CORALS,
    purple = soft.data.morphs.map((m) => hex(m.polyp)),
    fans = seaFan.data.morphs.map((m) => hex(m.polyp));
  // A species' depth and slope limits, from its data.
  const habitat = (h: Habitat, v: { p: number[]; n: number[] }): boolean =>
    v.n[1] > h.normalY[0] && v.n[1] < h.normalY[1] && v.p[1] < -h.minDepth;
  const inst: Growth[] = [],
    hash = new Map<string, Growth[]>(),
    key = (p: number[]) =>
      `${Math.floor(p[0])},${Math.floor(p[1])},${Math.floor(p[2])}`;
  const clear = (p: number[], r: number): boolean => {
    for (let x = -1; x < 2; x++)
      for (let y = -1; y < 2; y++)
        for (let z = -1; z < 2; z++)
          for (const o of hash.get(key([p[0] + x, p[1] + y, p[2] + z])) || [])
            if (len(sub(o.p, p)) < (r + o.r) * 0.62) return false;
    return true;
  };
  const vtx = () => {
    const i = Math.floor(R() * T.reefN) * 8,
      V = T.V;
    return {
      i: i / 8,
      p: [V[i], V[i + 1], V[i + 2]],
      n: [V[i + 3], V[i + 4], V[i + 5]],
      l: [V[i + 6], V[i + 7]],
    };
  };
  const place = (
    k: number,
    want: number,
    size: number[],
    ok: (v: { p: number[]; n: number[] }) => boolean,
    up: (n: number[]) => number[],
    col: (p: number[]) => number[],
    flex: number,
  ) => {
    let c = 0;
    for (let t = 0; t < want * 60 && c < want; t++) {
      const v = vtx();
      if (v.p[1] - floorY(v.p[0], v.p[2]) < 0.7 || !ok(v)) continue;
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
        c: col(v.p),
        l: v.l,
        f: flex,
      };
      inst.push(o);
      const q = key(v.p);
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
  // Every kind is placed, so the random draws and the positions are the same on every site. Then soft corals
  // and sea fans (kinds 0 and 1) are kept only if the site lists them.
  const listed = CORALS.map((_, k) => siteCoral(site, k) !== undefined);
  return { inst: inst.filter((o) => o.k > 1 || listed[o.k]), vtx };
}

/** Room in each buffer for the growth of seabed tiles, over the reef's own. */
export const STREAMED = 600;

/** One vertex buffer per growth shape and variant, sized for the instances placed in each. */
export interface Bucket {
  k: number;
  l: number;
  m: { b: GPUBuffer; n: number };
  d: Float32Array;
  /** The longest `d` may grow to, as the buffer holds. */
  most: number;
  b: GPUBuffer;
  n: number;
}

export function growthBuckets(
  dev: GPUDevice,
  kinds: { b: GPUBuffer; n: number }[][],
  inst: Growth[],
): { vis: Bucket[]; VI: Bucket[] } {
  const vis: Bucket[] = kinds.flatMap((a, k) =>
    a.map((m, l) => {
      const own = inst.filter((o) => o.k === k).length,
        cap = own + STREAMED;
      return {
        k,
        l,
        m,
        // grown when seabed growth first needs the room
        d: new Float32Array(own * 14),
        most: cap * 14,
        b: dev.createBuffer({
          size: Math.max(56, cap * 56),
          usage: VB | GPUBufferUsage.COPY_DST,
        }),
        n: 0,
      };
    }),
  );
  const VI: Bucket[] = [];
  for (const v of vis) VI[v.k * 2 + v.l] = v;
  return { vis, VI };
}
