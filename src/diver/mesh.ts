// Diver Model Variant 4: "GTA 6 Realistic / Modern Technical-Recreational Diver"
// Photorealistic open-world technical diver with true-to-life wetsuit/drysuit proportions,
// 3D sculpted thigh cargo pockets, raised knee pads, heavy-duty treaded dive booties,
// 3D frameless mask + nose pocket + wide strap, detailed second-stage regulator with exhaust tees,
// stainless backplate & donut wing BCD rig with continuous harness & weight blocks,
// dual-band AL80 cylinder with DIN first-stage & wireless transmitter, wrist computer & compass,
// and short, wide heavy-duty Scubapro Jet Fin silhouette with spring heel straps.
import { BLADE_FROM, BLADE_LENGTH } from "./fin";
import { hypot3 } from "../maths/hypot";
import type { Vec3, Vec } from "../maths/types";
import {
  ACC,
  BN,
  FA,
  FOREARM,
  GREY,
  HIP,
  INFLATOR_REST_Z,
  KNE,
  SD,
  SHO,
  TANK,
  UA,
  YELLOW,
  nrm,
  off3,
  sd,
} from "./skeleton";
import { clamp, ss } from "../maths/util";
import { add, cross, dot, len, norm, sub } from "../maths/vec";

/** A polygonised surface: vertices, their normals, and quads as four vertex indices. */
interface Surface {
  pos: number[][];
  nor: number[][];
  Q: number[][];
}

/** A leg or arm as the surface sees it: the distance functions of its two limbs. */
interface Leg {
  th: (q: Vec) => number;
  sh: (q: Vec) => number;
}
interface Arm {
  up: (q: Vec) => number;
  fo: (q: Vec) => number;
}

/** Options for a loft: sample counts, colour, bone slot, material, and optional flex and field functions. */
interface LoftOpts {
  n?: number;
  sub?: number;
  col?: Vec;
  b: number;
  mat?: keyof typeof MAT_IDS;
  flex?: (d: number) => number;
  fld?: (d: number, e: number) => Vec;
  /** Bone weights to use in place of the one bone. */
  w?: number[];
}

/** Material ids: each material's offset in the skin's material table. */
const MAT_IDS = {
  cloth: 0,
  skin: 16,
  tank: 32,
  gloss: 48,
  suit: 64,
  fin: 80,
  cell: 96,
  lhand: 112,
  grip: 128,
  thumb: 144,
  sleeve: 160,
  vest: 176,
  rhand: 192,
};

/** One vertex's material: colour, bone weights and material id. */
interface Cell {
  col: Vec;
  w: number[];
  m: number;
}

