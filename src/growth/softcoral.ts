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
  /** 0 trunk, 1 branch, 2 twig, 3 the shoots off a twig. */
  order: number;
}
interface Bundle {
  c: Vec3;
  r: number;
  /** The way the bundle faces, away from the limb. */
  out: Vec3;
  /** A small one straight on the trunk. */
  tuft: boolean;
  /** Too fine to see far off. */
  fine: boolean;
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
 * The three cards of a bundle's tuft of polyps: at right angles to one another, so none of the views of it is
 * edge-on to all of them.
 */
function cardsOf(R: Rng, b: Bundle) {
  const random = (): Vec3 =>
      norm([R.range(-1, 1), R.range(-1, 1), R.range(-1, 1)]),
    a = norm(add(random(), b.out)),
    c = norm(cross(a, random()));
  return [a, c, cross(a, c)].map((n) => ({
    n,
    off: random(),
    turn: R.range(0, 6.3),
  }));
}

export class SoftCoral {
  readonly family = "softCoral";
  constructor(readonly data: SoftCoralData) {}

  /** The limbs and polyp bundles of one variant. Every detail level is built from this, so they line up. */
  private skeleton(
    variant: number,
    full: boolean,
  ): { limbs: Limb[]; bundles: Bundle[] } {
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
    const bundle = (
      c: Vec3,
      out: Vec3,
      size = 1,
      { tuft = false, fine = false } = {},
    ) =>
      bundles.push({
        c,
        r: R.range(...f.bundle) * size * (full ? 0.74 : 1),
        out: norm(out),
        tuft,
        fine,
      });
    // A bundle that sits on a limb, a share of the way along it, to one side of it.
    const on = (
      l: Limb,
      along: number,
      size: number,
      how?: { tuft?: boolean; fine?: boolean },
    ) => {
      const [p, r, d] = at(l, along),
        any: Vec3 = [R.range(-1, 1), R.range(-0.5, 1), R.range(-1, 1)],
        // straight out from the limb
        side = norm(add(any, d, -dot(any, d)));
      bundle(p, side, size, how);
      // half sunk in the skin
      const b = bundles[bundles.length - 1];
      b.c = add(p, side, r + b.r * 0.3);
    };
    const tip = (l: Limb, size: number, fine = false) => {
      const [p, , d] = at(l, 1);
      bundle(p, d, size, { fine });
    };
    /** A slender limb growing off another, out to one side. */
    const shoot = (
      from: Limb,
      along: number,
      length: number,
      order: number,
    ) => {
      const [p, r, d] = at(from, along),
        side = norm([R.range(-1, 1), R.range(-0.3, 0.9), R.range(-1, 1)]),
        l = limb(
          R,
          p,
          add(d, side, 1.2),
          length,
          r * 0.75,
          r * 0.3,
          [0, 1, 0],
          order,
        );
      limbs.push(l);
      return l;
    };
    const n = R.int(...f.branches) + (full ? 4 : 0);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + R.range(-0.4, 0.4),
        h = 0.32 + 0.68 * (i / (n - 1)),
        [p, r] = at(trunk, h),
        up = R.range(0, 0.4) + (i / n) * 0.9,
        b = limb(
          R,
          p,
          [Math.cos(a), up, Math.sin(a)],
          R.range(...f.branchLength) * (1.12 - 0.35 * h),
          r * 0.55,
          r * 0.22,
          [0, 1, 0],
          1,
        );
      limbs.push(b);
      tip(b, 1.1);
      // bare at its foot, then crowded to the end
      for (const along of [0.5, 0.66, 0.82]) on(b, along, R.range(0.75, 1));
      const m = R.int(...f.twigs) + (full ? 2 : 0);
      for (let j = 0; j < m; j++) {
        const t = shoot(
          b,
          0.3 + (0.65 * (j + 0.5)) / m,
          full ? R.range(0.09, 0.17) : R.range(0.07, 0.12),
          2,
        );
        tip(t, 1);
        on(t, 0.55, R.range(0.75, 0.95), { fine: j % 2 === 0 });
        const s = shoot(t, R.range(0.3, 0.6), R.range(0.035, 0.065), 3);
        tip(s, 0.85, true);
      }
    }
    const [top, , up] = at(trunk, 1);
    bundle(top, up, 1.3);
    for (let i = 0; i < 4; i++) {
      const c = shoot(trunk, 0.96, R.range(0.06, 0.1), 2);
      tip(c, 1.05);
      on(c, 0.5, 0.85);
    }
    // Small tufts on the upper trunk, with bare skin between them; its foot stays bare.
    for (let i = 0; i < f.tufts; i++)
      on(trunk, R.range(0.62, 0.83), R.range(0.4, 0.62), { tuft: true });
    return { limbs, bundles };
  }

