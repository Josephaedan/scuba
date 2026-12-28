// A sand floor that runs down a slope. Pure: no randomness, no noise, any position.
import { hypot2, hypot3 } from "../maths/hypot";

/** The `slope` terrain piece of a site. */
export interface SlopePiece {
  /** A point the slope passes through: metres east and south of the centre, and the floor's depth there. */
  x: number;
  z: number;
  depth: number;
  /** Degrees below level, going down the slope. */
  angle: number;
  /** Compass direction the floor goes down, in degrees. 90 is east. */
  bearing: number;
  /**
   * Metres up the slope from (x, z) to the waterline, when the beach there is known. The floor keeps `angle`
   * as far as `steepenAt` metres up, then runs straight to the waterline.
   */
  shore?: number;
  steepenAt?: number;
  /** Sand heaped along a line: the depth of its flat top at each end, and how wide that is. */
  banks?: {
    from: { x: number; z: number; depth: number };
    to: { x: number; z: number; depth: number };
    width: number;
  }[];
}

/** How steeply a bank's sides fall, m per m. */
const BANK = 0.7;

/** Shallowest the floor gets, m: a shelf stands in for the beach, so a diver is never pushed out of the water. */
export const SHELF = 1.5;

const RAD = Math.PI / 180;

export interface Slope {
  /** Height (y, negative) of the floor at (x, z), before sand ripples. */
  height(x: number, z: number): number;
  /** Multiplies a vertical distance to the floor to give a distance that is never too large. */
  safe: number;
  /** `height` as a WGSL expression of `x` and `z`. */
  wgsl: string;
  /** Unit normal of the floor at (x, z). */
  normal(x: number, z: number): [number, number, number];
}

/** `deepest` is the level the floor flattens out at (the site's sand depth), as a positive depth. */
export function createSlope(piece: SlopePiece, deepest: number): Slope {
  const dx = Math.sin(piece.bearing * RAD),
    dz = -Math.cos(piece.bearing * RAD),
    fall = Math.tan(piece.angle * RAD),
    knee = piece.steepenAt ?? 6,
    // Depth where the beach section starts, and its fall per metre.
    atKnee = piece.depth - knee * fall,
    beach =
      piece.shore === undefined ? fall : atKnee / (piece.shore - knee || 1);
  /** Depth (positive) at u metres down the slope from the reference point, and the fall there. */
  const profile = (u: number): [number, number] => {
    const [d, f] =
      u >= -knee
        ? [piece.depth + u * fall, fall]
        : [atKnee + (u + knee) * beach, beach];
    if (d >= deepest) return [deepest, 0];
    if (d <= SHELF) return [SHELF, 0];
    return [d, f];
  };
  const down = (x: number, z: number) =>
    (x - piece.x) * dx + (z - piece.z) * dz;
  const banks = (piece.banks ?? []).map(({ from, to, width }) => {
    const length = hypot2(to.x - from.x, to.z - from.z) || 1;
    return {
      from,
      rise: to.depth - from.depth,
      ux: (to.x - from.x) / length,
      uz: (to.z - from.z) / length,
      length,
      half: width / 2,
    };
  });
  /** Depth (positive) of the floor, with any sand heaped on it. */
  const floor = (x: number, z: number) =>
    banks.reduce(
      (d, b) => {
        const px = x - b.from.x,
          pz = z - b.from.z,
          t = Math.min(Math.max((px * b.ux + pz * b.uz) / b.length, 0), 1),
          out = hypot2(px - b.ux * b.length * t, pz - b.uz * b.length * t);
        return Math.min(
          d,
          b.from.depth + b.rise * t + BANK * Math.max(0, out - b.half),
        );
      },
      profile(down(x, z))[0],
    );
  // The same profile for the GPU.
  const f = (n: number) => `(${n.toExponential()})`,
    u = `((x-${f(piece.x)})*${f(dx)}+(z-${f(piece.z)})*${f(dz)})`;
  return {
    height: (x, z) => -floor(x, z),
    safe: Math.cos(Math.atan(Math.max(fall, beach, banks.length ? BANK : 0))),
    wgsl: banks.reduce(
      (under, b) => {
        const px = `(x-${f(b.from.x)})`,
          pz = `(z-${f(b.from.z)})`,
          t = `clamp((${px}*${f(b.ux)}+${pz}*${f(b.uz)})/${f(b.length)},0.,1.)`,
          out = `length(vec2f(${px}-${f(b.ux * b.length)}*${t},${pz}-${f(b.uz * b.length)}*${t}))`;
        return `max(${under},-(${f(b.from.depth)}+${f(b.rise)}*${t}+${f(BANK)}*max(0.,${out}-${f(b.half)})))`;
      },
      `-clamp(select(${f(atKnee)}+(${u}+${f(knee)})*${f(beach)},${f(piece.depth)}+${u}*${f(fall)},${u}>=${f(-knee)}),${f(SHELF)},${f(deepest)})`,
    ),
    normal: (x, z) => {
      const slopeX = (floor(x + 0.2, z) - floor(x - 0.2, z)) / 0.4,
        slopeZ = (floor(x, z + 0.2) - floor(x, z - 0.2)) / 0.4,
        l = hypot3(slopeX, slopeZ, 1);
      return [slopeX / l, 1 / l, slopeZ / l];
    },
  };
}
