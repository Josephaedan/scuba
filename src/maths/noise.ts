// Value noise on a 4096-entry table filled from the random stream.
import { mark, R, restart, seed } from "./random";

/** Where the random stream stood when the table was filled. The terrain's GPU query rebuilds the table from it. */
export const PT_SEED = seed;
// The first draws of the seed, even if something drew before this module was loaded, as a test run before can:
// the terrain would otherwise depend on what had run.
restart();
export const PT = new Float32Array(4096).map(R);
/** Puts the random stream back to just after the table was filled, which is where every reef starts. */
export const rewindToReefStart = mark();
export const h3 = (x: number, y: number, z: number): number =>
  PT[
    (Math.imul(x, 374761) ^ Math.imul(y, 668265) ^ Math.imul(z, 127413)) & 4095
  ];
export function vn(x: number, y: number, z: number): number {
  const X = Math.floor(x),
    Y = Math.floor(y),
    Z = Math.floor(z);
  let a = x - X,
    b = y - Y,
    c = z - Z;
  a = a * a * (3 - 2 * a);
  b = b * b * (3 - 2 * b);
  c = c * c * (3 - 2 * c);
  const l = (p: number, q: number, t: number): number => p + (q - p) * t;
  return (
    l(
      l(
        l(h3(X, Y, Z), h3(X + 1, Y, Z), a),
        l(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), a),
        b,
      ),
      l(
        l(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), a),
        l(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), a),
        b,
      ),
      c,
    ) *
      2 -
    1
  );
}
