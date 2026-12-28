// Things on a wreck that must be known by their shape from a few metres off: aircraft parts in a hold, a ship's
// telegraph, a compressor. The skin of an old wreck is drawn in 0.17 m cells and melts anything this thin, so
// these are thin sheets and rods of their own, drawn as they are. All of it is placed by noise, not by the
// random stream.
import { hypot2 } from "../maths/hypot";
import type { Wreck } from "../config/parse";
import { vn } from "../maths/noise";
import { add, cross, len, norm, sub } from "../maths/vec";
import type { Vec3 } from "../maths/types";
import { rods } from "./rods";
import type { Tube } from "./wreck";

type Part = NonNullable<Wreck["parts"]>[number];

/** Surface tones, as the edge number of a corner: see shaders/terrain. */
const DARK = 3,
  ALLOY = 4,
  BRASS = 5,
  SILT = 6,
  // The Lady's paint.
  PORCELAIN = 7,
  CRIMSON = 8;

export const CRISP_KINDS = [
  "fuselage",
  "wing",
  "tailplane",
  "aero-engine",
  "fuel-drum",
  "panel",
  "silt",
  "telegraph",
  "r2d2",
  "lady",
  "jeep",
] as const;

export interface Frame {
  o: Vec3;
  ex: Vec3;
  ey: Vec3;
  ez: Vec3;
}

export interface Crisp {
  /** Position, unit normal and tone of every corner of every triangle, seven numbers each. */
  v: number[];
  /** Unseen round stand-ins that a diver bumps into. */
  stops: Tube[];
}

/** Turns a by deg in the plane from a towards b. */
const turned = (a: Vec3, b: Vec3, deg: number): [Vec3, Vec3] => {
  const c = Math.cos((deg * Math.PI) / 180),
    s = Math.sin((deg * Math.PI) / 180);
  return [
    norm([a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s]),
    norm([b[0] * c - a[0] * s, b[1] * c - a[1] * s, b[2] * c - a[2] * s]),
  ];
};

