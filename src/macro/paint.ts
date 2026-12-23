// The colour of a point on a small animal, from the marks of its entry.
import type { Vec3 } from "../maths/types";
import type { Mark, Paint } from "../species/macro";
import { vn } from "../maths/noise";

export interface Place {
  /** Along the part, 0 to 1, and across it from the middle, -1 to 1. */
  s: number;
  t: number;
  /** How long the part is, and how far it is from its middle line to its edge, in body lengths. */
  ds: number;
  dt: number;
  /** The point itself, in body lengths. */
  p: Vec3;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** 1 well inside the edge at `edge`, 0 well outside, over a band of `soft`. */
const inside = (x: number, edge: number, soft = 0.004) =>
  clamp01((edge - x) / soft + 0.5);
const fract = (x: number) => x - Math.floor(x);
const hash = (x: number, y: number, z: number, k: number) =>
  fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + k * 269.5) * 43758.5453);
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** The nearest spot of a jittered grid: its distance less its radius. */
function spots(
  p: Vec3,
  spacing: number,
  [r0, r1]: [number, number],
  seed: number,
): number {
  let near = 1e9;
  const c = p.map((x) => Math.floor(x / spacing));
  for (let x = c[0] - 1; x <= c[0] + 1; x++)
    for (let y = c[1] - 1; y <= c[1] + 1; y++)
      for (let z = c[2] - 1; z <= c[2] + 1; z++) {
        const d = Math.hypot(
          p[0] - (x + hash(x, y, z, seed)) * spacing,
          p[1] - (y + hash(x, y, z, seed + 1)) * spacing,
          p[2] - (z + hash(x, y, z, seed + 2)) * spacing,
        );
        near = Math.min(near, d - (r0 + (r1 - r0) * hash(x, y, z, seed + 3)));
      }
  return near;
}

function apply(c: Vec3, m: Mark, q: Place, seed: number): Vec3 {
  const { s, t, ds, dt, p } = q,
    across = Math.abs(t);
  const noise = (scale: number) =>
    vn(p[0] * scale + seed, p[1] * scale + 7, p[2] * scale + 13);
  switch (m.type) {
    case "spots": {
      const [lo, hi] = m.within ?? [0, 1];
      if (across < lo || across > hi) return c;
      const d = spots(p, m.spacing, m.radius, seed);
      if (m.rim) c = mix(c, m.rim, inside(d, m.radius[1] * 0.45));
      return mix(c, m.colour, inside(d, 0));
    }
    case "patches": {
      let d = 1e9;
      for (const [ps, pt] of m.at)
        d = Math.min(
          d,
          Math.hypot(
            ((s - ps) * ds) / (m.stretch ?? 1),
            (across - Math.abs(pt)) * dt,
          ),
        );
      d += (noise(14) - 0.5) * 2 * (m.ragged ?? 0) * m.radius;
      if (m.rim)
        c = mix(c, m.rim, inside(d, m.radius + (m.rimWidth ?? m.radius * 0.3)));
      let skin = m.colour;
      if (m.veins) {
        const { colour, scale, width } = m.veins;
        // broad warm ochre/gold strokes inside the patch, kept clear of the rim
        const bent = (k: number) =>
            (noise(scale * 1.1 + k) - 0.5) / (scale * 0.8),
          warped: Vec3 = [p[0] + bent(1), p[1] + bent(5), p[2] + bent(9)],
          spot = spots(
            warped,
            1 / scale,
            [(width * 0.45) / scale, (width * 0.85) / scale],
            seed + 5,
          ),
          vein = inside(spot, 0, 0.008) * inside(d, m.radius * 0.72, 0.012);
        skin = mix(skin, colour, vein * 0.92);
      }
      return mix(c, skin, inside(d, m.radius));
    }
    case "bands": {
      let d = 1e9;
      for (const [at, half] of m.at)
        d = Math.min(d, Math.abs(s - at) * ds - half);
      d += (noise(22) - 0.5) * 0.012;
      if (m.rim) c = mix(c, m.rim, inside(d, 0.012));
      return mix(c, m.colour, inside(d, 0));
    }
    case "stripes": {
      if (s < (m.from ?? 0) || s > (m.to ?? 1)) return c;
      let d = 1e9;
      for (const at of m.at)
        d = Math.min(
          d,
          Math.abs(across - at - (m.wobble ?? 0) * (noise(9) - 0.5) * 2) * dt,
        );
      return mix(c, m.colour, inside(d, m.width));
    }
    case "spokes": {
      if (across < m.from) return c;
      const x = s * m.count + (noise(7) - 0.5) * 1.6,
        d = (Math.abs(fract(x) - 0.5) * ds) / m.count;
      // they thin towards the inside
      const w = m.width * clamp01((across - m.from) / 0.12);
      return mix(c, m.colour, inside(d, w));
    }
    case "edge":
      return mix(
        c,
        m.colour,
        inside((1 - across) * dt + (noise(30) - 0.5) * 0.006, m.width),
      );
    case "web":
      return mix(
        c,
        m.colour,
        inside(Math.abs(noise(m.scale) - 0.5), m.width, 0.05),
      );
    case "speckle":
      return mix(c, m.colour, inside(1 - m.cover, noise(m.density), 0.1));
    case "mottle":
      return mix(
        c,
        m.colour,
        inside(
          1 - m.cover,
          noise(m.scale) * 0.68 + noise(m.scale * 2.7) * 0.32,
          0.12,
        ),
      );
  }
}

/** A colour, with the light given back for blue where a mark is fluorescent. */
export type Colour = Vec3 & { glow?: Vec3 };

const BLACK: Vec3 = [0, 0, 0];

/** The same marks painted in what they give back, black where they give nothing. */
function glowAt(paint: Paint, q: Place): Vec3 {
  let c = BLACK;
  for (const [i, m] of paint.marks.entries()) {
    const given = { ...m, colour: m.fluorescence ?? BLACK } as Mark;
    if ("rim" in given && given.rim) given.rim = BLACK;
    if (given.type === "patches") given.veins = undefined;
    c = apply(c, given, q, i * 17 + 3);
  }
  return c;
}

export function colourAt(paint: Paint, q: Place): Colour {
  let c: Vec3 = [...paint.base];
  for (const [i, m] of paint.marks.entries()) c = apply(c, m, q, i * 17 + 3);
  // skin is never one even colour
  const shade =
    0.86 + 0.28 * vn(q.p[0] * 31, q.p[1] * 31 + 5, q.p[2] * 31 + 11);
  const out: Colour = [c[0] * shade, c[1] * shade, c[2] * shade];
  if (paint.marks.some((m) => m.fluorescence)) out.glow = glowAt(paint, q);
  return out;
}
