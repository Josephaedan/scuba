// The hard coral families: massive mounds, tables, branching clumps, tiered leaves and encrusting patches.
// Corallites are shaded from the spacing in the species data; polyps come out of them at night.
import { hypot3 } from "../maths/hypot";
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";
import { curve, ReefMesh, SKIN, sphere } from "./builder";
import { crust, lumps, ragged, ReefFamily, type Level } from "./family";
import { rng, type Rng } from "./rng";
import { look as chosenLook } from "../shaders/looks";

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

// PROTOTYPE (#144), look "natural": a boulder is several domes grown into one, and everything on it is modelled.
// Porites is packed with separate knobs that jut out of it, honeycomb coral with cups: a raised wall round a sunken pit.
// uv.x is how high a corner stands: 0 in a groove or at the bottom of a pit, 1 on a knob or a wall.
function boulder(m: ReefMesh, R: Rng, level: Level, knobby: boolean): void {
  const domes = Array.from({ length: knobby ? 6 : 3 }, (_, i) => {
      const a = i * 2.4 + R.range(-0.6, 0.6),
        out = i ? R.range(0.14, 0.27) : 0;
      return { c: [Math.cos(a) * out, i ? R.range(-0.06, 0.08) : 0.04, Math.sin(a) * out] as Vec3, r: i ? R.range(0.17, 0.27) : 0.3 };
    }),
    edge = ragged(R);
  /** The plain shape under the knobs, along a direction out of the middle. */
  const body = (d: Vec3): Vec3 => {
    let sum = 0;
    for (const o of domes) {
      const b = d[0] * o.c[0] + d[1] * o.c[1] + d[2] * o.c[2],
        q = b * b - (o.c[0] ** 2 + o.c[1] ** 2 + o.c[2] ** 2) + o.r * o.r;
      sum += Math.exp((q > 0 ? b + Math.sqrt(q) : 0) * 38);
    }
    const foot = 1 + 0.16 * Math.max(0, 1 - d[1] * 3) * (1 + edge(Math.atan2(d[2], d[0]))),
      k = (Math.log(sum) / 38) * foot;
    return [d[0] * k, d[1] * k * 0.92 - 0.03, d[2] * k];
  };
  const [nu, nv] = [[48, 18], [30, 12], [18, 8]][level],
    // from far off the knobs are gone, and the body has their middling tone
    plain = level === 2 ? 0.6 : knobby ? 0.3 : 0.9;
  m.surface(nu, nv, (u, v) => {
    const phi = (1 - v) * 1.75, a = u * Math.PI * 2, s = Math.sin(phi);
    return body([s * Math.cos(a), Math.cos(phi), s * Math.sin(a)]);
  }, (_, v) => ({ part: SKIN.stony, shade: (level === 2 ? 0.8 : knobby ? 0.55 : 1) * (0.6 + 0.4 * Math.min(1, v * 1.7)) }), { wrap: true, uv: () => [plain, 0.4] });
  if (level === 2) return;
  const n = knobby ? 900 : 420,
    sides = (knobby ? [7, 5] : [9, 6])[level],
    // out from the middle and up: a knob is a rounded stub, a cup a wall with a pit inside it
    rings = knobby
      ? [[[1.12, -0.4, 0], [0.86, 0.34, 0.5], [0.5, 0.82, 0.9]], [[1.1, -0.35, 0], [0.68, 0.6, 0.72]]][level]
      : [[[1.5, -0.15, 0.85], [1.12, 0.42, 1], [0.9, 0.4, 0.85], [0.68, 0.1, 0.22]], [[1.5, -0.15, 0.85], [0.98, 0.42, 1], [0.68, 0.1, 0.22]]][level],
    top = knobby ? [1, 1] : [0.07, 0.14];
  for (let i = 0; i < n; i++) {
    const d0 = sphere(i, n), j = knobby ? 0.045 : 0.06,
      d = norm([d0[0] + R.range(-j, j), d0[1] + R.range(-j, j), d0[2] + R.range(-j, j)]),
      big = R.range(0, 1), tall = R.range(0.75, 1.5), turn = R.range(0, 6.3), squash = R.range(0.62, 1.15), lean = [R.range(-0.25, 0.25), R.range(-0.25, 0.25)];
    if (d[1] < -0.12) continue;
    const p = body(d), e = 0.02,
      s1 = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), s2 = cross(d, s1),
      n0 = norm(cross(sub(body(norm(add(d, s1, e))), p), sub(body(norm(add(d, s2, e))), p))),
      face: Vec3 = n0[0] * d[0] + n0[1] * d[1] + n0[2] * d[2] < 0 ? [-n0[0], -n0[1], -n0[2]] : n0,
      // knobs grow out and a little up, towards the light
      axis = knobby ? norm(add(add(add([0, 0.3, 0], face, 1), s1, lean[0]), s2, lean[1])) : face,
      a1 = norm(cross(axis, Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), a2 = cross(axis, a1),
      far = Math.hypot(...p), space = far * Math.sqrt((4 * Math.PI) / n),
      wide = space * (knobby ? 0.66 + 0.26 * big : 0.44 + 0.2 * big),
      high = knobby ? space * tall * 0.66 : wide * 0.75,
      low = 0.62 + 0.38 * Math.min(1, Math.max(0, d[1] + 0.25) * 1.6),
      put = (q: number[], at: number) => {
        const a = turn + (at / sides) * Math.PI * 2, x = Math.cos(a) * q[0] * wide, y = Math.sin(a) * q[0] * wide * squash;
        return add(add(add(p, axis, q[1] * high), a1, x), a2, y);
      },
      rows = rings.map((q, k) => {
        // how the profile slopes here says which way the side faces
        const before = rings[Math.max(0, k - 1)], after = rings[k + 1] ?? [0, top[0], top[1]],
          run = (after[0] - before[0]) * wide, rise = (after[1] - before[1]) * high, l = Math.hypot(run, rise) || 1;
        return Array.from({ length: sides }, (_, at) => {
          const a = turn + (at / sides) * Math.PI * 2,
            side = add(add([0, 0, 0], a1, Math.cos(a)), a2, Math.sin(a)),
            out = norm(add(add([0, 0, 0], side, rise / l), axis, -run / l));
          return m.vertex(put(q, at), out, q[2], 0.4, { part: SKIN.stony, shade: low * (0.5 + 0.55 * q[2]) });
        });
      }),
      end = m.vertex(add(p, axis, top[0] * high), axis, top[1], 0.4, { part: SKIN.stony, shade: low * (0.4 + 0.7 * top[1]) });
    for (let k = 0; k < rows.length; k++)
      for (let at = 0; at < sides; at++) {
        const next = (at + 1) % sides;
        if (k + 1 < rows.length) m.quad(rows[k][at], rows[k][next], rows[k + 1][next], rows[k + 1][at]);
        else m.tri(rows[k][at], rows[k][next], end);
      }
  }
}

