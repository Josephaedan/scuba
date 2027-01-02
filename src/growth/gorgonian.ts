// The Mediterranean gorgonians: a bush of a few bent planes of fine branching twigs. Every twig is a strip of its
// own, not a painted sheet, so there is water to be seen between them at every detail level.
import type { Vec3 } from "../maths/types";
import { ReefMesh, SKIN } from "./builder";
import { ReefFamily, type Level } from "./family";
import type { Rng } from "./rng";

/** A twig in its plane: points across and up, and its order, 0 for a main branch. */
interface Twig {
  path: [number, number][];
  order: number;
  shade: number;
}

/** A path from p, heading h radians from straight up, that turns upward as it goes. */
function twig(
  R: Rng,
  p: [number, number],
  h: number,
  length: number,
  steps: number,
): [number, number][] {
  const path: [number, number][] = [p];
  for (let i = 1; i <= steps; i++) {
    h = h * 0.82 + R.range(-0.3, 0.3);
    const [x, y] = path[i - 1];
    path.push([
      x + (Math.sin(h) * length) / steps,
      y + (Math.cos(h) * length) / steps,
    ]);
  }
  return path;
}

function plan(R: Rng, mains: number, deep = false): Twig[] {
  const last = deep ? 3 : 2;
  const out: Twig[] = [];
  const heading = ([a, b]: [number, number], [c, d]: [number, number]) =>
    Math.atan2(c - a, d - b);
  const grow = (
    p: [number, number],
    h: number,
    length: number,
    order: number,
  ) => {
    const path = twig(R, p, h, length, [6, 3, 2, 2][order]);
    out.push({ path, order, shade: R.range(0.8, 1.2) });
    if (order === last) return;
    let side = R.next() < 0.5 ? 1 : -1;
    for (let i = 1; i < path.length; i++) {
      // the sides of a branch take turns, unevenly, so that the outline is ragged
      for (let k = 0; k < (deep ? [3, 2, 3, 0][order] : order ? 1 : 2); k++) {
        if (R.next() < 0.2) continue;
        side = -side;
        const from = path[i - 1],
          t = R.next(),
          q: [number, number] = [
            from[0] + (path[i][0] - from[0]) * t,
            from[1] + (path[i][1] - from[1]) * t,
          ];
        grow(
          q,
          heading(from, path[i]) + side * R.range(0.65, 1.25),
          order === 2
            ? R.range(0.03, 0.065)
            : order
              ? R.range(0.07, 0.17)
              : R.range(0.16, 0.4) * (1 - i / 11),
          order + 1,
        );
      }
    }
  };
  for (let i = 0; i < mains; i++)
    grow(
      [R.range(-0.03, 0.03), 0.04],
      ((i + 0.5) / mains - 0.5) * 2.3 + R.range(-0.2, 0.2),
      R.range(0.45, 0.88),
      0,
    );
  return out;
}

export class Gorgonian extends ReefFamily {
  protected build(
    m: ReefMesh,
    R: Rng,
    level: Level,
    _variant: number,
    _close: boolean,
    natural: boolean,
  ): void {
    const { planes, mains, width, deep } = this.data.form,
      turn = R.range(0, Math.PI);
    m.tube(
      [
        [0, -0.06, 0],
        [0, 0.07, 0],
      ],
      [width * 2.6, width * 1.6],
      level === 2 ? 3 : 5,
      { part: SKIN.gorgonian, shade: 0.6, ph: 0 },
    );
    for (let k = 0; k < planes; k++) {
      // the planes cross at shallow angles, one a little before another
      const a = turn + (k - (planes - 1) / 2) * R.range(0.5, 0.95),
        c = Math.cos(a),
        s = Math.sin(a),
        off = (k - (planes - 1) / 2) * R.range(0.05, 0.11),
        bend = R.range(-0.35, 0.35),
        size = k === (planes - 1) >> 1 ? 1 : R.range(0.66, 0.9),
        across: Vec3 = [-s, 0, c],
        at = ([x, y]: [number, number]): Vec3 => {
          const z = off + bend * x * x;
          return [(x * c - z * s) * size, y * size, (x * s + z * c) * size];
        };
      let fine = 0;
      for (const t of plan(R, mains, !!deep)) {
        // far off, every other one of the finest twigs stands for two
        if (level === 2 && t.order >= 2 && fine++ % 2) continue;
        const end = t.path.length - 1,
          points =
            level === 0
              ? t.path
              : level === 1 || t.order === 0
                ? [t.path[0], t.path[end >> 1], t.path[end]]
                : [t.path[0], t.path[end]],
          half =
            width *
            (natural ? [1.5, 1.8, 2.3][level] : 1) *
            (deep ? [2.6, 1.2, 0.6, 0.5] : [1.35, 1, 0.85])[t.order] *
            [1, 1.15, 1.5][level];
        m.ribbon(
          points.map(at),
          across,
          (u) => half * (t.order ? 1 - 0.25 * u : 1 - 0.55 * u),
          // over 1.24 marks a fine twig of a fan whose net and branches differ in colour
          {
            part: SKIN.gorgonian,
            shade: deep ? (t.order >= 2 ? 1.27 : 0.9) : t.shade,
            ph: k * 2,
          },
        );
      }
    }
  }
}
