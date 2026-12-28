// The shapes of the corals and anemones recorded at a site that no other family draws: bubble-tipped and
// mushroom anemones, harp and candelabra sea fans, a finger-lobed leather coral, and three encrusting stony
// corals told apart by their knobs, ridges and horns.
import { hypot2 } from "../maths/hypot";
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";
import { rounded, curve, ReefMesh, SKIN, sphere } from "./builder";
import { crust, ragged, ReefFamily, type Crust, type Level } from "./family";
import { rng, type Rng } from "./rng";
import { polyp } from "./stony";

/** A short column and its disc: what a bubble-tip stands on. */
function stump(
  m: ReefMesh,
  level: Level,
  radius: number,
  height: number,
  x = 0,
  z = 0,
): void {
  const sides = [24, 14, 9][level];
  m.tube(
    [
      [x, -0.1, z],
      [x, height * 0.5, z],
      [x, height, z],
      [x, height * 1.02, z],
    ],
    [radius * 0.62, radius * 0.7, radius, 0],
    sides,
    { part: SKIN.tissue, shade: 0.8 },
  );
}

/** Fat tentacles that swell to a bulb below a small pale tip. */
export class Bubble extends ReefFamily {
  protected build(
    m: ReefMesh,
    R: Rng,
    level: Level,
    _: number,
    close: boolean,
  ): void {
    const f = this.data.form,
      polyps = f.polyps ?? 1;
    // A colonial one is several small polyps close together, each like a little anemone.
    for (let c = 0; c < polyps; c++) {
      const a = c * 2.4,
        away = polyps > 1 ? 0.3 * Math.sqrt(c) : 0;
      this.polyp(m, R, level, close, Math.cos(a) * away, Math.sin(a) * away);
    }
  }

  private polyp(
    m: ReefMesh,
    R: Rng,
    level: Level,
    close: boolean,
    cx: number,
    cz: number,
  ): void {
    const f = this.data.form;
    stump(m, level, f.disc * 0.8, f.column ?? 0.16, cx, cz);
    const n = f.tentacles,
      step = [1, 2, 4][level],
      sides = [8, 6, 4][level],
      wide = [1, 1.35, 2][level];
    for (let i = 0; i < n; i++) {
      const out = Math.sqrt((i + 0.6) / n),
        a = i * 2.39996 + R.range(-0.2, 0.2),
        lean = out * R.range(0.7, 1.4),
        length = f.length * R.range(0.65, 1.15),
        bulb = f.thick * R.range(1.7, 2.5),
        ph = R.range(0, 6.3),
        shade = R.range(0.82, 1.12),
        root: Vec3 = [
          cx + Math.cos(a) * f.disc * out,
          (f.column ?? 0.16) - 0.01 - 0.03 * out,
          cz + Math.sin(a) * f.disc * out,
        ],
        path = curve(
          root,
          [Math.cos(a) * lean, 1, Math.sin(a) * lean],
          length,
          5,
          [0, 1, 0],
          0.12,
          () => R.range(-1, 1),
          0.28,
        );
      if (i % step) continue;
      const t = f.thick * wide,
        b = bulb * wide,
        way = norm(sub(path[5], path[4]));
      if (close) {
        // the same bulb, on a curve and closed by a dome
        const soft = rounded(
          [...path.slice(0, 6), add(path[5], way, b * 0.35)],
          [t, t * 0.9, t * 0.85, t * 0.9, t, b * 0.95, b * 0.75],
        );
        m.tube(
          soft.path,
          soft.radius,
          28,
          { part: SKIN.tentacle, ph, base: root, shade },
          (k) => shade * (0.6 + 0.07 * Math.min(7, k / 3)),
          true,
        );
        continue;
      }
      m.tube(
        [
          ...(level === 2 ? [path[0], path[3]] : path.slice(0, 4)),
          path[4],
          path[5],
          add(path[5], way, b * 0.7),
          add(path[5], way, b * 1.1),
        ],
        level === 2
          ? [t, t, b * 0.8, b, b * 0.6, 0]
          : [t, t * 0.9, t * 0.85, t, b * 0.85, b, b * 0.62, 0],
        sides,
        { part: SKIN.tentacle, ph, base: root, shade },
        (k) => shade * (0.6 + 0.07 * k),
      );
    }
  }
}

