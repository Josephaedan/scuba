// The sea fan family: a few thick branches in one plane, filled by a fine net of branching, joined strands.
// The net is painted into a texture on a gently cupped sheet; the branches and, up close, the polyps are geometry.
import { hypot2 } from "../maths/hypot";
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";
import { CoralMesh, PART } from "./geometry";
import { rng, type Rng } from "./rng";
import type { SeaFanData } from "./species";
import { Strokes } from "./strokes";

/** The texture covers this square of the fan's plane: x from -HALF to HALF, y from LOW to LOW + 2 HALF. */
const HALF = 0.66,
  LOW = -0.16;
const tx = (x: number) => (x + HALF) / (2 * HALF),
  ty = (y: number) => (y - LOW) / (2 * HALF);

type P2 = [number, number];
interface Branch {
  path: P2[];
  radius: number[];
  order: number;
}
interface Plan {
  branches: Branch[];
  /** Net strands as line pieces: x0, y0, x1, y1, radius. */
  net: [number, number, number, number, number][];
  inside: (x: number, y: number) => boolean;
  cup: number;
  wave: number;
}

export class SeaFan {
  readonly family = "seaFan";
  /** Held weakly: a plan is large, grows again the same from its seed, and must not outlive its dive. */
  private plans: WeakRef<Plan>[] = [];
  constructor(readonly data: SeaFanData) {}

  private plan(variant: number): Plan {
    let plan = this.plans[variant]?.deref();
    if (!plan) {
      plan = this.grow(rng(`${this.data.seed}/${variant}`));
      this.plans[variant] = new WeakRef(plan);
    }
    return plan;
  }

  private grow(R: Rng): Plan {
    const f = this.data.form,
      height = R.range(...f.height),
      lobes = [R.range(0, 6), R.range(0, 6), R.range(0, 6)],
      baseY = 0.07;
    // The outline: a rounded fan with lobes and notches.
    const reach = (a: number) => {
      const c = Math.cos(a),
        s = Math.sin(a),
        oval = 1 / hypot2(c / (height - baseY), s / 0.6);
      return (
        oval *
        (1 +
          0.1 * Math.sin(a * 4 + lobes[0]) +
          0.07 * Math.sin(a * 9 + lobes[1]) +
          0.035 * Math.sin(a * 21 + lobes[2]))
      );
    };
    // Angle 0 is straight up; radius is measured from the holdfast.
    const xy = (a: number, r: number): P2 => [
      Math.sin(a) * r,
      baseY + Math.cos(a) * r,
    ];
    const inside = (x: number, y: number) => {
      const a = Math.atan2(x, y - baseY),
        r = hypot2(x, y - baseY);
      return Math.abs(a) < f.spread && r < reach(a);
    };

    const branches: Branch[] = [
      {
        path: [
          [0, -0.08],
          [0, 0.02],
          [0, baseY],
        ],
        radius: [0.034, 0.024, 0.019],
        order: 0,
      },
    ];
    const grow = (
      from: P2,
      a: number,
      length: number,
      r: number,
      order: number,
    ) => {
      const path: P2[] = [from],
        radius = [r],
        steps = 12;
      let p = from,
        h = a;
      for (let i = 1; i <= steps; i++) {
        // Branches leave at an angle, then turn outward from the holdfast.
        const out = Math.atan2(p[0], p[1] - baseY + 0.02);
        h += (out - h) * 0.14 + R.range(-0.27, 0.27);
        const q: P2 = [
          p[0] + Math.sin(h) * (length / steps),
          p[1] + Math.cos(h) * (length / steps),
        ];
        if (i > 1 && !inside(q[0], q[1])) break;
        p = q;
        path.push(p);
        radius.push(r * (1 - (0.7 * i) / steps));
      }
      if (path.length < 2) return;
      branches.push({ path, radius, order });
      if (order < 3)
        for (let i = 2; i < path.length - 1; i += order === 1 ? 2 : 3) {
          if (R.next() > 0.75) continue;
          const side = (i + order) % 2 ? 1 : -1;
          grow(
            path[i],
            h + side * R.range(0.55, 1.1),
            length * R.range(0.4, 0.62),
            radius[i] * 0.68,
            order + 1,
          );
        }
    };
    const n = R.int(...f.primaries);
    for (let i = 0; i < n; i++) {
      const a =
        (i / (n - 1) - 0.5) * 2 * f.spread * 0.78 + R.range(-0.12, 0.12);
      grow([0, baseY], a, reach(a) * R.range(0.72, 0.9), 0.0135, 1);
    }

    // The net: wavy strands running outward, forking where they spread apart, merging where they crowd,
    // and joined here and there by short links.
    const net: Plan["net"] = [],
      step = f.spacing * 0.8,
      w = f.strand;
    let strands: { a: number; drift: number; last: P2 }[] = [];
    let r = 0.03;
    for (let a = -f.spread; a <= f.spread; a += 0.2)
      strands.push({ a, drift: 0, last: xy(a, r) });
    while (r < 0.85) {
      r += step;
      for (const s of strands) {
        s.drift = s.drift * 0.6 + R.range(-1, 1) * f.spacing * 0.55;
        s.a += s.drift / r;
      }
      strands.sort((p, q) => p.a - q.a);
      const next: typeof strands = [];
      for (let i = 0; i < strands.length; i++) {
        const s = strands[i],
          t = strands[i + 1],
          p = xy(s.a, r);
        const seg = (to: P2, from: P2, thick: number) => {
          if (inside(to[0], to[1]))
            net.push([from[0], from[1], to[0], to[1], thick]);
        };
        seg(p, s.last, w * R.range(0.8, 1.25));
        const gap = t ? (t.a - s.a) * r : 0;
        if (t && gap < f.spacing * 0.34) {
          // Join: this strand runs into its neighbour.
          seg(xy(t.a, r), p, w);
          continue;
        }
        next.push({ a: s.a, drift: s.drift, last: p });
        if (t && gap > f.spacing * 1.55) {
          const a = s.a + (t.a - s.a) * R.range(0.35, 0.65);
          next.push({ a, drift: 0, last: p });
        } else if (t && R.next() < 0.2)
          seg(xy(t.a, r + step * R.range(-0.9, 0.9)), p, w * 0.85);
      }
      strands = next;
    }
    return {
      branches,
      net,
      inside,
      cup: R.range(...f.cup),
      wave: R.range(0, 6),
    };
  }

