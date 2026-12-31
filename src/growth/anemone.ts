// The anemone family: a fleshy column, a wavy oral disc and many soft tapering tentacles, each swaying on its own.
import type { Vec3 } from "../maths/types";
import { add, norm } from "../maths/vec";
import { curve, ReefMesh, rounded, SKIN } from "./builder";
import { ragged, ReefFamily, type Level } from "./family";
import type { Rng } from "./rng";

export class Anemone extends ReefFamily {
  protected build(
    m: ReefMesh,
    R: Rng,
    level: Level,
    _: number,
    close: boolean,
  ): void {
    const f = this.data.form,
      H = f.column,
      disc = f.disc,
      edge = ragged(R),
      wave = R.range(0, 6.3),
      // how deeply the disc is folded: a carpet anemone's far more than others'
      fold = f.fold ?? 1;
    // The disc's rim is folded and uneven, and the column follows it.
    const rim = (a: number) => disc * (1 + 0.16 * edge(a));
    // folds run in from the rim, lifting it in lobes
    const lobe = (a: number, t: number) =>
      (fold - 1) * 0.05 * Math.sin(a * 6 + wave * 2 + 2 * edge(a)) * t ** 3;
    const top = (a: number, t: number): number =>
      H +
      0.035 * Math.sin(a * 5 + wave) * t * t +
      lobe(a, t) +
      0.02 * edge(a * 2) * t -
      0.02 * t * t;
    const [nu, nv] = [close ? [96, 16] : [48, 8], [24, 4], [12, 2]][level];
    m.surface(
      nu,
      nv,
      (u, v) => {
        const a = u * Math.PI * 2,
          // a column that bulges like a barrel, drawn in again under the disc
          full = 0.62 + 0.4 * v * v + (f.bulge ?? 0) * Math.sin(v * Math.PI),
          r = rim(a) * full * (1 + 0.04 * Math.sin(a * 17) * v);
        return [
          Math.cos(a) * r,
          -0.12 + (top(a, 1) + 0.12) * v,
          Math.sin(a) * r,
        ];
      },
      (_, v) => ({ part: SKIN.tissue, shade: 0.45 + 0.65 * v }),
      { wrap: true, flip: true },
    );
    m.surface(
      nu,
      3,
      (u, v) => {
        const a = u * Math.PI * 2,
          r = rim(a) * 1.02 * (1 - v);
        return [Math.cos(a) * r, top(a, 1 - v), Math.sin(a) * r];
      },
      { part: SKIN.tentacle, shade: 0.55 },
      { wrap: true, flip: true, uv: (u) => [u, 0] },
    );

    const n = f.tentacles,
      step = [1, 2, 5][level],
      sides = close ? 10 : [5, 4, 3][level],
      segments = f.beads ? [9, 4, 2][level] : [6, 3, 2][level],
      wide = [1, 1.4, 2.4][level];
    for (let i = 0; i < n; i++) {
      const out = Math.sqrt((i + 0.6) / n),
        a = i * 2.39996 + R.range(-0.15, 0.15),
        lean = out * out * R.range(0.8, 1.5) + R.range(-0.12, 0.12),
        length = f.length * R.range(0.7, 1.2) * (0.6 + 0.4 * out),
        ph = R.range(0, 6.3),
        shade = R.range(0.8, 1.12),
        jitter = () => R.range(-1, 1),
        r = rim(a) * out,
        root: Vec3 = [Math.cos(a) * r, top(a, out) - 0.012, Math.sin(a) * r],
        dir = norm([Math.cos(a) * lean, 1, Math.sin(a) * lean]),
        // outer tentacles droop over the edge, inner ones stand
        droop: Vec3 = [
          Math.cos(a) * 0.9,
          0.75 - 1.6 * out * out,
          Math.sin(a) * 0.9,
        ],
        path = curve(root, dir, length, 9, droop, 0.14, jitter, f.curl * 0.55),
        // every draw comes before the levels part, so that each level lays out the same tentacles
        girth = R.range(0.85, 1.15);
      if (i % step) continue;
      const pick = Array.from({ length: segments + 1 }, (_, k) =>
          Math.round((k * 9) / segments),
        ),
        points = pick.map((k) => path[k]),
        thick = f.thick * wide * girth;
      // Tapering, then a soft blunt end. A beaded tentacle swells and pinches along its length.
      const radius = points.map((_, k) => {
        const t = k / segments;
        const beads = f.beads && level === 0 ? (k % 2 ? 1.3 : 0.85) : 1;
        // a finger of one width all along, swollen at its blunt end
        if (f.knob) return thick * (k === segments ? f.knob : 1.05 - 0.2 * t);
        return thick * (1.12 - 0.45 * t) * (k === segments ? 0.8 : beads);
      });
      const tip = add(
        points[segments],
        norm(add(points[segments], points[segments - 1], -1)),
        thick * 0.75,
      );
      const look = { part: SKIN.tentacle, ph, base: root, shade },
        lit = (t: number) => shade * (0.72 + 0.34 * Math.min(1, t));
      if (close) {
        const soft = rounded(points, radius);
        m.tube(
          soft.path,
          soft.radius,
          sides,
          look,
          (k) => lit(k / soft.tip),
          true,
        );
      } else if (f.knob) {
        // the swelling rounds off over two more rings
        const way = norm(add(points[segments], points[segments - 1], -1)),
          end = radius[segments];
        m.tube(
          [
            ...points,
            add(points[segments], way, end * 0.7),
            add(points[segments], way, end),
          ],
          [...radius, end * 0.7, 0],
          sides,
          look,
          (k) => lit(k / segments),
        );
      } else
        m.tube([...points, tip], [...radius, 0], sides, look, (k) =>
          lit(k / segments),
        );
    }
  }
}
