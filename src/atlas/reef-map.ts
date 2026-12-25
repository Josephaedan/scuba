// Draws the map of a site that is rock, not a wreck: golden paper-cut relief on a sea floor with its own contours.
import {
  boxBlur,
  DEPTH_RAMP,
  depthTint,
  mixHex,
  PALETTE,
  traceOutline,
} from "./topo";
import type { FloorGrid, SiteTopo } from "./types";

/** Rock from its foot to its top: the wreck map's golds. */
const ROCK_RAMP = [
  "#B06A0E",
  "#CC820F",
  "#E3980F",
  "#FFB81C",
  "#FFCB58",
  "#FFDF99",
  "#FFF0CF",
];
/** Rock counts as standing clear of the floor from this height, m. */
export const CLEAR = 0.7;
const SHADE = "#6B3D08";

function ramp(k: number): string {
  const x = Math.max(0, Math.min(1, k)) * (ROCK_RAMP.length - 1);
  const i = Math.min(ROCK_RAMP.length - 2, Math.floor(x));
  return mixHex(ROCK_RAMP[i], ROCK_RAMP[i + 1], x - i);
}

/** The gold of rock or wreck at a depth: palest at the surface. */
export const goldAt = (depth: number, deepest: number): string =>
  ramp(1 - depth / deepest);

/** The bare sea floor over a square of the map, whose axes are turned by `rotationDeg` from the world's. */
export function sampleFloor(
  floorHeight: (x: number, z: number) => number,
  rotationDeg: number,
  [x0, z0, x1, z1]: readonly [number, number, number, number],
): FloorGrid {
  const step = 2.5;
  const w = Math.round((x1 - x0) / step) + 1;
  const h = Math.round((z1 - z0) / step) + 1;
  const rad = (rotationDeg * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dz = -Math.cos(rad);
  const y: number[] = [];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const u = x0 + i * step;
      const v = z0 + j * step;
      // the reverse of worldToTopoUV
      y.push(+floorHeight(u * dz + v * dx, v * dz - u * dx).toFixed(2));
    }
  return { x0, z0, step, w, h, y };
}

/** Reads the floor grid between its points. */
export function floorAt(f: FloorGrid, u: number, v: number): number {
  const x = Math.max(0, Math.min(f.w - 1.001, (u - f.x0) / f.step));
  const y = Math.max(0, Math.min(f.h - 1.001, (v - f.z0) / f.step));
  const i = Math.floor(x);
  const j = Math.floor(y);
  const a = x - i;
  const b = y - j;
  const k = i + j * f.w;
  return (
    (f.y[k] * (1 - a) + f.y[k + 1] * a) * (1 - b) +
    (f.y[k + f.w] * (1 - a) + f.y[k + f.w + 1] * a) * b
  );
}

interface Prepared {
  /** Smoothed height of rock and floor. */
  G: Float32Array;
  /** Height above the floor. */
  rise: Float32Array;
  /** Minus the distance to the rock, m. */
  near: Float32Array;
  /** Share of the rock's area lying below each metre of depth, from 0 m down. */
  below: number[];
  top: number;
  foot: number;
}
const cache = new WeakMap<SiteTopo, Prepared>();

/** The rock of a site, set apart from its floor. */
export function prepareReef(t: SiteTopo): Prepared {
  const had = cache.get(t);
  if (had) return had;
  const { w, h } = t;
  const G = boxBlur(t.all, w, h, 2);
  const rise = new Float32Array(w * h);
  const near = new Float32Array(w * h).fill(-99);
  const hist = new Array<number>(80).fill(0);
  let top = -Infinity;
  let foot = Infinity;
  let n = 0;
  for (let k = 0; k < G.length; k++) {
    const u = t.x0 + (k % w) * t.step;
    const v = t.z0 + Math.floor(k / w) * t.step;
    rise[k] = G[k] - floorAt(t.floor!, u, v);
    if (rise[k] < CLEAR) continue;
    near[k] = 0;
    top = Math.max(top, G[k]);
    foot = Math.min(foot, G[k]);
    hist[Math.max(0, Math.min(79, Math.floor(-G[k])))]++;
    n++;
  }
  // Chamfer distance, one pass each way.
  const S = t.step;
  const D = S * Math.SQRT2;
  const pull = (k: number, from: number, d: number) => {
    if (near[from] - d > near[k]) near[k] = near[from] - d;
  };
  for (let j = 1; j < h; j++)
    for (let i = 1; i < w - 1; i++) {
      const k = i + j * w;
      pull(k, k - 1, S);
      pull(k, k - w, S);
      pull(k, k - w - 1, D);
      pull(k, k - w + 1, D);
    }
  for (let j = h - 2; j >= 0; j--)
    for (let i = w - 2; i > 0; i--) {
      const k = i + j * w;
      pull(k, k + 1, S);
      pull(k, k + w, S);
      pull(k, k + w + 1, D);
      pull(k, k + w - 1, D);
    }
  const below: number[] = [];
  let sum = n;
  for (const c of hist) {
    sum -= c;
    below.push(n ? sum / n : 0);
  }
  const out = { G, rise, near: boxBlur(near, w, h, 2), below, top, foot };
  cache.set(t, out);
  return out;
}