  /** Where a point of the flat plan sits in space: the fan cups and ripples out of its plane. */
  private lift(plan: Plan, x: number, y: number, dz = 0): Vec3 {
    return [
      x,
      y,
      plan.cup * (x * x * 1.6 - 0.25 * Math.max(0, y - 0.4)) +
        0.022 *
          Math.sin(x * 11 + plan.wave) *
          Math.sin(y * 9) *
          Math.min(1, y * 4) +
        dz,
    ];
  }

  private normal(plan: Plan, x: number, y: number): Vec3 {
    const e = 0.01,
      a = this.lift(plan, x, y);
    return norm(
      cross(
        sub(this.lift(plan, x + e, y), a),
        sub(this.lift(plan, x, y + e), a),
      ),
    );
  }

  /** The mesh of one variant at detail level 0 (arm's length), 1 or 2 (far). */
  mesh(variant: number, level: 0 | 1 | 2): CoralMesh {
    const plan = this.plan(variant),
      m = new CoralMesh(),
      R = rng(`${this.data.seed}/${variant}/mesh`);
    // The sheet the net is painted on: a grid, keeping only the cells that hold part of the fan.
    const n = [40, 24, 12][level],
      cell = (2 * HALF) / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const x = -HALF + i * cell,
          y = LOW + j * cell;
        let any = false;
        for (let a = 0; a <= 2 && !any; a++)
          for (let b = 0; b <= 2 && !any; b++)
            any = plan.inside(x + (a * cell) / 2, y + (b * cell) / 2);
        if (!any) continue;
        for (const [a, b] of [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 0],
          [1, 1],
          [0, 1],
        ]) {
          const px = x + a * cell,
            py = y + b * cell;
          m.vertex(
            this.lift(plan, px, py),
            this.normal(plan, px, py),
            tx(px) + variant,
            ty(py),
            PART.net,
            0.75 + 0.25 * Math.min(1, py * 2),
          );
        }
      }
    for (const b of plan.branches) {
      if (level === 2 && b.order > 1) continue;
      if (level === 1 && b.order > 2) continue;
      const step = level === 2 ? 4 : level === 1 ? 2 : 1,
        pick = b.path
          .map((_, i) => i)
          .filter((i) => i % step === 0 || i === b.path.length - 1),
        path = pick.map((i) => this.lift(plan, ...b.path[i])),
        radius = pick.map((i) => b.radius[i]),
        sides =
          level === 0
            ? b.order < 2
              ? 8
              : 5
            : level === 1
              ? b.order < 2
                ? 5
                : 3
              : 3;
      m.tube(path, radius, sides, PART.branch, () => 1);
    }
    if (level === 0) {
      // Polyps on the thick branches, which are knobbly with them.
      for (const b of plan.branches)
        for (let i = 1; i < b.path.length; i++)
          for (let j = 0; j < 7; j++) {
            const t = R.next(),
              x = b.path[i - 1][0] + (b.path[i][0] - b.path[i - 1][0]) * t,
              y = b.path[i - 1][1] + (b.path[i][1] - b.path[i - 1][1]) * t,
              r = b.radius[i],
              a = R.range(0, Math.PI * 2),
              face: Vec3 = norm([Math.cos(a), R.range(-0.4, 0.4), Math.sin(a)]);
            m.card(
              add(this.lift(plan, x, y), face, r * 1.02),
              face,
              R.range(0.0026, 0.004),
              R.range(0, 6.3),
              PART.polyp,
              R.range(0.8, 1.1),
            );
          }
      // Polyps along the strands, standing just off the sheet on both faces.
      const want = this.data.form.polyps,
        every = plan.net.length / want;
      for (let i = 0; i < want; i++) {
        const s = plan.net[Math.floor(i * every)];
        if (!s) continue;
        const t = R.next(),
          x = s[0] + (s[2] - s[0]) * t + R.range(-1, 1) * s[4] * 1.6,
          y = s[1] + (s[3] - s[1]) * t + R.range(-1, 1) * s[4] * 1.6,
          z = i % 2 ? 1 : -1,
          nrm = this.normal(plan, x, y),
          face = norm(
            add(
              [nrm[0] * z, nrm[1] * z, nrm[2] * z],
              [R.range(-1, 1), R.range(-1, 1), R.range(-1, 1)],
              0.8,
            ),
          );
        m.card(
          this.lift(plan, x, y, z * s[4] * R.range(0.6, 1.5)),
          face,
          R.range(0.0024, 0.0038),
          R.range(0, 6.3),
          PART.polyp,
          R.range(0.9, 1.15),
        );
      }
    }
    return m;
  }

  /** The painted net of one variant: strands thickened with polyp bumps, over the thick branches. */
  texture(variant: number): Strokes {
    const plan = this.plan(variant),
      R = rng(`${this.data.seed}/${variant}/paint`),
      S = new Strokes(),
      k = 1 / (2 * HALF),
      w = this.data.form.strand;
    for (const [x0, y0, x1, y1, r] of plan.net) {
      const v = R.range(0.7, 0.95);
      S.add(tx(x0), ty(y0), tx(x1), ty(y1), r * k, r * k, v);
      const l = hypot2(x1 - x0, y1 - y0),
        bumps = Math.ceil(l / (w * 1.5));
      for (let i = 0; i < bumps; i++) {
        const t = (i + R.next()) / bumps,
          s = i % 2 ? 1 : -1,
          nx = (-(y1 - y0) / (l || 1)) * s,
          ny = ((x1 - x0) / (l || 1)) * s,
          x = x0 + (x1 - x0) * t + nx * r * 0.95,
          y = y0 + (y1 - y0) * t + ny * r * 0.95;
        S.dot(tx(x), ty(y), r * k * 0.62, 1, 0.22);
        S.dot(tx(x), ty(y), r * k * 0.2, 0.45);
      }
    }
    for (const b of plan.branches)
      for (let i = 1; i < b.path.length; i++)
        S.add(
          tx(b.path[i - 1][0]),
          ty(b.path[i - 1][1]),
          tx(b.path[i][0]),
          ty(b.path[i][1]),
          b.radius[i - 1] * k * 0.8,
          b.radius[i] * k * 0.8,
          0.85,
          0.1,
        );
    return S;
  }
}