/** A few broad soft discs close together, each covered in short knobs, with a raised mouth. */
export class Mushroom extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    // One great flat disc, or a few close together.
    const f = this.data.form,
      discs = f.discs ?? R.int(3, 5);
    for (let d = 0; d < discs; d++) {
      const a = d * 2.4 + R.range(-0.4, 0.4),
        away = d ? R.range(0.26, 0.4) : 0,
        cx = Math.cos(a) * away,
        cz = Math.sin(a) * away,
        r = R.range(0.2, 0.3) * (f.wide ?? 1),
        high = R.range(0.02, 0.06),
        edge = ragged(R),
        phase = R.range(0, 6.3);
      const at = (u: number, v: number): Vec3 => {
        // v runs from the middle out
        const t = u * Math.PI * 2,
          rr = r * v * (1 + 0.14 * edge(t));
        return [
          cx + Math.cos(t) * rr,
          high + 0.035 * Math.sin(t * 5 + phase) * v * v + 0.02 * (1 - v),
          cz + Math.sin(t) * rr,
        ];
      };
      m.tube(
        [
          [cx, -0.06, cz],
          [cx, high * 0.9, cz],
        ],
        [r * 0.35, r * 0.6],
        [10, 7, 5][level],
        { part: SKIN.tissue, shade: 0.6 },
      );
      const [nu, nv] = [
        [32, 5],
        [18, 3],
        [10, 2],
      ][level];
      m.surface(
        nu,
        nv,
        at,
        { part: SKIN.tentacle, shade: 0.7 },
        {
          wrap: true,
          uv: (u) => [u, 0.45],
        },
      );
      const n = f.warts ?? 90,
        step = [1, 3, 0][level];
      for (let i = 0; i < n; i++) {
        const v = Math.sqrt((i + 0.5) / n),
          p = at(((i * 2.39996) / (Math.PI * 2)) % 1, v),
          length = R.range(0.012, 0.03) * (v < 0.2 ? 1.8 : 1) * (f.knob ?? 1),
          shade = R.range(0.8, 1.2);
        if (!step || i % step) continue;
        const top = add(p, [(p[0] - cx) * 0.06, length, (p[2] - cz) * 0.06]);
        m.tube(
          [p, top, add(top, [0, 0.006, 0])],
          [0.011 * (level ? 1.6 : 1), 0.008 * (level ? 1.6 : 1), 0],
          level ? 3 : 5,
          { part: SKIN.tentacle, ph: i, base: p, shade },
          (k) => shade * (0.8 + 0.2 * k),
        );
      }
    }
  }
}

/** A round branch of a sea fan, with its polyps out over it. */
function limb(
  m: ReefMesh,
  buds: Rng,
  level: Level,
  path: Vec3[],
  r: number,
  shade: number,
  arm: number,
): void {
  const step = [1, 2, 4][level],
    points = path.filter((_, i) => i % step === 0 || i === path.length - 1),
    wide = r * [1, 1.1, 1.45][level];
  m.tube(
    [...points, add(points[points.length - 1], [0, wide * 0.7, 0])],
    [...points.map(() => wide), 0],
    [7, 5, 3][level],
    { part: SKIN.branchlet, shade },
    (i) => shade * (0.8 + (0.3 * i) / points.length),
  );
  if (level) return;
  for (let i = 1; i < path.length; i++)
    for (let k = 0; k < 4; k++) {
      const along = sub(path[i], path[i - 1]),
        p = add(path[i - 1], along, k / 4),
        out = norm(
          cross(along, [
            buds.range(-1, 1),
            buds.range(-1, 1),
            buds.range(-1, 1),
          ]),
        );
      polyp(m, buds, add(p, out, r * 0.8), out, arm, 5);
    }
}

