// The hard coral families: massive mounds, tables, branching clumps, tiered leaves and encrusting patches.
// Corallites are shaded from the spacing in the species data; polyps come out of them at night.
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";
import { curve, ReefMesh, SKIN, sphere } from "./builder";
import { crust, lumps, ragged, ReefFamily, type Level } from "./family";
import type { Rng } from "./rng";

/** A ring of small tentacles round a mouth on the surface. Closed, they have no size. */
export function polyp(
  m: ReefMesh,
  R: Rng,
  at: Vec3,
  out: Vec3,
  length: number,
  arms: number,
): void {
  const s = norm(cross(out, Math.abs(out[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
    t = cross(out, s),
    turn = R.range(0, 6.3),
    ph = R.range(0, 6.3),
    look = { part: SKIN.tentacle, base: at, ph };
  for (let k = 0; k < arms; k++) {
    const a = turn + (k / arms) * Math.PI * 2,
      side = add(add([0, 0, 0], s, Math.cos(a)), t, Math.sin(a)),
      wide = cross(out, side),
      root = add(at, side, length * 0.25),
      tip = add(add(at, side, length), out, length * R.range(0.4, 1.1));
    const one = m.vertex(add(root, wide, length * 0.14), out, 0, 0.3, look),
      two = m.vertex(add(root, wide, -length * 0.14), out, 1, 0.3, look),
      end = m.vertex(tip, out, 0.5, 1, look);
    m.tri(one, two, end);
  }
}

/** A dome of lobes: the shape of massive corals and of some sponges. */
export function dome(
  R: Rng,
  height: number,
  lump: number,
  lobes: number,
  sharp: number,
): (u: number, v: number) => Vec3 {
  const knobs = Array.from({ length: lobes }, (_, i) => {
    const d = sphere(i, lobes);
    return {
      d: norm([d[0] + R.range(-0.4, 0.4), d[1] * 0.5 + 0.5, d[2]]),
      h: R.range(0.4, 1),
    };
  });
  const edge = ragged(R),
    rough = lumps(R, 1);
  return (u, v) => {
    // v runs from below the rim to the top
    const phi = (1 - v) * 1.85,
      a = u * Math.PI * 2,
      s = Math.sin(phi),
      d: Vec3 = [s * Math.cos(a), Math.cos(phi), s * Math.sin(a)];
    let k = 1 + 0.12 * edge(a) * s;
    for (const b of knobs) {
      const dot = d[0] * b.d[0] + d[1] * b.d[1] + d[2] * b.d[2];
      if (dot > 0) k += lump * b.h * dot ** sharp;
    }
    k += lump * 0.2 * s * rough(a * 7 + d[1] * 9, d[1] * 13 - a * 4);
    return [d[0] * 0.47 * k, d[1] * height * k, d[2] * 0.47 * k];
  };
}

export class Massive extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const f = this.data.form,
      at = dome(R, f.height, f.lump, this.data.cell! < 0.01 ? 22 : 11, 12),
      [nu, nv] = [
        [72, 30],
        [34, 14],
        [14, 6],
      ][level];
    m.surface(
      nu,
      nv,
      at,
      (_, v) => ({ part: SKIN.stony, shade: 0.5 + 0.6 * Math.min(1, v * 1.6) }),
      { wrap: true },
    );
    if (level) return;
    const n = 420;
    for (let i = 0; i < n; i++) {
      const u = (i * 0.381966) % 1,
        v = 1 - Math.sqrt((i + 0.5) / n) * 0.85,
        p = at(u, v),
        du = sub(at((u + 0.004) % 1, v), p),
        dv = sub(at(u, Math.max(0, v - 0.004)), p),
        out = norm(cross(dv, du));
      polyp(m, R, p, out[1] < -0.5 ? [0, 1, 0] : out, 0.017, 6);
    }
  }
}

export class Table extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const edge = ragged(R),
      bump = lumps(R, 14),
      stalk = curve(
        [R.range(-0.06, 0.06), -0.12, R.range(-0.06, 0.06)],
        [0, 1, 0],
        0.36,
        4,
        [0, 1, 0],
        0.3,
        () => R.range(-1, 1),
        0.14,
      ),
      centre = stalk[4],
      radius = (a: number) => 0.54 * (1 + 0.17 * edge(a));
    const plate = (a: number, t: number, under: number): Vec3 => {
      const r = radius(a) * t,
        x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      return [
        centre[0] + x,
        centre[1] +
          0.07 * t * t +
          0.025 * bump(x, z) -
          under * (0.02 + 0.1 * Math.max(0, 1 - t) ** 1.5),
        centre[2] + z,
      ];
    };
    m.tube(
      stalk,
      [0.16, 0.11, 0.09, 0.1, 0.15],
      level ? 7 : 14,
      { part: SKIN.branchlet, shade: 0.55 },
      (i) => 0.4 + 0.08 * i,
    );
    const [nu, nv] = [
      [56, 9],
      [30, 5],
      [16, 3],
    ][level];
    for (const under of [0, 1])
      m.surface(
        nu,
        nv,
        (u, v) => plate(u * Math.PI * 2, v, under),
        (_, v) => ({
          part: SKIN.branchlet,
          shade: under ? 0.35 + 0.3 * v : 0.62 + 0.35 * v * v,
        }),
        // a painted-on tip toward the rim: the growing edge is pale
        {
          wrap: true,
          flip: under === 1,
          uv: (u, v) => [u, under ? 0 : v > 0.93 ? v : v * 0.35],
        },
      );
    const n = 760,
      step = [1, 3, 0][level];
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996,
        t = Math.sqrt((i + 0.5) / n) * 1.03,
        p = plate(a, Math.min(t, 1.03), 0),
        length = R.range(0.03, 0.065),
        lean = t * t * 1.3,
        dir = norm([
          Math.cos(a) * lean + R.range(-0.3, 0.3),
          1,
          Math.sin(a) * lean + R.range(-0.3, 0.3),
        ]),
        shade = R.range(0.85, 1.2);
      if (!step || i % step) continue;
      const wide = level ? 1.8 : 1;
      m.tube(
        [p, add(p, dir, length * 0.7), add(p, dir, length)],
        [0.014 * wide, 0.009 * wide, 0],
        level ? 3 : 5,
        { part: SKIN.branchlet, shade },
        (k) => shade * (0.75 + 0.2 * k),
      );
    }
  }
}