  /** The mesh of one variant at detail level 0 (arm's length), 1 or 2 (far). */
  mesh(
    variant: number,
    level: 0 | 1 | 2,
    _close = false,
    /** The natural look: a fuller bush of smaller tufts on longer twigs, as in photographs. */
    full = false,
  ): CoralMesh {
    const { limbs, bundles } = this.skeleton(variant, full),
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
      if (level === 2 && l.order === 3) continue;
      // Far off a limb is a few straight pieces, close enough to its curve that its tufts still sit on it.
      const pick =
          level < 2
            ? l.path.map((_, i) => i)
            : l.order === 2
              ? [0, 4, 6]
              : [0, 2, 4, 6],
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
          [14, 8, 5, 4],
          [8, 5, 3, 3],
          [4, 3, 3, 3],
        ][level][l.order];
      m.tube(path, radius, sides, PART.skin, (i) => shadeAt(path[i][1]));
    }
    bundles.forEach((b, bi) => {
      // Bundles facing down or in are darker than those facing the light, so the crown reads as rounded.
      const shade =
          shadeAt(b.c[1]) *
          (0.96 + 0.16 * Math.max(-0.2, b.out[1])) *
          (full
            ? tone.range(0.62, 1.2) *
              (0.5 +
                0.62 *
                  Math.min(
                    1,
                    Math.hypot(b.c[0], b.c[2]) * 2.6 +
                      Math.max(0, b.c[1] - 0.45),
                  ))
            : tone.range(0.8, 1.16)),
        cards = cardsOf(place, b);
      // Far off, the finest shoots and the small tufts on the trunk are too small to see.
      if (level === 2 && (b.fine || b.tuft)) return;
      // Three cards, each at a right angle to the others: from any side one is seen broadly. Far off, two do.
      // Their middles are a little apart, so the tuft's outline is ragged and not round.
      for (const card of cards.slice(0, level === 2 ? 2 : 3))
        m.card(
          add(b.c, card.off, b.r * 0.4),
          card.n,
          b.r * [1.05, 1.15, 1.55][level],
          card.turn,
          PART.cluster,
          shade,
          // lit a little from above on every side, so none of them turns into a dark ball
          norm(add(add(card.n, b.out, 1.5), [0, 1, 0], 0.7)),
        );
      if (level) return;
      m.ball(
        add(b.c, b.out, -b.r * 0.12),
        b.r * 0.55,
        false,
        PART.core,
        shade * 0.95,
        lump,
        b.out,
      );
      const count = Math.round(this.data.form.polyps * (b.tuft ? 0.4 : 1));
      for (let i = 0; i < count; i++) {
        // An even spread over the ball, thinned on the side that faces back into the coral.
        const y = 1 - (2 * (i + 0.5)) / count,
          s = Math.sqrt(1 - y * y),
          a = i * 2.39996 + bi,
          d: Vec3 = [s * Math.cos(a), y, s * Math.sin(a)];
        if (dot(d, b.out) < -0.55) continue;
        const reach = b.r * R.range(0.82, 1.35),
          face = norm(
            add(d, [R.range(-1, 1), R.range(-1, 1), R.range(-1, 1)], 0.45),
          );
        m.cup(
          add(b.c, d, reach),
          face,
          b.r * R.range(0.3, 0.46),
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