// PROTOTYPE (#144): thin plates one over another, each lifting a little towards its pale growing rim.
function plates(m: ReefMesh, R: Rng, level: Level): void {
  const count = [7, 7, 4][level], [nu, nv] = [[60, 9], [26, 5], [12, 2]][level];
  for (let i = 0; i < count; i++) {
    const a = i * 2.4 + R.range(-0.5, 0.5), far = i ? R.range(0.1, 0.34) : 0,
      c = [Math.cos(a) * far, 0.015 + 0.02 * i, Math.sin(a) * far],
      size = R.range(0.15, 0.27) * (i ? 1 : 1.25), p = [R.range(0, 6.3), R.range(0, 6.3), R.range(0, 6.3)], lift = R.range(0.07, 0.15),
      // rounded lobes with narrow notches between
      edge = (b: number) => 0.6 * Math.abs(Math.sin(b * 1.5 + p[0])) + 0.4 * Math.abs(Math.sin(b * 2.5 + p[1])) - 0.6;
    m.surface(nu, nv, (u, v) => {
      const b = u * Math.PI * 2, rr = size * v * (1 + 0.42 * edge(b) * v),
        // it rises most on the side away from the middle of the colony
        side = 0.55 + 0.45 * Math.cos(b - a);
      return [c[0] + Math.cos(b) * rr, c[1] + lift * v * v * side + 0.02 * Math.sin(b * 4 + p[2]) * v * v, c[2] + Math.sin(b) * rr];
    }, (_, v) => ({ part: SKIN.stony, shade: 0.42 + 0.6 * v }), { wrap: true, flip: true });
  }
}

