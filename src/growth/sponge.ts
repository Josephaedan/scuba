// The sponge families: barrels, tube clusters, lumpy cup sponges and red encrusting sheets.
import { hypot2 } from "../maths/hypot";
import { add, cross, norm, sub } from "../maths/vec";
import { curve, ReefMesh, SKIN, sphere } from "./builder";
import { crust, lumps, ReefFamily, type Level } from "./family";
import type { Rng } from "./rng";
import { dome } from "./stony";

/** Interpolates a profile of [radius, height] points, `v` from 0 to 1 along it. */
function profile(points: [number, number][], v: number): [number, number] {
  const x = v * (points.length - 1),
    i = Math.min(points.length - 2, Math.floor(x)),
    t = x - i,
    a = points[i],
    b = points[i + 1];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export class Barrel extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const belly = R.range(0.45, 0.5),
      mouth = R.range(0.17, 0.21),
      tall = R.range(0.66, 0.8),
      fins = R.int(46, 57),
      k = [R.range(0, 6.3), R.range(0, 6.3), R.range(0, 6.3)],
      knob = lumps(R, 1),
      // up the outside, widest low down, over the thin lip and down into the hollow
      shape: [number, number][] = [
        [0.36, -0.1],
        [belly * 0.93, 0.05],
        [belly, 0.2 * tall],
        [belly * 0.97, 0.36 * tall],
        [belly * 0.87, 0.53 * tall],
        [belly * 0.72, 0.69 * tall],
        [belly * 0.57, 0.83 * tall],
        [mouth * 1.18, 0.94 * tall],
        [mouth * 1.08, tall + 0.012],
        [mouth * 0.95, tall + 0.004],
        [mouth * 0.82, 0.8 * tall],
        [mouth * 0.55, 0.55 * tall],
        [0.001, 0.45 * tall],
      ];
    // Six columns to a fin near by, four to half as many further off, and none in the distance.
    const count = level ? Math.round(fins / 2) : fins,
      [nu, nv] = [
        [count * 6, 46],
        [count * 4, 22],
        [20, 11],
      ][level];
    // How far up a fin's crest a point is, 0 in the groove and 1 on the edge.
    const ridge = (a: number, y: number) => {
      const w =
          a * count +
          2.6 * Math.sin(y * 8 + a * 3 + k[0]) +
          0.6 * Math.sin(y * 17 - a * 7 + k[1]),
        // Where one set of fins gives way to a second set half a fin over, they fork or break off.
        other = Math.min(
          1,
          Math.max(
            0,
            0.5 +
              4 *
                Math.sin(a * 5 + y * 5 + k[1]) *
                Math.sin(a * 3 - y * 6 + k[2]),
          ),
        ),
        crest = (x: number) => (1 - Math.abs(Math.sin(x / 2))) ** 1.3;
      return Math.max(crest(w) * (1 - other), crest(w + Math.PI) * other);
    };
    // the fins run up to just under the lip
    const outside = (v: number) =>
      v < 0.54 ? 1 : Math.max(0, 1 - (v - 0.54) * 10);
    m.surface(
      nu,
      nv,
      (u, v) => {
        const a = u * Math.PI * 2,
          [r, y] = profile(shape, v),
          fin =
            level === 2
              ? 0.3
              : ridge(a, y) * (0.9 + 0.2 * Math.sin(a * 11 + y * 4 + k[2])),
          out =
            r +
            outside(v) * Math.min(1, 0.45 + v * 3) * 0.042 * fin +
            (v > 0.5 ? 0.004 * Math.sin(a * 19 + y * 31) : 0),
          rimWave = v > 0.55 && v < 0.82 ? 0.025 * knob(a * 2.2, 1) : 0;
        return [Math.cos(a) * out, y + rimWave, Math.sin(a) * out];
      },
      (u, v, p) => {
        const height = Math.min(1, p[1] / tall),
          fin =
            level === 2 ? 0.3 : ridge(u * Math.PI * 2, profile(shape, v)[1]);
        return {
          part: SKIN.sponge,
          shade:
            // a pale rim, then dark down into the hollow
            v > 0.62 && v <= 0.76
              ? 1.15
              : v > 0.76
                ? Math.max(0.16, 0.6 - (v - 0.76) * 2.2)
                : // pale edges to the fins and shadow between them
                  0.42 +
                  0.34 * height +
                  outside(v) * (1.05 * fin * fin - 0.18) +
                  (1 - outside(v)) * 0.12,
        };
      },
      { wrap: true, flip: true },
    );
  }
}