/** A short stem that forks into two arms, each with a comb of many upright whips, all in one plane. */
export class Harp extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level, variant: number): void {
    const buds = rng(`${this.data.seed}/${variant}/polyps`),
      jitter = () => R.range(-1, 1);
    limb(
      m,
      buds,
      level,
      [
        [0, -0.08, 0],
        [0, 0.04, 0],
        [0, 0.14, 0],
      ],
      0.024,
      0.8,
      0.01,
    );
    for (const side of [-1, 1]) {
      const arm: Vec3[] = [[0, 0.12, 0]];
      for (let i = 1; i <= 8; i++)
        arm.push([
          side * 0.065 * i,
          0.12 + 0.19 * (1 - (1 - i / 8) ** 2) + 0.008 * jitter(),
          0.012 * jitter(),
        ]);
      limb(m, buds, level, arm, 0.015, 0.85, 0.01);
      for (let i = 0; i < 16; i++) {
        const x = (i + 0.5) / 2,
          j = Math.floor(x),
          from = add(arm[j], sub(arm[j + 1], arm[j]), x - j),
          up = curve(
            from,
            [side * 0.35, 1, 0],
            R.range(0.42, 0.62) * (1 - 0.28 * (i / 16)),
            8,
            [0, 1, 0],
            0.35,
            jitter,
            0.025,
          );
        limb(m, buds, level, up, 0.0075, R.range(0.9, 1.15), 0.012);
      }
    }
  }
}

/** A few thick whips that fork low down and turn upright: a candelabra. */
export class Candelabra extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level, variant: number): void {
    const buds = rng(`${this.data.seed}/${variant}/polyps`),
      jitter = () => R.range(-1, 1),
      grow = (p: Vec3, d: Vec3, length: number, k: number) => {
        const path = curve(p, d, length, 8, [0, 1, 0], 0.2, jitter, 0.08);
        limb(m, buds, level, path, 0.022, R.range(0.85, 1.15), 0.024);
        if (k)
          for (const side of [-1, 1])
            grow(
              path[R.int(2, 6)],
              norm([d[0] + side * R.range(0.6, 1), 0.3, d[2] + jitter() * 0.3]),
              length * R.range(0.7, 0.9),
              k - 1,
            );
      };
    for (const side of [-1, 1])
      grow(
        [0, -0.04, 0],
        [side * R.range(0.4, 0.8), 0.8, jitter() * 0.2],
        R.range(0.5, 0.65),
        1,
      );
  }
}

/** Short thick fleshy fingers, blunt ended, dotted with pale polyps. */
export class Fingers extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level, variant: number): void {
    const buds = rng(`${this.data.seed}/${variant}/polyps`),
      n = R.int(4, 7);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + R.range(-0.4, 0.4),
        lean = R.range(0.3, 1.1),
        path = curve(
          [Math.cos(a) * 0.09, -0.06, Math.sin(a) * 0.09],
          [Math.cos(a) * lean, 1, Math.sin(a) * lean],
          R.range(0.34, 0.62),
          6,
          [0, 1, 0],
          0.1,
          () => R.range(-1, 1),
          0.16,
        ),
        r = R.range(0.075, 0.105),
        way = norm(sub(path[6], path[5])),
        wide = [1.15, 1, 0.92, 0.9, 0.94, 1, 0.92];
      m.tube(
        [...path, add(path[6], way, r * 0.55), add(path[6], way, r * 0.8)],
        [...wide.map((w) => r * w), r * 0.6, 0],
        [14, 9, 6][level],
        { part: SKIN.branchlet, shade: 0.95 },
        (k) => 0.6 + 0.07 * k,
      );
      if (level) continue;
      for (let j = 0; j < 46; j++) {
        const x = 1 + buds.next() * 5.6,
          k = Math.min(5, Math.floor(x)),
          along = sub(path[k + 1], path[k]),
          out = norm(
            cross(along, [
              buds.range(-1, 1),
              buds.range(-1, 1),
              buds.range(-1, 1),
            ]),
          ),
          p = add(add(path[k], along, x - k), out, r * wide[k]);
        polyp(m, buds, p, out, 0.028, 8);
      }
    }
  }
}

