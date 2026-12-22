// A sand floor that runs down a slope. Pure: no randomness, no noise, any position.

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
}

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
  // The same profile for the GPU.
  const f = (n: number) => `(${n.toExponential()})`,
    u = `((x-${f(piece.x)})*${f(dx)}+(z-${f(piece.z)})*${f(dz)})`;
  return {
    height: (x, z) => -profile(down(x, z))[0],
    safe: Math.cos(Math.atan(Math.max(fall, beach))),
    wgsl: `-clamp(select(${f(atKnee)}+(${u}+${f(knee)})*${f(beach)},${f(piece.depth)}+${u}*${f(fall)},${u}>=${f(-knee)}),${f(SHELF)},${f(deepest)})`,
    normal: (x, z) => {
      const f = profile(down(x, z))[1],
        l = Math.hypot(f, 1);
      return [(f * dx) / l, 1 / l, (f * dz) / l];
    },
  };
}
