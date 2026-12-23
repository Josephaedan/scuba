// Scalar helpers.
import { R } from "./random";

export const rr = (a: number, b: number): number => a + (b - a) * R(),
  clamp = (x: number, a: number, b: number): number =>
    Math.min(b, Math.max(a, x)),
  ss = (a: number, b: number, x: number): number => {
    x = clamp((x - a) / (b - a), 0, 1);
    return x * x * (3 - 2 * x);
  };

/** Everything in two lists, without making a third. */
export function* concat<T>(a: T[], b: T[]): Generator<T> {
  yield* a;
  yield* b;
}