export class Branching extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const n = 46;
    for (let i = 0; i < n; i++) {
      const s = sphere(i, n * 1.7),
        d = norm([
          s[0] + R.range(-0.2, 0.2),
          s[1] + 0.15,
          s[2] + R.range(-0.2, 0.2),
        ]),
        path = curve(
          [d[0] * 0.06, 0.01, d[2] * 0.06],
          d,
          R.range(0.34, 0.47),
          4,
          [0, 1, 0],
          0.16,
          () => R.range(-1, 1),
          0.2,
        ),
        thick = R.range(0.036, 0.052),
        k = [R.range(0, 6.3), R.range(0, 6.3)],
        shade = R.range(0.85, 1.12);
      if (level === 2 && i % 2) continue;
      const [nu, nv] = [
        [18, 24],
        [10, 10],
        [6, 5],
      ][level];
      const side = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
        up = cross(d, side);
      m.surface(
        nu,
        nv,
        (u, t) => {
          // more rows towards the end, where it curves over
          const v = 1 - (1 - t) ** 1.7,
            x = v * 4,
            j = Math.min(3, Math.floor(x)),
            p = add(path[j], sub(path[j + 1], path[j]), x - j),
            a = u * Math.PI * 2,
            // warts over the whole branch, and a blunt rounded end
            wart =
              level === 2
                ? 0
                : Math.max(
                    0,
                    Math.sin(a * 4 + k[0]) * Math.sin(v * 19 + k[1]),
                  ) +
                  Math.max(0, Math.sin(a * 3 - v * 9) * Math.sin(v * 13)) * 0.7,
            // the last part is a half dome, as long as the branch is thick there
            cap = (Math.max(0, v - 0.84) / 0.16) * (Math.PI / 2),
            end = v < 1 ? Math.cos(cap) : 0,
            r =
              thick *
              (level === 2 ? 1.5 : 1) *
              (0.8 + 0.45 * v) *
              (1 + 0.17 * wart) *
              end,
            tip = Math.sin(cap) * thick * 0.75;
          return add(
            add(add(p, side, Math.cos(a) * r), up, Math.sin(a) * r),
            d,
            tip,
          );
        },
        (_, t) => ({
          part: SKIN.branchlet,
          shade: shade * (0.35 + 0.68 * (1 - (1 - t) ** 1.7)),
        }),
        { wrap: true, uv: (u, t) => [u, 1 - (1 - t) ** 1.7] },
      );
    }
  }
}

export class Plate extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    m.tube(
      [
        [0, -0.12, 0],
        [0, 0.04, 0],
        [0, 0.12, 0],
      ],
      [0.19, 0.13, 0.07],
      level ? 6 : 12,
      { part: SKIN.stony, shade: 0.55 },
    );
    const n = 5,
      turn = R.range(0, 6.3);
    for (let i = 0; i < n; i++) {
      const face = turn + i * 2.3 + R.range(-0.3, 0.3),
        span = R.range(1.8, 3.1),
        reach = R.range(0.3, 0.52) * (1 - i * 0.04),
        base = 0.02 + i * 0.055,
        cup = R.range(0.06, 0.26),
        edge = ragged(R),
        k = R.range(0, 6.3);
      const [nu, nv] = [
        [32, 12],
        [16, 6],
        [8, 3],
      ][level];
      const at = (u: number, v: number, under: number): Vec3 => {
        const a = face + (u - 0.5) * span,
          // the sector narrows to nothing at its two ends
          end = Math.sin(Math.PI * (0.06 + 0.88 * u)) ** 0.45,
          r = reach * v * end * (1 + 0.2 * edge(a * 2));
        return [
          Math.cos(a) * r,
          base +
            cup * v * v +
            0.04 * v * v * Math.sin(a * 6 + k) -
            under * (0.012 + 0.03 * (1 - v)),
          Math.sin(a) * r,
        ];
      };
      for (const under of [0, 1])
        m.surface(
          nu,
          nv,
          (u, v) => at(u, v, under),
          (_, v) => ({
            part: SKIN.stony,
            shade: (under ? 0.4 : 0.65 + 0.35 * v) * (0.85 + i * 0.05),
          }),
          // uv.y marks the pale growing edge
          { flip: under === 0, uv: (u, v) => [u, v > 0.93 ? v : v * 0.3] },
        );
    }
  }
}

export class Crusting extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const c = crust(m, R, level, SKIN.stony, 0.5, 0.075, 0.035);
    if (level) return;
    for (let i = 0; i < 200; i++) {
      const p = c.at(i * 2.39996, 1 - Math.sqrt((i + 0.5) / 200) * 0.85);
      polyp(m, R, p, [0, 1, 0], 0.02, 5);
    }
  }
}
