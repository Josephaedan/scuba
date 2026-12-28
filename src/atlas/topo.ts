// Contour tracing, bathymetry tinting and SVG chart rendering shared by the atlas card, site page and dive screen.
import { CLEAR, floorAt, goldAt, renderReefSvg } from "./reef-map";
import type { SiteTopo } from "./types";

/** Approved palette tokens from the dive atlas design. */
export const PALETTE = {
  ink: "#15244A",
  shell: "#F7E3DA",
  coral: "#FF6A4D",
  amber: "#FFB81C",
  sea: "#3A8E80",
  deep: "#2A6D63",
  red: "#E0341A",
} as const;

export const DEPTH_RAMP: readonly [number, string][] = [
  [0, "#DCEAD8"],
  [5, "#B4DAC6"],
  [12, "#7FC0AC"],
  [20, "#4FA392"],
  [26, "#3A8E80"],
  [31, "#2A6D63"],
  [36, "#1E5058"],
];

const WRECK_LAYERS: readonly [number, string][] = [
  [26, "#CC820F"],
  [24, "#DE9212"],
  [22, "#EEA316"],
  [20, "#FFB81C"],
  [18, "#FFC64A"],
  [16, "#FFD475"],
  [14, "#FFE09C"],
  [12, "#FFEBC0"],
];

const parseHex = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