export class Massive extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    if (chosenLook === "natural") return boulder(m, R, level, this.data.form.lump > 0.3);
    const f = this.data.form,
      at = dome(R, f.height, f.lump, f.lobes, f.sharp),
      [nu, nv] = [
        [72, 30],
        [34, 14],
        [14, 6],
      ][level];
    m.surface(
      nu,
      nv,
      at,
      (_, v, p) => {
        // how far a lobe stands out from the plain dome, 1 in the groove between two
        const out = hypot3(p[0] / 0.47, p[1] / f.height, p[2] / 0.47);
        return {
          part: SKIN.stony,
          shade:
            (0.5 + 0.6 * Math.min(1, v * 1.6)) *
            (1 - f.lump + f.lump * Math.min(1.3, Math.max(0, out - 0.75) * 2)),
        };
      },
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
  /**
   * A toadstool leather coral: a short thick stalk and a broad cap whose rim is thrown into deep folds, furred all
   * over with long polyps.
   */
  private folded(m: ReefMesh, R: Rng, level: Level, variant: number): void {
    const buds = rng(`${this.data.seed}/${variant}/polyps`),
      edge = ragged(R),
      folds = this.data.form.folds + variant,
      turn = R.range(0, 6.3);
    m.tube(
      [
        [0, -0.1, 0],
        [0, 0.08, 0],
        [0, 0.22, 0],
        [0, 0.3, 0],
      ],
      [0.24, 0.17, 0.19, 0.3],
      [16, 9, 6][level],
      { part: SKIN.branchlet, shade: 0.6 },
    );
    /** v runs from the rim, 0, in to the middle, 1. */
    const cap = (u: number, v: number, under: number): Vec3 => {
      const a = u * Math.PI * 2,
        t = 1 - v,
        wave = Math.sin(a * folds + turn + 1.6 * edge(a)),
        r =
          0.47 *
          t *
          (1 + 0.1 * edge(a * 2) + 0.08 * t * t * Math.cos(a * folds + turn));
      return [
        Math.cos(a) * r,
        0.38 +
          0.13 * Math.sin(t * 2.4) +
          0.085 * t ** 3 * wave -
          0.07 * t ** 6 -
          under * (0.05 + 0.12 * v),
        Math.sin(a) * r,
      ];
    };
    const [nu, nv] = [
      [96, 14],
      [60, 7],
      [36, 4],
    ][level];
    for (const under of [0, 1])
      m.surface(
        nu,
        nv,
        (u, v) => cap(u, v, under),
        (_, v) => ({
          part: SKIN.branchlet,
          shade: under ? 0.5 : 0.95 - 0.3 * v,
        }),
        { wrap: true, flip: under === 0, uv: (u, v) => [u, 0.5 * (1 - v)] },
      );
    const n = 620,
      step = [1, 3, 0][level];
    for (let i = 0; i < n; i++) {
      const u = (i * 0.381966) % 1,
        v = 1 - Math.sqrt((i + 0.5) / n),
        length = R.range(0.045, 0.085),
        dir = norm([
          Math.cos(u * 6.2832) * (1 - v) + R.range(-0.4, 0.4),
          1,
          Math.sin(u * 6.2832) * (1 - v) + R.range(-0.4, 0.4),
        ]);
      if (!step || i % step) continue;
      const p = cap(u, v, 0),
        wide = level ? 2 : 1;
      m.tube(
        [p, add(p, dir, length * 0.7), add(p, dir, length)],
        [0.01 * wide, 0.009 * wide, 0],
        level ? 3 : 4,
        { part: SKIN.branchlet, shade: 1.15 },
        (k) => 0.9 + 0.2 * k,
      );
      if (!level && i % 5 === 0)
        polyp(m, buds, add(p, dir, length), dir, 0.015, 6);
    }
  }

  protected build(m: ReefMesh, R: Rng, level: Level, variant: number): void {
    if (this.data.form.folds) return this.folded(m, R, level, variant);
    // Polyps are only on the near level, so they draw from their own stream.
    const buds = rng(`${this.data.seed}/${variant}/polyps`),
      edge = ragged(R),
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
      if (!level && i % 2)
        polyp(m, buds, add(p, dir, length * 0.75), dir, 0.022, 6);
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

/** The middle of a bushy coral, well inside its branches. */
const core =
  (at: (u: number, v: number) => Vec3) =>
  (u: number, v: number): Vec3 => {
    const [x, y, z] = at(u, v);
    return [x * 0.45, y * 0.45, z * 0.45];
  };

/**
 * A dense cushion of short, stubby branches that fork near their ends, rough all over with small warts.
 */
export class Branching extends ReefFamily {
  /** A staghorn thicket: long thin branches forking upward and out from a low base, their tips pale. */
  private thicket(m: ReefMesh, R: Rng, level: Level, variant: number): void {
    const buds = rng(`${this.data.seed}/${variant}/polyps`),
      jitter = () => R.range(-1, 1);
    const branch = (
      from: Vec3,
      d: Vec3,
      length: number,
      thick: number,
      forks: number,
    ) => {
      const path = curve(from, d, length, 4, [0, 1, 0], 0.22, jitter, 0.16),
        twigs: [Vec3, Vec3, number][] = [];
      // drawn at every level from the same numbers, so that the levels line up
      for (let k = 0; forks > 0 && k < 2; k++) {
        const at = path[R.int(1, 3)];
        twigs.push([
          at,
          norm(add(d, [jitter(), R.range(0, 0.8), jitter()], 0.9)),
          length * R.range(0.5, 0.75),
        ]);
      }
      // the far level leaves the last forks off
      if (level === 2 && forks === 0) return;
      m.tube(
        path,
        [thick, thick * 0.9, thick * 0.8, thick * 0.68, thick * 0.3].map(
          (r) => r * [1, 1.15, 1.7][level],
        ),
        [8, 5, 3][level],
        { part: SKIN.branchlet },
        (i) => 0.55 + 0.17 * i,
      );
      if (!level)
        for (let i = 0; i < 10; i++) {
          const j = buds.int(0, 3),
            out = norm([
              buds.range(-1, 1),
              buds.range(0, 1),
              buds.range(-1, 1),
            ]),
            p = add(path[j], sub(path[j + 1], path[j]), buds.next());
          polyp(m, buds, add(p, out, thick * 0.8), out, 0.012, 5);
        }
      for (const [at, way, long] of twigs)
        branch(at, way, long, thick * 0.74, forks - 1);
    };
    for (let i = 0; i < 13; i++) {
      const s = sphere(i, 26),
        d = norm([s[0] + 0.2 * jitter(), 0.35 + s[1], s[2] + 0.2 * jitter()]);
      branch(
        [d[0] * 0.1, -0.04, d[2] * 0.1],
        d,
        R.range(0.32, 0.5),
        R.range(0.026, 0.034),
        2,
      );
    }
  }

  protected build(m: ReefMesh, R: Rng, level: Level, variant: number): void {
    if (this.data.form.thicket) return this.thicket(m, R, level, variant);
    const buds = rng(`${this.data.seed}/${variant}/polyps`),
      jitter = () => R.range(-1, 1),
      n = 34;
    m.surface(
      [24, 14, 8][level],
      [8, 5, 3][level],
      core(dome(R, 0.4, 0.2, 12, 4)),
      { part: SKIN.branchlet, shade: 0.4 },
      { wrap: true, uv: (u) => [u, 0.1] },
    );
    /** One blunt branch, from `shade0` at its foot to a pale tip, with its warts and polyps. */
    const branch = (
      from: Vec3,
      d: Vec3,
      length: number,
      thick: number,
      shade: number,
    ): Vec3[] => {
      const path = curve(from, d, length, 3, [0, 1, 0], 0.14, jitter, 0.18),
        end = path[3],
        way = norm(sub(end, path[2])),
        side = norm(cross(way, Math.abs(way[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
        up = cross(way, side);
      m.tube(
        [...path, add(end, way, thick * 0.6), add(end, way, thick * 0.85)],
        [thick, thick * 0.9, thick * 0.88, thick * 0.9, thick * 0.58, 0],
        [9, 6, 4][level],
        { part: SKIN.branchlet, shade },
        (i) => shade * (0.45 + 0.14 * i),
      );
      // warts, thickest towards the end
      const warts = 26;
      for (let i = 0; i < warts; i++) {
        const x = 0.8 + 2.2 * Math.sqrt((i + 0.5) / warts),
          j = Math.min(2, Math.floor(x)),
          a = i * 2.39996,
          out = norm(add(add([0, 0, 0], side, Math.cos(a)), up, Math.sin(a))),
          p = add(add(path[j], sub(path[j + 1], path[j]), x - j), out, thick),
          tip = add(p, norm(add(out, way, 0.5)), thick * R.range(0.35, 0.6));
        if (level === 2 || (level === 1 && i % 3)) continue;
        m.tube(
          [add(p, out, -thick * 0.2), tip],
          [thick * 0.3 * (level ? 1.3 : 1), 0],
          level ? 3 : 5,
          { part: SKIN.branchlet, shade: shade * 1.1 },
        );
        if (!level && i % 3 === 0) polyp(m, buds, tip, out, 0.016, 6);
      }
      return path;
    };
    for (let i = 0; i < n; i++) {
      const s = sphere(i, n * 1.7),
        d = norm([
          s[0] + R.range(-0.2, 0.2),
          s[1] + 0.2,
          s[2] + R.range(-0.2, 0.2),
        ]),
        thick = R.range(0.036, 0.046),
        shade = R.range(0.85, 1.12),
        path = branch(
          [d[0] * 0.14, 0.02 + d[1] * 0.1, d[2] * 0.14],
          d,
          R.range(0.2, 0.3),
          thick,
          shade,
        );
      // a short fork off each
      const fork = norm(add(d, [jitter(), jitter(), jitter()], 0.9));
      branch(path[1], fork, R.range(0.1, 0.17), thick * 0.78, shade);
    }
  }
}

export class Plate extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level, variant: number): void {
    const buds = rng(`${this.data.seed}/${variant}/polyps`);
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
      if (level) continue;
      for (let j = 0; j < 40; j++)
        polyp(
          m,
          buds,
          at(buds.next(), 0.2 + 0.75 * buds.next(), 0),
          [0, 1, 0],
          0.014,
          5,
        );
    }
  }
}

export class Crusting extends ReefFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    if (chosenLook === "natural") return plates(m, R, level);
    const c = crust(m, R, level, SKIN.stony, 0.5, 0.075, 0.035);
    if (level) return;
    for (let i = 0; i < 200; i++) {
      const p = c.at(i * 2.39996, 1 - Math.sqrt((i + 0.5) / 200) * 0.85);
      polyp(m, R, p, [0, 1, 0], 0.02, 5);
    }
  }
}