/** The crust the three below stand on, with its polyps, and the places for what rises from it. */
abstract class Encrusting extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level, variant: number): void {
    const c = crust(m, R, level, SKIN.stony, 0.48, 0.09, 0.04);
    this.raise(m, R, level, c);
    if (level) return;
    const buds = rng(`${this.data.seed}/${variant}/polyps`);
    for (let i = 0; i < 150; i++) {
      const p = c.at(i * 2.39996, 1 - Math.sqrt((i + 0.5) / 150) * 0.85);
      polyp(m, buds, add(p, [0, 0.006, 0]), [0, 1, 0], 0.018, 5);
    }
  }

  protected abstract raise(m: ReefMesh, R: Rng, level: Level, c: Crust): void;
}

/** Short knobbed columns. */
export class Knobs extends Encrusting {
  protected raise(m: ReefMesh, R: Rng, level: Level, c: Crust): void {
    for (let i = 0; i < 55; i++) {
      const p = c.at(i * 2.39996, R.range(0.12, 0.95) * (1 - (0.3 * i) / 55)),
        h = R.range(0.04, 0.12),
        r = R.range(0.028, 0.048),
        top = add(p, [R.range(-0.02, 0.02), h, R.range(-0.02, 0.02)]);
      if (level === 2 && i % 3) continue;
      // a rounded knob
      m.tube(
        [
          add(p, [0, -0.03, 0]),
          top,
          add(top, [0, r * 0.5, 0]),
          add(top, [0, r * 0.8, 0]),
          add(top, [0, r * 0.9, 0]),
        ],
        [r * 1.35, r, r * 0.8, r * 0.45, 0],
        [9, 6, 4][level],
        { part: SKIN.branchlet, shade: 0.9 },
        (k) => 0.55 + 0.14 * k,
      );
    }
  }
}

/** Short, sharp, winding ridges. */
export class Ridges extends Encrusting {
  protected raise(m: ReefMesh, R: Rng, level: Level, c: Crust): void {
    for (let i = 0; i < 55; i++) {
      const a = i * 2.39996,
        t = 1 - Math.sqrt((i + 0.5) / 55) * 0.86,
        turn = R.range(0, 6.3),
        bend = R.range(-1.6, 1.6),
        length = R.range(0.13, 0.26),
        start = c.at(a, t),
        path: Vec3[] = [];
      for (let j = 0; j <= 4; j++) {
        const s = (j / 4 - 0.5) * length,
          h = turn + bend * (j / 4 - 0.5),
          x = start[0] + Math.cos(h) * s,
          z = start[2] + Math.sin(h) * s,
          on = c.at(Math.atan2(z, x), Math.max(0, 1 - hypot2(x, z) / 0.48));
        path.push([x, on[1] + 0.012 + (j % 4 ? 0.012 : 0), z]);
      }
      if (level === 2) continue;
      m.tube(path, [0, 0.01, 0.012, 0.01, 0], level ? 4 : 6, {
        part: SKIN.stony,
        shade: 1.1,
      });
    }
  }
}

/** Small cones crowded all over: the hillocks of a horn coral. */
export class Hillocks extends Encrusting {
  protected raise(m: ReefMesh, R: Rng, level: Level, c: Crust): void {
    const n = 170;
    for (let i = 0; i < n; i++) {
      const s = sphere(i, n),
        p = c.at(i * 2.39996, 1 - Math.sqrt((i + 0.5) / n) * 0.9),
        h = R.range(0.035, 0.085),
        r = R.range(0.018, 0.03),
        lean = R.range(-0.5, 0.5);
      if ([0, i % 2, i % 4][level]) continue;
      m.tube(
        [add(p, [0, -0.015, 0]), add(p, [s[0] * h * lean, h, s[2] * h * lean])],
        [r * (level ? 1.3 : 1), 0],
        [6, 4, 3][level],
        { part: SKIN.branchlet, shade: 0.95 },
        (k) => 0.65 + 0.5 * k,
      );
    }
  }
}
