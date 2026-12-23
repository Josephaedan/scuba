// The prototype's growth shapes are all replaced by the families in this folder. Its builders drew from the
// reef's ordered stream, so the same number of draws is still made here; without them, everything built and
// placed afterwards would move.
import { R } from "../maths/random";

function skip(draws: number): void {
  for (let i = 0; i < draws; i++) R();
}
function skipSoftCoral(branches: number, tips: number): void {
  skip(branches * (4 + 6 * tips));
}
function skipFan(d = 6): void {
  R(); // the end point's depth jitter
  if (d === 0) return;
  for (let child = 0; child < 2; child++) {
    skip(2); // angle and length
    skipFan(d - 1);
  }
  if (d < 4 && R() < 0.35) {
    R(); // angle
    skipFan(d - 1);
  }
}

/** The draws of the prototype's shapes, in its order. */
export function skipShapes(): void {
  skipSoftCoral(17, 13);
  skipSoftCoral(10, 4);
  skipFan();
  skip(150 * 2); // anemone: two for each of its tentacles
  // sun coral: a tree of 40 stems, four draws for each of three cups, and three for each of three children
  skip(40 * 3 * 4 + 13 * 3 * 3);
  skip(26 * 8); // turf: eight for each blade
}
