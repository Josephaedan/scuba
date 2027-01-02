// Where a piece of growth is drawn, as the rock under it changes shape with distance.
import { COARSE, FINE } from "../shaders/detail";
import type { Growth } from "./place";

/** A share of the fine or coarse part of the rock's shape, as the reef's vertex shader fades it. */
const share = ([from, to]: readonly number[], d: number): number => {
  const t = Math.min(1, Math.max(0, (d - from) / (to - from)));
  return 1 - t * t * (3 - 2 * t);
};

/**
 * Where a piece is drawn when seen from this far, written to the start of `out`: it moves with the shape of the
 * rock under it.
 */
export function drawnAt<T extends number[] | Float32Array>(
  o: Growth,
  distance: number,
  out: T,
): T {
  const s = o.seat,
    coarse = s ? share(COARSE, distance) : 0,
    fine = s ? share(FINE, distance) : 0;
  for (let k = 0; k < 3; k++)
    out[k] = o.p[k] + (s ? s[k] * coarse + s[k + 4] * fine : 0);
  return out;
}
