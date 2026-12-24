// The soft coral family: a fleshy, translucent trunk with white sclerites, branches, and bundles of small polyps.
// Also paints the three textures soft corals are drawn with.
import type { Vec3 } from "../maths/types";
import { add, cross, dot, norm } from "../maths/vec";
import { CoralMesh, PART } from "./geometry";
import { rng, type Rng } from "./rng";
import type { SoftCoralData } from "./species";
import { Strokes } from "./strokes";

interface Limb {
  path: Vec3[];
  radius: number[];
  /** 0 trunk, 1 branch, 2 twig. */
  order: number;
}
interface Bundle {
  c: Vec3;
  r: number;
  /** The way the bundle faces, away from the trunk. */
  out: Vec3;
  tuft: boolean;
}

/** A curved limb from p, heading d and bending towards `bend`. */
function limb(
  R: Rng,
  p: Vec3,
  d: Vec3,
  length: number,
  r0: number,
  r1: number,
  bend: Vec3,
  order: number,
): Limb {
  const path: Vec3[] = [p],
    radius = [r0],
    n = 6;
  let q = p,
    h = norm(d);
  for (let i = 1; i <= n; i++) {
    h = norm(add(add(h, bend, 0.18), [R.range(-1, 1), 0, R.range(-1, 1)], 0.1));
    q = add(q, h, length / n);
    path.push(q);
    radius.push((r0 + (r1 - r0) * (i / n)) * R.range(0.9, 1.12));
  }
  return { path, radius, order };
}

const at = (l: Limb, f: number): [Vec3, number, Vec3] => {
  const x = f * (l.path.length - 1),
    i = Math.min(l.path.length - 2, Math.floor(x)),
    t = x - i,
    a = l.path[i],
    b = l.path[i + 1];
  return [
    add(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t),
    l.radius[i] + (l.radius[i + 1] - l.radius[i]) * t,
    norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]),
  ];
};

/**
 * The tufts of polyps a bundle breaks into: each a card facing its own way, so the outline is ragged from any
 * side. A small tuft on the trunk is one.
 */
function tuftsOf(R: Rng, b: Bundle) {
  const random = (): Vec3 =>
      norm([R.range(-1, 1), R.range(-1, 1), R.range(-1, 1)]),
    a = random(),
    c = norm(cross(a, random())),
    faces = [a, c, cross(a, c)];
  return (b.tuft ? [a] : faces).map((n, i) => {
    // spread out from the bundle's middle, the first two to opposite sides
    const d = i === 1 ? norm(add(b.out, a, -1)) : norm(add(b.out, random(), 1));
    return {
      c: add(b.c, d, b.r * (b.tuft ? 0.2 : 0.8)),
      d,
      n,
      turn: R.range(0, 6.3),
    };
  });
}

export class SoftCoral {
  readonly family = "softCoral";
  constructor(readonly data: SoftCoralData) {}

