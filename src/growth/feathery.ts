// The fine growth: black coral bushes, whip corals, feather hydroids and low turf.
import { hypot2 } from "../maths/hypot";
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";
import { curve, ReefMesh, SKIN, type Look } from "./builder";
import { crust, ReefFamily, type Level } from "./family";
import { rng, type Rng } from "./rng";
import { polyp } from "./stony";

/** A feather: a flat strip that the shader cuts into a stem and side hairs. */
function plume(
  m: ReefMesh,
  path: Vec3[],
  across: Vec3,
  half: number,
  ph: number,
  shade: number,
): void {
  m.ribbon(path, across, (t) => half * Math.sin(Math.PI * (0.1 + 0.88 * t)), {
    part: SKIN.frond,
    ph,
    shade,
  });
}

export class BlackCoral extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const jitter = () => R.range(-1, 1),
      wood = { part: SKIN.cupWall, shade: 0.7 };
    let frond = 0;
    const grow = (p: Vec3, d: Vec3, length: number, r: number, k: number) => {
      const path = curve(p, d, length, 5, [0, 1, 0], 0.12, jitter, 0.22);
      if (level < 2 || k > 0)
        m.tube(
          path,
          (i) => r * (1 - i * 0.11) * (level ? 1.3 : 1),
          [6, 4, 3][level],
          wood,
        );
      for (let i = 0; i < (k ? 8 : 22); i++) {
        const j = 1 + (i % 5),
          along = norm(sub(path[j], path[j - 1])),
          side = norm(cross(along, [jitter(), jitter(), jitter()])),
          dir = norm(add(add(side, along, 0.8), [0, 1, 0], 0.15)),
          stem = curve(
            path[j],
            dir,
            R.range(0.07, 0.15),
            4,
            [0, -1, 0],
            0.1,
            jitter,
            0.1,
          ),
          across: Vec3 = [jitter(), jitter(), jitter()],
          ph = R.range(0, 6.3),
          shade = R.range(0.75, 1.2);
        frond++;
        const step = [1, 3, 6][level];
        if (frond % step) continue;
        plume(m, stem, across, 0.017 * [1, 1.8, 3][level], ph, shade);
      }
      if (k)
        for (let i = 0; i < 3; i++)
          grow(
            path[2 + i],
            norm(
              add(
                d,
                [Math.cos(i * 2.5 + p[1] * 40), 0.15, Math.sin(i * 2.5)],
                1,
              ),
            ),
            length * R.range(0.65, 0.85),
            r * 0.62,
            k - 1,
          );
    };
    grow([0, -0.06, 0], [jitter() * 0.3, 1, jitter() * 0.3], 0.4, 0.024, 2);
  }
}

export class Whip extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level, variant: number): void {
    const n = R.int(6, 13),
      jitter = () => R.range(-1, 1),
      // the polyps are only on the near level, so they draw from their own stream
      buds = rng(`${this.data.seed}/${variant}/polyps`);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + jitter() * 0.3,
        lean = R.range(0.05, 0.6),
        path = curve(
          [Math.cos(a) * 0.05, -0.05, Math.sin(a) * 0.05],
          [Math.cos(a) * lean, 1, Math.sin(a) * lean],
          R.range(0.45, 1.05),
          16,
          [0, 1, 0],
          0.08,
          jitter,
          0.1,
        ),
        shade = R.range(0.8, 1.15),
        step = [1, 2, 4][level],
        points = path.filter((_, j) => j % step === 0),
        r = 0.009 * [1, 1.15, 1.7][level];
      m.tube(
        points,
        points.map((_, j) => r * (1 - 0.45 * (j / (points.length - 1)))),
        [6, 4, 3][level],
        { part: SKIN.cupWall, shade },
      );
      for (let j = 1; j < 16; j++)
        for (let k = 0; k < 3; k++) {
          const along = sub(path[j + 1], path[j]),
            p = add(path[j], along, k / 3),
            out = norm(cross(along, [jitter(), jitter(), jitter()]));
          if (level === 0) polyp(m, buds, add(p, out, r * 0.6), out, 0.019, 5);
        }
    }
  }
}

export class Hydroid extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const n = R.int(9, 14),
      jitter = () => R.range(-1, 1);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + jitter() * 0.4,
        lean = R.range(0.2, 1),
        from: Vec3 = [
          Math.cos(a) * R.range(0, 0.22),
          -0.03,
          Math.sin(a) * R.range(0, 0.22),
        ],
        path = curve(
          from,
          [Math.cos(a) * lean, 1, Math.sin(a) * lean],
          R.range(0.28, 0.6),
          7,
          [Math.cos(a), -0.3, Math.sin(a)],
          0.16,
          () => 0,
        ),
        across: Vec3 = [-Math.sin(a), jitter() * 0.3, Math.cos(a)],
        ph = R.range(0, 6.3),
        shade = R.range(0.8, 1.2);
      if (level === 2 && i % 2) continue;
      const steps = [7, 4, 3][level],
        points = Array.from(
          { length: steps + 1 },
          (_, k) => path[Math.round((k * 7) / steps)],
        );
      plume(m, points, across, level === 2 ? 0.1 : 0.072, ph, shade);
    }
  }
}

