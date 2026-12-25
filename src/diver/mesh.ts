// Diver mesh, polygonised from one smooth distance function.
import type { Vec3, Vec } from "../maths/types";
import {
  ACC,
  BN,
  DARK,
  FA,
  GREY,
  HIP,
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
      k = Math.hypot(v[0] / r[0], v[1] / r[1], v[2] / r[2]),
      m = Math.hypot(v[0] / r[0] ** 2, v[1] / r[1] ** 2, v[2] / r[2] ** 2);
    return (k * (k - 1)) / (m || 1);
  };
  // Fuller, athletic, clean-silhouette torso inspired by ABZU's graceful swimmer proportions:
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
    return (Math.hypot(q[0], y * 1.15, z) - w) * 0.8;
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
      w = off3(e, sd(s, FA), 0.265);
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
    emit(M, (q: Vec, i: number) => {
      const r = [...Array(13).keys()]
          .sort((a, b) => W[i * 13 + b] - W[i * 13 + a])
          .slice(0, 3),
        v = r.map((b) => W[i * 13 + b]),
        t = v[0] + v[1] + v[2];
      return {
        col: [lane(q, i), 0, 0],
        w: [r[0], r[1], v[0] / t, r[2], v[2] / t],
        m: MAT.suit,
      };
    });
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
        const v = sub(q, at(0.055, 0, 0)),
          x = dot(v, D),
          y = dot(v, U),
          z = dot(v, N);
        return (Math.hypot(x / 0.044, y / 0.036, z / 0.0175) - 1) * 0.0175;
      },
      th = s * Math.sign(U[0] || 1) * -1;
    const fg = [-1.5, -0.5, 0.5, 1.5].map((i) => {
        const u = i * 0.0142,
          L = 0.05 - 0.005 * Math.abs(i + 0.3);
        return [
          limb(
            at(0.07, u * 0.9, 0),
            at(0.07 + L * 0.62, u * 1.12, fl * 0.006),
            [0.0092, 0.0085, 0.0082],
          ),
          limb(
            at(0.07 + L * 0.62, u * 1.12, fl * 0.006),
            at(0.07 + L * 1.15, u * 1.16, fl * 0.022),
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
      m: 0,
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
    const { n = 32, sub: sb = 6, col, b, mat = "cloth", flex, fld } = o,
      L = st.length - 1,
      T = L * sb,
      g = (t: number, a: number) => {
        const s = [0, 1, 2, 3].map((i) =>
          cub(
            st.map((x) => x[i] || 0),
            t,
          ),
        );
        return add(
          add(add(org, ax, s[0]), u, Math.cos(a) * Math.max(s[1], 1e-4)),
          v,
          Math.sin(a) * Math.max(s[2], 1e-4) + s[3],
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
            on(b),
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
  // Ribbon strap following a 3D spline with rectangular cross-section (flat against torso).
  const strap = (
    P: Vec3[],
    halfW: number,
    halfT: number,
    col: Vec,
    w: (t: number) => number[],
    mat: keyof typeof MAT_IDS = "cloth",
  ) => {
    const sg = 10;
    const F = P.map((p, i): [Vec3, Vec3] => {
      const d = norm(
        sub(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)]),
      );
      // Outward vector roughly away from torso centerline (0, y, 0).
      const out = norm([p[0] * 0.85, 0.15, p[2]]);
      const N = norm(add(out, d, -dot(out, d)));
      const S = norm(cross(d, N));
      return [S, N];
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
            cg = Math.cos(g),
            sg_ = Math.sin(g),
            // Superellipse-like rounded rectangle for crisp flat webbing straps.
            rc = Math.sign(cg) * Math.pow(Math.abs(cg), 0.55) * halfW,
            rs = Math.sign(sg_) * Math.pow(Math.abs(sg_), 0.55) * halfT,
            n = norm(add(F[a][0], F[a][1], (rs / halfT) * (halfW / halfT))),
            q = add(add(P[a], F[a][0], rc), F[a][1], rs);
          vtx(q, n, col, w(a / (P.length - 1)), MAT[mat], 0);
        }
  };
  // foot and fin flow out of the ankle as a single shape;
  // monotonic tip taper and slightly fuller thickness prevent spline overshoot / tearing slits when flexed.
  for (const l of legs) {
    const s = l.s,
      b = s < 0 ? 5 : 8,
      A = BN[b];
    loft(
      [A[0], A[1], A[2]],
      [0, -1, 0],
      EX,
      EZ,
      [
        [-0.04, 0, 0],
        [-0.038, 0.012, 0.013],
        [-0.03, 0.024, 0.026],
        [-0.016, 0.034, 0.036],
        [0.006, 0.04, 0.042, 0.001],
        [0.045, 0.042, 0.036, 0.003],
        [0.095, 0.046, 0.027, -0.003],
        [0.15, 0.05, 0.016, -0.006],
        [0.215, 0.057, 0.0105, -0.007],
        [0.3, 0.068, 0.0078, -0.007],
        [0.4, 0.077, 0.0062, -0.007],
        [0.5, 0.084, 0.0052, -0.007],
        [0.57, 0.086, 0.0046, -0.007],
        [0.615, 0.074, 0.0038, -0.007],
        [0.65, 0.048, 0.0026, -0.007],
        [0.67, 0.02, 0.0014, -0.007],
        [0.678, 0.0, 0.0, -0.007],
      ],
      {
        n: 40,
        sub: 2,
        b,
        mat: "fin",
        flex: (d: number) => (d - 0.15) / 0.52,
        fld: (d: number, u: number) => [d, u, 0],
      },
    );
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
    // One flat accent colour block on each side lobe (follows diver's own ACC colour).
    loft(
      [s * 0.15, 0.11, 0.03],
      EY,
      EX,
      EZ,
      [
        [0, 0, 0],
        [0.01, 0.017, 0.036],
        [0.045, 0.022, 0.048],
        [0.135, 0.022, 0.048],
        [0.17, 0.017, 0.036],
        [0.18, 0, 0],
      ],
      { n: 20, sub: 2, col: ACC, b: 1, mat: "cell" },
    );
    // Low-profile side cargo pocket / weight pouch integrated on each lobe.
    loft(
      [s * 0.146, 0.07, 0.01],
      EY,
      EX,
      EZ,
      [
        [0, 0, 0],
        [0.012, 0.02, 0.04],
        [0.045, 0.025, 0.054],
        [0.115, 0.025, 0.054],
        [0.145, 0.018, 0.036],
        [0.155, 0, 0],
      ],
      { n: 20, sub: 3, col: BCD, b: 1, mat: "cloth" },
    );
    // Crisp dark jacket welt / edge trim on pocket.
    tube(
      Array.from({ length: 12 }, (_, i) => {
        const t = i / 11;
        return [s * 0.171, 0.088 + t * 0.115, -0.02 + t * 0.01];
      }),
      0.0044,
      DARK,
      () => [1, 1, 1, 0, 0],
      8,
    );
    // Sculpted jacket front panel seated FLUSH against the chest (cloth, so it never floats on inflate).
    loft(
      [s * 0.095, 0.13, -0.074],
      EY,
      EX,
      EZ,
      [
        [0, 0, 0],
        [0.014, 0.032, 0.012],
        [0.055, 0.042, 0.018],
        [0.135, 0.042, 0.02],
        [0.2, 0.036, 0.017],
        [0.24, 0.022, 0.011],
        [0.255, 0, 0],
      ],
      { n: 20, sub: 3, col: BCD_SOFT, b: 1, mat: "cloth" },
    );
    // Crisp dark front edge welt along inner front panel border.
    tube(
      Array.from({ length: 12 }, (_, i) => {
        const t = i / 11;
        return [
          s * 0.066,
          0.145 + t * 0.22,
          -0.094 - 0.006 * Math.sin(t * Math.PI),
        ];
      }),
      0.0044,
      DARK,
      () => [1, 1, 1, 0, 0],
      8,
    );
    // Sculpted shoulder strap curving snugly over shoulder and flush down front chest panel to cummerbund.
    const spPts = Array.from({ length: 24 }, (_, i) =>
      cr(
        [
          [s * 0.086, 0.43, 0.106],
          [s * 0.104, 0.498, 0.038],
          [s * 0.11, 0.468, -0.064],
          [s * 0.1, 0.365, -0.106],
          [s * 0.098, 0.23, -0.102],
          [s * 0.1, 0.105, -0.084],
        ],
        i / 23,
      ),
    );
    strap(spPts, 0.036, 0.011, BCD, (t) => [
      1,
      0,
      ss(0.1, 0.85, 1 - t * 0.2),
      0,
      0,
    ]);
    // Quick-release shoulder strap buckle at mid-chest (bright metal, seated cleanly on strap).
    loft(
      [s * 0.098, 0.245, -0.112],
      EY,
      EX,
      EZ,
      [
        [0, 0, 0],
        [0.005, 0.031, 0.01],
        [0.042, 0.031, 0.01],
        [0.046, 0, 0],
      ],
      { n: 12, sub: 2, col: [0.58, 0.62, 0.64], b: 1, mat: "gloss" },
    );
    // Prominent metal D-ring on upper chest shoulder strap (two total).
    const dy = 0.358,
      dz = -0.114,
      dx = s * 0.1;
    tube(
      Array.from({ length: 13 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return [dx + Math.cos(a) * 0.02, dy + Math.sin(a) * 0.02, dz - 0.005];
      }),
      0.005,
      [0.62, 0.66, 0.68],
      () => [1, 1, 1, 0, 0],
      8,
      "gloss",
    );
  }
  // Broad wrap-around waist cummerbund + bright framed front buckle.
  const beltPts = Array.from({ length: 33 }, (_, i) => {
    const a = (i / 32) * Math.PI * 2;
    const x = Math.sin(a) * 0.128;
    const z = Math.cos(a) * 0.084 + 0.008;
    return [x, 0.092, z] as Vec3;
  });
  strap(beltPts, 0.042, 0.011, BCD, () => [0, 1, 0.55, 0, 0]);
  // Dark upper/lower cummerbund edge trim for clear jacket separation.
  for (const dy of [-0.04, 0.04]) {
    const trimPts = Array.from({ length: 33 }, (_, i) => {
      const a = (i / 32) * Math.PI * 2;
      return [
        Math.sin(a) * 0.132,
        0.092 + dy,
        Math.cos(a) * 0.088 + 0.008,
      ] as Vec3;
    });
    tube(trimPts, 0.0038, DARK, () => [0, 1, 0.55, 0, 0], 6);
  }
  // Front waist buckle with metal latch.
  loft(
    [-0.038, 0.092, -0.084],
    EX,
    EY,
    EZ,
    [
      [0, 0, 0],
      [0.006, 0.026, 0.011],
      [0.038, 0.028, 0.012],
      [0.07, 0.026, 0.011],
      [0.076, 0, 0],
    ],
    { n: 16, sub: 2, col: METAL, b: 0, mat: "gloss" },
  );
  // Horizontal chest strap across sternum (seated snug across front panels).
  const chestPts = Array.from({ length: 13 }, (_, i) =>
    cr(
      [
        [-0.1, 0.335, -0.108],
        [-0.036, 0.335, -0.122],
        [0.036, 0.335, -0.122],
        [0.1, 0.335, -0.108],
      ],
      i / 12,
    ),
  );
  strap(chestPts, 0.019, 0.007, BCD_SOFT, () => [1, 1, 1, 0, 0]);
  // Sternum clip buckle.
  loft(
    [-0.026, 0.335, -0.128],
    EX,
    EY,
    EZ,
    [
      [0, 0, 0],
      [0.005, 0.02, 0.008],
      [0.047, 0.02, 0.008],
      [0.052, 0, 0],
    ],
    { n: 12, sub: 2, col: [0.62, 0.66, 0.68], b: 1, mat: "gloss" },
  );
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
    [0.108, 0.275, -0.118],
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
          [0.18, 0.285, -0.09],
          [0.118, 0.275, -0.126],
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
    [-0.17, 0.155, -0.056],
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
    [-0.17, 0.188, -0.068],
    [0, 0, -1],
    EX,
    EY,
    [
      [0, 0, 0],
      [0.002, 0.016, 0.016],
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
          [-0.205, 0.33, 0.05],
          [-0.2, 0.21, -0.015],
          [-0.174, 0.155, -0.056],
        ],
        i / 27,
      ),
    ),
    0.0048,
    DARK,
    () => [1, 1, 1, 0, 0],
    8,
  );

  // Corrugated hose + power inflator + LP hose (bone 1 -> bone 13).
  const infAt = BN[13];
  // Ribbed corrugated inflator hose (~3.5 cm diameter with ribs) from left shoulder elbow to inflator head (bone 13).
  // Slightly lighter charcoal so corrugation ribs read clearly against the dark wetsuit.
  tube(
    Array.from({ length: 73 }, (_, i) =>
      cr(
        [
          [-0.098, 0.468, 0.064],
          [-0.122, 0.508, 0.008],
          [-0.138, 0.468, -0.092],
          [-0.132, 0.405, -0.138],
          [infAt[0], infAt[1] + 0.028, infAt[2]],
        ],
        i / 72,
      ),
    ),
    0.0175,
    [0.062, 0.068, 0.082],
    (t) => [1, 13, 1 - ss(0.28, 0.94, t), 0, 0],
    16,
    "cloth",
    () => 0,
    24,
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
  // Power inflator head body (bone 13), clearly readable inside the closed left hand at swimming distance.
  loft(
    [infAt[0], infAt[1] + 0.05, infAt[2]],
    [0, -1, 0],
    EX,
    EZ,
    [
      [0, 0, 0],
      [0.01, 0.021, 0.021],
      [0.028, 0.029, 0.03],
      [0.072, 0.029, 0.03],
      [0.09, 0.021, 0.021],
      [0.098, 0, 0],
    ],
    { n: 20, sub: 2, col: BCD_SOFT, b: 13, mat: "gloss" },
  );
  // Inflate button (accent-coloured button on outer side of inflator head).
  loft(
    [infAt[0] - 0.022, infAt[1] - 0.004, infAt[2] - 0.004],
    [-1, 0, 0],
    EY,
    EZ,
    [
      [0, 0, 0],
      [0.004, 0.01, 0.01],
      [0.011, 0.0095, 0.0095],
      [0.014, 0, 0],
    ],
    { n: 12, sub: 1, col: ACC, b: 13, mat: "gloss" },
  );
  // Deflate / oral exhaust button (larger bright-metal button facing forward/up).
  loft(
    [infAt[0], infAt[1] - 0.012, infAt[2] - 0.025],
    [0, 0, -1],
    EX,
    EY,
    [
      [0, 0, 0],
      [0.004, 0.012, 0.012],
      [0.011, 0.011, 0.011],
      [0.014, 0, 0],
    ],
    { n: 12, sub: 1, col: [0.62, 0.66, 0.68], b: 13, mat: "gloss" },
  );
  // Low-pressure (LP) hose tucked neatly alongside the corrugated hose.
  tube(
    Array.from({ length: 29 }, (_, i) =>
      cr(
        [
          [-0.022, firstStageY + 0.004, firstStageZ],
          [-0.095, 0.54, 0.115],
          [-0.145, 0.5, 0.01],
          [-0.135, 0.425, -0.088],
          [infAt[0] + 0.01, infAt[1] + 0.014, infAt[2] + 0.014],
        ],
        i / 28,
      ),
    ),
    0.0062,
    DARK,
    (t) => [1, 13, 1 - ss(0.35, 0.95, t), 0, 0],
    10,
  );
  // Torch, resting along the right hand (excluded for buddies, as before).
  const torchAt = V.length / 15,
    D = FA,
    a = arms[1],
    h0 = add(add(a.w, D, 0.02), norm([0, -0.62, -0.72]), 0.024),
    u = norm(cross(D, EX)),
    v = norm(cross(D, u));
  loft(
    h0,
    D,
    u,
    v,
    [
      [0, 0, 0],
      [0.002, 0.009, 0.009],
      [0.01, 0.0125, 0.0125],
      [0.06, 0.0125, 0.0125],
      [0.105, 0.013, 0.013],
      [0.12, 0.02, 0.02],
      [0.14, 0.0225, 0.0225],
      [0.146, 0.0215, 0.0215],
    ],
    { n: 24, col: GREY, b: 12, mat: "gloss" },
  );
  loft(
    h0,
    D,
    u,
    v,
    [
      [0.1455, 0.0205, 0.0205],
      [0.147, 0.012, 0.012],
      [0.1475, 0, 0],
    ],
    { n: 24, sub: 2, col: [3, 3, 3], b: 12 },
  );
  // Dedicated camera-local first-person forearm sleeve + ONE smooth connected SDF gloved hand
  // (knuckles seamlessly blended into palm, 4 curled fingers wrapped around the slim inflator,
  // thumb reaching the button), navy wetsuit with coral stripe, and 3 cm ribbed corrugated hose
  // exiting cleanly off the bottom-left edge of the viewport.
  const fpViewAt = V.length / 15;
  {
    const suitNavy = [0.036, 0.03, 0.105];
    const gloveNavy = [0.026, 0.028, 0.068];
    const infBot: Vec3 = [-0.265, -0.228, 0.448];
    const infAxis = norm([0.12, 0.94, 0.32]);

    // One smooth SDF combining forearm sleeve -> wrist -> palm -> 4 curled fingers -> thumb.
    const fpArm = limb(
      [-0.46, -0.56, 0.2],
      [-0.315, -0.258, 0.4],
      [0.044, 0.04, 0.035, 0.031],
    );
    const fpPalm = ell([-0.288, -0.214, 0.422], [0.034, 0.044, 0.022]);
    const fpFingers = [-0.026, -0.009, 0.008, 0.025].map((dy, fi) => {
      const r = 0.0098 - fi * 0.0005;
      return limb(
        [-0.278, -0.205 + dy, 0.425],
        [-0.244, -0.202 + dy, 0.448],
        [r, r * 0.92, r * 0.82],
      );
    });
    const fpTips = [-0.026, -0.009, 0.008, 0.025].map((dy, fi) => {
      const r = 0.0082 - fi * 0.0004;
      return limb(
        [-0.244, -0.202 + dy, 0.448],
        [-0.248, -0.202 + dy, 0.474],
        [r, r * 0.88, r * 0.72],
      );
    });
    const fpThumb = limb(
      [-0.294, -0.214, 0.415],
      [-0.258, -0.172, 0.438],
      [0.012, 0.0105, 0.009],
    );
    const fpField = (q: Vec) => {
      let d = sm(fpArm(q), fpPalm(q), 0.028);
      for (let i = 0; i < 4; i++) {
        const fg = sm(fpFingers[i](q), fpTips[i](q), 0.01);
        d = sm(d, fg, 0.012);
      }
      return sm(d, fpThumb(q), 0.016);
    };
    const fpSurf = poly(fpField, [-0.51, -0.58, 0.16], [56, 76, 62], 0.0065);
    emit(fpSurf, (q: Vec) => {
      const y = q[1];
      // Wetsuit navy sleeve below wrist (-0.236), darker glove above; coral accent stripe along outer sleeve & cuff.
      const sleeve = y < -0.234;
      const cuff = Math.abs(y + 0.242) < 0.011;
      const stripe = sleeve && q[0] < -0.33 - (y + 0.33) * 0.5 && q[2] > 0.22;
      return {
        col: cuff || stripe ? ACC : sleeve ? suitNavy : gloveNavy,
        w: on(1),
        m: 0,
      };
    });

    // Slim cylindrical power inflator held snugly inside the connected gloved hand.
    loft(
      infBot,
      infAxis,
      EX,
      EZ,
      [
        [0, 0, 0],
        [0.006, 0.015, 0.015],
        [0.018, 0.019, 0.02],
        [0.072, 0.019, 0.02],
        [0.088, 0.014, 0.014],
        [0.094, 0, 0],
      ],
      { n: 20, sub: 2, col: DARK, b: 1, mat: "gloss" },
    );
    // Coral inflate button (thumb presses here on Space).
    loft(
      [-0.256, -0.172, 0.442],
      [0, 0, -1],
      EX,
      EY,
      [
        [0, 0, 0],
        [0.003, 0.0085, 0.0085],
        [0.009, 0.008, 0.008],
        [0.011, 0, 0],
      ],
      { n: 12, sub: 1, col: ACC, b: 1, mat: "gloss" },
    );
    // Bright metal deflate / exhaust button (upper tip, raised on Ctrl).
    loft(
      [-0.254, -0.148, 0.456],
      [0, 0, -1],
      EX,
      EY,
      [
        [0, 0, 0],
        [0.003, 0.0095, 0.0095],
        [0.009, 0.009, 0.009],
        [0.011, 0, 0],
      ],
      { n: 12, sub: 1, col: [0.64, 0.68, 0.7], b: 1, mat: "gloss" },
    );
    // ~3 cm ribbed corrugated hose visibly leaving the inflator bottom, angling left, and exiting bottom-left screen edge.
    tube(
      Array.from({ length: 57 }, (_, i) =>
        cr(
          [
            infBot,
            [-0.298, -0.278, 0.425],
            [-0.365, -0.345, 0.365],
            [-0.445, -0.45, 0.27],
          ],
          i / 56,
        ),
      ),
      0.0165,
      [0.062, 0.068, 0.082],
      () => [1, 1, 1, 0, 0],
      16,
      "cloth",
      () => 0,
      24,
    );
    // Thin LP hose running alongside corrugated hose off the bottom-left edge.
    tube(
      Array.from({ length: 24 }, (_, i) =>
        cr(
          [
            [-0.25, -0.222, 0.45],
            [-0.284, -0.278, 0.415],
            [-0.35, -0.345, 0.355],
            [-0.43, -0.45, 0.262],
          ],
          i / 23,
        ),
      ),
      0.0052,
      DARK,
      () => [1, 1, 1, 0, 0],
      8,
    );
  }
  const fpViewEnd = V.length / 15;

  return {
    v: new Float32Array(V),
    tip: add(h0, D, 0.16),
    torchAt,
    fpViewAt,
    fpViewEnd,
  };
}