  /** The limbs and polyp bundles of one variant. Every detail level is built from this, so they line up. */
  private skeleton(variant: number): { limbs: Limb[]; bundles: Bundle[] } {
    const f = this.data.form,
      R = rng(`${this.data.seed}/${variant}`);
    const H = R.range(...f.trunkHeight),
      rb = R.range(...f.trunkRadius),
      lean: Vec3 = [R.range(-0.25, 0.25), 1, R.range(-0.25, 0.25)];
    const trunk = limb(
      R,
      [0, -0.1, 0],
      lean,
      H + 0.1,
      rb * 1.2,
      rb * 0.62,
      [0, 1, 0],
      0,
    );
    const limbs = [trunk],
      bundles: Bundle[] = [];
    const bundle = (c: Vec3, out: Vec3, size = 1, tuft = false) =>
      bundles.push({ c, r: R.range(...f.bundle) * size, out: norm(out), tuft });
    const n = R.int(...f.branches);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + R.range(-0.4, 0.4),
        h = 0.22 + 0.78 * (i / (n - 1)),
        [p, r] = at(trunk, h),
        up = R.range(0, 0.4) + (i / n) * 0.9,
        b = limb(
          R,
          p,
          [Math.cos(a), up, Math.sin(a)],
          R.range(...f.branchLength) * (1.12 - 0.35 * h),
          r * 0.8,
          r * 0.42,
          [0, 1, 0],
          1,
        );
      limbs.push(b);
      const tip = at(b, 1);
      bundle(add(tip[0], tip[2], 0.008), tip[2], 1.1);
      for (const along of [0.55, 0.8]) {
        const [c, cr, cd] = at(b, along + R.range(-0.08, 0.08)),
          side = norm(
            add([R.range(-1, 1), R.range(-0.3, 1), R.range(-1, 1)], cd, -0.4),
          );
        bundle(add(c, side, cr + 0.012), side, R.range(0.55, 0.8));
      }
      const m = R.int(...f.twigs);
      for (let j = 0; j < m; j++) {
        const [q, qr, qd] = at(b, 0.35 + (0.55 * (j + 0.5)) / m),
          side = norm([R.range(-1, 1), R.range(-0.2, 1), R.range(-1, 1)]),
          t = limb(
            R,
            q,
            add(qd, side, 1.3),
            R.range(0.08, 0.15),
            qr * 0.6,
            qr * 0.35,
            [0, 1, 0],
            2,
          );
        limbs.push(t);
        const e = at(t, 1);
        bundle(add(e[0], e[2], 0.006), e[2], 0.92);
        if (R.next() < 0.5) {
          const [c, cr] = at(t, 0.5);
          bundle(add(c, side, cr + 0.012), side, 0.6);
        }
      }
    }
    const top = at(trunk, 1);
    bundle(add(top[0], top[2], 0.04), top[2], 1.35);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.6 + R.next(),
        o: Vec3 = [Math.cos(a), 0.7, Math.sin(a)];
      bundle(add(add(top[0], norm(o), 0.085), [0, -0.01, 0]), o, 0.95);
    }
    // Small tufts on the trunk and the big branches, with bare skin between them.
    for (let i = 0; i < f.tufts; i++) {
      const l = i % 3 === 0 ? (limbs[1 + (i % n)] ?? trunk) : trunk,
        [p, r] = at(l, R.range(0.42, 0.95)),
        a = R.range(0, Math.PI * 2),
        o = norm([Math.cos(a), R.range(0, 0.7), Math.sin(a)]);
      bundle(add(p, o, r + 0.008), o, R.range(0.34, 0.55), true);
    }
    return { limbs, bundles };
  }

  /** The mesh of one variant at detail level 0 (arm's length), 1 or 2 (far). */
  mesh(variant: number, level: 0 | 1 | 2): CoralMesh {
    const { limbs, bundles } = this.skeleton(variant),
      R = rng(`${this.data.seed}/${variant}/${level}`),
      m = new CoralMesh(),
      lump = () => R.next(),
      // how bright each bundle is, the same at every level
      tone = rng(`${this.data.seed}/${variant}/tone`),
      // where each bundle's tufts stand, the same at every level too
      place = rng(`${this.data.seed}/${variant}/tufts`);
    const shadeAt = (y: number) =>
      0.55 + 0.45 * Math.min(1, Math.max(0, y * 2.4));
    for (const l of limbs) {
      if (level === 2 && l.order === 2) continue;
      const pick = level === 2 ? [0, 4, 6] : l.path.map((_, i) => i),
        path = pick.map((i) => l.path[i]),
        // The last ring closes to a point, and the foot of the trunk flares onto the rock.
        radius = pick.map((i) =>
          i === l.path.length - 1
            ? 0.001
            : l.radius[i] *
              (level === 2 ? 1.1 : 1) *
              (l.order === 0 && i === 0 ? 1.35 : 1),
        ),
        sides = [
          [14, 9, 7],
          [8, 5, 4],
          [4, 3, 3],
        ][level][l.order];
      m.tube(path, radius, sides, PART.skin, (i) => shadeAt(path[i][1]));
    }
    bundles.forEach((b, bi) => {
      // Bundles facing down or in are darker than those facing the light, so the crown reads as rounded.
      const shade =
        shadeAt(b.c[1]) *
        (0.82 + 0.3 * Math.max(-0.6, b.out[1])) *
        tone.range(0.78, 1.16);
      const tufts = tuftsOf(place, b);
      // Far off, the small tufts on the trunk and one of each bundle's three are too fine to see: the rest keep
      // the outline, a little larger.
      const shown = level < 2 ? tufts : b.tuft ? [] : tufts.slice(0, 2);
      if (level < 2)
        m.ball(
          add(b.c, b.out, -b.r * 0.12),
          b.r * 0.55,
          false,
          PART.core,
          shade * 0.95,
          lump,
          b.out,
        );
      for (const t of shown)
        m.card(
          t.c,
          t.n,
          b.r * [1.1, 1.15, 1.4][level],
          t.turn,
          PART.cluster,
          shade,
          norm(add(t.d, b.out)),
        );
      if (level) return;
      const count = Math.round(this.data.form.polyps * (b.tuft ? 0.3 : 1));
      for (let i = 0; i < count; i++) {
        // An even spread over each tuft, thinned on the side that faces back into the coral.
        const t = tufts[i % tufts.length],
          y = 1 - (2 * (i + 0.5)) / count,
          s = Math.sqrt(1 - y * y),
          a = i * 2.39996 + bi,
          d: Vec3 = [s * Math.cos(a), y, s * Math.sin(a)];
        if (dot(d, b.out) < -0.55) continue;
        const reach = b.r * R.range(0.82, 1.3),
          face = norm(
            add(d, [R.range(-1, 1), R.range(-1, 1), R.range(-1, 1)], 0.45),
          );
        m.cup(
          add(t.c, d, reach * 0.7),
          face,
          b.r * R.range(0.27, 0.42),
          R.range(0, 6.3),
          PART.polyp,
          shade * (0.75 + 0.3 * (reach / b.r - 0.8)) * R.range(0.82, 1.15),
          norm(add(d, b.out, 0.4)),
        );
      }
    });
    return m;
  }
}

