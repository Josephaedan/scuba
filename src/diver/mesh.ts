// Diver mesh, polygonised from one smooth distance function.
import { hypot3 } from "../maths/hypot";
import type { Vec3, Vec } from "../maths/types";
import {
  ACC,
  BN,
  DARK,
  FA,
  FOREARM,
  GREY,
  HIP,
  INFLATOR_REST_Z,
  KNE,
  METAL,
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
    // element by element: spreading each array makes a great deal of garbage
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
  // a limb: radius and sideways offset vary smoothly along a straight axis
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
  // Fuller, athletic, clean-silhouette torso with a swimmer's proportions:
  // broad rounded shoulders tapering to a trim waist and slim hips (hips ~62% of shoulder width).
  const TW = [
      0.108, 0.118, 0.116, 0.114, 0.116, 0.132, 0.154, 0.168, 0.158, 0.116,
    ],
    TB = [
      -0.01, -0.008, -0.006, -0.004, -0.002, 0.001, 0.005, 0.008, 0.01, 0.009,
    ];
  const torso = (q: Vec) => {
    const t = clamp((q[1] + 0.065) / 0.545, 0, 1),
      w = cub(TW, t),
      // Sleek pelvis depth in Z so the buttocks stay flat and flow smoothly into the back & thighs.
      depth = 1.72 - 0.34 * ss(0.12, 0.72, t),
      z = (q[2] - cub(TB, t)) * depth,
      y = q[1] - clamp(q[1], -0.065, 0.48);
    return (hypot3(q[0], y * 1.15, z) - w) * 0.8;
  };
  const skull = ell([0, 0.678, 0.006], [0.072, 0.092, 0.092]),
    jaw = ell([0, 0.622, -0.028], [0.05, 0.048, 0.056]),
    visor = ell([0, 0.684, -0.058], [0.068, 0.04, 0.048]),
    crest = limb([0, 0.706, 0.022], [0, 0.726, 0.088], [0.052, 0.044, 0.032]),
    neck = limb(
      [0, 0.44, 0.01],
      [0, 0.635, 0.01],
      [0.068, 0.048, 0.044, 0.046],
    );
  // Fuller, sculpted legs: strong thigh -> soft rounded knee -> distinct calf curve -> solid ankle.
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
        [0.068, 0.08, 0.082, 0.074, 0.064, 0.057, 0.055],
        [-0.014, -0.01, -0.008, -0.006, -0.003, 0, 0],
        [0, 0, 1],
      ),
      sh: limb(
        k,
        a,
        [0.053, 0.058, 0.063, 0.056, 0.046, 0.038, 0.035, 0.033],
        [0, 0.007, 0.014, 0.012, 0.006, 0.002, 0, 0],
        B,
      ),
    };
  });
  // Fuller, sculpted arms: rounded deltoid shoulder -> bicep -> soft elbow -> tapered forearm -> wrist.
  const arms = [-1, 1].map((s) => {
    const h = sd(s, SHO),
      e = off3(h, sd(s, UA), 0.295),
      w = off3(e, sd(s, FA), FOREARM);
    return {
      s,
      h,
      e,
      w,
      up: limb(h, e, [0.06, 0.058, 0.054, 0.05, 0.046, 0.044]),
      fo: limb(e, w, [0.044, 0.048, 0.044, 0.038, 0.032, 0.028]),
    };
  });
  const core = (q: Vec) => {
    let d = sm(torso(q), neck(q), 0.055);
    if (q[1] > 0.46)
      d = sm(
        d,
        sm(sm(sm(skull(q), jaw(q), 0.05), crest(q), 0.048), visor(q), 0.014),
        0.032,
      );
    return d;
  };
  // Slightly softer crotch blend removes the specular crease down the inner thighs without widening hips.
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
  // smooth polygoniser: surface nets, then every vertex is pulled onto the true surface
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
          if (
            Math.abs(
              f([
                o[0] + (i + 1.5) * c,
                o[1] + (j + 1.5) * c,
                o[2] + (k + 1.5) * c,
              ]),
            ) >
            c * 5.5
          ) {
            const v = f([
              o[0] + (i + 1.5) * c,
              o[1] + (j + 1.5) * c,
              o[2] + (k + 1.5) * c,
            ]);
            if (v < 0)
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
          for (let c = 0; c < 8; c++) if (F[I + C[c]] < 0) m |= 1 << c;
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
              s[2] += (p >> 2) + (b === 4 ? t : 0);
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
    // relax the bone weights over the surface so every joint bends as a curve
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
    // accent stripe: one tapering line from armpit to ankle, another down the arm. Stored as a smooth field, cut per pixel.
    const lane = (q: Vec, i: number) => {
      const s = q[0] < 0 ? 0 : 1,
        l = legs[s],
        a = arms[s],
        N = M.nor[i],
        o = N[0] * (s ? 1 : -1),
        y = q[1];
      let z = q[2],
        w,
        F;
      if (y < -0.45) {
        const v = sub(q, l.k);
        z = dot(v, nrm([0, 0.49, 0.87]));
        w = 0.0125 * (1 - ss(0, 0.37, dot(v, SD))) - 0.0035;
      } else
        w =
          y > 0.14
            ? 0.008 + 0.016 * ss(0.14, 0.38, y)
            : 0.008 + 0.008 * ss(0.14, -0.04, y) - 0.007 * ss(-0.08, -0.45, y);
      F =
        w -
        Math.abs(z - 0.002 - (y > 0.14 ? 0.028 * ss(0.14, 0.4, y) : 0)) -
        0.06 * Math.max(0, 0.45 - o);
      if (y < 0.22) return F;
      F -= Math.max(0, y - 0.44) * 1.2 + Math.max(0, core(q)) * 0.8;
      // over the shoulder and down the outer arm to a point at the elbow
      const t = dot(sub(q, a.h), sd(a.s, UA)),
        O = nrm([a.s * 0.8, 0.5, 0.42]),
        A =
          (dot(N, O) - 0.42 - 0.62 * ss(-0.02, 0.28, t)) * 0.03 -
          Math.max(
            0,
            len(sub(q, off3(a.h, sd(a.s, UA), Math.max(t, 0)))) - 0.05,
          ) *
            1.1 -
          Math.max(0, t - 0.28) * 0.5,
        k = 0.012,
        h = Math.max(k - Math.abs(A - F), 0) / k;
      return Math.max(A, F) + h * h * k * 0.25;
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
    // The front of the BCD: panels, shoulder straps, chest strap and waist belt. They are the skin itself,
    // raised into a padded shell with the skin's own bone weights, so they never hang off the body or sink in.
    const vest = (q: Vec) => {
      const x = Math.abs(q[0]),
        y = q[1],
        panel = Math.min(
          x - 0.036,
          y - 0.05,
          0.35 - y - 1.5 * Math.max(0, x - 0.1),
        ),
        strapF = Math.min(0.026 - Math.abs(x - 0.09), y - 0.28),
        chest = Math.min(0.011 - Math.abs(y - 0.315), 0.1 - x, -q[2]),
        belt = Math.min(y - 0.052, 0.112 - y),
        d = Math.max(-sm(-panel, -strapF, 0.02), chest, belt);
      return Math.min(d, arm(arms[q[0] < 0 ? 0 : 1], q) - core(q));
    };
    const field = M.pos.map((q) => (q[1] > 0.02 && q[1] < 0.54 ? vest(q) : -1)),
      pad = (F: number) => 0.0015 + 0.0115 * ss(-0.001, 0.016, F),
      raised = M.pos.map((q, i) =>
        field[i] > -0.03 ? add(q, M.nor[i], pad(field[i])) : q,
      ),
      // The padding rounds off toward its edges, so the normals lean outward there.
      lean = M.pos.map((q, i) => {
        if (field[i] <= -0.03) return M.nor[i];
        const e = 0.003,
          g = [0, 1, 2].map((a) => {
            const u = [...q],
              v = [...q];
            u[a] += e;
            v[a] -= e;
            return (pad(vest(u)) - pad(vest(v))) / (2 * e);
          });
        return norm(add(M.nor[i], g, -0.8));
      });
    emit(
      {
        pos: raised,
        nor: lean,
        Q: M.Q.filter(
          (c) =>
            Math.max(...c.map((i) => field[i])) > -0.012 &&
            Math.min(...c.map((i) => field[i])) > -0.5,
        ),
      },
      (_: Vec, i: number) => ({
        col: [field[i], 0, 0],
        w: weights(i),
        m: MAT.vest,
      }),
    );
  }
  // hands: palm, four resting fingers and a thumb in one skin
  arms.forEach((a, h) => {
    const s = a.s,
      D = sd(s, FA),
      U = norm(cross(D, [0, -0.62, -0.72])),
      N = norm(cross(U, D)),
      at = (d: number, u: number, n: number): Vec3 =>
        add(add(add(a.w, D, d), U, u), N, n),
      fl = dot(N, [0, -0.7, -0.7]) > 0 ? 1 : -1;
    const wr = limb(at(-0.04, 0, 0), at(0.022, 0, 0), [0.0285, 0.027, 0.025]),
      pm = (q: Vec) => {
        const v = sub(q, at(0.05, 0, 0)),
          x = dot(v, D),
          y = dot(v, U),
          z = dot(v, N);
        return (hypot3(x / 0.04, y / 0.036, z / 0.0175) - 1) * 0.0175;
      },
      th = s * Math.sign(U[0] || 1) * -1;
    const fg = [-1.5, -0.5, 0.5, 1.5].map((i) => {
        const u = i * 0.0142,
          L = 0.041 - 0.004 * Math.abs(i + 0.3);
        return [
          limb(
            at(0.064, u * 0.9, 0),
            at(0.064 + L * 0.62, u * 1.12, fl * 0.008),
            [0.0092, 0.0085, 0.0082],
          ),
          limb(
            at(0.064 + L * 0.62, u * 1.12, fl * 0.008),
            at(0.064 + L * 1.1, u * 1.16, fl * 0.026),
            [0.0082, 0.0076, 0.0064],
          ),
        ];
      }),
      tb = [
        limb(
          at(0.028, th * 0.022, fl * 0.004),
          at(0.062, th * 0.042, fl * 0.016),
          [0.0115, 0.01, 0.009],
        ),
        limb(
          at(0.062, th * 0.042, fl * 0.016),
          at(0.088, th * 0.04, fl * 0.026),
          [0.009, 0.0082, 0.0068],
        ),
      ];
    const f = (q: Vec) => {
        let d = sm(wr(q), pm(q), 0.022);
        for (const [x, y] of fg) d = sm(d, Math.min(x(q), y(q)), 0.007);
        return sm(d, sm(tb[0](q), tb[1](q), 0.006), 0.014);
      },
      c = at(0.05, 0, 0),
      R = 0.105,
      g = 0.0042,
      n = Math.ceil((2 * R) / g);
    emit(poly(f, [c[0] - R, c[1] - R, c[2] - R], [n, n, n], g), () => ({
      col: GREY,
      w: on(10 + h * 2),
      m: h === 0 ? MAT.lhand : MAT.rhand,
    }));
  });
  // round, smooth lofts for equipment: stations are [distance, half width, half depth, offset along v]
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
        // True zero radius at explicit [d, 0, 0] pole caps so lofted shapes are strictly closed.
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
  const EX = [1, 0, 0],
    EY = [0, 1, 0],
    EZ = [0, 0, 1],
    cap = (l: number, r: number, h = 0.5) => [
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
      const F = P.map((p, i): [Vec3, Vec3] => {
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
  // Foot pocket and fin blade built as ONE closed, watertight 2-manifold strip of quads.
  // Strictly monotonic station distances with linear interpolation (no Catmull-Rom overshoot)
  // and guaranteed minimum blade half-thickness >= 0.0042 m so front and back never cross or tear.
  for (const l of legs) {
    const s = l.s,
      b = s < 0 ? 5 : 8,
      A = BN[b];
    // [d, halfWidth, halfThickness, zOffset] — strictly increasing d, minimum halfT = 0.0042 on blade.
    const raw: [number, number, number, number][] = [
      [-0.04, 0.012, 0.013, 0],
      [-0.025, 0.028, 0.028, 0],
      [0.005, 0.04, 0.042, 0.001],
      [0.045, 0.042, 0.036, 0.003],
      [0.095, 0.046, 0.027, -0.003],
      [0.15, 0.05, 0.016, -0.006],
      [0.2, 0.056, 0.0115, -0.007],
      [0.26, 0.064, 0.0088, -0.007],
      [0.34, 0.073, 0.0072, -0.007],
      [0.42, 0.08, 0.0062, -0.007],
      [0.5, 0.084, 0.0054, -0.007],
      [0.57, 0.086, 0.0048, -0.007],
      [0.62, 0.074, 0.0045, -0.007],
      [0.652, 0.05, 0.0043, -0.007],
      [0.672, 0.024, 0.0042, -0.007],
    ];
    // Subdivide linearly between stations (zero spline overshoot!).
    const st: [number, number, number, number][] = [];
    for (let i = 0; i < raw.length - 1; i++) {
      const a = raw[i],
        c = raw[i + 1];
      const steps = a[0] >= 0.5 ? 2 : 1;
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
    const NR = 28;
    const rings: Vec3[][] = [];
    const rNors: Vec3[][] = [];
    const centers: Vec3[] = [];
    for (const [d, hw, ht, zo] of st) {
      const cen: Vec3 = [A[0], A[1] - d, A[2] + zo];
      centers.push(cen);
      const pts: Vec3[] = [];
      const nrs: Vec3[] = [];
      for (let j = 0; j < NR; j++) {
        const ang = (j / NR) * Math.PI * 2;
        const ca = Math.cos(ang),
          sa = Math.sin(ang);
        const rx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.85) * hw;
        const rz = Math.sign(sa) * Math.pow(Math.abs(sa), 0.85) * ht;
        pts.push([cen[0] + rx, cen[1], cen[2] + rz]);
        nrs.push(norm([rx / (hw * hw), 0, rz / (ht * ht)]));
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
        vtx(p, n, [d, u, 0], on(b), MAT.fin, Math.max(0, (d - 0.15) / 0.52));
      }
    };
    // Watertight strip of quads between consecutive rings.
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
    // Closed start cap (heel, d = -0.04) and closed end cap (blade tip, d = 0.672).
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
  }
  // Step 2: Jacket BCD fitted cleanly onto the fuller body-v2 torso.
  // Higher-contrast slate-charcoal so the jacket clearly separates from the dark navy wetsuit.
  const BCD = [0.068, 0.078, 0.102],
    BCD_SOFT = [0.095, 0.108, 0.136];
  // Contoured hard backpack cradle against upper/mid back (cylinder sits flush at TZ = 0.214).
  loft(
    [0, 0.02, 0.104],
    EY,
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.014, 0.07, 0.018],
      [0.06, 0.114, 0.026],
      [0.18, 0.126, 0.028],
      [0.3, 0.122, 0.028],
      [0.37, 0.102, 0.024],
      [0.405, 0.062, 0.016],
      [0.418, 0, 0],
    ],
    { n: 32, sub: 4, col: BCD, b: 1, mat: "cloth" },
  );
  // Soft neoprene neck roll at top of backpack.
  loft(
    [0, 0.422, 0.092],
    EY,
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.01, 0.07, 0.024],
      [0.024, 0.082, 0.026],
      [0.034, 0.066, 0.018],
      [0.04, 0, 0],
    ],
    { n: 24, sub: 3, col: BCD_SOFT, b: 1, mat: "cloth" },
  );
  /** The point in front of the body at (x, y), `off` metres clear of the skin. */
  const onFront = (x: number, y: number, off: number): Vec3 => {
    let z = -0.3;
    while (z < 0 && body([x, y, z]) > off) z += 0.001;
    return [x, y, z];
  };
  // Wrap-around inflatable air cell lobes (left & right).
  // Tagged MAT.cell so the vertex shader visibly inflates/deflates them from real buoyancy state.
  for (const s of [-1, 1]) {
    loft(
      [s * 0.116, 0.04, 0.048],
      EY,
      EX,
      EZ,
      [
        [0, 0, 0],
        [0.018, 0.036, 0.038, -0.008],
        [0.075, 0.048, 0.06, -0.022],
        [0.16, 0.052, 0.066, -0.03],
        [0.24, 0.048, 0.06, -0.022],
        [0.31, 0.038, 0.046, -0.008],
        [0.35, 0.024, 0.026, 0.006],
        [0.365, 0, 0],
      ],
      { n: 24, sub: 4, col: BCD_SOFT, b: 1, mat: "cell" },
    );
    // Metal D-ring on each shoulder strap.
    const ring = onFront(s * 0.09, 0.385, 0.019),
      ringW = skinAt(ring);
    tube(
      Array.from({ length: 17 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2;
        return [
          ring[0] + Math.cos(a) * 0.017,
          ring[1] + Math.sin(a) * 0.017,
          ring[2] + Math.sin(a) * 0.008,
        ];
      }),
      0.0036,
      [0.62, 0.66, 0.68],
      () => ringW,
      8,
      "gloss",
    );
  }
  // Buckles of the chest strap and the waist belt.
  for (const [y, hw, hh] of [
    [0.315, 0.024, 0.016],
    [0.082, 0.034, 0.024],
  ]) {
    const c = onFront(0, y, 0.013);
    loft(
      [c[0] - hw, c[1], c[2]],
      EX,
      EY,
      EZ,
      [
        [0, 0, 0],
        [0.004, hh * 0.9, 0.008],
        [hw, hh, 0.009],
        [hw * 2 - 0.004, hh * 0.9, 0.008],
        [hw * 2, 0, 0],
      ],
      {
        n: 20,
        sub: 3,
        col: [0.62, 0.66, 0.68],
        b: 1,
        w: skinAt(c),
        mat: "gloss",
      },
    );
  }
  // Step 3: Full-size 11 L (AL80) aluminium cylinder (~0.64 m long x 0.18 m diameter),
  // shifted ~7 cm toward the hips so the valve clears the back of the head completely
  // and seated flush against the BCD backpack with zero gap.
  const TZ = 0.214,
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
  // Dark rubber tank boot at the base of the cylinder.
  loft(
    [0, TY0 - 0.008, TZ],
    EY,
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.006, TR * 0.94, TR * 0.94],
      [0.025, TR * 1.035, TR * 1.035],
      [0.105, TR * 1.035, TR * 1.035],
      [0.118, TR * 1.0, TR * 1.0],
      [0.124, 0, 0],
    ],
    { n: 36, sub: 3, col: DARK, b: 1, mat: "cloth" },
  );
  // Wide BCD cam band wrapping the cylinder and anchoring to the backpack.
  loft(
    [0, 0.145, TZ],
    EY,
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.004, TR * 1.025, TR * 1.025],
      [0.012, TR * 1.045, TR * 1.045],
      [0.05, TR * 1.045, TR * 1.045],
      [0.058, TR * 1.025, TR * 1.025],
      [0.062, 0, 0],
    ],
    { n: 36, sub: 2, col: BCD, b: 1, mat: "cloth" },
  );
  // Cam band buckle on the back face of the cylinder.
  loft(
    [-0.028, 0.175, TZ + TR + 0.003],
    EX,
    EY,
    EZ,
    [
      [0, 0, 0],
      [0.005, 0.026, 0.009],
      [0.051, 0.026, 0.009],
      [0.056, 0, 0],
    ],
    { n: 16, sub: 2, col: METAL, b: 1, mat: "gloss" },
  );
  // Tank valve pillar + handwheel knob (right side) + first-stage regulator body.
  loft(
    [0, TY0 + TL - 0.015, TZ],
    EY,
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.006, 0.026, 0.026],
      [0.022, 0.021, 0.021],
      [0.048, 0.023, 0.023],
      [0.068, 0.019, 0.019],
      [0.075, 0, 0],
    ],
    { n: 24, sub: 3, col: METAL, b: 1, mat: "gloss" },
  );
  // Handwheel knob on right side of valve.
  loft(
    [0.024, TY0 + TL + 0.032, TZ],
    EX,
    EY,
    EZ,
    [
      [0, 0, 0],
      [0.006, 0.008, 0.008],
      [0.02, 0.008, 0.008],
      [0.026, 0.019, 0.019],
      [0.044, 0.02, 0.02],
      [0.048, 0.014, 0.014],
      [0.05, 0, 0],
    ],
    { n: 16, sub: 2, col: DARK, b: 1, mat: "cloth" },
  );
  // First-stage regulator turret behind the valve.
  loft(
    [0, TY0 + TL + 0.032, TZ - 0.012],
    [0, 0, -1],
    EX,
    EY,
    [
      [0, 0, 0],
      [0.008, 0.022, 0.022],
      [0.032, 0.024, 0.024],
      [0.054, 0.021, 0.021],
      [0.062, 0.014, 0.014],
      [0.066, 0, 0],
    ],
    { n: 20, sub: 2, col: METAL, b: 1, mat: "gloss" },
  );
  // Step 4: Hoses, power inflator (with two buttons), primary regulator, octopus, gauge and torch.
  const firstStageY = TY0 + TL + 0.032;
  const firstStageZ = TZ - 0.042;
  // Primary second-stage regulator at the mouth.
  loft(
    [0, 0.624, -0.068],
    [0, 0, -1],
    EX,
    EY,
    [
      [0, 0.01, 0.009],
      [0.012, 0.016, 0.013],
      [0.022, 0.027, 0.021],
      [0.034, 0.027, 0.021],
      [0.043, 0.016, 0.012],
      [0.046, 0, 0],
    ],
    { n: 24, sub: 3, col: GREY, b: 2, mat: "gloss" },
  );
  // Primary regulator hose: from first stage right port around right shoulder/neck to mouthpiece.
  tube(
    Array.from({ length: 33 }, (_, i) =>
      cr(
        [
          [0.02, firstStageY, firstStageZ],
          [0.095, 0.56, 0.12],
          [0.145, 0.545, 0.03],
          [0.12, 0.585, -0.055],
          [0.024, 0.622, -0.092],
        ],
        i / 32,
      ),
    ),
    0.0062,
    DARK,
    (t) => [1, 2, 1 - ss(0.35, 0.95, t), 0, 0],
    12,
  );
  // Octopus (spare second-stage regulator) clipped cleanly on right chest D-ring.
  loft(
    [0.108, 0.275, -0.086],
    [0, 0, -1],
    EX,
    EY,
    [
      [0, 0, 0],
      [0.008, 0.025, 0.025],
      [0.022, 0.029, 0.029],
      [0.032, 0.023, 0.023],
      [0.036, 0, 0],
    ],
    { n: 20, sub: 2, col: YELLOW, b: 1, mat: "gloss" },
  );
  // Octopus yellow hose routing from first stage down right side to clipped octo.
  tube(
    Array.from({ length: 28 }, (_, i) =>
      cr(
        [
          [0.022, firstStageY - 0.008, firstStageZ],
          [0.125, 0.45, 0.145],
          [0.198, 0.36, 0.02],
          [0.176, 0.285, -0.066],
          [0.118, 0.275, -0.094],
        ],
        i / 27,
      ),
    ),
    0.006,
    YELLOW,
    () => [1, 1, 1, 0, 0],
    10,
  );
  // SPG / pressure gauge console clipped at lower left pocket.
  loft(
    [-0.182, 0.155, -0.034],
    [0, 1, 0],
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.006, 0.021, 0.012],
      [0.058, 0.022, 0.012],
      [0.068, 0.016, 0.009],
      [0.072, 0, 0],
    ],
    { n: 16, sub: 2, col: DARK, b: 1, mat: "gloss" },
  );
  // Bright pale-cyan gauge dial face.
  loft(
    [-0.182, 0.188, -0.046],
    [0, 0, -1],
    EX,
    EY,
    [
      [0, 0, 0],
      [0.003, 0.011, 0.011],
      [0.004, 0, 0],
    ],
    { n: 16, sub: 2, col: [0.65, 0.88, 0.86], b: 1, mat: "cloth" },
  );
  // Thin HP hose from first stage left side down around waist to SPG console.
  tube(
    Array.from({ length: 28 }, (_, i) =>
      cr(
        [
          [-0.02, firstStageY - 0.01, firstStageZ],
          [-0.125, 0.45, 0.145],
          [-0.222, 0.33, 0.045],
          [-0.226, 0.22, 0.0],
          [-0.186, 0.158, -0.034],
        ],
        i / 27,
      ),
    ),
    0.0048,
    DARK,
    () => [1, 1, 1, 0, 0],
    8,
  );

  // Unified closed-fist-holding-power-inflator assembly.
  // Built ONCE around origin `org` (bone `b`) and reused verbatim for 3rd-person (player & buddies)
  // AND 1st-person (close to the camera, plus per-pixel navy sleeve & continuous ribbed corrugated hose).
  const HOSE_COL: Vec = [0.068, 0.074, 0.09];
  const GLOVE_COL: Vec = [0.026, 0.028, 0.068];

  // Closed watertight tube with rounded hemispherical caps at both ends (zero open tubes/spikes).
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
    // Helper to add a rounded dome ring + pole cap at either end.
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

  // Smooth closed cylindrical button with flat outward-normal top cap (zero centre black dot).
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
      // Bottom flat cap
      emitTri(botPole, negAx, baseRing[j1], negAx, baseRing[j], negAx);
      // Side wall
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
      // Smooth bevel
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
      // Flat top cap with clean uniform +ax normal (ZERO black dot!)
      emitTri(topPole, ax, bevelIn[j], ax, bevelIn[j1], ax);
    }
  };

  // A right hand closed round a bar along y: palm on the -x side, fingers leaving it toward +z, thumb toward +y.
  const emitFist = (
    P: (x: number, y: number, z: number) => Vec3,
    b: number,
    col: Vec,
    mat: keyof typeof MAT_IDS,
    thumbMat: keyof typeof MAT_IDS,
  ) => {
    // Softly domed back-of-hand / palm (narrower at wrist, rounded knuckle arch, zero hard corners).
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
    // FOUR SEPARATE, CLOSED-TIP curled finger rolls resting ON the inflator (never hollow or cutting in).
    const fYs = [0.022, 0.003, -0.016, -0.034];
    const fRs = [0.0101, 0.0102, 0.0097, 0.0088];
    fYs.forEach((fy, fi) => {
      const r = fRs[fi];
      // Rounded knuckle joining each finger cleanly into the domed palm.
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
      // Closed curled finger wrapping cleanly OUTSIDE the 0.0205 m inflator barrel (rad = 0.0205 + r).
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
    // Articulated closed-tip sculpted thumb (m: thumbMat): rests on coral inflate button (def=0),
    // pivots smoothly up onto the top white deflate button (def=1).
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
    closedTube(thPts, 0.0102, col, b, 14, thumbMat, (t: number) =>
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
    // 1. Power inflator body: smooth cylinder with flat rounded bevel cap (NO spike, NO centre dot!).
    // Drawn in 1st-person here; 3rd-person body is drawn separately so it stays visible when clipped at chest.
    if (isFP) {
      buttonCap(P(0, -0.058, 0), EY, 0.0205, 0.125, [0.032, 0.036, 0.048], b);
      buttonCap(P(0, -0.076, 0), EY, 0.019, 0.02, BCD_SOFT, b);
    }
    // 2. Smooth cylindrical bright metal deflate / oral exhaust button at upper end face (NO black dot!).
    buttonCap(
      P(0, 0.055, -0.012),
      [0, 0.42, -0.91],
      0.011,
      0.011,
      [0.68, 0.72, 0.74],
      b,
    );
    // 3. Smooth cylindrical accent coral inflate button on the thumb/front side (NO black dot!).
    buttonCap(P(0.006, 0.024, -0.018), [0.28, 0, -0.96], 0.01, 0.011, ACC, b);
    // 4. The hand round it.
    emitFist(P, b, GLOVE_COL, "grip", "thumb");
    // It is the left hand that holds the inflator: the mirror image of the fist above.
    for (let i = from; i < V.length; i += 15) {
      V[i] = 2 * org[0] - V[i];
      V[i + 3] = -V[i + 3];
    }
  };

  // Corrugated hose + power inflator + closed fist + LP hose (bone 1 -> bone 13).
  const infAt = BN[13];
  // Ribbed corrugated inflator hose (~3.5 cm OD with 24 crisp ribs) from shoulder dump valve to bottom of inflator.
  tube(
    Array.from({ length: 169 }, (_, i) =>
      cr(
        [
          [-0.098, 0.468, 0.064],
          [-0.122, 0.508, 0.008],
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
  // The same hose at rest: down over the shoulder strap into the inflator, which hangs with its buttons lowest.
  // It is a shape of its own, as one hose turned end over end by the bones would collapse in the middle.
  const hung: Vec3 = [infAt[0], infAt[1], infAt[2] + INFLATOR_REST_Z];
  tube(
    Array.from({ length: 121 }, (_, i) =>
      cr(
        [
          [-0.098, 0.468, 0.064],
          [-0.104, 0.528, 0.012],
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
  // Low-pressure hose at rest, beside it.
  tube(
    Array.from({ length: 33 }, (_, i) =>
      cr(
        [
          [-0.022, 0.486, 0.172],
          [-0.075, 0.545, 0.115],
          [-0.082, 0.548, -0.02],
          [-0.092, 0.475, -0.138],
          [hung[0] + 0.016, hung[1] + 0.046, hung[2] - 0.004],
        ],
        i / 32,
      ),
    ),
    0.0056,
    DARK,
    () => on(1),
    10,
    "lhand",
  );
  // Shoulder dump valve collar where corrugated hose attaches to BCD left shoulder.
  loft(
    [-0.098, 0.468, 0.064],
    [0, 1, -0.4],
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.005, 0.024, 0.024],
      [0.024, 0.024, 0.024],
      [0.028, 0, 0],
    ],
    { n: 16, sub: 2, col: BCD_SOFT, b: 1, mat: "cloth" },
  );
  // Third-person power inflator body (always visible at chest rest or inside closed fist).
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
  // Third-person closed fist + buttons + articulated thumb (shown automatically on inflate/deflate for player & buddies).
  emitGripAssembly(infAt, 13, false);
  // The heel of a gripping hand: closes the sleeve and leads into the fist, which hangs on another bone.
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
        [0.002, 0.0305, 0.0305],
        [0.02, 0.031, 0.031],
        [0.04, 0.029, 0.029],
        [0.062, 0.025, 0.025],
        [0.082, 0.017, 0.017],
        [0.092, 0, 0],
      ],
      { n: 24, sub: 3, col, b: 10 + h * 2, mat },
    );
  };
  heel(0, GLOVE_COL, "grip");
  // Low-pressure (LP) hose from first stage left side directly into the inflator quick-disconnect port (bone 13).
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
    DARK,
    (t) => [1, 13, 1 - ss(0.4, 0.92, t), 0, 0],
    10,
    "grip",
  );
  // The torch and the right hand closed round it (left out for buddies, who carry none and keep the open hand).
  const torchAt = V.length / 15,
    grip = BN[15];
  emitFist(
    (x, y, z) => [grip[0] + x, grip[1] + y, grip[2] + z],
    15,
    GREY,
    "cloth",
    "cloth",
  );
  heel(1, GREY, "cloth");
  loft(
    add(grip, EY, -0.075),
    EY,
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.003, 0.011, 0.011],
      [0.012, 0.0185, 0.0185],
      [0.115, 0.0195, 0.0195],
      [0.135, 0.028, 0.028],
      [0.168, 0.0295, 0.0295],
      [0.174, 0.028, 0.028],
    ],
    { n: 28, col: DARK, b: 15, mat: "gloss" },
  );
  loft(
    add(grip, EY, -0.075),
    EY,
    EX,
    EZ,
    [
      [0.1735, 0.0265, 0.0265],
      [0.175, 0.016, 0.016],
      [0.1755, 0, 0],
    ],
    { n: 28, sub: 2, col: [3, 3, 3], b: 15 },
  );
  // Unified first-person view: reuses the EXACT same closed-fist-holding-inflator model,
  // plus a smooth per-pixel painted navy wetsuit forearm sleeve (coral cuff & stripe)
  // and a ~3.5 cm ribbed corrugated hose exiting cleanly below the fist off the bottom-left edge.
  const fpViewAt = V.length / 15;
  {
    emitGripAssembly([0, 0, 0], 1, true);
    const from = V.length;
    // Smooth navy wetsuit forearm sleeve narrowed snugly onto the wrist (no wide-pipe gap!).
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
    const sF = slPts.map((p, i): [Vec3, Vec3] => {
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
          const r = 0.0215 + t * 0.012;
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
          // Encode (t, ang, 0) in vertex colour so diver.ts paints cuff & coral stripe per-pixel!
          vtx(q, n, [t, ang, 0], on(1), MAT.sleeve, 0);
        }
      }
    }
    // ONE continuous ribbed corrugated hose leaving the inflator bottom cleanly clear of the sleeve.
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
    // Thin LP hose running neatly alongside the corrugated hose off the bottom edge.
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
      DARK,
      () => on(1),
      8,
    );
    // the sleeve and hoses follow the left hand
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
