// How long each animal is: lengths within a species follow a bell curve round the species' usual length, cut off at
// both ends so that none is a freak. One random number makes one length, so no other draw moves.
import { R } from "../maths/random";
import { clamp } from "../maths/util";

/** The standard deviation of a species' lengths, as a share of its usual length. */
export const SPREAD = 0.12;
/** No animal is further from the usual length than this many standard deviations. */
export const CUT = 2.5;

/** The share of a normal distribution below z standard deviations (Abramowitz and Stegun 26.2.17). */
export function below(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z)),
    tail =
      0.3989422804 *
      Math.exp((-z * z) / 2) *
      t *
      (0.31938153 +
        t *
          (-0.356563782 +
            t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - tail : tail;
}

const LEAST = below(-CUT);

/** The length of an animal of a species usually `usual` m long, from one random number `u` from 0 to 1. */
export function lengthFrom(u: number, usual: number): number {
  const share = LEAST + u * (1 - 2 * LEAST);
  // the curve has no inverse in closed form: halve the span until it is found
  let lo = -CUT,
    hi = CUT;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (below(mid) < share) lo = mid;
    else hi = mid;
  }
  return usual * (1 + (SPREAD * (lo + hi)) / 2);
}

/** A length drawn from the current random stream. */
export const drawLength = (usual: number): number => lengthFrom(R(), usual);

/** One animal's length, m, and its species' usual one. */
export interface Size {
  length: number;
  usual: number;
}

/** Where a length lies on its species' curve, in standard deviations from the middle. */
export const deviation = ({ length, usual }: Size): number =>
  clamp((length / usual - 1) / SPREAD, -CUT, CUT);

/** The share of its species that is smaller, 0 to 1. */
export const smallerShare = (s: Size): number =>
  (below(deviation(s)) - LEAST) / (1 - 2 * LEAST);

/** A length in the unit a diver would use. */
export function lengthText(m: number): string {
  if (m >= 1) return `${m.toFixed(2)} m`;
  if (m >= 0.1) return `${Math.round(m * 100)} cm`;
  if (m >= 0.01) return `${(m * 100).toFixed(1)} cm`;
  return `${(m * 1000).toFixed(1)} mm`;
}
