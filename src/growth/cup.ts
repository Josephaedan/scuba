// Cup and sun corals: thick-walled cups, alone on a low base or along dark branches, each with a ring of long
// tentacles that comes out when it is open.
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";
import { curve, ReefMesh, rounded, SKIN, sphere } from "./builder";
import { crust, ReefFamily, type Level } from "./family";
import type { Rng } from "./rng";
import { look } from "../shaders/looks";

/**
 * A closed cup as orange cup coral has it: the wall swells into a thick rounded lip that stands above a small
 * polyp sunk in the middle. Built as surfaces, so that the whole lip keeps the wall's colour.
 */
function lipped(
  m: ReefMesh,
  level: Level,
  foot: Vec3,
  dir: Vec3,
  height: number,
  r: number,
  sides: number,
  ring: (a: number, k: number) => Vec3,
  shade: number,
): void {
  // [radius, height above the mouth, brightness], in cup radii, up the wall and over the lip
  const wall = level
    ? [
        [1.1, -height / r, 0.6],
        [0.96, -0.35, 0.95],
        [1.1, 0.32, 1.15],
        [0.74, 0.42, 1.1],
        [0.55, -0.3, 0.55],
      ]
    : [
        [1.1, -height / r, 0.6],
        [0.93, (-0.5 * height) / r, 0.85],
        [0.94, -0.3, 0.95],
        [1.14, 0.08, 1.05],
        [1.06, 0.38, 1.2],
        [0.86, 0.5, 1.2],
        [0.68, 0.34, 0.9],
        [0.55, -0.3, 0.55],
      ];
  const at = (a: number, k: number, y: number): Vec3 =>
    add(add(add(foot, dir, height), ring(a, r * k)), dir, r * y);
  m.marks.push(foot);
  m.surface(
    sides,
    wall.length - 1,
    (u, v) => {
      const [k, y] = wall[Math.round(v * (wall.length - 1))];
      return at(u * Math.PI * 2, k, y);
    },
    (_, v) => ({
      part: SKIN.cupWall,
      shade: shade * wall[Math.round(v * (wall.length - 1))][2],
    }),
    // below the band where the wall shader turns to the polyp's colour
    { wrap: true, uv: (u, v) => [u, 0.45 * v] },
  );
  // the floor of the cup, and the closed polyp standing in it, well below the lip
  m.surface(
    sides,
    1,
    (u, v) => at(u * Math.PI * 2, 0.55 - 0.2 * v, -0.3),
    { part: SKIN.cupMouth, shade },
    { wrap: true, uv: (u) => [u, 0] },
  );
  m.surface(
    sides,
    2,
    (u, v) =>
      at(u * Math.PI * 2, 0.35 * (1 - v), -0.3 + 0.34 * Math.sin(v * 1.57)),
    { part: SKIN.cupWall, shade: shade * 1.2 },
    { wrap: true, uv: (u) => [u, 0.73] },
  );
}