export function mixHex(a: string, b: string, t: number): string {
  const ha = parseHex(a);
  const hb = parseHex(b);
  return (
    "#" +
    ha
      .map((v, i) =>
        Math.round(v + (hb[i] - v) * t)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

export function depthTint(d: number): string {
  for (let i = 1; i < DEPTH_RAMP.length; i++) {
    if (d <= DEPTH_RAMP[i][0]) {
      const [a, c] = DEPTH_RAMP[i - 1];
      const [b, e] = DEPTH_RAMP[i];
      return mixHex(c, e, Math.max(0, (d - a) / (b - a)));
    }
  }
  return DEPTH_RAMP[DEPTH_RAMP.length - 1][1];
}

/** 3x3 box blur, repeated `passes` times. */
export function boxBlur(
  A: ArrayLike<number>,
  w: number,
  h: number,
  passes: number,
): Float32Array {
  let a = Float32Array.from(A);
  for (let p = 0; p < passes; p++) {
    const b = a.slice();
    for (let j = 1; j < h - 1; j++) {
      for (let i = 1; i < w - 1; i++) {
        let s = 0;
        for (let y = -1; y <= 1; y++) {
          for (let x = -1; x <= 1; x++) s += a[i + x + (j + y) * w];
        }
        b[i + j * w] = s / 9;
      }
    }
    a = b;
  }
  return a;
}

/** Marching-squares closed outlines of {A >= level}, mapped via `px(i, j)`. */
export function traceOutline(
  A: ArrayLike<number>,
  w: number,
  h: number,
  level: number,
  px: (i: number, j: number) => [number, number],
  minLen = 14,
): string {
  const g = (i: number, j: number) =>
    i < 0 || j < 0 || i >= w || j >= h ? -1e6 : A[i + j * w];
  const next = new Map<string, string>();
  const pt = new Map<string, [number, number]>();
  const edge = (i: number, j: number, d: 0 | 1): string => {
    const k = `${i},${j},${d}`;
    if (!pt.has(k)) {
      const a = g(i, j);
      const b = d ? g(i, j + 1) : g(i + 1, j);
      let t = (level - a) / (b - a);
      if (a < -9e5) t = 0.999;
      if (b < -9e5) t = 0.001;
      pt.set(k, px(i + (d ? 0 : t), j + (d ? t : 0)));
    }
    return k;
  };
  const set = (p: string, q: string) => next.set(p, q);
  for (let j = -1; j < h; j++) {
    for (let i = -1; i < w; i++) {
      const a = g(i, j) >= level ? 1 : 0;
      const b = g(i + 1, j) >= level ? 2 : 0;
      const c = g(i + 1, j + 1) >= level ? 4 : 0;
      const d = g(i, j + 1) >= level ? 8 : 0;
      const n = a | b | c | d;
      if (!n || n === 15) continue;
      const t = () => edge(i, j, 0);
      const r = () => edge(i + 1, j, 1);
      const u = () => edge(i, j + 1, 0);
      const l = () => edge(i, j, 1);
      switch (n) {
        case 1:
          set(l(), t());
          break;
        case 2:
          set(t(), r());
          break;
        case 3:
          set(l(), r());
          break;
        case 4:
          set(r(), u());
          break;
        case 5:
          set(l(), t());
          set(r(), u());
          break;
        case 6:
          set(t(), u());
          break;
        case 7:
          set(l(), u());
          break;
        case 8:
          set(u(), l());
          break;
        case 9:
          set(u(), t());
          break;
        case 10:
          set(t(), r());
          set(u(), l());
          break;
        case 11:
          set(u(), r());
          break;
        case 12:
          set(r(), l());
          break;
        case 13:
          set(r(), t());
          break;
        case 14:
          set(t(), l());
          break;
      }
    }
  }
  let out = "";
  while (next.size) {
    let k = next.keys().next().value as string;
    const pts: [number, number][] = [];
    while (next.has(k)) {
      pts.push(pt.get(k)!);
      const n = next.get(k);
      next.delete(k);
      if (n === undefined) break;
      k = n;
    }
    if (pts.length < minLen) continue;
    out +=
      "M" +
      pts
        .filter((_, idx) => idx % 2 === 0)
        .map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`)
        .join("L") +
      "Z";
  }
  return out;
}

/** Checkered nautical chart border frame (one motif across the atlas and site maps). */
export function renderChartFrame(W: number, H: number, b = 16, n = 44): string {
  let o = `<rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="${PALETTE.shell}" stroke-width="${b * 2}"/>`;
  const X = (W - 2 * b) / n;
  const m = Math.max(2, Math.round((H - 2 * b) / X / 2) * 2);
  const Y = (H - 2 * b) / m;
  for (let i = 0; i < n; i += 2) {
    o += `<rect x="${b + i * X}" y="4" width="${X}" height="${b - 8}" fill="${PALETTE.ink}"/>`;
    o += `<rect x="${b + (i + 1) * X}" y="${H - b + 4}" width="${X}" height="${b - 8}" fill="${PALETTE.ink}"/>`;
  }
  for (let i = 0; i < m; i += 2) {
    o += `<rect y="${b + i * Y}" x="4" height="${Y}" width="${b - 8}" fill="${PALETTE.ink}"/>`;
    o += `<rect y="${b + (i + 1) * Y}" x="${W - b + 4}" height="${Y}" width="${b - 8}" fill="${PALETTE.ink}"/>`;
  }
  return (
    o +
    `<rect x="${b}" y="${b}" width="${W - 2 * b}" height="${H - 2 * b}" fill="none" stroke="${PALETTE.ink}" stroke-width="1.5"/>`
  );
}

/** Compass rose SVG snippet. */
export function renderCompass(
  x: number,
  y: number,
  r: number,
  a = 0,
  letter: string = PALETTE.ink,
): string {
  const dash = Math.max(1, (r * 0.8 * Math.PI) / 18 - 1.5);
  return `<g transform="translate(${x} ${y}) rotate(${a})"><circle r="${r}" fill="${PALETTE.shell}" stroke="${PALETTE.ink}" stroke-width="1.5"/><circle r="${(r * 0.8).toFixed(1)}" fill="none" stroke="${PALETTE.ink}" stroke-width="1" stroke-dasharray="1.5 ${dash.toFixed(1)}"/><path d="M0 ${(-r * 0.72).toFixed(1)}L${(r * 0.17).toFixed(1)} 0L${(-r * 0.17).toFixed(1)} 0Z" fill="${PALETTE.coral}"/><path d="M0 ${(r * 0.72).toFixed(1)}L${(r * 0.17).toFixed(1)} 0L${(-r * 0.17).toFixed(1)} 0Z" fill="${PALETTE.ink}"/><g transform="translate(0 ${(-r - 9).toFixed(1)}) rotate(${-a})"><text text-anchor="middle" dy="5" font-weight="800" font-size="16" fill="${letter}">N</text></g></g>`;
}

/** Ready-to-dive double-ring coral beacon. */
export function renderReadyMarker(
  x: number,
  y: number,
  r = 13,
  ringGap = 5,
  outerStroke = 3,
  innerStroke = 2.5,
): string {
  return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r + ringGap}" fill="none" stroke="${PALETTE.coral}" stroke-width="${outerStroke}"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${PALETTE.coral}" stroke="${PALETTE.shell}" stroke-width="${innerStroke}"/>`;
}

/** Pre-blurred grids cached per SiteTopo object for crisp, fast redraws. */
const preparedCache = new WeakMap<
  SiteTopo,
  {
    G: Float32Array;
    mask: Float32Array;
    top: Float32Array;
    chart: Float32Array;
  }
>();

export function prepareTopo(t: SiteTopo) {
  let cached = preparedCache.get(t);
  if (!cached) {
    const G = boxBlur(
      t.wreckless ? t.all : t.ground,
      t.w,
      t.h,
      t.wreckless ? 2 : 5,
    );
    const mask = boxBlur(
      t.mat.map((m) => (m >= 3 ? 1 : 0)),
      t.w,
      t.h,
      1,
    );
    const rawTop = boxBlur(t.all, t.w, t.h, 1);
    const top = new Float32Array(t.w * t.h);
    for (let i = 0; i < top.length; i++) {
      top[i] = t.mat[i] >= 3 ? rawTop[i] : -60;
    }
    cached = { G, mask, top, chart: G };
    preparedCache.set(t, cached);
    if (!t.wreckless && t.floor) cached.chart = bareSeaBed(t);
  }
  return cached;
}

/**
 * The ground of a wreck's chart: one flat sea bed, and on it only what stands clear of the floor, such as
 * a reef. Drawn as they are, the floor's own banks and ripples make patches that stop at the sides of the
 * mapped square.
 */
function bareSeaBed(t: SiteTopo): Float32Array {
  const bed = -edgeDepth(t);
  const rise = new Float32Array(t.w * t.h);
  for (let k = 0; k < rise.length; k++) {
    const u = t.x0 + (k % t.w) * t.step;
    const v = t.z0 + Math.floor(k / t.w) * t.step;
    rise[k] = Math.max(0, t.ground[k] - floorAt(t.floor!, u, v) - CLEAR);
  }
  return boxBlur(rise, t.w, t.h, 5).map((r) => bed + r);
}

export interface RenderTopoOptions {
  lines?: boolean;
  /** Maximum depth contour step to draw (default 34). */
  maxDepth?: number;
  /** Minimum contour step (default 2). */
  minDepth?: number;
  /** Depth step increment (default 1). */
  depthStep?: number;
}

/** Typical depth in whole metres along the sides of the mapped square. */
export function edgeDepth(t: SiteTopo): number {
  const { G } = prepareTopo(t);
  const edge: number[] = [];
  for (let i = 0; i < t.w; i++) edge.push(G[i], G[i + (t.h - 1) * t.w]);
  for (let j = 0; j < t.h; j++) edge.push(G[j * t.w], G[t.w - 1 + j * t.w]);
  edge.sort((a, b) => a - b);
  return Math.ceil(-edge[edge.length >> 1]);
}

/** Renders the bathymetric contours (and wreck hull silhouette, if present) of a SiteTopo. */
export function renderTopoSvg(
  t: SiteTopo,
  MW: number,
  MH: number,
  s: number,
  u0: number,
  v0: number,
  opts: RenderTopoOptions = {},
): string {
  const {
    lines = true,
    maxDepth = t.maxDepth ?? 34,
    minDepth = 2,
    depthStep = 1,
  } = opts;
  if (t.wreckless && t.floor)
    return renderReefSvg(t, MW, MH, s, u0, v0, { lines, layer: s > 4 ? 1 : 2 });
  const { chart, mask, top } = prepareTopo(t);
  const px = (i: number, j: number): [number, number] => [
    (t.x0 + i * t.step - u0) * s,
    (t.z0 + j * t.step - v0) * s,
  ];
  const band = (d: number) =>
    d % 2 ? depthTint(d) : mixHex(depthTint(d), PALETTE.ink, 0.07);
  // Past the mapped square the sea floor goes on at the depth of its edge, so no hard sides show.
  const floor = edgeDepth(t);
  const extend = t.wreckless || !!t.floor;
  const beyond = extend && floor <= maxDepth ? band(floor) : depthTint(36);
  let o = `<rect width="${MW}" height="${MH}" fill="${beyond}"/>`;
  // Over a flat sea bed only what is shallower is drawn: the rest would fill the mapped square unseen, and
  // the soft edges of so many fills add up to a line along its sides.
  const deepest = extend ? Math.min(maxDepth, floor - 1) : maxDepth;
  for (let d = deepest; d >= minDepth; d -= depthStep) {
    const c = band(d);
    const path = traceOutline(chart, t.w, t.h, -d, px);
    if (!path) continue;
    const stroke =
      // a line deeper than the edge would only trace the sides of the mapped square
      lines && d % 5 === 0 && (!extend || d < floor)
        ? `stroke="${PALETTE.ink}" stroke-opacity=".5" stroke-width="1.3"`
        : "";
    o += `<path d="${path}" fill="${c}" ${stroke}/>`;
  }
  const land = traceOutline(chart, t.w, t.h, -1.9, px);
  if (land) o += `<path d="${land}" fill="${PALETTE.shell}"/>`;
  if (t.wreckless) return o;
  const m = traceOutline(mask, t.w, t.h, 0.5, px);
  if (!m) return o;
  o += `<path d="${m}" fill="${PALETTE.ink}" opacity=".35" transform="translate(${(s * 0.5).toFixed(1)} ${(s * 0.9).toFixed(1)})"/>`;
  o += `<path d="${m}" fill="#B5700F"/>`;
  for (const [d, c] of WRECK_LAYERS) {
    const p = traceOutline(top, t.w, t.h, -d, px);
    if (p) o += `<path d="${p}" fill="${c}"/>`;
  }
  o += `<path d="${m}" fill="none" stroke="${PALETTE.ink}" stroke-width="${s > 4 ? 1.4 : 0.7}"/>`;
  return o;
}

/** Projects a world (x, z) point into the topo's rotated (u, v) plane. */
export function worldToTopoUV(
  t: SiteTopo,
  x: number,
  z: number,
): [number, number] {
  const rad = (t.rotationDeg * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dz = -Math.cos(rad);
  return [x * dz - z * dx, x * dx + z * dz];
}

/** Converts a dive yaw (radians, 0 = north, positive = east) into a rotated map arrow angle (degrees). */
export function yawToMapAngleDeg(t: SiteTopo, yawRad: number): number {
  const northDeg = (Math.atan2(t.north[0], -t.north[1]) * 180) / Math.PI;
  return northDeg + (yawRad * 180) / Math.PI;
}

/** Formats latitude/longitude as degrees and decimal minutes (e.g. "8°16.48′ S, 115°35.58′ E"). */
export function formatLatLon(lat: number, lon: number): string {
  const fmt = (v: number, pos: string, neg: string) => {
    const abs = Math.abs(v);
    const deg = Math.floor(abs);
    const min = (abs - deg) * 60;
    return `${deg}°${min.toFixed(2).padStart(5, "0")}′ ${v >= 0 ? pos : neg}`;
  };
  return `${fmt(lat, "N", "S")}, ${fmt(lon, "E", "W")}`;
}

/** Renders the shore-to-deep cross section SVG for a SiteTopo. */
export function renderCrossSectionSvg(
  t: SiteTopo,
  CW: number,
  CH: number,
  opts: { labels?: boolean; maxDepth?: number } = {},
): string {
  const { labels = true, maxDepth = t.maxDepth ?? 36 } = opts;
  const { G } = prepareTopo(t);
  const padL = labels ? 58 : 0;
  const padT = labels ? 22 : 0;
  const vMin = t.z0;
  const vMax = t.z0 + (t.h - 1) * t.step;
  const sx = (CW - padL) / (vMax - vMin);
  const sy = (CH - padT - 12) / maxDepth;
  const cv = (v: number) => padL + (v - vMin) * sx;
  const cd = (d: number) => padT + d * sy;

  let out = `<rect width="${CW}" height="${CH}" fill="${PALETTE.shell}"/>`;
  for (let d = 0; d < maxDepth; d += 2) {
    const c =
      d % 4 ? depthTint(d + 1) : mixHex(depthTint(d + 1), PALETTE.ink, 0.07);
    out += `<rect x="${padL}" y="${cd(d).toFixed(1)}" width="${(CW - padL).toFixed(1)}" height="${(2 * sy + 0.5).toFixed(1)}" fill="${c}"/>`;
  }

  const ic = Math.max(0, Math.min(t.w - 1, Math.round((t.uc - t.x0) / t.step)));
  let gl = "";
  for (let j = 0; j < t.h; j++) {
    const v = t.z0 + j * t.step;
    const depth = Math.max(0, -G[ic + j * t.w]);
    gl += `${j ? "L" : "M"}${cv(v).toFixed(1)} ${cd(depth).toFixed(1)}`;
  }
  const ground = (line: string, fill: string) =>
    `<path d="${line}V${CH}H${padL}Z" fill="${fill}"/>`;
  // Bands of gold by depth, cut to the shape that is given.
  const golden = (id: string, shape: string, scale = "") => {
    let bands = "";
    for (let d = 0; d < maxDepth; d += 2)
      bands += `<rect x="${padL}" y="${cd(d).toFixed(1)}" width="${(CW - padL).toFixed(1)}" height="${(2 * sy + 0.5).toFixed(1)}" fill="${goldAt(d, maxDepth)}"/>`;
    return `<clipPath id="${id}"><path d="${shape}"${scale}/></clipPath><g clip-path="url(#${id})">${bands}</g>`;
  };
  if (t.floor) {
    // Rock in gold, standing on the bare sea floor.
    let bare = "";
    for (let j = 0; j < t.h; j++) {
      const v = t.z0 + j * t.step;
      bare += `${j ? "L" : "M"}${cv(v).toFixed(1)} ${cd(Math.max(0, -floorAt(t.floor, t.uc, v))).toFixed(1)}`;
    }
    out += golden("profile-rock", `${gl}V${CH}H${padL}Z`);
    out += ground(bare, PALETTE.shell);
  } else out += ground(gl, PALETTE.shell);
  if (t.hull)
    out += golden(
      "profile-hull",
      t.hull,
      ` transform="translate(${cv(0).toFixed(2)} ${cd(0).toFixed(2)}) scale(${sx.toFixed(4)} ${sy.toFixed(4)})"`,
    );

  if (labels) {
    for (let d = 0; d < maxDepth - 1; d += 5) {
      out += `<rect x="${padL - 12}" y="${cd(d).toFixed(1)}" width="9" height="${(5 * sy).toFixed(1)}" fill="${d % 10 ? PALETTE.shell : PALETTE.ink}" stroke="${PALETTE.ink}" stroke-width="1"/>`;
      out += `<text class="sc" fill="${PALETTE.ink}" x="${padL - 20}" y="${(cd(d) + 5).toFixed(1)}" text-anchor="end">${d}</text>`;
    }
    const last = Math.floor((maxDepth - 1) / 5) * 5;
    out += `<text class="sc" fill="${PALETTE.ink}" x="${padL - 20}" y="${(cd(last) + 5).toFixed(1)}" text-anchor="end">${last} m</text>`;
    if (!t.wreckless && (t.hasSlope ?? !t.floor)) {
      out += `<text class="lmk" fill="${PALETTE.ink}" x="${(padL + 40).toFixed(1)}" y="${(cd(0) + 140).toFixed(1)}">Shore</text>`;
    }
  }
  return out;
}