/** One eight-armed polyp, seen from above, with white needles round its mouth. */
function polyp(
  S: Strokes,
  R: Rng,
  x: number,
  y: number,
  r: number,
  fine: boolean,
): void {
  const turn = R.range(0, 6.3);
  for (let i = 0; i < 8; i++) {
    const a = turn + (i / 8) * Math.PI * 2 + R.range(-0.18, 0.18),
      l = r * R.range(0.82, 1),
      ex = x + Math.cos(a) * l,
      ey = y + Math.sin(a) * l;
    const mx = (x + ex) / 2,
      my = (y + ey) / 2;
    S.add(x, y, mx, my, r * 0.13, r * 0.095, R.range(0.45, 0.62));
    S.add(mx, my, ex, ey, r * 0.095, r * 0.055, R.range(0.78, 1), 0.1);
    if (fine)
      // Pinnules: short side hairs along each tentacle.
      for (let j = 1; j < 5; j++) {
        const px = x + Math.cos(a) * l * (j / 5),
          py = y + Math.sin(a) * l * (j / 5);
        for (const s of [-1, 1])
          S.add(
            px,
            py,
            px + Math.cos(a + s * 1.1) * r * 0.22,
            py + Math.sin(a + s * 1.1) * r * 0.22,
            r * 0.042,
            r * 0.022,
            0.95,
            0.12,
          );
      }
    S.dot(ex, ey, r * 0.07, 1, 0.75);
  }
  S.dot(x, y, r * 0.24, 0.6);
  for (let i = 0; i < (fine ? 14 : 3); i++) {
    const a = R.range(0, 6.3),
      d = r * R.range(0.08, 0.3);
    S.add(
      x + Math.cos(a) * d,
      y + Math.sin(a) * d,
      x + Math.cos(a) * (d + r * 0.28),
      y + Math.sin(a) * (d + r * 0.28),
      r * 0.024,
      r * 0.008,
      1,
      0.9,
    );
  }
}

/** The textures: 0 trunk skin with sclerites (tiles), 1 one polyp, 2 a cluster of polyps. */
export function softCoralTextures(): Strokes[] {
  const R = rng("soft coral textures");

  const skin = new Strokes();
  skin.add(-0.2, 0.5, 1.2, 0.5, 0.8, 0.8, 0.72, 0.18); // the flesh itself, opaque
  const wrapped = (f: (dx: number, dy: number) => void) => {
    for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) f(dx, dy);
  };
  // Soft mottling, then the faint canals that run up through the flesh.
  for (let i = 0; i < 260; i++) {
    const x = R.next(),
      y = R.next(),
      r = R.range(0.012, 0.045),
      v = R.range(0.6, 0.86);
    wrapped((dx, dy) => skin.dot(x + dx, y + dy, r, v, 0.12));
  }
  for (let i = 0; i < 12; i++) {
    let x = i / 12 + R.range(-0.02, 0.02);
    for (let j = 0; j < 8; j++) {
      const nx = x + (j === 7 ? 0 : R.range(-0.015, 0.015)),
        a = x;
      wrapped((dx, dy) =>
        skin.add(
          a + dx,
          j / 8 + dy,
          nx + dx,
          (j + 1) / 8 + dy,
          0.012,
          0.012,
          0.5,
        ),
      );
      x = nx;
    }
  }
  // Sclerites: thick white and coloured needles lying in the skin at all angles, mostly along the trunk.
  for (let i = 0; i < 620; i++) {
    const x = R.next(),
      y = R.next(),
      a = Math.PI / 2 + R.range(-1.2, 1.2),
      l = R.range(0.025, 0.075),
      white = R.next() < 0.62,
      ex = x + Math.cos(a) * l,
      ey = y + Math.sin(a) * l;
    wrapped((dx, dy) =>
      skin.add(
        x + dx,
        y + dy,
        ex + dx,
        ey + dy,
        0.0048,
        0.0012,
        white ? 1 : 0.3,
        white ? R.range(0.75, 1) : 0,
      ),
    );
  }

  const one = new Strokes();
  polyp(one, R, 0.5, 0.5, 0.44, true);

  const cluster = new Strokes();
  for (let i = 0; i < 46; i++) {
    const a = i * 2.4,
      d = 0.24 * Math.sqrt((i + 0.5) / 46);
    cluster.dot(0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d, 0.05, 0.55);
  }
  for (let i = 0; i < 30; i++) {
    const a = i * 2.4 + 1,
      d = 0.34 * Math.sqrt((i + 0.5) / 30);
    polyp(
      cluster,
      R,
      0.5 + Math.cos(a) * d,
      0.5 + Math.sin(a) * d,
      R.range(0.07, 0.11),
      false,
    );
  }
  // Needles that poke out past the polyps.
  for (let i = 0; i < 64; i++) {
    const a = R.range(0, 6.3),
      d = R.range(0.24, 0.36),
      e = d + R.range(0.08, 0.14);
    cluster.add(
      0.5 + Math.cos(a) * d,
      0.5 + Math.sin(a) * d,
      0.5 + Math.cos(a) * e,
      0.5 + Math.sin(a) * e,
      0.011,
      0.003,
      1,
      0.45,
    );
  }
  return [skin, one, cluster];
}