/** One cup at `foot`, pointing `dir`: its ridged wall, rolled lip, sunken mouth and tentacles. */
function cup(
  m: ReefMesh,
  R: Rng,
  level: Level,
  foot: Vec3,
  dir: Vec3,
  height: number,
  r: number,
  arm: number,
  close: boolean,
  /** A raised rounded lip, with the closed polyp sunk inside it. */
  rim = false,
): void {
  const mouth = add(foot, dir, height),
    s = norm(cross(dir, Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
    t = cross(dir, s),
    ring = (a: number, k: number): Vec3 =>
      add(add([0, 0, 0], s, Math.cos(a) * k), t, Math.sin(a) * k),
    shade = R.range(0.82, 1.12);
  const sides = close ? 16 : [9, 6, 4][level];
  if (rim) lipped(m, level, foot, dir, height, r, sides, ring, shade);
  else {
    m.tube(
      [
        foot,
        add(foot, dir, height * 0.55),
        mouth,
        add(mouth, dir, r * 0.22),
        add(mouth, dir, r * 0.05),
      ],
      [r * 1.15, r * 0.94, r * 1.02, r * 0.82, r * 0.6],
      sides,
      { part: SKIN.cupWall, shade },
      (i) => shade * [0.6, 0.85, 1.05, 1.15, 0.8][i],
      false,
      close,
    );
    m.surface(
      sides,
      level ? 1 : 3,
      (u, v) =>
        add(
          add(mouth, ring(u * Math.PI * 2, r * 0.62 * (1 - v))),
          dir,
          r * (0.05 - 0.22 * Math.sin((v * Math.PI) / 1.4)),
        ),
      { part: SKIN.cupMouth, shade },
      { wrap: true },
    );
  }
  const turn = R.range(0, 6.3),
    ph = R.range(0, 6.3),
    base = add(mouth, dir, -r * 0.2);
  // Eighteen tentacles are drawn for at every level, and a coarser one builds some of them.
  for (let k = 0; k < 18; k++) {
    const a = turn + (k / 18) * Math.PI * 2,
      out = ring(a, 1),
      length = arm * R.range(0.7, 1.15) * (k % 2 ? 0.8 : 1),
      root = add(add(mouth, out, r * (rim ? 0.6 : 0.76)), dir, r * 0.12),
      way = norm(
        add(add(out, dir, k % 2 ? 1.4 : 0.6), dir, R.range(-0.2, 0.3)),
      );
    const path = curve(
      root,
      way,
      length,
      3,
      dir,
      0.22,
      () => R.range(-1, 1),
      0.12,
    );
    // two of every four, so that both lengths are kept
    if (level === 2 || (level === 1 && k % 4 > 1)) continue;
    const look = { part: SKIN.tentacle, base, ph: ph + k * 0.4, shade };
    if (close) {
      // close to, a tentacle is round: the flat strip would show as a flap
      const soft = rounded(
        path,
        path.map((_, i) => r * 0.11 * (1 - (0.6 * i) / (path.length - 1))),
      );
      m.tube(soft.path, soft.radius, 5, look, undefined, true);
    } else
      m.ribbon(
        path,
        cross(way, out),
        (x) => r * (level ? 0.2 : 0.12) * (1 - 0.75 * x),
        look,
      );
  }
}

export class CupCluster extends ReefFamily {
  protected build(
    m: ReefMesh,
    R: Rng,
    level: Level,
    _: number,
    close: boolean,
  ): void {
    const f = this.data.form;
    // a colony that stands up in a rounded head carries its cups on a thicker base
    const rise = f.dome ?? 0.07;
    crust(m, R, level, SKIN.cupWall, f.dome ? 0.22 : 0.3, rise, 0.025);
    for (let i = 0; i < f.cups; i++) {
      const s = sphere(i, f.cups * 2.1),
        dir = norm([
          s[0] + R.range(-0.2, 0.2),
          s[1] + 0.25,
          s[2] + R.range(-0.2, 0.2),
        ]),
        foot: Vec3 = [
          s[0] * 0.21 + R.range(-0.02, 0.02),
          s[1] * rise,
          s[2] * 0.21 + R.range(-0.02, 0.02),
        ];
      cup(
        m,
        R,
        level,
        foot,
        dir,
        f.tube * R.range(0.55, 1.35),
        f.radius * R.range(0.8, 1.15),
        f.radius * 1.9,
        close,
        !!f.rim,
      );
    }
  }
}

export class CupTree extends ReefFamily {
  protected build(
    m: ReefMesh,
    R: Rng,
    level: Level,
    _: number,
    close: boolean,
  ): void {
    const jitter = () => R.range(-1, 1);
    const grow = (p: Vec3, d: Vec3, length: number, r: number, k: number) => {
      const path = curve(p, d, length, 4, [0, 1, 0], 0.22, jitter, 0.14);
      m.tube(
        path,
        [r, r * 0.94, r * 0.9, r * 0.86, r * 0.78],
        [10, 6, 4][level],
        { part: SKIN.cupWall, shade: 0.75 },
        (i) => 0.6 + i * 0.05,
      );
      // cups stand out from the sides, turning as they go up
      for (let i = 0; i < 4; i++) {
        const j = 1 + (i % 4),
          along = sub(path[j], path[j - 1]),
          side = norm(cross(along, [jitter(), jitter(), jitter()])),
          dir = norm(add(add(side, norm(along), 0.7), [0, 1, 0], 0.25)),
          foot = add(path[j - 1], along, R.range(0.2, 0.9));
        cup(
          m,
          R,
          level,
          foot,
          dir,
          r * R.range(1.3, 2.2),
          r * 0.82,
          0.05,
          close,
        );
      }
      const end = path[4],
        last = norm(sub(end, path[3]));
      cup(m, R, level, end, last, r * 1.4, r * 0.86, 0.055, close);
      if (k)
        for (let i = 0; i < (k > 1 ? 3 : 2); i++)
          grow(
            path[2 + (i % 3)],
            norm(
              add(
                last,
                [
                  Math.cos(i * 2.4 + d[0] * 9),
                  0.2,
                  Math.sin(i * 2.4 + d[0] * 9),
                ],
                1.15,
              ),
            ),
            length * R.range(0.68, 0.85),
            r * 0.8,
            k - 1,
          );
    };
    grow(
      [0, -0.08, 0],
      [jitter() * 0.15, 1, jitter() * 0.15],
      this.data.form.height,
      look === "natural" ? 0.04 : 0.048,
      look === "natural" ? 3 : 2,
    );
  }
}