export class Tube extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const n = R.int(4, 7);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + R.range(-0.4, 0.4),
        lean = R.range(0.1, 0.55),
        length = R.range(0.35, 0.95) * (i ? 1 : 1.1),
        r = R.range(0.055, 0.085),
        k = [R.range(0, 6.3), R.range(0, 6.3)],
        path = curve(
          [Math.cos(a) * 0.08, -0.05, Math.sin(a) * 0.08],
          [Math.cos(a) * lean, 1, Math.sin(a) * lean],
          length,
          6,
          [0, 1, 0],
          0.14,
          () => R.range(-1, 1),
          0.09,
        ),
        d = norm(sub(path[6], path[0])),
        side = norm(cross(d, [0, 0, 1])),
        up = cross(d, side);
      const [nu, nv] = [
        [20, 22],
        [10, 12],
        [6, 8],
      ][level];
      m.surface(
        nu,
        nv,
        (u, v) => {
          // the first three quarters climb the outside, then over the lip and back down inside
          const h = v < 0.75 ? v / 0.75 : v < 0.8 ? 1 : 1 - (v - 0.8) / 0.34,
            x = h * 6,
            j = Math.min(5, Math.floor(x)),
            p = add(path[j], sub(path[j + 1], path[j]), x - j),
            t = u * Math.PI * 2,
            wart = Math.sin(t * 5 + k[0] + h * 7) * Math.sin(h * 27 + k[1]),
            rr =
              r *
              (0.75 + 0.35 * Math.sin(h * 2.4) + 0.14 * h ** 6) *
              (v < 0.75 ? 1 + 0.13 * wart : v < 0.8 ? 0.82 : 0.58);
          return add(
            add(add(p, side, Math.cos(t) * rr), up, Math.sin(t) * rr),
            d,
            v > 0.75 && v <= 0.8 ? r * 0.16 : 0,
          );
        },
        (_, v) => ({
          part: SKIN.sponge,
          shade: v < 0.75 ? 0.5 + 0.7 * v : v < 0.8 ? 1.2 : 0.2,
        }),
        { wrap: true },
      );
    }
  }
}

export class LumpySponge extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const at = dome(R, 0.55, 0.42, 14, 7),
      k = [R.range(0, 6.3), R.range(0, 6.3)];
    const [nu, nv] = [
      [64, 28],
      [30, 13],
      [13, 6],
    ][level];
    m.surface(
      nu,
      nv,
      (u, v) => {
        const p = at(u, v),
          a = u * Math.PI * 2,
          // short blunt points all over
          spine =
            level === 2
              ? 0
              : Math.max(
                  0,
                  Math.sin(a * 13 + k[0]) * Math.sin(v * 37 + k[1]),
                ) **
                  2 *
                Math.min(1, (1 - v) * 10);
        return [
          p[0] * (1 + 0.14 * spine),
          p[1] * (1 + 0.14 * spine),
          p[2] * (1 + 0.14 * spine),
        ];
      },
      (_, v) => ({
        part: SKIN.sponge,
        shade: 0.5 + 0.6 * Math.min(1, v * 1.5),
      }),
      { wrap: true },
    );
  }
}

/** A thin sheet with raised openings, over whatever it grows on. */
export class Sheet extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const c = crust(m, R, level, SKIN.sponge, 0.52, 0.05, 0.03);
    if (level === 2) return;
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + R.range(-0.5, 0.5),
        p = c.at(a, R.range(0.25, 0.9)),
        r = R.range(0.022, 0.045),
        h = r * R.range(0.8, 1.7),
        d = sphere(i, 40);
      const top = add(p, norm([d[0] * 0.3, 1, d[2] * 0.3]), h);
      m.tube(
        [
          add(p, [0, -1, 0], 0.01),
          top,
          add(top, [0, 0.008, 0]),
          add(top, [0, -1, 0], 0.012),
        ],
        [r * 2.1, r * 0.85, r * 0.5, 0],
        level ? 6 : 12,
        { part: SKIN.sponge },
        (j) => [0.85, 1.2, 0.8, 0.5][j],
      );
    }
  }
}