export interface ReefMapOptions {
  lines: boolean;
  /** Metres between the layers of rock. */
  layer: number;
}

/** The sea floor: its own gentle rises and hollows, drawn in tones close to its depth's colour. */
function renderFloor(
  t: SiteTopo,
  MW: number,
  MH: number,
  s: number,
  u0: number,
  v0: number,
  lines: boolean,
): string {
  const cell = Math.max(7 / s, 0.5);
  const w = Math.ceil(MW / s / cell) + 5;
  const h = Math.ceil(MH / s / cell) + 5;
  const raw = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      raw[i + j * w] = floorAt(
        t.floor!,
        u0 + (i - 2) * cell,
        v0 + (j - 2) * cell,
      );
  const F = boxBlur(raw, w, h, 6);
  const sorted = Float32Array.from(F).sort();
  const at = (q: number) => sorted[Math.floor(q * (sorted.length - 1))];
  const base = depthTint(-at(0.5));
  const deep = mixHex(base, PALETTE.ink, 0.15);
  const shoal = mixHex(base, DEPTH_RAMP[2][1], 0.22);
  const px = (i: number, j: number): [number, number] => [
    (i - 2) * cell * s,
    (j - 2) * cell * s,
  ];
  let o = `<rect width="${MW}" height="${MH}" fill="${deep}"/>`;
  const N = 9;
  for (let i = 1; i < N; i++) {
    const p = traceOutline(F, w, h, at(i / N), px, 8);
    if (!p) continue;
    const line =
      lines && i % 2 === 0
        ? ` stroke="${PALETTE.ink}" stroke-opacity=".28" stroke-width="1"`
        : "";
    o += `<path d="${p}" fill="${mixHex(deep, shoal, i / (N - 1))}"${line}/>`;
  }
  return o;
}

export function renderReefSvg(
  t: SiteTopo,
  MW: number,
  MH: number,
  s: number,
  u0: number,
  v0: number,
  { lines, layer }: ReefMapOptions,
): string {
  const { G, rise, near, below, top, foot } = prepareReef(t);
  const { w, h } = t;
  const px = (i: number, j: number): [number, number] => [
    (t.x0 + i * t.step - u0) * s,
    (t.z0 + j * t.step - v0) * s,
  ];
  let o = renderFloor(t, MW, MH, s, u0, v0, lines);

  // Lines that follow the rock's foot outward, as old charts draw a shore.
  for (const [d, glow] of [
    [5.2, 0.07],
    [3.4, 0.09],
    [1.9, 0.12],
    [0.8, 0.16],
  ]) {
    const p = traceOutline(near, w, h, -d, px);
    if (p)
      o += `<path d="${p}" fill="${DEPTH_RAMP[1][1]}" fill-opacity="${glow}"${lines ? ` stroke="${PALETTE.shell}" stroke-opacity="${(glow * 2.6).toFixed(2)}" stroke-width="1"` : ""}/>`;
  }

  const edge = traceOutline(rise, w, h, CLEAR, px);
  if (!edge) return o;
  o += `<path d="${edge}" fill="${PALETTE.ink}" opacity=".4" transform="translate(${(s * 0.6).toFixed(1)} ${(s * 1.05).toFixed(1)})"/>`;
  o += `<path d="${edge}" fill="${ROCK_RAMP[0]}"/>`;

  // One sheet of rock per layer, each throwing a thin shadow on the one under it.
  const F = new Float32Array(w * h);
  const off = `translate(${Math.min(1.6, s * 0.2).toFixed(1)} ${Math.min(2.6, s * 0.34).toFixed(1)})`;
  for (
    let d = Math.floor(-foot / layer) * layer;
    d > 0 && -d < top;
    d -= layer
  ) {
    for (let k = 0; k < F.length; k++)
      F[k] = Math.min(G[k] + d, rise[k] - CLEAR);
    const p = traceOutline(F, w, h, 0, px, 10);
    if (!p) continue;
    // Half by depth, half by how much rock lies under it, so a wide shelf keeps its own steps of colour.
    const lift = (d + foot) / (foot - top);
    const c = ramp(
      0.5 * lift + 0.5 * below[Math.min(79, Math.max(0, Math.round(d)))],
    );
    o += `<path d="${p}" fill="${SHADE}" fill-opacity=".3" transform="${off}"/>`;
    o += `<path d="${p}" fill="${c}"${lines && d % 5 === 0 ? ` stroke="${SHADE}" stroke-opacity=".75" stroke-width="1.1"` : ""}/>`;
  }
  return (
    o +
    `<path d="${edge}" fill="none" stroke="${PALETTE.ink}" stroke-width="${s > 4 ? 1.6 : 0.8}" stroke-linejoin="round"/>`
  );
}