export function diverMesh() {
  const V: number[] = [],
    MAT = MAT_IDS;
  const vtx = (p: Vec, n: Vec, col: Vec, w: number[], m: number, flex = 0) =>
    V.push(
      p[0],
      p[1],
      p[2],
      n[0],
      n[1],
      n[2],
      col[0],
      col[1],
      col[2],
      w[0] + m,
      w[1],
      w[2],
      flex,
      w[3] || 0,
      w[4] || 0,
    );
  const sm = (a: number, b: number, k: number) => {
      const h = Math.max(k - Math.abs(a - b), 0) / k;
      return Math.min(a, b) - h * h * k * 0.25;
    },
    on = (b: number) => [b, b, 1, 0, 0];
  const cub = (st: number[], t: number) => {
    const L = st.length - 1,
      x = clamp(t, 0, 1) * L,
      i = Math.min(L - 1, x | 0),
      f = x - i,
      g = (k: number) => st[clamp(k, 0, L)],
      A = g(i - 1),
      B = g(i),
      C = g(i + 1),
      D = g(i + 2);
    return (
      B +
      0.5 *
        f *
        (C - A + f * (2 * A - 5 * B + 4 * C - D + f * (3 * (B - C) + D - A)))
    );
  };
  // A limb: radius and sideways offset vary smoothly along a straight axis.
  const limb = (
    a: Vec,
    b: Vec,
    r: number[],
    o?: number[],
    od: Vec = [0, 0, 0],
  ) => {
    const ab = sub(b, a),
      L2 = dot(ab, ab);
    return (q: Vec) => {
      const v = sub(q, a),
        t = clamp(dot(v, ab) / L2, 0, 1);
      let e = add(v, ab, -t);
      if (o) e = add(e, od, -cub(o, t));
      return len(e) - cub(r, t);
    };
  };
  const ell = (c: Vec, r: Vec) => (q: Vec) => {
    const v = sub(q, c),
      k = hypot3(v[0] / r[0], v[1] / r[1], v[2] / r[2]),
      m = hypot3(v[0] / r[0] ** 2, v[1] / r[1] ** 2, v[2] / r[2] ** 2);
    return (k * (k - 1)) / (m || 1);
  };

  // ==================== 1. REALISTIC HUMAN / DRYSUIT-WETSUIT BODY SDF ====================
  // True-to-life athletic proportions with 7mm semi-dry / neoprene bulk:
  // broader anatomical ribcage & traps, defined chest, realistic waist/hip volume,
  // realistic hooded cranium (no stylized crest), ears under hood, and rolled neck seal.
  const TW = [
      0.114, 0.124, 0.122, 0.12, 0.124, 0.142, 0.164, 0.178, 0.164, 0.114,
    ],
    TB = [
      -0.012, -0.009, -0.006, -0.003, -0.001, 0.002, 0.006, 0.009, 0.011, 0.01,
    ];
  const torso = (q: Vec) => {
    const t = clamp((q[1] + 0.068) / 0.555, 0, 1),
      w = cub(TW, t),
      // Realistic ribcage depth & slight anterior chest/pectoral fullness at t ~ 0.62..0.82
      pec = Math.exp(-Math.pow((t - 0.72) / 0.16, 2)) * ss(0.02, -0.08, q[2]),
      depth = 1.62 - 0.32 * ss(0.12, 0.74, t) - 0.1 * pec,
      z = (q[2] - cub(TB, t)) * depth,
      y = q[1] - clamp(q[1], -0.068, 0.487);
    return (hypot3(q[0], y * 1.14, z) - w) * 0.8;
  };
  // Realistic hooded human head: anatomical cranium, brow ridge, jawline, ear outlines under hood,
  // and a slightly proud rolled neoprene neck seal at y ~ 0.53.
  const skull = ell([0, 0.684, 0.008], [0.075, 0.094, 0.095]),
    occiput = ell([0, 0.692, 0.036], [0.066, 0.076, 0.072]),
    jaw = ell([0, 0.622, -0.028], [0.052, 0.048, 0.058]),
    earL = ell([-0.074, 0.674, 0.01], [0.016, 0.028, 0.022]),
    earR = ell([0.074, 0.674, 0.01], [0.016, 0.028, 0.022]),
    neck = limb(
      [0, 0.445, 0.01],
      [0, 0.635, 0.008],
      [0.072, 0.052, 0.048, 0.049],
    ),
    neckSeal = ell([0, 0.534, 0.006], [0.064, 0.021, 0.062]);

  // Anatomical legs with 7mm wetsuit/drysuit bulk: strong quads, distinct knees, muscular calves, solid ankles.
  const legs = [-1, 1].map((s) => {
    const h = sd(s, HIP),
      k = sd(s, KNE),
      a = off3(k, SD, 0.442),
      B = nrm([0, 0.49, 0.87]);
    return {
      s,
      h,
      k,
      a,
      th: limb(
        h,
        k,
        [0.073, 0.086, 0.088, 0.08, 0.069, 0.061, 0.058],
        [-0.014, -0.01, -0.008, -0.005, -0.002, 0, 0],
        [0, 0, 1],
      ),
      sh: limb(
        k,
        a,
        [0.057, 0.062, 0.067, 0.059, 0.049, 0.041, 0.039, 0.038],
        [0, 0.008, 0.016, 0.013, 0.007, 0.003, 0, 0],
        B,
      ),
    };
  });

  // Anatomical arms with fuller deltoid cap, bicep/tricep volume, and tapered forearm/wrist seal.
  const arms = [-1, 1].map((s) => {
    const h = sd(s, SHO),
      e = off3(h, sd(s, UA), 0.295),
      w = off3(e, sd(s, FA), FOREARM);
    return {
      s,
      h,
      e,
      w,
      up: limb(h, e, [0.066, 0.063, 0.058, 0.053, 0.049, 0.047]),
      fo: limb(e, w, [0.047, 0.051, 0.046, 0.04, 0.034, 0.031]),
    };
  });

  const core = (q: Vec) => {
    let d = sm(torso(q), neck(q), 0.054);
    if (q[1] > 0.48 && q[1] < 0.59) {
      d = sm(d, neckSeal(q), 0.012);
    }
    if (q[1] > 0.46) {
      let head = sm(sm(skull(q), occiput(q), 0.04), jaw(q), 0.042);
      if (Math.abs(q[0]) > 0.045) {
        head = sm(head, q[0] < 0 ? earL(q) : earR(q), 0.012);
      }
      d = sm(d, head, 0.03);
    }
    return d;
  };
  const leg = (l: Leg, q: Vec) => sm(l.th(q), l.sh(q), 0.034),
    arm = (a: Arm, q: Vec) => sm(a.up(q), a.fo(q), 0.034);
  const body = (q: Vec) => {
    let d = core(q);
    if (q[1] < 0.14) {
      const inner = 0.012 + 0.022 * ss(-0.26, -0.02, q[1]);
      d = sm(d, sm(leg(legs[0], q), leg(legs[1], q), inner), 0.048);
    }
    if (q[1] > 0.24 && q[1] < 0.86 && Math.abs(q[0]) > 0.04)
      d = sm(d, arm(arms[q[0] < 0 ? 0 : 1], q), 0.062);
    return d;
  };

  // Smooth surface-nets polygoniser with Newton projection onto exact iso-surface.
  const poly = (f: (q: Vec) => number, o: Vec, n: Vec, c: number) => {
    const X = n[0],
      XY = X * n[1],
      F = new Float32Array(XY * n[2]).fill(1),
      idx = new Int32Array(F.length).fill(-1),
      pos: number[][] = [],
      nor: number[][] = [],
      Q: number[][] = [];
    for (let k = 0; k < n[2]; k += 4)
      for (let j = 0; j < n[1]; j += 4)
        for (let i = 0; i < X; i += 4) {
          const probe = f([
            o[0] + (i + 1.5) * c,
            o[1] + (j + 1.5) * c,
            o[2] + (k + 1.5) * c,
          ]);
          if (Math.abs(probe) > c * 5.5) {
            if (probe < 0)
              for (let a = k; a < Math.min(k + 4, n[2]); a++)
                for (let b = j; b < Math.min(j + 4, n[1]); b++)
                  for (let d = i; d < Math.min(i + 4, X); d++)
                    F[d + b * X + a * XY] = -1;
            continue;
          }
          for (let a = k; a < Math.min(k + 4, n[2]); a++)
            for (let b = j; b < Math.min(j + 4, n[1]); b++)
              for (let d = i; d < Math.min(i + 4, X); d++)
                F[d + b * X + a * XY] = f([
                  o[0] + d * c,
                  o[1] + b * c,
                  o[2] + a * c,
                ]);
        }
    const G = (q: Vec, e: number) =>
        [0, 1, 2].map((a) => {
          const u = [...q],
            v = [...q];
          u[a] += e;
          v[a] -= e;
          return (f(u) - f(v)) / (2 * e);
        }),
      C = [0, 1, X, X + 1, XY, XY + 1, XY + X, XY + X + 1];
    for (let k = 0; k < n[2] - 1; k++)
      for (let j = 0; j < n[1] - 1; j++)
        for (let i = 0; i < X - 1; i++) {
          const I = i + j * X + k * XY;
          let m = 0;
          for (let b = 0; b < 8; b++) if (F[I + C[b]] < 0) m |= 1 << b;
          if (!m || m === 255) continue;
          const s = [0, 0, 0];
          let w = 0;
          for (let p = 0; p < 8; p++)
            for (const b of [1, 2, 4]) {
              if (p & b) continue;
              const q = p | b;
              if (((m >> p) & 1) === ((m >> q) & 1)) continue;
              const u = F[I + C[p]],
                t = u / (u - F[I + C[q]]);
              s[0] += (p & 1) + (b === 1 ? t : 0);
              s[1] += ((p >> 1) & 1) + (b === 2 ? t : 0);
              s[2] += ((p >> 2) & 1) + (b === 4 ? t : 0);
              w++;
            }
          let q = [
            o[0] + (i + s[0] / w) * c,
            o[1] + (j + s[1] / w) * c,
            o[2] + (k + s[2] / w) * c,
          ];
          for (let r = 0; r < 2; r++) {
            const g = G(q, 0.002),
              l = dot(g, g) || 1;
            q = add(q, g, -clamp(f(q) / l, -c * 0.5, c * 0.5));
          }
          idx[I] = pos.length;
          pos.push(q);
          nor.push(norm(G(q, c * 0.6)));
          if (i && j && k) {
            const S = F[I] < 0;
            for (const [a, b, e] of [
              [1, X, XY],
              [X, XY, 1],
              [XY, 1, X],
            ])
              if (S !== F[I + a] < 0) {
                const r = [idx[I], idx[I - b], idx[I - b - e], idx[I - e]];
                if (r.every((x) => x >= 0)) Q.push(r);
              }
          }
        }
    return { pos, nor, Q };
  };

  const emit = (M: Surface, at: (q: Vec, i: number) => Cell) => {
    const A = M.pos.map(at);
    for (const [a, b, c, d] of M.Q) {
      const l = len(sub(M.pos[a], M.pos[c])) <= len(sub(M.pos[b], M.pos[d]));
      for (const i of l ? [a, b, c, a, c, d] : [a, b, d, b, c, d])
        vtx(M.pos[i], M.nor[i], A[i].col, A[i].w, A[i].m);
    }
  };

  /** Bone weights of the skin nearest to a point, so that gear lying on the body moves with it. */
  let skinAt: (q: Vec) => number[];
  {
    const M = poly(body, [-0.52, -0.98, -0.64], [130, 228, 124], 0.008),
      n = M.pos.length,
      near = M.pos.map(() => new Set<number>());
    for (const [a, b, c, d] of M.Q)
      for (const [x, y] of [
        [a, b],
        [b, c],
        [c, d],
        [d, a],
      ]) {
        near[x].add(y);
        near[y].add(x);
      }
    let W = new Float32Array(n * 13);
    M.pos.forEach((q, i) => {
      const s = q[0] < 0 ? 0 : 1,
        w = (b: number, v: number) => (W[i * 13 + b] += v),
        dl = leg(legs[s], q),
        da = arm(arms[s], q),
        dc = core(q);
      if (dl < dc - 0.004 && q[1] < 0.05) {
        const l = legs[s],
          t = ss(
            -0.05,
            0.05,
            dot(
              sub(q, l.k),
              nrm(
                add(
                  sub(l.k, l.h).map((x) => x / 0.43),
                  SD,
                ),
              ),
            ),
          );
        w(3 + s * 3, 1 - t);
        w(4 + s * 3, t);
      } else if (da < dc - 0.004 && q[1] > 0.2) {
        const a = arms[s],
          t = ss(
            -0.08,
            0.08,
            dot(sub(q, a.e), nrm(add(sd(a.s, UA), sd(a.s, FA)))),
          );
        w(9 + s * 2, 1 - t);
        w(10 + s * 2, t);
      } else {
        const h = ss(0.5, 0.6, q[1]),
          u = ss(0.03, 0.27, q[1]);
        w(2, h);
        w(1, (1 - h) * u);
        w(0, (1 - h) * (1 - u));
      }
    });
    // Relax bone weights over the surface so every joint bends smoothly.
    const nb = near.map((s) => [...s]);
    for (let it = 0; it < 26; it++) {
      const T = new Float32Array(W.length);
      for (let i = 0; i < n; i++) {
        const N = nb[i];
        for (let b = 0; b < 13; b++) {
          let a = 0;
          for (const j of N) a += W[j * 13 + b];
          T[i * 13 + b] = 0.4 * W[i * 13 + b] + (0.6 * a) / (N.length || 1);
        }
      }
      W = T;
    }
    // Restrained technical-suit accent piping: crisp narrow trim along outer forearms & upper shoulder yoke.
    const lane = (q: Vec, i: number) => {
      const s = q[0] < 0 ? 0 : 1,
        a = arms[s],
        N = M.nor[i],
        y = q[1];
      if (y < 0.26) return -0.05;
      const t = dot(sub(q, a.h), sd(a.s, UA)),
        O = nrm([a.s * 0.82, 0.48, 0.35]),
        A =
          (dot(N, O) - 0.54 - 0.45 * ss(0.02, 0.26, t)) * 0.022 -
          Math.max(
            0,
            len(sub(q, off3(a.h, sd(a.s, UA), Math.max(t, 0)))) - 0.054,
          ) *
            1.15 -
          Math.max(0, t - 0.25) * 0.6;
      return A;
    };
    const weights = (i: number) => {
      const r = [...Array(13).keys()]
          .sort((a, b) => W[i * 13 + b] - W[i * 13 + a])
          .slice(0, 3),
        v = r.map((b) => W[i * 13 + b]),
        t = v[0] + v[1] + v[2];
      return [r[0], r[1], v[0] / t, r[2], v[2] / t];
    };
    skinAt = (q: Vec) => {
      let best = 0,
        near2 = Infinity;
      for (let i = 0; i < n; i++) {
        const v = sub(M.pos[i], q),
          d = dot(v, v);
        if (d < near2) {
          near2 = d;
          best = i;
        }
      }
      return weights(best);
    };
    emit(M, (q: Vec, i: number) => ({
      col: [lane(q, i), 0, 0],
      w: weights(i),
      m: MAT.suit,
    }));

    // Continuous Hogarthian / Backplate-and-Wing harness webbing (2-inch nylon straps):
    // Crisp shoulder harness straps + sternum strap + waist belt + crotch strap — NO puffy jacket front panels!
    const harness = (q: Vec) => {
      const x = Math.abs(q[0]),
        y = q[1];
      // Vertical 2-inch (0.05 m) shoulder harness straps running from collarbone down to waist belt
      const strapX = 0.094 - 0.018 * ss(0.1, 0.42, y);
      const shoulderStrap = Math.min(
        0.025 - Math.abs(x - strapX),
        y - 0.06,
        0.47 - y,
        0.06 - q[2],
      );
      // Narrow chest/sternum cross-strap
      const chest = Math.min(0.01 - Math.abs(y - 0.325), 0.095 - x, -q[2]);
      // Continuous 2-inch nylon waist belt wrapping 360 degrees
      const belt = Math.min(y - 0.058, 0.11 - y);
      // Crotch strap webbing running between legs from front waist to backplate
      const crotch = Math.min(
        0.021 - x,
        0.068 - y,
        y + 0.14,
        0.09 - Math.abs(q[2]),
      );
      const d = Math.max(shoulderStrap, chest, belt, crotch);
      return Math.min(d, arm(arms[q[0] < 0 ? 0 : 1], q) - core(q) + 0.008);
    };
    const field = M.pos.map((q) =>
        q[1] > -0.16 && q[1] < 0.5 ? harness(q) : -1,
      ),
      pad = (F: number) => 0.0012 + 0.0072 * ss(-0.001, 0.011, F),
      raised = M.pos.map((q, i) =>
        field[i] > -0.025 ? add(q, M.nor[i], pad(field[i])) : q,
      ),
      lean = M.pos.map((q, i) => {
        if (field[i] <= -0.025) return M.nor[i];
        const e = 0.003,
          g = [0, 1, 2].map((a) => {
            const u = [...q],
              v = [...q];
            u[a] += e;
            v[a] -= e;
            return (pad(harness(u)) - pad(harness(v))) / (2 * e);
          });
        return norm(add(M.nor[i], g, -0.85));
      });
    emit(
      {
        pos: raised,
        nor: lean,
        Q: M.Q.filter(
          (c) =>
            Math.max(...c.map((i) => field[i])) > -0.01 &&
            Math.min(...c.map((i) => field[i])) > -0.5,
        ),
      },
      (_: Vec, i: number) => ({
        col: [field[i], 0, 0],
        w: weights(i),
        m: MAT.vest,
      }),
    );

    // 3D Sculpted Raised Kevlar/Supratex Knee Reinforcement Pads (proud of the wetsuit on both knees!).
    const kneePadField = (q: Vec) => {
      const s = q[0] < 0 ? 0 : 1;
      const k = legs[s].k;
      const dx = (q[0] - k[0]) / 0.046;
      const dy = (q[1] - (k[1] + 0.015)) / 0.072;
      const front = ss(0.01, -0.03, q[2] - k[2]);
      const base =
        (1 - Math.hypot(dx, dy)) * 0.048 * front - (1 - front) * 0.05;
      // Subtle horizontal molded flex grooves across the knee pad
      const rib = 0.0018 * Math.cos((q[1] - k[1]) * 145);
      return base + rib * ss(0.002, 0.012, base);
    };
    const kField = M.pos.map((q) =>
        q[1] < -0.35 && q[1] > -0.62 ? kneePadField(q) : -1,
      ),
      kPad = (F: number) => 0.0015 + 0.0115 * ss(-0.001, 0.016, F),
      kRaised = M.pos.map((q, i) =>
        kField[i] > -0.02 ? add(q, M.nor[i], kPad(kField[i])) : q,
      ),
      kLean = M.pos.map((q, i) => {
        if (kField[i] <= -0.02) return M.nor[i];
        const e = 0.003,
          g = [0, 1, 2].map((a) => {
            const u = [...q],
              v = [...q];
            u[a] += e;
            v[a] -= e;
            return (kPad(kneePadField(u)) - kPad(kneePadField(v))) / (2 * e);
          });
        return norm(add(M.nor[i], g, -0.9));
      });
    emit(
      {
        pos: kRaised,
        nor: kLean,
        Q: M.Q.filter(
          (c) =>
            Math.max(...c.map((i) => kField[i])) > 0.0005 &&
            Math.min(...c.map((i) => kField[i])) > -0.02,
        ),
      },
      () => ({
        col: [0.022, 0.024, 0.032],
        w: [0, 0, 1, 0, 0], // overwritten below
        m: MAT.cloth,
      }),
    );
    // Patch knee pad vertex bone weights to match the exact underlying knee skin weights.
    {
      const kQuads = M.Q.filter(
        (c) =>
          Math.max(...c.map((i) => kField[i])) > 0.0005 &&
          Math.min(...c.map((i) => kField[i])) > -0.02,
      );
      let cursor = V.length - kQuads.length * 6 * 15;
      for (const [a, b, c, d] of kQuads) {
        const l =
          len(sub(kRaised[a], kRaised[c])) <= len(sub(kRaised[b], kRaised[d]));
        for (const idx of l ? [a, b, c, a, c, d] : [a, b, d, b, c, d]) {
          const w = weights(idx);
          V[cursor + 9] = w[0] + MAT.cloth;
          V[cursor + 10] = w[1];
          V[cursor + 11] = w[2];
          V[cursor + 13] = w[3] || 0;
          V[cursor + 14] = w[4] || 0;
          cursor += 15;
        }
      }
    }
  }

  // ==================== 2. HANDS (HEAVY-DUTY 5MM NEOPRENE GLOVES) ====================
  arms.forEach((a, h) => {
    const s = a.s,
      D = sd(s, FA),
      U = norm(cross(D, [0, -0.62, -0.72])),
      N = norm(cross(U, D)),
      at = (d: number, u: number, n: number): Vec3 =>
        add(add(add(a.w, D, d), U, u), N, n),
      fl = dot(N, [0, -0.7, -0.7]) > 0 ? 1 : -1;
    const wr = limb(at(-0.04, 0, 0), at(0.022, 0, 0), [0.031, 0.029, 0.0265]),
      pm = (q: Vec) => {
        const v = sub(q, at(0.05, 0, 0)),
          x = dot(v, D),
          y = dot(v, U),
          z = dot(v, N);
        return (hypot3(x / 0.041, y / 0.037, z / 0.0185) - 1) * 0.0185;
      },
      th = s * Math.sign(U[0] || 1) * -1;
    const fg = [-1.5, -0.5, 0.5, 1.5].map((i) => {
        const u = i * 0.0144,
          L = 0.042 - 0.004 * Math.abs(i + 0.3);
        return [
          limb(
            at(0.064, u * 0.9, 0),
            at(0.064 + L * 0.62, u * 1.12, fl * 0.008),
            [0.0096, 0.0089, 0.0085],
          ),
          limb(
            at(0.064 + L * 0.62, u * 1.12, fl * 0.008),
            at(0.064 + L * 1.1, u * 1.16, fl * 0.026),
            [0.0085, 0.0079, 0.0067],
          ),
        ];
      }),
      tb = [
        limb(
          at(0.028, th * 0.022, fl * 0.004),
          at(0.062, th * 0.042, fl * 0.016),
          [0.012, 0.0104, 0.0094],
        ),
        limb(
          at(0.062, th * 0.042, fl * 0.016),
          at(0.088, th * 0.04, fl * 0.026),
          [0.0094, 0.0085, 0.0071],
        ),
      ];
    const f = (q: Vec) => {
        let d = sm(wr(q), pm(q), 0.022);
        for (const [x, y] of fg) d = sm(d, Math.min(x(q), y(q)), 0.007);
        return sm(d, sm(tb[0](q), tb[1](q), 0.006), 0.014);
      },
      c = at(0.05, 0, 0),
      R = 0.108,
      g = 0.0043,
      n = Math.ceil((2 * R) / g);
    emit(poly(f, [c[0] - R, c[1] - R, c[2] - R], [n, n, n], g), () => ({
      col: GREY,
      w: on(10 + h * 2),
      m: h === 0 ? MAT.lhand : MAT.rhand,
    }));
  });

  // ==================== GEOMETRY BUILDERS ====================
  const EX: Vec3 = [1, 0, 0],
    EY: Vec3 = [0, 1, 0],
    EZ: Vec3 = [0, 0, 1];

  // Smooth loft for cylindrical/organic gear.
  const loft = (
    org: Vec,
    ax: Vec,
    u: Vec,
    v: Vec,
    st: number[][],
    o: LoftOpts,
  ) => {
    const { n = 32, sub: sb = 6, col, b, mat = "cloth", flex, fld, w } = o,
      L = st.length - 1,
      T = L * sb,
      g = (t: number, a: number) => {
        const s = [0, 1, 2, 3].map((i) =>
          cub(
            st.map((x) => x[i] || 0),
            t,
          ),
        );
        const zeroEnd =
          (t === 0 && st[0][1] === 0 && st[0][2] === 0) ||
          (t === 1 && st[L][1] === 0 && st[L][2] === 0);
        const r1 = zeroEnd ? 0 : Math.max(s[1], 1e-4);
        const r2 = zeroEnd ? 0 : Math.max(s[2], 1e-4);
        return add(
          add(add(org, ax, s[0]), u, Math.cos(a) * r1),
          v,
          Math.sin(a) * r2 + s[3],
        );
      };
    const N = (t: number, a: number) => {
      const e = 0.004,
        x = sub(g(t, a + 0.02), g(t, a - 0.02)),
        y = sub(g(Math.min(1, t + e), a), g(Math.max(0, t - e), a));
      let q: Vec3 = cross(x, y);
      if (len(q) < 1e-12) {
        const sg = t < 0.5 ? -1 : 1;
        q = [ax[0] * sg, ax[1] * sg, ax[2] * sg];
      }
      q = norm(q);
      const c = add(
        org,
        ax,
        cub(
          st.map((k) => k[0]),
          t,
        ),
      );
      const rad = sub(
        g(t, a),
        add(
          c,
          v,
          cub(
            st.map((k) => k[3] || 0),
            t,
          ),
        ),
      );
      return dot(q, rad) < 0 ? [-q[0], -q[1], -q[2]] : q;
    };
    const P: number[][][] = [],
      K: number[][][] = [];
    for (let i = 0; i <= T; i++) {
      P.push([]);
      K.push([]);
      for (let j = 0; j <= n; j++) {
        const t = i / T,
          a = (j / n) * 6.28318;
        P[i].push(g(t, a));
        K[i].push(N(t, a));
      }
    }
    for (let i = 0; i < T; i++)
      for (let j = 0; j < n; j++)
        for (const [a, c] of [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j],
          [i + 1, j + 1],
          [i, j + 1],
        ]) {
          const p = P[a][c],
            d = dot(sub(p, org), ax);
          vtx(
            p,
            K[a][c],
            fld ? fld(d, dot(sub(p, org), u)) : (col ?? [0, 0, 0]),
            w ?? on(b),
            MAT[mat],
            flex ? Math.max(0, flex(d)) : 0,
          );
        }
  };

  // Watertight chamfered rectangular technical block (for cargo pockets, backplate, weight blocks, dive computer).
  const rbox = (
    cen: Vec,
    ax: Vec,
    u: Vec,
    v: Vec,
    halfL: number,
    halfU: number,
    halfV: number,
    col: Vec,
    w: number[],
    mat: keyof typeof MAT_IDS = "cloth",
    power = 0.36,
    sg = 24,
  ) => {
    const A = norm(ax),
      U = norm(u),
      Vax = norm(v);
    const bev = Math.min(halfL, halfU, halfV) * 0.22;
    const st: [number, number, number][] = [
      [-halfL, halfU - bev, halfV - bev],
      [-halfL + bev, halfU, halfV],
      [halfL - bev, halfU, halfV],
      [halfL, halfU - bev, halfV - bev],
    ];
    const rings: Vec3[][] = [];
    const nors: Vec3[][] = [];
    for (let si = 0; si < st.length; si++) {
      const [dl, hu, hv] = st[si];
      const pts: Vec3[] = [];
      const nrs: Vec3[] = [];
      for (let j = 0; j < sg; j++) {
        const ang = (j / sg) * Math.PI * 2;
        const ca = Math.cos(ang),
          sa = Math.sin(ang);
        const ru = Math.sign(ca) * Math.pow(Math.abs(ca), power) * hu;
        const rv = Math.sign(sa) * Math.pow(Math.abs(sa), power) * hv;
        pts.push(add(add(add(cen, A, dl), U, ru), Vax, rv));
        const nu =
          Math.sign(ca) * Math.pow(Math.max(Math.abs(ca), 1e-4), 2 - power);
        const nv =
          Math.sign(sa) * Math.pow(Math.max(Math.abs(sa), 1e-4), 2 - power);
        const endBias = si === 0 ? -0.55 : si === st.length - 1 ? 0.55 : 0;
        nrs.push(
          norm(
            add(add([U[0] * nu, U[1] * nu, U[2] * nu], Vax, nv), A, endBias),
          ),
        );
      }
      rings.push(pts);
      nors.push(nrs);
    }
    const pushTri = (
      pa: Vec3,
      na: Vec3,
      pb: Vec3,
      nb: Vec3,
      pc: Vec3,
      nc: Vec3,
    ) => {
      const mid: Vec3 = [
        (pa[0] + pb[0] + pc[0]) / 3,
        (pa[1] + pb[1] + pc[1]) / 3,
        (pa[2] + pb[2] + pc[2]) / 3,
      ];
      const fn = cross(sub(pb, pa), sub(pc, pa));
      const verts: [Vec3, Vec3][] =
        dot(fn, sub(mid, cen)) >= 0
          ? [
              [pa, na],
              [pb, nb],
              [pc, nc],
            ]
          : [
              [pa, na],
              [pc, nc],
              [pb, nb],
            ];
      for (const [p, n] of verts) vtx(p, n, col, w, MAT[mat], 0);
    };
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < sg; j++) {
        const j1 = (j + 1) % sg;
        pushTri(
          rings[i][j],
          nors[i][j],
          rings[i + 1][j],
          nors[i + 1][j],
          rings[i + 1][j1],
          nors[i + 1][j1],
        );
        pushTri(
          rings[i][j],
          nors[i][j],
          rings[i + 1][j1],
          nors[i + 1][j1],
          rings[i][j1],
          nors[i][j1],
        );
      }
    }
    const negA: Vec3 = [-A[0], -A[1], -A[2]];
    const startC = add(cen, A, -halfL);
    const endC = add(cen, A, halfL);
    for (let j = 0; j < sg; j++) {
      const j1 = (j + 1) % sg;
      pushTri(startC, negA, rings[0][j1], negA, rings[0][j], negA);
      pushTri(
        endC,
        A,
        rings[rings.length - 1][j],
        A,
        rings[rings.length - 1][j1],
        A,
      );
    }
  };

  const cap = (l: number, r: number, h = 0.5) => [
    [0, 0.0, 0.0],
    [r * h * 0.12, r * 0.45, r * 0.45],
    [r * h * 0.45, r * 0.8, r * 0.8],
    [r * h, r, r],
    [l * 0.35, r, r],
    [l * 0.65, r, r],
    [l - r * h, r, r],
    [l - r * h * 0.45, r * 0.8, r * 0.8],
    [l - r * h * 0.12, r * 0.45, r * 0.45],
    [l, 0, 0],
  ];
  const cr = (p: readonly Vec[], t: number): Vec3 => {
      const at3 = (a: number) =>
        cub(
          p.map((q) => q[a]),
          t,
        );
      return [at3(0), at3(1), at3(2)];
    },
    tube = (
      P: Vec3[],
      rad: number,
      col: Vec,
      w: (t: number) => number[],
      sg = 12,
      mat: keyof typeof MAT_IDS = "cloth",
      flex: (t: number) => number = () => 0,
      rib = 0,
    ) => {
      let U: Vec3 | null = null;
      const F = P.map((_, i): [Vec3, Vec3] => {
        const d = norm(
          sub(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)]),
        );
        let S = U || norm(cross(d, Math.abs(d[1]) < 0.8 ? EY : EX));
        S = norm(add(S, d, -dot(S, d)));
        U = S;
        return [S, cross(d, S)];
      });
      for (let i = 0; i < P.length - 1; i++)
        for (let j = 0; j < sg; j++)
          for (const [a, c] of [
            [i, j],
            [i + 1, j],
            [i + 1, j + 1],
            [i, j],
            [i + 1, j + 1],
            [i, j + 1],
          ]) {
            const g = (c / sg) * 6.28318,
              t = a / (P.length - 1),
              r = rib ? rad * (1 + 0.16 * Math.sin(t * rib * Math.PI)) : rad,
              n = add(
                F[a][0].map((x) => x * Math.cos(g)),
                F[a][1],
                Math.sin(g),
              );
            vtx(add(P[a], n, r), n, col, w(t), MAT[mat], flex(t));
          }
    };

  // Technical palette for GTA 6 realistic dive gear
  const MATTE_BLK: Vec = [0.02, 0.022, 0.028],
    CORDURA_DARK: Vec = [0.036, 0.042, 0.052],
    CORDURA_MID: Vec = [0.058, 0.066, 0.08],
    STEEL: Vec = [0.56, 0.6, 0.64],
    GUNMETAL: Vec = [0.22, 0.25, 0.29],
    GLASS_TINT: Vec = [0.012, 0.048, 0.064];

  // ==================== 3. 3D SCULPTED THIGH CARGO POCKETS (BOTH LEGS) ====================
  for (const l of legs) {
    const s = l.s;
    const boneIdx = s < 0 ? 3 : 6;
    const thDir = norm(sub(l.k, l.h));
    const thOut: Vec3 = [s, 0, 0];
    const thFwd = norm(cross(thOut, thDir));
    // Anchor on outer mid-thigh, proud of the 0.086 m wetsuit radius
    const pocketPos: Vec3 = [
      l.h[0] + s * 0.095,
      l.h[1] - 0.195,
      l.h[2] - 0.008,
    ];
    const pw = on(boneIdx);
    // Main bellows cargo pocket body (18 cm tall x 11 cm wide x 3.6 cm deep)
    rbox(
      pocketPos,
      thDir,
      thFwd,
      thOut,
      0.088,
      0.055,
      0.021,
      CORDURA_DARK,
      pw,
      "cloth",
      0.32,
      20,
    );
    // Overlapping top Velcro flap with beveled lip
    rbox(
      [pocketPos[0] + s * 0.007, pocketPos[1] + 0.056, pocketPos[2]],
      thDir,
      thFwd,
      thOut,
      0.038,
      0.058,
      0.018,
      CORDURA_MID,
      pw,
      "cloth",
      0.34,
      20,
    );
    // Rubber grab-tab on the bottom edge of the pocket flap
    rbox(
      [pocketPos[0] + s * 0.022, pocketPos[1] + 0.02, pocketPos[2]],
      thDir,
      thFwd,
      thOut,
      0.011,
      0.018,
      0.006,
      MATTE_BLK,
      pw,
      "cloth",
      0.4,
      12,
    );
  }

  // ==================== 4. HEAVY-DUTY DIVE BOOTIES + TECHNICAL JET FINS ====================
  for (const l of legs) {
    const s = l.s,
      b = s < 0 ? 5 : 8,
      A = BN[b];

    // Heavy-duty neoprene dive bootie collar & thick treaded rubber sole
    loft(
      [A[0], A[1] + 0.055, A[2] + 0.005],
      [0, -1, 0],
      EX,
      EZ,
      [
        [0, 0, 0],
        [0.006, 0.043, 0.044],
        [0.045, 0.045, 0.047],
        [0.072, 0.047, 0.05],
        [0.088, 0.042, 0.044],
        [0.095, 0, 0],
      ],
      { n: 24, sub: 2, col: MATTE_BLK, b, mat: "cloth" },
    );
    // Thick vulcanized treaded sole wrapping the bottom/back of the bootie
    rbox(
      [A[0], A[1] - 0.01, A[2] + 0.041],
      EY,
      EX,
      EZ,
      0.068,
      0.043,
      0.012,
      [0.015, 0.016, 0.02],
      on(b),
      "cloth",
      0.45,
      18,
    );

    // Classic Scubapro Jet Fin silhouette:
    // Shorter (~0.53 m vs 0.67 m), noticeably wider (hw = 0.118 m vs 0.086 m),
    // chunky sculpted foot pocket, thick heavy-duty molded rubber side rails, and broad squared-off blade tip!
    const raw: [number, number, number, number][] = [
      [-0.042, 0.014, 0.016, 0],
      [-0.024, 0.034, 0.034, 0],
      [0.008, 0.047, 0.048, 0.002],
      [0.052, 0.05, 0.042, 0.004],
      [0.105, 0.058, 0.03, -0.003],
      [0.155, 0.072, 0.017, -0.006],
      [0.21, 0.09, 0.0115, -0.007],
      [0.275, 0.106, 0.0092, -0.007],
      [0.345, 0.115, 0.0078, -0.007],
      [0.415, 0.119, 0.0068, -0.007],
      [0.475, 0.118, 0.006, -0.007],
      [0.512, 0.104, 0.0055, -0.007],
      [0.534, 0.072, 0.0052, -0.007],
      [0.546, 0.034, 0.005, -0.007],
    ];
    const st: [number, number, number, number][] = [];
    for (let i = 0; i < raw.length - 1; i++) {
      const a = raw[i],
        c = raw[i + 1];
      const steps = a[0] >= 0.42 ? 2 : 1;
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        st.push([
          a[0] + (c[0] - a[0]) * t,
          a[1] + (c[1] - a[1]) * t,
          a[2] + (c[2] - a[2]) * t,
          a[3] + (c[3] - a[3]) * t,
        ]);
      }
    }
    st.push(raw[raw.length - 1]);
    const NR = 32;
    const rings: Vec3[][] = [];
    const rNors: Vec3[][] = [];
    const centers: Vec3[] = [];
    for (const [d, hw, ht, zo] of st) {
      const cen: Vec3 = [A[0], A[1] - d, A[2] + zo];
      centers.push(cen);
      const pts: Vec3[] = [];
      const nrs: Vec3[] = [];
      const railZone = ss(0.13, 0.22, d) * ss(0.545, 0.46, d);
      const ribZone = ss(0.16, 0.24, d) * ss(0.51, 0.41, d);
      for (let j = 0; j < NR; j++) {
        const ang = (j / NR) * Math.PI * 2;
        const ca = Math.cos(ang),
          sa = Math.sin(ang);
        const rx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.72) * hw;
        // Beefy thick rubber side rails on outer edges + molded center hydro-ribs
        const railBoost = 1 + 0.92 * ss(0.66, 0.93, Math.abs(ca)) * railZone;
        const ribBoost =
          1 +
          0.36 * Math.exp(-Math.pow((Math.abs(ca) - 0.33) / 0.1, 2)) * ribZone;
        const effHt = ht * railBoost * ribBoost;
        const rz = Math.sign(sa) * Math.pow(Math.abs(sa), 0.75) * effHt;
        pts.push([cen[0] + rx, cen[1], cen[2] + rz]);
        nrs.push(norm([rx / (hw * hw), 0, rz / (effHt * effHt)]));
      }
      rings.push(pts);
      rNors.push(nrs);
    }
    const pushFinTri = (
      pa: Vec3,
      na: Vec3,
      pb: Vec3,
      nb: Vec3,
      pc: Vec3,
      nc: Vec3,
      refCen: Vec3,
    ) => {
      const mid = add(add(pa, pb), pc);
      const outward = sub([mid[0] / 3, mid[1] / 3, mid[2] / 3], refCen);
      const fn = cross(sub(pb, pa), sub(pc, pa));
      const verts: [Vec3, Vec3][] =
        dot(fn, outward) >= 0
          ? [
              [pa, na],
              [pb, nb],
              [pc, nc],
            ]
          : [
              [pa, na],
              [pc, nc],
              [pb, nb],
            ];
      for (const [p, n] of verts) {
        const d = A[1] - p[1];
        const u = p[0] - A[0];
        vtx(
          p,
          n,
          [d, u, 0],
          on(b),
          MAT.fin,
          Math.max(0, (d - BLADE_FROM) / BLADE_LENGTH),
        );
      }
    };
    for (let i = 0; i < rings.length - 1; i++) {
      const cMid: Vec3 = [
        (centers[i][0] + centers[i + 1][0]) * 0.5,
        (centers[i][1] + centers[i + 1][1]) * 0.5,
        (centers[i][2] + centers[i + 1][2]) * 0.5,
      ];
      for (let j = 0; j < NR; j++) {
        const j1 = (j + 1) % NR;
        pushFinTri(
          rings[i][j],
          rNors[i][j],
          rings[i + 1][j],
          rNors[i + 1][j],
          rings[i + 1][j1],
          rNors[i + 1][j1],
          cMid,
        );
        pushFinTri(
          rings[i][j],
          rNors[i][j],
          rings[i + 1][j1],
          rNors[i + 1][j1],
          rings[i][j1],
          rNors[i][j1],
          cMid,
        );
      }
    }
    const startPole: Vec3 = [
      centers[0][0],
      centers[0][1] + 0.008,
      centers[0][2],
    ];
    for (let j = 0; j < NR; j++) {
      const j1 = (j + 1) % NR;
      pushFinTri(
        startPole,
        [0, 1, 0],
        rings[0][j1],
        rNors[0][j1],
        rings[0][j],
        rNors[0][j],
        centers[0],
      );
    }
    const last = rings.length - 1;
    const endPole: Vec3 = [
      centers[last][0],
      centers[last][1] - 0.008,
      centers[last][2],
    ];
    for (let j = 0; j < NR; j++) {
      const j1 = (j + 1) % NR;
      pushFinTri(
        endPole,
        [0, -1, 0],
        rings[last][j],
        rNors[last][j],
        rings[last][j1],
        rNors[last][j1],
        centers[last],
      );
    }

    // Stainless-steel spring heel strap looping behind the bootie heel + rubber pull tab
    const spPts = Array.from({ length: 21 }, (_, i) => {
      const t = i / 20;
      const ang = -0.15 + t * (Math.PI + 0.3);
      return [
        A[0] + Math.cos(ang) * 0.052,
        A[1] - 0.032 + Math.sin(ang) * 0.072,
        A[2] + 0.005 + Math.sin(ang) * 0.025,
      ] as Vec3;
    });
    tube(
      spPts,
      0.0048,
      STEEL,
      () => on(b),
      10,
      "gloss",
      () => 0,
      18,
    );
    // Rubber heel grip pad at apex of spring strap
    rbox(
      [A[0], A[1] + 0.042, A[2] + 0.032],
      EX,
      EY,
      EZ,
      0.022,
      0.011,
      0.007,
      MATTE_BLK,
      on(b),
      "cloth",
      0.45,
      14,
    );
  }

  // ==================== 5. 3D FRAMELESS MASK, NOSE POCKET & WIDE NEOPRENE STRAP ====================
  {
    const hW = on(2);
    // 3D Silicone frameless mask skirt protruding cleanly around brow/eyes
    rbox(
      [0, 0.686, -0.078],
      EZ,
      EX,
      EY,
      0.022,
      0.07,
      0.038,
      MATTE_BLK,
      hW,
      "cloth",
      0.48,
      28,
    );
    // Beveled outer mask frame lip
    rbox(
      [0, 0.686, -0.097],
      EZ,
      EX,
      EY,
      0.006,
      0.066,
      0.034,
      GUNMETAL,
      hW,
      "gloss",
      0.42,
      28,
    );
    // Glossy recessed tempered-glass visor plate
    rbox(
      [0, 0.686, -0.101],
      EZ,
      EX,
      EY,
      0.003,
      0.06,
      0.028,
      GLASS_TINT,
      hW,
      "gloss",
      0.42,
      24,
    );
    // Sculpted 3D silicone nose pocket protruding cleanly below the bridge
    loft(
      [0, 0.654, -0.076],
      [0, -0.25, -0.97],
      EX,
      EY,
      [
        [0, 0, 0],
        [0.006, 0.016, 0.017],
        [0.018, 0.015, 0.016],
        [0.028, 0.011, 0.012],
        [0.033, 0, 0],
      ],
      { n: 18, sub: 2, col: MATTE_BLK, b: 2, mat: "cloth" },
    );
    // Mask temple swivel buckles (left & right)
    for (const s of [-1, 1]) {
      rbox(
        [s * 0.073, 0.686, -0.06],
        EZ,
        EX,
        EY,
        0.013,
        0.007,
        0.012,
        GUNMETAL,
        hW,
        "gloss",
        0.4,
        14,
      );
    }
    // Wide 3D neoprene mask strap wrapping smoothly around the back of the hooded head
    const strapSegs = 28;
    const strapPts: Vec3[] = [];
    for (let i = 0; i <= strapSegs; i++) {
      const t = i / strapSegs;
      const ang = -0.35 + t * (Math.PI + 0.7);
      strapPts.push([
        Math.cos(ang) * 0.079,
        0.686 - 0.006 * Math.sin(ang),
        0.01 + Math.sin(ang) * 0.097,
      ]);
    }
    // Flat wide ribbon strap (1.8 cm tall x 0.4 cm thick)
    for (let i = 0; i < strapPts.length - 1; i++) {
      const p0 = strapPts[i],
        p1 = strapPts[i + 1];
      const mid: Vec3 = [
        (p0[0] + p1[0]) * 0.5,
        (p0[1] + p1[1]) * 0.5,
        (p0[2] + p1[2]) * 0.5,
      ];
      const tang = norm(sub(p1, p0));
      const out = norm([mid[0], 0, mid[2] - 0.008]);
      const up = norm(cross(tang, out));
      const segL = len(sub(p1, p0)) * 0.56;
      rbox(
        mid,
        tang,
        up,
        out,
        segL,
        0.014,
        0.0038,
        MATTE_BLK,
        hW,
        "cloth",
        0.5,
        10,
      );
    }
  }

  // ==================== 6. BACKPLATE & DONUT WING BCD RIG ====================
  /** The point in front of the body at (x, y), `off` metres clear of the skin. */
  const onFront = (x: number, y: number, off: number): Vec3 => {
    let z = -0.3;
    while (z < 0 && body([x, y, z]) > off) z += 0.001;
    return [x, y, z];
  };

  // Neoprene backplate comfort pad against the diver's back
  rbox(
    [0, 0.24, 0.11],
    EY,
    EX,
    EZ,
    0.185,
    0.118,
    0.011,
    MATTE_BLK,
    on(1),
    "cloth",
    0.35,
    24,
  );
  // Brushed stainless-steel / gunmetal technical backplate (chamfered rigid plate)
  rbox(
    [0, 0.24, 0.126],
    EY,
    EX,
    EZ,
    0.195,
    0.124,
    0.009,
    [0.36, 0.39, 0.43],
    on(1),
    "gloss",
    0.28,
    28,
  );
  // Single-Tank Adapter (STA) stainless bar running vertically down the center of the backplate
  rbox(
    [0, 0.22, 0.14],
    EY,
    EX,
    EZ,
    0.165,
    0.032,
    0.012,
    STEEL,
    on(1),
    "gloss",
    0.32,
    18,
  );

  // Realistic 3D Donut Wing Bladder (continuous toroidal ring wrapping behind the backplate & around the cylinder).
  // Tagged MAT.cell so the vertex shader dynamically inflates/deflates it with real buoyancy state!
  {
    const M = 40,
      N = 18;
    const rings: Vec3[][] = [];
    const nors: Vec3[][] = [];
    const loopPts: Vec3[] = [];
    for (let i = 0; i < M; i++) {
      const th = (i / M) * Math.PI * 2;
      const sx = Math.sin(th),
        cy = Math.cos(th);
      loopPts.push([
        0.136 * sx,
        0.205 + 0.188 * cy,
        0.156 + 0.018 * (1 - Math.abs(sx)) - 0.014 * Math.max(0, cy),
      ]);
    }
    for (let i = 0; i < M; i++) {
      const pPrev = loopPts[(i - 1 + M) % M];
      const pCur = loopPts[i];
      const pNext = loopPts[(i + 1) % M];
      const tang = norm(sub(pNext, pPrev));
      const th = (i / M) * Math.PI * 2;
      // Slightly fuller at bottom/sides, slimmer behind neck at top
      const topSlim = 1 - 0.24 * Math.max(0, Math.cos(th));
      const rIn = 0.044 * topSlim;
      const rZ = 0.036 * topSlim;
      const sideU = norm(cross(tang, EZ));
      const sideV = norm(cross(sideU, tang));
      const pts: Vec3[] = [];
      const nrs: Vec3[] = [];
      for (let j = 0; j < N; j++) {
        const a = (j / N) * Math.PI * 2;
        const ca = Math.cos(a),
          sa = Math.sin(a);
        const off = add(
          [sideU[0] * ca * rIn, sideU[1] * ca * rIn, sideU[2] * ca * rIn],
          sideV,
          sa * rZ,
        );
        pts.push(add(pCur, off, 1));
        nrs.push(
          norm(
            add(
              [
                sideU[0] * (ca / rIn),
                sideU[1] * (ca / rIn),
                sideU[2] * (ca / rIn),
              ],
              sideV,
              sa / rZ,
            ),
          ),
        );
      }
      rings.push(pts);
      nors.push(nrs);
    }
    for (let i = 0; i < M; i++) {
      const i1 = (i + 1) % M;
      for (let j = 0; j < N; j++) {
        const j1 = (j + 1) % N;
        for (const [a, c] of [
          [i, j],
          [i1, j],
          [i1, j1],
          [i, j],
          [i1, j1],
          [i, j1],
        ]) {
          vtx(rings[a][c], nors[a][c], CORDURA_MID, on(1), MAT.cell, 0);
        }
      }
    }
    // Lower-left rear OPV (Over-Pressure / Dump Valve) cap & pull-toggle
    loft(
      [-0.125, 0.055, 0.175],
      [-0.4, -0.45, 0.8],
      EX,
      EY,
      [
        [0, 0, 0],
        [0.005, 0.017, 0.017],
        [0.016, 0.017, 0.017],
        [0.02, 0.012, 0.012],
        [0.022, 0, 0],
      ],
      { n: 16, sub: 2, col: MATTE_BLK, b: 1, mat: "cloth" },
    );
  }

  // Stainless-steel D-rings (2 chest shoulder + 2 hip/waist) with triglide keepers
  for (const s of [-1, 1]) {
    // Chest D-rings
    const cRing = onFront(s * 0.082, 0.375, 0.017),
      cW = skinAt(cRing);
    tube(
      Array.from({ length: 17 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2;
        return [
          cRing[0] + Math.cos(a) * 0.018,
          cRing[1] + Math.sin(a) * 0.018,
          cRing[2] - 0.005 + Math.sin(a) * 0.007,
        ];
      }),
      0.0038,
      STEEL,
      () => cW,
      8,
      "gloss",
    );
    // Hip / Waist D-rings
    const hRing = onFront(s * 0.118, 0.084, 0.018),
      hW = skinAt(hRing);
    tube(
      Array.from({ length: 17 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2;
        return [
          hRing[0] + Math.cos(a) * 0.016,
          hRing[1] + Math.sin(a) * 0.016,
          hRing[2] - 0.004 + Math.cos(a) * 0.006,
        ];
      }),
      0.0036,
      STEEL,
      () => hW,
      8,
      "gloss",
    );
    // Sculpted 3D coated lead weight blocks threaded onto the waist belt (front-side & rear-hip)
    const wFront = onFront(s * 0.072, 0.084, 0.014);
    rbox(
      [wFront[0], wFront[1], wFront[2] - 0.006],
      EX,
      EY,
      EZ,
      0.028,
      0.024,
      0.013,
      [0.032, 0.035, 0.044],
      skinAt(wFront),
      "cloth",
      0.34,
      16,
    );
    // Side hip trim weight pockets
    const wSide: Vec3 = [s * 0.144, 0.084, 0.028];
    rbox(
      wSide,
      EZ,
      EY,
      EX,
      0.032,
      0.026,
      0.016,
      CORDURA_DARK,
      skinAt(wSide),
      "cloth",
      0.32,
      16,
    );
  }

  // Heavy-duty stainless-steel waist belt buckle + chest sternum quick-release buckle
  {
    const wb = onFront(0, 0.084, 0.013);
    rbox(
      [wb[0], wb[1], wb[2] - 0.004],
      EX,
      EY,
      EZ,
      0.036,
      0.026,
      0.009,
      STEEL,
      skinAt(wb),
      "gloss",
      0.3,
      18,
    );
    const cb = onFront(0, 0.325, 0.013);
    rbox(
      [cb[0], cb[1], cb[2] - 0.004],
      EX,
      EY,
      EZ,
      0.022,
      0.013,
      0.008,
      MATTE_BLK,
      skinAt(cb),
      "cloth",
      0.35,
      16,
    );
  }

  // ==================== 7. AL80 CYLINDER, DUAL CAM BANDS, DIN FIRST-STAGE & TRANSMITTER ====================
  const TZ = 0.228,
    TR = 0.09,
    TY0 = -0.19,
    TL = 0.64;
  loft([0, TY0, TZ], EY, EX, EZ, cap(TL, TR, 0.82), {
    n: 40,
    sub: 5,
    col: TANK,
    b: 1,
    mat: "tank",
  });
  // Thick heavy-duty octagonal/ribbed rubber tank boot
  loft(
    [0, TY0 - 0.01, TZ],
    EY,
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.006, TR * 0.96, TR * 0.96],
      [0.024, TR * 1.045, TR * 1.045],
      [0.108, TR * 1.045, TR * 1.045],
      [0.122, TR * 1.01, TR * 1.01],
      [0.128, 0, 0],
    ],
    { n: 36, sub: 3, col: MATTE_BLK, b: 1, mat: "cloth" },
  );
  // Dual technical cam bands (upper & lower) + stainless cam buckles
  for (const bandY of [0.055, 0.265]) {
    loft(
      [0, bandY, TZ],
      EY,
      EX,
      EZ,
      [
        [0, 0, 0],
        [0.004, TR * 1.028, TR * 1.028],
        [0.01, TR * 1.048, TR * 1.048],
        [0.044, TR * 1.048, TR * 1.048],
        [0.05, TR * 1.028, TR * 1.028],
        [0.054, 0, 0],
      ],
      { n: 36, sub: 2, col: CORDURA_DARK, b: 1, mat: "cloth" },
    );
    rbox(
      [0, bandY + 0.027, TZ + TR + 0.007],
      EX,
      EY,
      EZ,
      0.032,
      0.024,
      0.009,
      STEEL,
      on(1),
      "gloss",
      0.3,
      16,
    );
  }
  // Tank neck protective rubber collar
  loft(
    [0, TY0 + TL - 0.026, TZ],
    EY,
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.005, 0.034, 0.034],
      [0.02, 0.034, 0.034],
      [0.025, 0, 0],
    ],
    { n: 24, sub: 2, col: MATTE_BLK, b: 1, mat: "cloth" },
  );
  // Chrome brass DIN valve pillar
  loft(
    [0, TY0 + TL - 0.014, TZ],
    EY,
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.006, 0.026, 0.026],
      [0.022, 0.021, 0.021],
      [0.052, 0.024, 0.024],
      [0.072, 0.019, 0.019],
      [0.08, 0, 0],
    ],
    { n: 24, sub: 3, col: STEEL, b: 1, mat: "gloss" },
  );
  // Ergonomic grooved rubber handwheel knob (right side of valve)
  loft(
    [0.024, TY0 + TL + 0.034, TZ],
    EX,
    EY,
    EZ,
    [
      [0, 0, 0],
      [0.006, 0.009, 0.009],
      [0.022, 0.009, 0.009],
      [0.028, 0.021, 0.021],
      [0.048, 0.022, 0.022],
      [0.053, 0.015, 0.015],
      [0.056, 0, 0],
    ],
    { n: 18, sub: 2, col: MATTE_BLK, b: 1, mat: "cloth" },
  );
  // DIN first-stage regulator turret & swiveling LP/HP manifold
  const firstStageY = TY0 + TL + 0.034;
  const firstStageZ = TZ - 0.046;
  loft(
    [0, firstStageY, TZ - 0.012],
    [0, 0, -1],
    EX,
    EY,
    [
      [0, 0, 0],
      [0.008, 0.024, 0.024],
      [0.036, 0.026, 0.026],
      [0.058, 0.022, 0.022],
      [0.068, 0.015, 0.015],
      [0.072, 0, 0],
    ],
    { n: 22, sub: 2, col: STEEL, b: 1, mat: "gloss" },
  );
  // Wireless air-integration pressure transducer (transmitter) on left HP port
  loft(
    [-0.022, firstStageY + 0.004, firstStageZ + 0.004],
    [-0.92, 0.25, -0.3],
    EY,
    EZ,
    [
      [0, 0, 0],
      [0.006, 0.012, 0.012],
      [0.014, 0.017, 0.017],
      [0.056, 0.017, 0.017],
      [0.064, 0.012, 0.012],
      [0.068, 0, 0],
    ],
    { n: 18, sub: 2, col: GUNMETAL, b: 1, mat: "gloss" },
  );

  // ==================== 8. DETAILED SECOND-STAGE REGULATOR WITH EXHAUST TEES & HOSES ====================
  // Primary second-stage demand valve at the mouth (bone 2 = head)
  loft(
    [0, 0.622, -0.066],
    [0, 0, -1],
    EX,
    EY,
    [
      [0, 0.012, 0.01],
      [0.014, 0.018, 0.015],
      [0.024, 0.031, 0.027],
      [0.038, 0.031, 0.027],
      [0.047, 0.02, 0.018],
      [0.05, 0, 0],
    ],
    { n: 26, sub: 3, col: GUNMETAL, b: 2, mat: "gloss" },
  );
  // Raised metallic purge cover ring on front face of primary regulator
  loft(
    [0, 0.622, -0.111],
    [0, 0, -1],
    EX,
    EY,
    [
      [0, 0, 0],
      [0.003, 0.021, 0.021],
      [0.006, 0.018, 0.018],
      [0.008, 0, 0],
    ],
    { n: 20, sub: 2, col: STEEL, b: 2, mat: "gloss" },
  );
  // Sculpted 3D dual exhaust tees (whiskers) flaring outward on both sides of the regulator!
  for (const s of [-1, 1]) {
    loft(
      [s * 0.02, 0.614, -0.09],
      [s * 0.92, -0.18, 0.35],
      EY,
      EZ,
      [
        [0, 0, 0],
        [0.005, 0.011, 0.012],
        [0.028, 0.013, 0.014],
        [0.042, 0.01, 0.011],
        [0.046, 0, 0],
      ],
      { n: 16, sub: 2, col: MATTE_BLK, b: 2, mat: "cloth" },
    );
  }
  // Primary regulator braided LP hose over right shoulder to mouthpiece
  tube(
    Array.from({ length: 33 }, (_, i) =>
      cr(
        [
          [0.022, firstStageY, firstStageZ],
          [0.102, 0.562, 0.125],
          [0.152, 0.545, 0.028],
          [0.126, 0.585, -0.058],
          [0.028, 0.622, -0.095],
        ],
        i / 32,
      ),
    ),
    0.0064,
    MATTE_BLK,
    (t) => [1, 2, 1 - ss(0.35, 0.95, t), 0, 0],
    12,
  );
  // Backup second-stage (Octopus) clipped cleanly on right chest D-ring
  loft(
    [0.104, 0.285, -0.094],
    [0, 0, -1],
    EX,
    EY,
    [
      [0, 0, 0],
      [0.008, 0.026, 0.026],
      [0.022, 0.03, 0.03],
      [0.032, 0.023, 0.023],
      [0.036, 0, 0],
    ],
    { n: 20, sub: 2, col: YELLOW, b: 1, mat: "gloss" },
  );
  // High-vis yellow octopus hose routing cleanly along right side
  tube(
    Array.from({ length: 28 }, (_, i) =>
      cr(
        [
          [0.024, firstStageY - 0.008, firstStageZ],
          [0.132, 0.45, 0.15],
          [0.205, 0.36, 0.02],
          [0.178, 0.292, -0.072],
          [0.114, 0.285, -0.102],
        ],
        i / 27,
      ),
    ),
    0.006,
    YELLOW,
    () => [1, 1, 1, 0, 0],
    10,
  );
  // Compact brass/rubber technical SPG clipped at left hip D-ring
  loft(
    [-0.176, 0.138, -0.036],
    [0, 1, 0],
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.005, 0.024, 0.013],
      [0.044, 0.025, 0.013],
      [0.052, 0.018, 0.01],
      [0.056, 0, 0],
    ],
    { n: 18, sub: 2, col: STEEL, b: 1, mat: "gloss" },
  );
  // Bright luminous SPG dial face
  loft(
    [-0.176, 0.165, -0.049],
    [0, 0, -1],
    EX,
    EY,
    [
      [0, 0, 0],
      [0.003, 0.016, 0.016],
      [0.004, 0, 0],
    ],
    { n: 16, sub: 2, col: [0.76, 0.92, 0.88], b: 1, mat: "cloth" },
  );
  // Thin HP hose from first stage left side down around wing to clipped SPG
  tube(
    Array.from({ length: 28 }, (_, i) =>
      cr(
        [
          [-0.02, firstStageY - 0.012, firstStageZ],
          [-0.135, 0.445, 0.155],
          [-0.228, 0.315, 0.05],
          [-0.225, 0.195, 0.0],
          [-0.18, 0.14, -0.036],
        ],
        i / 27,
      ),
    ),
    0.0048,
    MATTE_BLK,
    () => [1, 1, 1, 0, 0],
    8,
  );

  // ==================== 9. LARGE WRIST DIVE COMPUTER (LEFT) + COMPASS (RIGHT) ====================
  // Left wrist (b = 10): Large rectangular Shearwater-style OLED technical dive computer
  {
    const a = arms[0],
      D = sd(a.s, FA),
      U = norm(cross(D, [0, -0.62, -0.72])),
      N = norm(cross(U, D));
    const wristPos = off3(a.w, D, -0.052);
    const outDir =
      dot(N, [0, 0.7, 0.7]) > 0 ? N : ([-N[0], -N[1], -N[2]] as Vec3);
    const sideDir = norm(cross(D, outDir));
    const wL = on(10);
    // Thick wrist band wrapping the forearm
    loft(
      off3(wristPos, D, -0.02),
      D,
      sideDir,
      outDir,
      [
        [0, 0, 0],
        [0.004, 0.036, 0.035],
        [0.036, 0.036, 0.035],
        [0.04, 0, 0],
      ],
      { n: 22, sub: 2, col: MATTE_BLK, b: 10, mat: "cloth" },
    );
    // Large chamfered titanium/polymer dive computer housing
    const compPos = add(wristPos, outDir, 0.036);
    rbox(
      compPos,
      D,
      sideDir,
      outDir,
      0.036,
      0.027,
      0.011,
      GUNMETAL,
      wL,
      "gloss",
      0.28,
      20,
    );
    // Crisp high-contrast OLED screen bezel & glowing teal-cyan display face
    rbox(
      add(compPos, outDir, 0.009),
      D,
      sideDir,
      outDir,
      0.028,
      0.021,
      0.003,
      [0.14, 0.56, 0.68],
      wL,
      "gloss",
      0.22,
      18,
    );
  }
  // Right wrist (b = 12): Round oil-filled underwater compass with ratcheted bezel
  {
    const a = arms[1],
      D = sd(a.s, FA),
      U = norm(cross(D, [0, -0.62, -0.72])),
      N = norm(cross(U, D));
    const wristPos = off3(a.w, D, -0.056);
    const outDir =
      dot(N, [0, 0.7, 0.7]) > 0 ? N : ([-N[0], -N[1], -N[2]] as Vec3);
    const sideDir = norm(cross(D, outDir));
    // Wrist strap
    loft(
      off3(wristPos, D, -0.015),
      D,
      sideDir,
      outDir,
      [
        [0, 0, 0],
        [0.004, 0.035, 0.034],
        [0.026, 0.035, 0.034],
        [0.03, 0, 0],
      ],
      { n: 22, sub: 2, col: MATTE_BLK, b: 12, mat: "cloth" },
    );
    // Round compass bezel housing
    const compPos = add(wristPos, outDir, 0.031);
    loft(
      compPos,
      outDir,
      D,
      sideDir,
      [
        [0, 0, 0],
        [0.003, 0.025, 0.025],
        [0.015, 0.026, 0.026],
        [0.019, 0.022, 0.022],
        [0.021, 0, 0],
      ],
      { n: 22, sub: 2, col: MATTE_BLK, b: 12, mat: "cloth" },
    );
    // Luminous compass dial face
    loft(
      add(compPos, outDir, 0.017),
      outDir,
      D,
      sideDir,
      [
        [0, 0, 0],
        [0.003, 0.017, 0.017],
        [0.0045, 0, 0],
      ],
      { n: 18, sub: 2, col: [0.78, 0.9, 0.85], b: 12, mat: "gloss" },
    );
  }

  // ==================== 10. POWER INFLATOR, CLOSED FIST, HOSES & TORCH (INTACT RIG) ====================
  const HOSE_COL: Vec = [0.055, 0.06, 0.072];
  const GLOVE_COL: Vec = [0.024, 0.026, 0.038];

  const closedTube = (
    P: Vec3[],
    rad: number,
    col: Vec,
    b: number,
    sg: number,
    mat: keyof typeof MAT_IDS,
    flexFn: (t: number) => number = () => 0,
  ) => {
    let U: Vec3 | null = null;
    const F = P.map((_, i): [Vec3, Vec3, Vec3] => {
      const d = norm(
        sub(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)]),
      );
      let S = U || norm(cross(d, Math.abs(d[1]) < 0.8 ? EY : EX));
      S = norm(add(S, d, -dot(S, d)));
      U = S;
      return [S, cross(d, S), d];
    });
    const rings: Vec3[][] = [];
    const rNors: Vec3[][] = [];
    const rT: number[] = [];
    for (let i = 0; i < P.length; i++) {
      const t = i / (P.length - 1);
      const pts: Vec3[] = [];
      const nrs: Vec3[] = [];
      for (let j = 0; j < sg; j++) {
        const g = (j / sg) * Math.PI * 2;
        const n = norm(
          add(
            [
              F[i][0][0] * Math.cos(g),
              F[i][0][1] * Math.cos(g),
              F[i][0][2] * Math.cos(g),
            ],
            F[i][1],
            Math.sin(g),
          ),
        );
        pts.push(add(P[i], n, rad));
        nrs.push(n);
      }
      rings.push(pts);
      rNors.push(nrs);
      rT.push(t);
    }
    const pushCap = (atStart: boolean) => {
      const iEnd = atStart ? 0 : P.length - 1;
      const dir: Vec3 = atStart
        ? [-F[iEnd][2][0], -F[iEnd][2][1], -F[iEnd][2][2]]
        : F[iEnd][2];
      const baseP = P[iEnd];
      const t = rT[iEnd];
      const rMid = rad * 0.72;
      const offMid = rad * 0.65;
      const midRing: Vec3[] = [];
      const midNor: Vec3[] = [];
      for (let j = 0; j < sg; j++) {
        const g = (j / sg) * Math.PI * 2;
        const radDir = norm(
          add(
            [
              F[iEnd][0][0] * Math.cos(g),
              F[iEnd][0][1] * Math.cos(g),
              F[iEnd][0][2] * Math.cos(g),
            ],
            F[iEnd][1],
            Math.sin(g),
          ),
        );
        const n = norm(add(radDir, dir, 0.9));
        midRing.push(add(add(baseP, dir, offMid), radDir, rMid));
        midNor.push(n);
      }
      const pole = add(baseP, dir, rad * 0.96);
      const outer = rings[iEnd];
      const outerN = rNors[iEnd];
      for (let j = 0; j < sg; j++) {
        const j1 = (j + 1) % sg;
        const tris: [Vec3, Vec3][][] = atStart
          ? [
              [
                [outer[j], outerN[j]],
                [outer[j1], outerN[j1]],
                [midRing[j1], midNor[j1]],
              ],
              [
                [outer[j], outerN[j]],
                [midRing[j1], midNor[j1]],
                [midRing[j], midNor[j]],
              ],
              [
                [midRing[j], midNor[j]],
                [midRing[j1], midNor[j1]],
                [pole, dir],
              ],
            ]
          : [
              [
                [outer[j], outerN[j]],
                [midRing[j1], midNor[j1]],
                [outer[j1], outerN[j1]],
              ],
              [
                [outer[j], outerN[j]],
                [midRing[j], midNor[j]],
                [midRing[j1], midNor[j1]],
              ],
              [
                [midRing[j], midNor[j]],
                [pole, dir],
                [midRing[j1], midNor[j1]],
              ],
            ];
        for (const tri of tris) {
          for (const [p, n] of tri) {
            vtx(p, n, col, on(b), MAT[mat], flexFn(t));
          }
        }
      }
    };
    pushCap(true);
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < sg; j++) {
        const j1 = (j + 1) % sg;
        const quad: [number, number][] = [
          [i, j],
          [i + 1, j],
          [i + 1, j1],
          [i, j],
          [i + 1, j1],
          [i, j1],
        ];
        for (const [a, c] of quad) {
          vtx(rings[a][c], rNors[a][c], col, on(b), MAT[mat], flexFn(rT[a]));
        }
      }
    }
    pushCap(false);
  };

  const buttonCap = (
    org: Vec,
    axis: Vec,
    r: number,
    h: number,
    col: Vec,
    b: number,
  ) => {
    const ax = norm(axis);
    const ref = Math.abs(ax[1]) < 0.85 ? EY : EX;
    const u = norm(cross(ax, ref));
    const v = norm(cross(ax, u));
    const sg = 36;
    const baseRing: Vec3[] = [];
    const topEdge: Vec3[] = [];
    const bevelIn: Vec3[] = [];
    const sideN: Vec3[] = [];
    const bevelN: Vec3[] = [];
    for (let j = 0; j < sg; j++) {
      const g = (j / sg) * Math.PI * 2;
      const d = norm(
        add(
          [u[0] * Math.cos(g), u[1] * Math.cos(g), u[2] * Math.cos(g)],
          v,
          Math.sin(g),
        ),
      );
      baseRing.push(add(org, d, r));
      topEdge.push(add(add(org, ax, h * 0.82), d, r));
      bevelIn.push(add(add(org, ax, h), d, r * 0.84));
      sideN.push(d);
      bevelN.push(norm(add(d, ax, 1.2)));
    }
    const botPole: Vec3 = [org[0], org[1], org[2]];
    const topPole = add(org, ax, h);
    const negAx: Vec3 = [-ax[0], -ax[1], -ax[2]];
    for (let j = 0; j < sg; j++) {
      const j1 = (j + 1) % sg;
      const emitTri = (
        pa: Vec3,
        na: Vec3,
        pb: Vec3,
        nb: Vec3,
        pc: Vec3,
        nc: Vec3,
      ) => {
        vtx(pa, na, col, on(b), MAT.gloss, 0);
        vtx(pb, nb, col, on(b), MAT.gloss, 0);
        vtx(pc, nc, col, on(b), MAT.gloss, 0);
      };
      emitTri(botPole, negAx, baseRing[j1], negAx, baseRing[j], negAx);
      emitTri(
        baseRing[j],
        sideN[j],
        baseRing[j1],
        sideN[j1],
        topEdge[j1],
        sideN[j1],
      );
      emitTri(
        baseRing[j],
        sideN[j],
        topEdge[j1],
        sideN[j1],
        topEdge[j],
        sideN[j],
      );
      emitTri(
        topEdge[j],
        sideN[j],
        topEdge[j1],
        sideN[j1],
        bevelIn[j1],
        bevelN[j1],
      );
      emitTri(
        topEdge[j],
        sideN[j],
        bevelIn[j1],
        bevelN[j1],
        bevelIn[j],
        bevelN[j],
      );
      emitTri(topPole, ax, bevelIn[j], ax, bevelIn[j1], ax);
    }
  };

  const emitFist = (
    P: (x: number, y: number, z: number) => Vec3,
    b: number,
    col: Vec,
    mat: keyof typeof MAT_IDS,
    thumbMat: keyof typeof MAT_IDS,
  ) => {
    loft(
      P(-0.025, -0.052, -0.001),
      EY,
      EX,
      EZ,
      [
        [0, 0, 0],
        [0.01, 0.011, 0.019],
        [0.028, 0.014, 0.025],
        [0.05, 0.015, 0.027],
        [0.068, 0.012, 0.022],
        [0.078, 0.007, 0.014],
        [0.083, 0, 0],
      ],
      { n: 24, sub: 2, col, b, mat },
    );
    const fYs = [0.022, 0.003, -0.016, -0.034];
    const fRs = [0.0102, 0.0103, 0.0098, 0.0089];
    fYs.forEach((fy, fi) => {
      const r = fRs[fi];
      loft(
        P(-0.026, fy - 0.006, 0.014),
        EX,
        EY,
        EZ,
        [
          [0, 0, 0],
          [0.004, r * 1.02, r * 1.02],
          [0.012, r * 0.98, r * 0.98],
          [0.017, 0, 0],
        ],
        { n: 16, sub: 1, col, b, mat },
      );
      const wrapR = 0.0208 + r;
      const fPts = Array.from({ length: 20 }, (_, i) => {
        const t = i / 19;
        const ang = 2.48 - t * 4.05;
        return P(
          Math.cos(ang) * wrapR,
          fy + Math.sin(t * Math.PI) * 0.0015,
          Math.sin(ang) * wrapR,
        );
      });
      closedTube(fPts, r, col, b, 14, mat);
    });
    const thPts = Array.from({ length: 14 }, (_, i) =>
      cr(
        [
          P(-0.028, -0.042, -0.014),
          P(-0.024, -0.008, -0.034),
          P(-0.007, 0.018, -0.04),
          P(0.007, 0.028, -0.038),
        ],
        i / 13,
      ),
    );
    closedTube(thPts, 0.0103, col, b, 14, thumbMat, (t: number) =>
      clamp((t - 0.12) / 0.88, 0, 1),
    );
  };

  const emitGripAssembly = (org: Vec, b: number, isFP: boolean) => {
    const from = V.length;
    const P = (x: number, y: number, z: number): Vec3 => [
      org[0] + x,
      org[1] + y,
      org[2] + z,
    ];
    if (isFP) {
      buttonCap(P(0, -0.058, 0), EY, 0.0205, 0.125, [0.032, 0.036, 0.048], b);
      buttonCap(P(0, -0.076, 0), EY, 0.019, 0.02, CORDURA_MID, b);
    }
    buttonCap(
      P(0, 0.055, -0.012),
      [0, 0.42, -0.91],
      0.011,
      0.011,
      [0.68, 0.72, 0.74],
      b,
    );
    buttonCap(P(0.006, 0.024, -0.018), [0.28, 0, -0.96], 0.01, 0.011, ACC, b);
    emitFist(P, b, GLOVE_COL, "grip", "thumb");
    for (let i = from; i < V.length; i += 15) {
      V[i] = 2 * org[0] - V[i];
      V[i + 3] = -V[i + 3];
    }
  };

  const infAt = BN[13];
  // Corrugated inflator hose from donut wing upper-left elbow to inflator head
  tube(
    Array.from({ length: 169 }, (_, i) =>
      cr(
        [
          [-0.088, 0.415, 0.135],
          [-0.118, 0.505, 0.035],
          [-0.138, 0.468, -0.092],
          [-0.132, 0.405, -0.138],
          [infAt[0], infAt[1] - 0.068, infAt[2]],
        ],
        i / 168,
      ),
    ),
    0.0175,
    HOSE_COL,
    (t) => [1, 13, 1 - ss(0.28, 0.94, t), 0, 0],
    16,
    "grip",
    () => 0,
    42,
  );
  // Corrugated hose at rest (clipped on left shoulder harness)
  const hung: Vec3 = [infAt[0], infAt[1], infAt[2] + INFLATOR_REST_Z];
  tube(
    Array.from({ length: 121 }, (_, i) =>
      cr(
        [
          [-0.088, 0.415, 0.135],
          [-0.105, 0.525, 0.035],
          [-0.112, 0.492, -0.078],
          [hung[0], hung[1] + 0.064, hung[2]],
        ],
        i / 120,
      ),
    ),
    0.0165,
    HOSE_COL,
    () => on(1),
    16,
    "lhand",
    () => 0,
    20,
  );
  // LP inflator hose at rest
  tube(
    Array.from({ length: 33 }, (_, i) =>
      cr(
        [
          [-0.022, firstStageY + 0.002, firstStageZ],
          [-0.078, 0.545, 0.115],
          [-0.086, 0.548, -0.02],
          [-0.094, 0.475, -0.138],
          [hung[0] + 0.016, hung[1] + 0.046, hung[2] - 0.004],
        ],
        i / 32,
      ),
    ),
    0.0056,
    MATTE_BLK,
    () => on(1),
    10,
    "lhand",
  );
  // Wing corrugated-hose elbow collar
  loft(
    [-0.088, 0.415, 0.135],
    [-0.2, 0.9, -0.35],
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.005, 0.024, 0.024],
      [0.024, 0.024, 0.024],
      [0.028, 0, 0],
    ],
    { n: 16, sub: 2, col: CORDURA_DARK, b: 1, mat: "cloth" },
  );
  // Third-person power inflator body
  loft(
    [infAt[0], infAt[1] - 0.058, infAt[2]],
    EY,
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.004, 0.017, 0.017],
      [0.012, 0.02, 0.021],
      [0.106, 0.02, 0.021],
      [0.118, 0.019, 0.02],
      [0.123, 0.014, 0.015],
      [0.126, 0.006, 0.006],
      [0.127, 0, 0],
    ],
    { n: 28, sub: 2, col: [0.032, 0.036, 0.048], b: 13, mat: "gloss" },
  );
  emitGripAssembly(infAt, 13, false);

  const heel = (h: number, col: Vec, mat: keyof typeof MAT_IDS) => {
    const a = arms[h],
      D = sd(a.s, FA),
      u = norm(cross(D, EX));
    loft(
      off3(a.w, D, -0.03),
      D,
      u,
      norm(cross(D, u)),
      [
        [0, 0, 0],
        [0.002, 0.032, 0.032],
        [0.02, 0.0325, 0.0325],
        [0.04, 0.03, 0.03],
        [0.062, 0.0255, 0.0255],
        [0.082, 0.0175, 0.0175],
        [0.092, 0, 0],
      ],
      { n: 24, sub: 3, col, b: 10 + h * 2, mat },
    );
  };
  heel(0, GLOVE_COL, "grip");

  // Active LP inflator hose (bone 1 -> bone 13)
  tube(
    Array.from({ length: 29 }, (_, i) =>
      cr(
        [
          [-0.022, firstStageY + 0.004, firstStageZ],
          [-0.085, 0.545, 0.115],
          [-0.108, 0.545, 0.015],
          [-0.13, 0.47, -0.105],
          [infAt[0] - 0.014, infAt[1] - 0.046, infAt[2] + 0.01],
        ],
        i / 28,
      ),
    ),
    0.0078,
    MATTE_BLK,
    (t) => [1, 13, 1 - ss(0.4, 0.92, t), 0, 0],
    10,
    "grip",
  );

  // Heavy-duty technical LED dive torch & right hand closed round it (bone 15)
  const torchAt = V.length / 15,
    grip = BN[15];
  emitFist(
    (x, y, z) => [grip[0] + x, grip[1] + y, grip[2] + z],
    15,
    GLOVE_COL,
    "cloth",
    "cloth",
  );
  heel(1, GLOVE_COL, "cloth");
  // Anodized gunmetal technical torch body with cooling fins & wide bezel head
  loft(
    add(grip, EY, -0.078),
    EY,
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.004, 0.013, 0.013],
      [0.012, 0.0195, 0.0195],
      [0.112, 0.02, 0.02],
      [0.125, 0.026, 0.026],
      [0.136, 0.031, 0.031],
      [0.172, 0.032, 0.032],
      [0.178, 0.03, 0.03],
    ],
    { n: 28, col: GUNMETAL, b: 15, mat: "gloss" },
  );
  // Emissive LED torch lens
  loft(
    add(grip, EY, -0.078),
    EY,
    EX,
    EZ,
    [
      [0.177, 0.028, 0.028],
      [0.1785, 0.017, 0.017],
      [0.179, 0, 0],
    ],
    { n: 28, sub: 2, col: [3, 3, 3], b: 15 },
  );

  // ==================== 11. UNIFIED FIRST-PERSON VIEW (INFLATOR + SLEEVE + WRIST COMPUTER) ====================
  const fpViewAt = V.length / 15;
  {
    emitGripAssembly([0, 0, 0], 1, true);
    const from = V.length;
    const slPts = Array.from({ length: 18 }, (_, i) =>
      cr(
        [
          [-0.026, -0.044, -0.006],
          [-0.068, -0.135, -0.036],
          [-0.118, -0.26, -0.088],
        ],
        i / 17,
      ),
    );
    const sg = 28;
    const sF = slPts.map((_, i): [Vec3, Vec3] => {
      const d = norm(
        sub(
          slPts[Math.min(i + 1, slPts.length - 1)],
          slPts[Math.max(i - 1, 0)],
        ),
      );
      const u = norm(cross(d, [0, 0, 1]));
      const v = norm(cross(d, u));
      return [u, v];
    });
    for (let i = 0; i < slPts.length - 1; i++) {
      for (let j = 0; j < sg; j++) {
        for (const [a, c] of [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j],
          [i + 1, j + 1],
          [i, j + 1],
        ]) {
          const t = a / (slPts.length - 1);
          const ang = (c / sg) * Math.PI * 2;
          const r = 0.022 + t * 0.0125;
          const n = norm(
            add(
              [
                sF[a][0][0] * Math.cos(ang),
                sF[a][0][1] * Math.cos(ang),
                sF[a][0][2] * Math.cos(ang),
              ],
              sF[a][1],
              Math.sin(ang),
            ),
          );
          const q = add(slPts[a], n, r);
          vtx(q, n, [t, ang, 0], on(1), MAT.sleeve, 0);
        }
      }
    }
    // First-person corrugated hose leaving bottom of inflator
    tube(
      Array.from({ length: 127 }, (_, i) =>
        cr(
          [
            [0, -0.072, 0],
            [0.008, -0.145, 0.008],
            [0.004, -0.23, 0.004],
            [-0.008, -0.34, -0.008],
          ],
          i / 126,
        ),
      ),
      0.0165,
      HOSE_COL,
      () => on(1),
      16,
      "cloth",
      () => 0,
      18,
    );
    // First-person thin LP hose alongside corrugated hose
    tube(
      Array.from({ length: 24 }, (_, i) =>
        cr(
          [
            [0.015, -0.058, 0.008],
            [0.022, -0.14, 0.012],
            [0.018, -0.228, 0.008],
            [0.006, -0.34, -0.004],
          ],
          i / 23,
        ),
      ),
      0.005,
      MATTE_BLK,
      () => on(1),
      8,
    );
    // Mirror sleeve & hoses to follow the left hand
    for (let i = from; i < V.length; i += 15) {
      V[i] = -V[i];
      V[i + 3] = -V[i + 3];
    }
  }
  const fpViewEnd = V.length / 15;

  return {
    v: new Float32Array(V),
    tip: add(grip, EY, 0.115),
    torchAt,
    fpViewAt,
    fpViewEnd,
  };
}