/** Turf on a wreck: short fine hairs, close set in small clumps with bare mat between. */
function clumps(m: ReefMesh, R: Rng, level: Level, fine: Rng | null): void {
  crust(m, R, level, SKIN.mat, 0.44, 0.022, 0.02);
  const jitter = () => R.range(-1, 1),
    step = [1, 4, 16][level];
  let tuft: Vec3 = [0, 0, 0],
    tall = 0;
  for (let i = 0; i < 1100; i++) {
    if (i % 24 === 0) {
      const a = R.range(0, 6.28),
        r = 0.43 * Math.sqrt(R.next());
      tuft = [Math.cos(a) * r, 0, Math.sin(a) * r];
      tall = R.range(0.014, 0.034);
    }
    const out: Vec3 = [jitter(), 0, jitter()],
      foot = add(tuft, out, 0.035),
      h = tall * R.range(0.6, 1.2),
      lean: Vec3 = [out[0] + 0.5 * jitter(), 1.1, out[2] + 0.5 * jitter()],
      across: Vec3 = [jitter(), jitter() * 0.3, jitter()],
      shade = R.range(0.8, 1.4);
    if (i % step) continue;
    foot[1] = 0.03 * (1 - (hypot2(foot[0], foot[2]) / 0.56) ** 2) - 0.012;
    const w = 0.0042 * [1, 2.8, 5][level],
      tip = add(foot, lean, h),
      look = { part: SKIN.turf, ph: i, shade };
    if (fine) filaments(m, fine, [foot, tip], w, look);
    else m.ribbon([foot, tip], across, (t) => w * (1 - 0.6 * t), look);
  }
}

/**
 * Close to, a strip of turf is a little bunch of fine curling hairs about the same line. They draw from a stream
 * of their own, so that the strips stay where they are.
 */
function filaments(
  m: ReefMesh,
  R: Rng,
  path: Vec3[],
  wide: number,
  look: Look,
): void {
  const from = path[0],
    to = path[path.length - 1],
    line = sub(to, from),
    length = Math.hypot(...line),
    jitter = () => R.range(-1, 1),
    side = (by: number): Vec3 => [jitter() * by, jitter() * by, jitter() * by];
  for (let k = 0; k < 5; k++) {
    const hair = curve(
        add(from, side(wide)),
        add(norm(line), side(0.55)),
        length * R.range(0.6, 1.25),
        6,
        side(1),
        0.12,
        jitter,
        0.28,
      ),
      w = wide * R.range(0.14, 0.22);
    m.ribbon(hair, side(1), (t) => w * (1 - 0.7 * t), {
      ...look,
      shade: (look.shade ?? 1) * R.range(0.8, 1.3),
    });
  }
}

export class Turf extends ReefFamily {
  protected build(
    m: ReefMesh,
    R: Rng,
    level: Level,
    variant: number,
    close: boolean,
  ): void {
    const fine = close ? rng(`${this.data.seed}/${variant}/filaments`) : null;
    if (variant >= this.data.variants) return clumps(m, R, level, fine);
    // hairy, short fuzz, knobby and tufted
    const [count, high, wide, spread] = [
      [460, 0.06, 0.005, 0.45],
      [500, 0.032, 0.0075, 0.48],
      [220, 0.036, 0.016, 0.42],
      [400, 0.055, 0.0055, 0.4],
    ][variant];
    crust(m, R, level, SKIN.mat, 0.46, 0.028, 0.02);
    const jitter = () => R.range(-1, 1),
      step = [1, 4, 16][level];
    let tuft: Vec3 = [0, 0, 0];
    for (let i = 0; i < count; i++) {
      const a = i * 2.39996 + jitter() * 0.4,
        r = spread * Math.sqrt((i + 0.5) / count) * R.range(0.8, 1.15);
      let foot: Vec3 = [Math.cos(a) * r, 0, Math.sin(a) * r];
      if (variant === 3) {
        if (i % 11 === 0) tuft = foot;
        foot = add(tuft, [jitter() * 0.035, 0, jitter() * 0.035]);
      }
      foot[1] = 0.035 * (1 - (r / 0.56) ** 2) - 0.02;
      const h = high * R.range(0.45, 1.25),
        lean = variant === 3 ? 0.9 : 0.6,
        path = curve(
          foot,
          [jitter() * lean, 1, jitter() * lean],
          h,
          3,
          [jitter(), -0.4, jitter()],
          0.3,
          jitter,
          0.25,
        ),
        across: Vec3 = [jitter(), jitter() * 0.3, jitter()],
        shade = R.range(0.65, 1.35);
      if (!step || i % step) continue;
      const w = wide * [1, 2.8, 4.6][level];
      // the knobs are bodies of their own, and stay
      if (fine && variant !== 2)
        filaments(m, fine, path, w, { part: SKIN.turf, ph: a, shade });
      else
        m.ribbon(
          level ? [path[0], path[3]] : path,
          across,
          // a knob keeps its width to a round end; a hair tapers
          (t) => w * (variant === 2 ? 1 - t * t * 0.7 : 1 - 0.8 * t),
          { part: SKIN.turf, ph: a, shade },
        );
    }
  }
}