/** Without `drawn` only its stand-ins are made. */
export function crispPart(p: Part, base: Frame, drawn = true): Crisp {
  const out: Crisp = { v: [], stops: [] };
  // `heading` turns it on the spot; `tilt` rolls it over about its own length.
  const [fwd, right] = turned(base.ex, base.ez, p.heading ?? 0),
    [up, across] = turned(base.ey, right, p.tilt ?? 0),
    fr: Frame = { o: base.o, ex: fwd, ey: up, ez: across };
  const at = (l: number, u: number, v: number): Vec3 =>
    add(add(add(fr.o, fr.ex, l), fr.ey, u), fr.ez, v);

  /**
   * A thin sheet over a grid: where it is, from two numbers 0 to 1, and where it has been eaten through. Its
   * edges, round the outline and round every hole, are closed.
   */
  function sheet(
    nu: number,
    nv: number,
    where: (u: number, v: number) => Vec3,
    hole: (u: number, v: number) => boolean,
    tone: number,
    thick = 0.035,
    // what lies on a floor is never seen from below
    sides = [1, -1],
  ) {
    if (!drawn) return;
    const has = (i: number, j: number) =>
      i >= 0 &&
      j >= 0 &&
      i < nu &&
      j < nv &&
      !hole((i + 0.5) / nu, (j + 0.5) / nv);
    const points: Vec3[] = [],
      normals: Vec3[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          v = j / nv,
          q = where(u, v),
          du = sub(
            where(Math.min(1, u + 1e-3), v),
            where(Math.max(0, u - 1e-3), v),
          ),
          dv = sub(
            where(u, Math.min(1, v + 1e-3)),
            where(u, Math.max(0, v - 1e-3)),
          ),
          n = cross(du, dv);
        normals.push(len(n) > 1e-12 ? norm(n) : fr.ey);
        points.push(q);
      }
    const id = (i: number, j: number) => i + j * (nu + 1);
    const push = (q: Vec3, n: Vec3) => out.v.push(...q, ...n, tone);
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        if (!has(i, j)) continue;
        const c = [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)];
        for (const side of sides)
          for (const k of [0, 1, 2, 0, 2, 3]) {
            const n = normals[c[k]],
              facing: Vec3 = [n[0] * side, n[1] * side, n[2] * side];
            push(add(points[c[k]], facing, thick / 2), facing);
          }
        if (sides.length < 2) continue;
        for (const [a, b, di, dj] of [
          [0, 1, 0, -1],
          [1, 2, 1, 0],
          [2, 3, 0, 1],
          [3, 0, -1, 0],
        ]) {
          if (has(i + di, j + dj)) continue;
          const q = [
              add(points[c[a]], normals[c[a]], thick / 2),
              add(points[c[b]], normals[c[b]], thick / 2),
              add(points[c[b]], normals[c[b]], -thick / 2),
              add(points[c[a]], normals[c[a]], -thick / 2),
            ],
            n = norm(cross(sub(q[1], q[0]), normals[c[a]]));
          for (const k of [0, 1, 2, 0, 2, 3]) push(q[k], n);
        }
      }
  }

  /** A rod through the points, closed at both ends. */
  function rod(path: Vec3[], radius: number, tone: number, sides = 8) {
    if (!drawn) return;
    const m = rods();
    for (let i = 1; i < path.length; i++) {
      m.tube(path[i - 1], path[i], radius, radius, sides, tone);
      m.ball(path[i], radius, 0.5, tone);
    }
    m.ball(path[0], radius, 0.5, tone);
    for (const x of m.v) out.v.push(x);
  }

  /** A ring in the plane of a and b round `c`. */
  const ring = (c: Vec3, a: Vec3, b: Vec3, ra: number, rb: number, n = 28) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const t = (i / n) * 6.2832;
      return add(add(c, a, ra * Math.cos(t)), b, rb * Math.sin(t));
    });

  /** A flat disc, or a ring of one, facing across a and b. */
  function disc(
    c: Vec3,
    a: Vec3,
    b: Vec3,
    radius: number,
    tone: number,
    inner = 0,
    thick = 0.04,
  ) {
    sheet(
      28,
      Math.max(2, Math.ceil((radius - inner) / 0.12)),
      (u, v) => {
        const t = u * 6.2832,
          r = inner + (radius - inner) * v;
        return add(add(c, a, r * Math.cos(t)), b, r * Math.sin(t));
      },
      () => false,
      tone,
      thick,
    );
  }

  const stop = (a: Vec3, b: Vec3, radius: number) =>
    out.stops.push({ id: p.id, a, b, radius, solid: radius });

  switch (p.kind) {
    case "fuselage": {
      // The cockpit length of an A6M Zero's fuselage: oval, tapering aft, open at the front, torn off aft.
      const [long, wide, tall] = p.size ?? [3.4, 1.2, 1.45],
        axis = tall / 2;
      /** u aft along it, t round it from the top. */
      const skin = (u: number, t: number, inset = 0): Vec3 => {
        const k = 1 - 0.28 * u * u;
        return at(
          long / 2 - u * long,
          axis + (tall / 2 - inset) * k * Math.cos(t),
          (wide / 2 - inset) * k * Math.sin(t),
        );
      };
      const cockpit = (x: number, t: number) =>
        x > 0.24 && x < 0.66 && Math.abs(t) < 0.78;
      sheet(
        Math.ceil(long / 0.07),
        96,
        (u, v) => skin(u, (v - 0.5) * 6.2832),
        (u, v) => {
          const t = (v - 0.5) * 6.2832,
            round = t * (tall / 2);
          if (cockpit(u, t)) return true;
          // the torn after end
          if (u > 0.93 - 0.1 * Math.abs(vn(v * 23, 3, 1))) return true;
          // a row of square openings along each side, and a smaller one under it
          const x = (u * long) % 0.42;
          if (
            u > 0.1 &&
            u < 0.86 &&
            x > 0.07 &&
            x < 0.36 &&
            Math.abs(Math.abs(t) - 1.5) * (tall / 2) < 0.15
          )
            return true;
          if (
            u > 0.2 &&
            u < 0.8 &&
            hypot2(
              (((u * long) % 0.55) - 0.27) / 0.08,
              (Math.abs(round) - 1.5) / 0.08,
            ) < 1
          )
            return true;
          return vn(u * long * 2.6, t * 2, 8) > 0.55;
        },
        ALLOY,
      );
      // Frames and stringers, seen through the openings.
      for (const u of [0.01, 0.24, 0.66, 0.85])
        rod(
          Array.from({ length: 33 }, (_, i) => {
            const t = (i / 32) * 6.2832 - 3.1416;
            return cockpit(u + 0.01, t) || cockpit(u - 0.01, t)
              ? skin(u, t > 0 ? 0.8 : -0.8, 0.04)
              : skin(u, t, 0.04);
          }),
          0.035,
          ALLOY,
          6,
        );
      for (const t of [-2.4, -1.15, 1.15, 2.4])
        rod(
          [0, 0.25, 0.5, 0.75, 0.92].map((u) => skin(u, t, 0.04)),
          0.022,
          ALLOY,
          5,
        );
      // The cockpit's raised sill, the windscreen frame and the hoop behind the pilot.
      for (const side of [-0.8, 0.8])
        rod(
          [0.24, 0.38, 0.52, 0.66].map((u) => skin(u, side)),
          0.04,
          BRASS,
        );
      for (const u of [0.26, 0.63])
        rod(
          Array.from({ length: 11 }, (_, i) => {
            const t = -0.8 + 0.16 * i;
            return add(skin(u, t), fr.ey, 0.3 * Math.cos((t * Math.PI) / 1.6));
          }),
          0.03,
          BRASS,
        );
      // The seat back, a plate drilled with round holes, and the stick and instruments ahead of it.
      const seat = long / 2 - 0.55 * long;
      sheet(
        14,
        18,
        (u, v) => at(seat - 0.12 * v, axis - 0.45 + 0.85 * v, (u - 0.5) * 0.5),
        (u, v) => hypot2(((u * 3) % 1) - 0.5, ((v * 5) % 1) - 0.5) < 0.28,
        BRASS,
      );
      disc(at(long / 2 - 0.28 * long, axis + 0.08, 0), fr.ez, fr.ey, 0.3, DARK);
      for (const [y, z] of [
        [0.18, -0.12],
        [0.18, 0.12],
        [0, 0],
      ])
        disc(
          at(long / 2 - 0.29 * long, axis + y, z),
          fr.ez,
          fr.ey,
          0.08,
          BRASS,
          0.05,
        );
      rod(
        [at(seat + 0.4, axis - 0.45, 0), at(seat + 0.34, axis - 0.02, 0.03)],
        0.028,
        DARK,
      );
      disc(
        at(long / 2, axis, 0),
        fr.ez,
        fr.ey,
        Math.min(wide, tall) / 2,
        ALLOY,
        Math.min(wide, tall) / 2 - 0.16,
      );
      stop(at(long / 2 - 0.3, axis, 0), at(-long / 2 + 0.4, axis, 0), wide / 2);
      break;
    }
    case "wing": {
      // One wing off its root, lying flat: straight taper to a rounded tip, its skin open over the ribs.
      const [span, chord, thick] = p.size ?? [5.4, 2.2, 0.26];
      const lead = (s: number) => chord / 2 - 0.3 * chord * s,
        trail = (s: number) => -chord / 2 + 0.12 * chord * s,
        round = (s: number) =>
          s < 0.78 ? 1 : Math.sqrt(Math.max(0, 1 - ((s - 0.78) / 0.22) ** 2));
      const skin = (s: number, c: number, side: number): Vec3 => {
        const mid = (lead(s) + trail(s)) / 2,
          half = ((lead(s) - trail(s)) / 2) * round(s);
        return at(
          mid + half * (2 * c - 1),
          thick / 2 +
            side *
              (thick / 2) *
              (1 - 0.6 * s) *
              Math.sin(Math.PI * (0.06 + 0.88 * c)),
          (s - 0.5) * span,
        );
      };
      const nu = Math.ceil(span / 0.07);
      sheet(
        nu,
        36,
        (s, c) => skin(s, c, 1),
        (s, c) => {
          const x = (s * span) % 0.36,
            row = (c * 4) % 1;
          // rows of square openings, and one place where the skin has gone to the bare ribs
          if (
            s > 0.08 &&
            s < 0.82 &&
            c > 0.22 &&
            c < 0.78 &&
            x > 0.06 &&
            x < 0.29 &&
            row > 0.2 &&
            row < 0.8
          )
            return true;
          if (s > 0.56 && s < 0.77 && c > 0.3 && c < 0.72) return x > 0.05;
          return s < 0.03 + 0.05 * Math.abs(vn(c * 19, 2, 5));
        },
        ALLOY,
        0.03,
      );
      sheet(
        nu / 2,
        14,
        (s, c) => skin(s, c, -1),
        () => false,
        DARK,
        0.03,
      );
      const spar = (c: number, side: number) =>
        Array.from({ length: 9 }, (_, i) =>
          skin((i / 8) * 0.97, c, side * 0.6),
        );
      for (const c of [0.3, 0.7]) rod(spar(c, 1), 0.028, BRASS, 5);
      for (let s = 0.08; s < 0.9; s += 0.36 / span)
        rod(
          [0.04, 0.25, 0.5, 0.75, 0.96].map((c) => skin(s, c, 0.55)),
          0.018,
          BRASS,
          5,
        );
      for (const c of [0, 1])
        rod(
          Array.from({ length: 17 }, (_, i) => skin(i / 16, c, 0)),
          0.035,
          ALLOY,
        );
      stop(
        at(0, thick / 2, -span / 2 + 0.4),
        at(0, thick / 2, span / 2 - 0.6),
        0.3,
      );
      break;
    }
    case "tailplane": {
      // The after end of the fuselage with its tall rounded fin and both tailplanes.
      const [long, , tall] = p.size ?? [3.2, 3.6, 2],
        r0 = 0.5,
        axis = r0;
      const radius = (u: number) => r0 * (1 - 0.78 * u);
      sheet(
        Math.ceil(long / 0.07),
        64,
        (u, v) => {
          const t = v * 6.2832;
          return at(
            long / 2 - u * long,
            axis + radius(u) * Math.cos(t) * 1.1,
            radius(u) * Math.sin(t) * 0.82,
          );
        },
        (u, v) => {
          if (u < 0.05 + 0.08 * Math.abs(vn(v * 21, 4, 2))) return true;
          const side = Math.abs(v - 0.25) < 0.08 || Math.abs(v - 0.75) < 0.08;
          return side && ((u > 0.17 && u < 0.3) || (u > 0.34 && u < 0.47));
        },
        ALLOY,
      );
      const root = -long / 2 + 1.5,
        fin = tall - axis - 0.2;
      // The fin, in the upright plane: its front edge curves back to a round top.
      sheet(
        48,
        48,
        (u, v) => {
          const front = root + 0.35 - 1.05 * v ** 2.2,
            back = -long / 2 - 0.12 + 0.12 * v ** 3;
          return at(front + (back - front) * u, axis + 0.2 + fin * v, 0);
        },
        (u, v) =>
          (u > 0.86 && Math.abs(v - 0.34) < 0.035) ||
          hypot2((u - 0.45) * 0.9, v - 0.55) < 0.055 ||
          vn(u * 7, v * 7, 3) > 0.62,
        BRASS,
        0.05,
      );
      rod(
        Array.from({ length: 13 }, (_, i) => {
          const v = i / 12;
          return at(root + 0.35 - 1.05 * v ** 2.2, axis + 0.2 + fin * v, 0);
        }),
        0.04,
        BRASS,
      );
      for (const side of [-1, 1])
        sheet(
          24,
          32,
          (u, v) => {
            const s = side < 0 ? 1 - v : v,
              k = Math.sqrt(Math.max(0, 1 - s ** 3)),
              mid = -long / 2 + 0.55 - 0.25 * s;
            return at(
              mid + (u - 0.5) * 1.1 * k,
              axis + 0.04,
              side * (0.12 + 1.6 * s),
            );
          },
          (u, v) => vn(u * 6 + side, v * 9, 5) > 0.6,
          ALLOY,
          0.05,
        );
      stop(at(long / 2 - 0.4, axis, 0), at(-long / 2 + 0.2, axis, 0), 0.4);
      stop(
        at(-long / 2 + 0.5, axis, 0),
        at(-long / 2 + 0.3, tall - 0.3, 0),
        0.25,
      );
      break;
    }
    case "aero-engine": {
      // A fourteen-cylinder radial on its mount, its propeller bent, part of the cowling still round it.
      const R = (p.size?.[0] ?? 1.2) / 2,
        c = at(0, R, 0);
      for (let k = 0; k < 14; k++) {
        const t = (k / 14) * 6.2832,
          out_ = add(add([0, 0, 0], fr.ey, Math.cos(t)), fr.ez, Math.sin(t)),
          x = k % 2 ? 0.1 : -0.1,
          root = add(add(c, fr.ex, x), out_, 0.16),
          tip = add(add(c, fr.ex, x), out_, R * 0.9);
        rod([root, tip], 0.065, DARK);
        for (let f = 0.3; f < 0.9; f += 0.14) {
          const m = add(root, sub(tip, root), f);
          rod(
            ring(m, fr.ex, norm(cross(out_, fr.ex)), 0.095, 0.095, 10),
            0.012,
            ALLOY,
            4,
          );
        }
        rod([add(c, fr.ex, 0.22), add(tip, fr.ex, 0.05)], 0.018, BRASS, 5);
      }
      rod([add(c, fr.ex, -0.3), add(c, fr.ex, 0.4)], 0.17, ALLOY, 14);
      rod([add(c, fr.ex, 0.4), add(c, fr.ex, 0.62)], 0.09, BRASS, 12);
      sheet(
        72,
        12,
        (u, v) => {
          const t = u * 6.2832;
          return add(
            add(
              add(c, fr.ex, -0.35 + 0.55 * v),
              fr.ey,
              (R + 0.07) * Math.cos(t),
            ),
            fr.ez,
            (R + 0.07) * Math.sin(t),
          );
        },
        (u, v) => (u > 0.02 && u < 0.3) || vn(u * 19, v * 3, 6) > 0.45,
        ALLOY,
      );
      for (let blade = 0; blade < 3; blade++) {
        const t = blade * 2.094 + 0.3,
          out_ = add(add([0, 0, 0], fr.ey, Math.cos(t)), fr.ez, Math.sin(t)),
          side = norm(cross(out_, fr.ex));
        sheet(
          8,
          16,
          (u, v) => {
            const wide = 0.2 * Math.sin(Math.PI * (0.12 + 0.8 * v)),
              bend = -0.45 * v * v;
            return add(
              add(add(c, out_, 0.12 + 1.25 * v), side, (u - 0.5) * wide),
              fr.ex,
              0.5 + bend,
            );
          },
          () => false,
          BRASS,
          0.03,
        );
      }
      stop(add(c, fr.ex, -0.2), add(c, fr.ex, 0.3), R);
      break;
    }
    case "fuel-drum": {
      // A 200 litre drum, its ends sunk inside their rims; one end of some has rusted out.
      const R = (p.size?.[0] ?? 0.6) / 2,
        tall = p.size?.[2] ?? 0.9,
        foot = R * Math.abs(Math.sin(((p.tilt ?? 0) * Math.PI) / 180)),
        o = at(0, foot, 0),
        on = (h: number) => add(o, fr.ey, h);
      sheet(
        36,
        16,
        (u, v) => {
          const t = u * 6.2832;
          return add(
            add(on(tall * v), fr.ex, R * Math.cos(t)),
            fr.ez,
            R * Math.sin(t),
          );
        },
        (u, v) => vn(u * 14 + p.id.length, v * 6, o[0]) > 0.6,
        ALLOY,
        0.025,
      );
      for (const h of [0, 0.34, 0.66, 1])
        rod(
          ring(on(tall * h), fr.ex, fr.ez, R + 0.012, R + 0.012),
          0.022,
          BRASS,
          5,
        );
      disc(on(0.04), fr.ex, fr.ez, R, ALLOY);
      if (vn(o[0] * 3, o[2] * 3, 1) < 0.2)
        disc(on(tall - 0.05), fr.ex, fr.ez, R, ALLOY);
      stop(on(R * 0.6), on(tall - R * 0.6), R);
      break;
    }
    case "panel": {
      // A loose sheet of aircraft skin, bent, with its lightening holes.
      const [long, wide] = p.size ?? [1.6, 1];
      sheet(
        Math.ceil(long / 0.06),
        Math.ceil(wide / 0.06),
        (u, v) =>
          at(
            (u - 0.5) * long,
            0.06 + 0.3 * (v - 0.5) ** 2 * wide + 0.1 * u,
            (v - 0.5) * wide,
          ),
        (u, v) =>
          hypot2(((u * long) % 0.34) - 0.17, ((v * wide) % 0.34) - 0.17) <
            0.09 || vn(u * long * 2 + p.id.length, v * wide * 2, 4) > 0.45,
        ALLOY,
        0.025,
      );
      break;
    }
    case "silt": {
      // The fine pale silt and small debris that lie over the floor of a hold, sloping away at its edges.
      const [long, wide, deep] = p.size ?? [10, 10, 0.3];
      sheet(
        Math.ceil(long / 0.34),
        Math.ceil(wide / 0.34),
        (u, v) => {
          const l = (u - 0.5) * long,
            z = (v - 0.5) * wide,
            rim = Math.min(1, 5 * Math.min(u, 1 - u, v, 1 - v));
          return at(
            l,
            rim *
              (deep +
                0.18 * vn(l * 0.6, z * 0.6, 2) +
                0.09 * Math.abs(vn(l * 2.7, z * 2.7, 7))),
            z,
          );
        },
        () => false,
        SILT,
        0.02,
        [-1],
      );
      break;
    }
    case "telegraph": {
      // A ship's telegraph: a post, the broad round dial on top facing along the ship, and its lever over it.
      const tall = p.size?.[2] ?? 1.5,
        R = tall * 0.25,
        hub = tall - R - 0.25,
        c = at(0, hub, 0);
      rod([at(0, 0, 0), at(0, hub - R, 0)], 0.085, BRASS, 12);
      rod(ring(at(0, 0.04, 0), fr.ex, fr.ez, 0.17, 0.17), 0.045, BRASS);
      rod(ring(at(0, hub - R - 0.04, 0), fr.ex, fr.ez, 0.1, 0.1), 0.03, BRASS);
      for (const face of [-0.1, 0.1]) {
        const m = add(c, fr.ex, face);
        disc(m, fr.ez, fr.ey, R, BRASS);
        rod(ring(m, fr.ez, fr.ey, R, R, 40), 0.04, BRASS);
        rod(
          ring(add(m, fr.ex, face * 0.2), fr.ez, fr.ey, R * 0.62, R * 0.62),
          0.012,
          DARK,
          5,
        );
        for (let k = 0; k < 10; k++) {
          const t = (k / 10) * 6.2832,
            dir = add(add([0, 0, 0], fr.ez, Math.cos(t)), fr.ey, Math.sin(t)),
            proud = add(m, fr.ex, face * 0.25);
          rod(
            [add(proud, dir, R * 0.62), add(proud, dir, R * 0.94)],
            0.01,
            DARK,
            5,
          );
        }
        const q = add(c, fr.ex, face * 1.5);
        for (const z of [-0.05, 0.05])
          rod(
            [add(q, fr.ez, z), add(add(q, fr.ez, z * 0.5), fr.ey, R + 0.05)],
            0.022,
            BRASS,
          );
        rod(
          [
            add(add(q, fr.ey, R + 0.05), fr.ex, -face * 0.5),
            add(add(c, fr.ey, R + 0.1), fr.ex, 0),
          ],
          0.022,
          BRASS,
        );
      }
      sheet(
        40,
        2,
        (u, v) => {
          const t = u * 6.2832;
          return add(
            add(add(c, fr.ex, -0.1 + 0.2 * v), fr.ez, R * Math.cos(t)),
            fr.ey,
            R * Math.sin(t),
          );
        },
        () => false,
        BRASS,
      );
      rod([add(c, fr.ey, R + 0.08), add(c, fr.ey, R + 0.5)], 0.045, BRASS, 10);
      stop(at(0, 0.1, 0), at(0, hub, 0), 0.25);
      break;
    }
    case "lady": {
      // "The Lady": a porcelain relief of a lady in a long red dress with a gold lattice front, standing before a
      // rearing white horse, in a square frame on the bulkhead. It faces forward and stands upright on the ship,
      // so with her on her side the lady lies level, as divers see her.
      const [wide, , tall] = p.size ?? [1.4, 0.25, 1.9],
        U = fr.ey,
        R: Vec3 = [-fr.ez[0], -fr.ez[1], -fr.ez[2]],
        N = fr.ex;
      /** x to the viewer's right and y up, in shares of the frame, and z out of the wall, m. */
      const on = (x: number, y: number, z = 0) =>
        add(add(add(fr.o, R, x * wide), U, y * tall), N, z + 0.14);
      /** A moulded shape, filled from its middle and swelling towards it by `round` m. */
      const shape = (
        points: [number, number][],
        tone: number,
        z: number,
        thick = 0.05,
        round = 0,
      ) => {
        const mid = points.reduce(
          (m, q) => [m[0] + q[0] / points.length, m[1] + q[1] / points.length],
          [0, 0],
        );
        const n = points.length;
        sheet(
          n * 3,
          8,
          (u, v) => {
            const t = Math.min(u * n, n - 1e-6),
              i = t | 0,
              a = points[i],
              b = points[(i + 1) % n],
              f = t - i;
            return on(
              mid[0] + (a[0] + (b[0] - a[0]) * f - mid[0]) * v,
              mid[1] + (a[1] + (b[1] - a[1]) * f - mid[1]) * v,
              z + round * Math.sqrt(Math.max(0, 1 - v * v)),
            );
          },
          () => false,
          tone,
          thick,
        );
      };
      const oval = (
        x: number,
        y: number,
        rx: number,
        ry: number,
        tone: number,
        z: number,
        thick = 0.07,
        round = Math.min(rx, ry) * 0.55,
      ) =>
        shape(
          Array.from({ length: 14 }, (_, i): [number, number] => [
            x + rx * Math.cos((i / 14) * 6.2832),
            y + ry * Math.sin((i / 14) * 6.2832),
          ]),
          tone,
          z,
          thick,
          round,
        );
      // The dark of the room behind, its edge broken, and the moulded frame in front of it.
      shape(
        Array.from({ length: 18 }, (_, i): [number, number] => {
          const t = (i / 18) * 6.2832,
            r = 0.92 + 0.22 * ((i * 7) % 5) * 0.25,
            c = Math.cos(t),
            s = Math.sin(t),
            k = r / Math.max(Math.abs(c), Math.abs(s));
          return [c * k, s * k * 0.9];
        }),
        DARK,
        -0.08,
      );
      for (const k of [0.5, 0.55])
        rod(
          [
            on(-k, -k, 0.05),
            on(k, -k, 0.05),
            on(k, k, 0.05),
            on(-k, k, 0.05),
            on(-k, -k, 0.05),
          ],
          0.045,
          BRASS,
        );
      // The horse, rearing behind her with its head to the upper left.
      oval(0.08, -0.08, 0.3, 0.17, PORCELAIN, 0.07, 0.13);
      oval(-0.14, -0.03, 0.14, 0.17, PORCELAIN, 0.08, 0.13);
      oval(0.28, -0.07, 0.13, 0.16, PORCELAIN, 0.08, 0.13);
      rod(
        [on(-0.17, 0, 0.1), on(-0.25, 0.16, 0.12), on(-0.27, 0.24, 0.13)],
        0.11,
        PORCELAIN,
      );
      rod(
        [on(-0.27, 0.25, 0.14), on(-0.36, 0.14, 0.15), on(-0.38, 0.09, 0.15)],
        0.065,
        PORCELAIN,
      );
      rod(
        [on(-0.24, 0.3, 0.19), on(-0.17, 0.2, 0.19), on(-0.13, 0.07, 0.17)],
        0.035,
        BRASS,
      );
      for (const x of [-0.27, -0.21])
        rod([on(x, 0.3, 0.13), on(x + 0.02, 0.36, 0.12)], 0.025, PORCELAIN);
      for (const leg of [
        [
          [-0.2, -0.08],
          [-0.34, -0.06],
          [-0.4, -0.18],
        ],
        [
          [-0.18, -0.15],
          [-0.28, -0.24],
          [-0.36, -0.3],
        ],
        [
          [0.22, -0.16],
          [0.3, -0.29],
          [0.24, -0.43],
        ],
        [
          [0.32, -0.12],
          [0.41, -0.26],
          [0.38, -0.4],
        ],
      ])
        rod(
          leg.map(([x, y]) => on(x, y, 0.09)),
          0.052,
          PORCELAIN,
        );
      // Its golden tail, curled.
      rod(
        [
          on(0.36, -0.02, 0.09),
          on(0.45, -0.09, 0.09),
          on(0.43, -0.22, 0.09),
          on(0.36, -0.25, 0.09),
          on(0.39, -0.33, 0.09),
          on(0.46, -0.31, 0.09),
        ],
        0.06,
        BRASS,
      );
      // Her long dress, with the gold lattice down its front.
      shape(
        [
          [-0.02, 0.19],
          [0.1, 0.19],
          [0.22, -0.45],
          [-0.14, -0.45],
        ],
        CRIMSON,
        0.19,
        0.11,
        0.07,
      );
      shape(
        [
          [0.015, 0.12],
          [0.065, 0.12],
          [0.11, -0.45],
          [-0.03, -0.45],
        ],
        BRASS,
        0.265,
        0.02,
        0.07,
      );
      for (let k = 0; k < 7; k++) {
        const y = 0.04 - k * 0.07;
        rod([on(-0.01, y, 0.34), on(0.09, y - 0.06, 0.34)], 0.008, CRIMSON, 5);
        rod([on(0.09, y, 0.34), on(-0.01, y - 0.06, 0.34)], 0.008, CRIMSON, 5);
      }
      // Ruff, face in its ring of hair, both arms and the two flowers.
      oval(0.04, 0.22, 0.13, 0.05, PORCELAIN, 0.25);
      oval(0.04, 0.32, 0.105, 0.105, BRASS, 0.22, 0.09);
      oval(0.04, 0.315, 0.065, 0.08, PORCELAIN, 0.27, 0.11);
      rod(
        [on(0.09, 0.14, 0.23), on(0.24, 0.11, 0.2), on(0.39, 0.21, 0.17)],
        0.042,
        CRIMSON,
      );
      rod(
        [on(-0.01, 0.14, 0.23), on(-0.11, 0.06, 0.24), on(-0.19, 0.12, 0.22)],
        0.038,
        CRIMSON,
      );
      for (const [x, y] of [
        [0.41, 0.24],
        [-0.2, 0.14],
      ])
        oval(x, y, 0.045, 0.038, PORCELAIN, 0.19);
      for (const [x, y] of [
        [0.31, 0.39],
        [-0.33, -0.39],
      ]) {
        for (let k = 0; k < 6; k++)
          oval(
            x + 0.055 * Math.cos(k * 1.047),
            y + 0.055 * Math.sin(k * 1.047),
            0.04,
            0.04,
            BRASS,
            0.14,
          );
        oval(x, y, 0.035, 0.035, CRIMSON, 0.18);
        rod([on(x, y - 0.06, 0.1), on(x + 0.05, y - 0.17, 0.08)], 0.015, BRASS);
      }
      stop(add(fr.o, U, -0.3), add(fr.o, U, 0.3), 0.3);
      break;
    }
    case "r2d2": {
      // The compressor divers call R2-D2: an upright cylinder with a domed head, two round gauges side by side
      // like eyes, looped pipes below them and a flywheel behind.
      const tall = p.size?.[2] ?? 1.9,
        R = (p.size?.[0] ?? 0.9) / 2,
        neck = tall - R;
      sheet(
        40,
        24,
        (u, v) => {
          const t = u * 6.2832,
            h = v * tall,
            r = h < neck ? R : Math.sqrt(Math.max(0, R * R - (h - neck) ** 2));
          return at(r * Math.cos(t), h, r * Math.sin(t));
        },
        () => false,
        BRASS,
      );
      for (const h of [0.08, neck * 0.55, neck - 0.1, neck + 0.06])
        rod(
          ring(at(0, h, 0), fr.ex, fr.ez, R + 0.015, R + 0.015),
          0.045,
          ALLOY,
        );
      for (let k = 0; k < 9; k++) {
        const t = (k / 9) * 6.2832;
        rod(
          [
            at(0.25 * Math.cos(t), tall - 0.12, 0.25 * Math.sin(t)),
            at(0.25 * Math.cos(t), tall + 0.02, 0.25 * Math.sin(t)),
          ],
          0.045,
          BRASS,
        );
      }
      for (const z of [-0.16, 0.16]) {
        const eye = at(R + 0.09, neck - 0.3, z);
        rod([at(R * 0.8, neck - 0.3, z), eye], 0.11, BRASS, 16);
        disc(add(eye, fr.ex, 0.125), fr.ez, fr.ey, 0.1, DARK);
        rod(
          ring(add(eye, fr.ex, 0.13), fr.ez, fr.ey, 0.125, 0.125),
          0.028,
          BRASS,
        );
      }
      for (const [z, drop, out_] of [
        [-0.34, 0.75, 0.22],
        [0.3, 0.55, 0.3],
        [0.05, 0.95, 0.16],
      ])
        rod(
          Array.from({ length: 11 }, (_, i) => {
            const t = i / 10,
              bow = Math.sin(Math.PI * t);
            return at(
              R + 0.04 + out_ * bow,
              neck - 0.42 - drop * t - 0.1 * bow,
              z * (1 - t) - 0.6 * z * t + 0.22 * bow * Math.sign(z),
            );
          }),
          0.045,
          ALLOY,
        );
      const wheel = at(-0.1, neck * 0.55, R + 0.12);
      for (const r of [0.45, 0.12])
        rod(ring(wheel, fr.ex, fr.ey, r, r), 0.06, ALLOY);
      for (let k = 0; k < 5; k++) {
        const t = (k / 5) * 6.2832;
        rod(
          [
            wheel,
            add(
              add(wheel, fr.ex, 0.45 * Math.cos(t)),
              fr.ey,
              0.45 * Math.sin(t),
            ),
          ],
          0.03,
          BRASS,
        );
      }
      rod([at(-R, 0, -0.2), at(-R, tall + 0.35, -0.2)], 0.07, DARK);
      stop(at(0, R, 0), at(0, tall - R, 0), R);
      break;
    }
    case "jeep": {
      // A war-time Willys jeep, known by its flat slatted grille, two headlamps, square wheel arches and
      // folding windscreen frame. Size is length, width and height; it stands on its wheels, front along heading.
      const [long, wide, tall] = p.size ?? [3.3, 1.6, 1.7],
        wheel = tall * 0.21,
        floor = wheel,
        sill = floor + tall * 0.32,
        nose = long / 2,
        half = wide / 2;
      /** A flat plate between four corners. */
      const plate = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, tone: number) => {
        const mix = (x: Vec3, y: Vec3, t: number) => add(x, sub(y, x), t);
        sheet(
          6,
          6,
          (u, v) => mix(mix(a, b, u), mix(d, c, u), v),
          (u, v) => vn(u * 7 + a[0] * 3, v * 7 + a[2], 0.5) > 0.78,
          tone,
          0.07,
        );
      };
      for (const z of [-1, 1]) {
        // The tub's side, with the step down where the driver climbs in, and the narrower bonnet's side.
        plate(
          at(-nose, floor, z * half),
          at(0.1, floor, z * half),
          at(0.1, sill - 0.18, z * half),
          at(-nose, sill, z * half),
          SILT,
        );
        plate(
          at(0.1, floor + 0.1, z * half * 0.62),
          at(nose - 0.05, floor + 0.1, z * half * 0.62),
          at(nose - 0.05, sill, z * half * 0.62),
          at(0.1, sill + 0.08, z * half * 0.66),
          SILT,
        );
        // The flat front wing, and the headlamp beside the grille.
        plate(
          at(0.35, wheel * 2.15, z * half * 0.62),
          at(nose, wheel * 2.15, z * half * 0.62),
          at(nose, wheel * 2.15, z * half * 1.08),
          at(0.35, wheel * 2.15, z * half * 1.08),
          SILT,
        );
        const lamp = at(nose + 0.03, sill - 0.17, z * half * 0.45);
        rod(ring(lamp, fr.ey, fr.ez, 0.11, 0.11), 0.035, ALLOY, 6);
        disc(add(lamp, fr.ex, -0.03), fr.ey, fr.ez, 0.1, PORCELAIN);
        for (const x of [-nose + 0.55, nose - 0.55]) {
          const hub = at(x, wheel, z * (half + 0.02));
          rod(
            ring(hub, fr.ex, fr.ey, wheel * 0.78, wheel * 0.78),
            wheel * 0.24,
            DARK,
            8,
          );
          disc(hub, fr.ex, fr.ey, wheel * 0.52, SILT);
        }
        // The windscreen's uprights.
        rod(
          [at(0.1, sill, z * half * 0.92), at(-0.05, tall, z * half * 0.92)],
          0.04,
          SILT,
        );
      }
      // Grille: a frame and upright slats.
      for (let k = 0; k < 9; k++) {
        const z = half * 0.56 * (k / 4 - 1);
        rod(
          [at(nose, floor + 0.12, z), at(nose, sill - 0.04, z)],
          0.03,
          BRASS,
          6,
        );
      }
      for (const y of [floor + 0.1, sill])
        rod([at(nose, y, -half * 0.62), at(nose, y, half * 0.62)], 0.05, BRASS);
      // Bonnet, dash, tail and floor.
      plate(
        at(0.1, sill + 0.08, -half * 0.66),
        at(nose - 0.02, sill, -half * 0.62),
        at(nose - 0.02, sill, half * 0.62),
        at(0.1, sill + 0.08, half * 0.66),
        SILT,
      );
      plate(
        at(0.1, floor, -half),
        at(0.1, sill + 0.08, -half),
        at(0.1, sill + 0.08, half),
        at(0.1, floor, half),
        SILT,
      );
      plate(
        at(-nose, floor, -half),
        at(-nose, sill, -half),
        at(-nose, sill, half),
        at(-nose, floor, half),
        SILT,
      );
      plate(
        at(-nose, floor, -half),
        at(0.1, floor, -half),
        at(0.1, floor, half),
        at(-nose, floor, half),
        DARK,
      );
      rod(
        [at(-0.05, tall, -half * 0.92), at(-0.05, tall, half * 0.92)],
        0.04,
        SILT,
      );
      // Bumper and steering wheel.
      rod(
        [at(nose + 0.14, floor, -half), at(nose + 0.14, floor, half)],
        0.07,
        ALLOY,
      );
      const helm = at(-0.25, sill + 0.14, -half * 0.45);
      rod(
        ring(helm, norm(add(fr.ex, fr.ey, 1.4)), fr.ez, 0.2, 0.2),
        0.022,
        DARK,
      );
      rod([helm, at(0.08, sill - 0.2, -half * 0.45)], 0.025, DARK);
      stop(
        at(-nose + 0.5, sill - 0.2, 0),
        at(nose - 0.5, sill - 0.2, 0),
        half * 0.7,
      );
      break;
    }
  }
  return out;
}
