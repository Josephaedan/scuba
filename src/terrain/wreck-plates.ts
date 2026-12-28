// The thin framing of a wreck's hull, from the same data as the hull: ribs that show where the plating has gone,
// deck beams, deck edges, hatch coamings and ragged edges round the tears. All of it is placed by noise, not by
// the random stream.
import { hypot2 } from "../maths/hypot";
import type { Wreck } from "../config/parse";
import { vn } from "../maths/noise";
import { add, dot, len, norm, sub } from "../maths/vec";
import type { Vec3 } from "../maths/types";
import type { Slab } from "./slab";

export interface HullFrame {
  wreck: Wreck;
  sections: {
    a0: number;
    a1: number;
    f: Vec3;
    u: Vec3;
    r: Vec3;
    collapse: number;
  }[];
  onShip: (aft: number, starboard: number, above: number) => Vec3;
  /** Half the width of the hull at this place, m. */
  halfAt: (aft: number, above: number) => number;
  deck: (aft: number) => number;
  keel: (aft: number) => number;
  /** How far aft of the stem head the stem has curved back at this height. */
  stem: (above: number) => number;
  /** Metres from the stem to where the hull ends aft, at this height. */
  end: (above: number) => number;
  /** True where the hull's plating is, within half a metre of the point. */
  plated: (p: Vec3) => boolean;
}

const scale = (v: Vec3, s: number): Vec3 => [v[0] * s, v[1] * s, v[2] * s];

export function hullPlates(h: HullFrame): Slab[] {
  const { wreck: w, onShip, halfAt, deck, keel } = h;
  const L = w.length,
    T = w.plate ?? 1,
    out: Slab[] = [];
  const holes = w.holes ?? [];

  /** A flat strip from a to b, `wide` across towards `side`, `thick` through. */
  function strip(
    a: Vec3,
    b: Vec3,
    side: Vec3,
    wide: number,
    thick: number,
    more: Partial<Slab> = {},
  ) {
    const run = sub(b, a),
      long = len(run);
    if (long < 0.05) return;
    const ex = norm(run),
      across = norm(side);
    out.push({
      id: "framing",
      o: scale(add(a, b), 0.5),
      ex,
      ez: across,
      ey: norm([
        ex[1] * across[2] - ex[2] * across[1],
        ex[2] * across[0] - ex[0] * across[2],
        ex[0] * across[1] - ex[1] * across[0],
      ]),
      hx: long / 2 + 0.03,
      hy: thick / 2,
      hz: wide / 2,
      ...more,
    });
  }

  for (const sec of h.sections) {
    const from = sec.a0 + 2.5,
      to = Math.min(sec.a1, L - 1) - 2;
    /** Points round a cross-section, `inset` metres inside its outline: starboard rail, keel, port rail. */
    const round = (a: number, inset: number): [number, number][] => {
      const top = deck(a) - 0.4,
        low = keel(a) + inset,
        rows = 5,
        side: [number, number][] = [];
      for (let k = 0; k <= rows; k++) {
        const y = top + ((low - top) * k) / rows;
        side.push([Math.max(0.2, halfAt(a, y) - inset), y]);
      }
      return [
        ...side,
        ...side.map(([s, y]): [number, number] => [-s, y]).reverse(),
      ];
    };
    const ribs = (inset: number, every: number, wide: number) => {
      for (let a = from; a < to; a += every) {
        const path = round(a, inset).map(([s, y]) => onShip(a, s, y));
        for (let k = 1; k < path.length; k++) {
          // Some lengths have rusted away.
          // Forward of the raked stem there is no ship.
          if (
            vn(a * 1.7, k * 0.9, inset * 3 + 4) > 0.45 ||
            a < h.stem(round(a, inset)[k][1]) + 1.5 ||
            a > h.end(round(a, inset)[k][1]) - 1 ||
            a > h.end(round(a, inset)[k - 1][1]) - 1 ||
            a < h.stem(round(a, inset)[k - 1][1]) + 1.5
          )
            continue;
          const run = sub(path[k], path[k - 1]),
            x = norm(run),
            f = sec.f,
            // In the cross-section, square to the rib.
            side: Vec3 = [
              x[1] * f[2] - x[2] * f[1],
              x[2] * f[0] - x[0] * f[2],
              x[0] * f[1] - x[1] * f[0],
            ];
          strip(path[k - 1], path[k], side, wide, 0.14);
        }
      }
    };
    // In the middle of the plating, so that they show only where it has gone.
    ribs(T / 2, 2.2, 0.55);
    // And inside it, to be seen down the holds.
    ribs(T + 0.2, 4.4, 0.45);
    // Stringers along the inside of the sides and bottom.
    for (const share of [0.04, 0.34, 0.66])
      for (const sign of [-1, 1])
        for (let a = from; a < to - 2; a += 3) {
          const at = (x: number) => {
            const y = keel(x) + T + 0.15 + share * (deck(x) - keel(x) - T);
            return onShip(x, sign * Math.max(0.2, halfAt(x, y) - T - 0.1), y);
          };
          const low = keel(a) + T + 0.15 + share * (deck(a) - keel(a) - T);
          if (
            vn(a * 0.6, share * 9, sign * 2.5) > 0.4 ||
            a < h.stem(low) + 1.5 ||
            a + 3 > h.end(low) - 1
          )
            continue;
          strip(at(a), at(a + 3), sec.r, 0.3, 0.12);
        }
    // Deck beams, where the deck has fallen in: a web with a flange under it.
    if (sec.collapse > 0)
      for (let a = Math.ceil(from / 4.4) * 4.4; a < to; a += 4.4) {
        const y = deck(a) - 0.55,
          half = halfAt(a, y) - 0.4;
        for (let s = -half; s < half - 0.5; s += 2) {
          if (vn(a * 0.83, s * 0.25, 2.5) > 0.15) continue;
          const b = Math.min(half, s + 2),
            web = strip,
            p = onShip(a, s, y),
            q = onShip(a, b, y);
          web(p, q, sec.u, 0.6, 0.12, {
            // Round lightening holes, as in a shipbuilder's beam.
            hole: (u, v) => hypot2((((u % 1) + 1) % 1) - 0.5, v) < 0.17,
            cell: 0.14,
          });
          strip(add(p, sec.u, -0.3), add(q, sec.u, -0.3), sec.f, 0.4, 0.08);
        }
      }
    // Where the deck has fallen in, its edge is still along both sides, and draws the line of the ship. Where the
    // deck is whole, the plating is its own edge.
    for (const sign of [-1, 1])
      for (let a = sec.a0 + 1; a < Math.min(sec.a1, L - 1) - 1.5; a += 1.6) {
        if (sec.collapse === 0) break;
        if (h.plated(onShip(a + 0.8, 0, deck(a) - 0.5))) continue;
        const at = (x: number) =>
          onShip(x, sign * (halfAt(x, deck(x)) + 0.12), deck(x) + 0.05);
        const inside = onShip(
          a + 0.8,
          sign * (halfAt(a + 0.8, deck(a)) - 0.5),
          deck(a) - 0.5,
        );
        if (vn(a * 0.33, sign * 4.1, 8.3) > 0.42 || !h.plated(inside)) continue;
        strip(at(a), at(a + 1.6), sec.r, 0.55, 0.16, { rag: 0.05 });
      }
  }

  const sectionAt = (a: number) =>
    h.sections.find((s) => a < s.a1) ?? h.sections[h.sections.length - 1];

  // Coamings: thin upright walls with a flange, straight and clean, broken in a few places.
  for (const hole of holes) {
    if (!hole.rim) continue;
    const { aft, starboard } = hole.at,
      [along, across] = hole.size,
      sec = sectionAt(aft),
      y = deck(aft),
      corner = (i: number, j: number, up: number) =>
        onShip(
          aft - i * (along / 2 + 0.15),
          starboard + j * (across / 2 + 0.15),
          y + up,
        );
    for (const [i0, j0, i1, j1] of [
      [-1, -1, 1, -1],
      [1, -1, 1, 1],
      [1, 1, -1, 1],
      [-1, 1, -1, -1],
    ]) {
      const broken = (a: Vec3, ex: Vec3) => (u: number) => {
        const p = add(a, ex, u);
        return vn(p[0] * 0.6, p[1] * 0.6, p[2] * 0.6 + 4.2) > 0.36;
      };
      for (const [up, side, wide, thick] of [
        [0.35, sec.u, 1.3, 0.16],
        [1.02, i0 === i1 ? sec.f : sec.r, 0.42, 0.1],
      ] as [number, Vec3, number, number][]) {
        const a = corner(i0, j0, up),
          b = corner(i1, j1, up);
        strip(a, b, side, wide, thick, {
          solid: wide > 1,
          hole: broken(scale(add(a, b), 0.5), norm(sub(b, a))),
          cell: 0.3,
        });
      }
    }
  }

  // Torn plate: ragged tongues and teeth left round the edges of the tears in the upper side and the deck, and at
  // the broken ends of the hull.
  /** A jagged tongue of plate from p, reaching `into` the tear and bent toward `out` by some amount of its own. */
  function tooth(
    p: Vec3,
    into: Vec3,
    edge: Vec3,
    outward: Vec3,
    seed: number,
    // torn blast plate has its own name: an opening marked `clear` keeps framing out, not this
    id = "framing",
  ) {
    const noise = (k: number) =>
      vn(p[0] * 1.3 + seed + k * 7.1, p[1] * 1.3 + k * 3.7, p[2] * 1.3);
    if (noise(0) > 0.3) return;
    const long = 0.5 + 2.2 * Math.abs(noise(1)),
      half = 0.3 + 0.7 * Math.abs(noise(2)),
      turn = noise(3) * 0.9,
      bend = Math.max(-0.2, noise(4) * 1.8),
      across = norm(edge),
      flat = norm(add(into, across, turn)),
      ex = norm(add(scale(flat, Math.cos(bend)), outward, Math.sin(bend))),
      ez = norm(add(across, ex, -dot(across, ex)));
    const at = (u: number, w: number, k: number): [number, number] => [
      u * long + 0.3 * noise(k) - long / 2,
      w * half + 0.25 * noise(k + 1),
    ];
    out.push({
      id,
      o: add(p, ex, long / 2 - 0.3),
      ex,
      ez,
      ey: norm([
        ex[1] * ez[2] - ex[2] * ez[1],
        ex[2] * ez[0] - ex[0] * ez[2],
        ex[0] * ez[1] - ex[1] * ez[0],
      ]),
      hx: long / 2,
      hy: 0.06,
      hz: half,
      // A wide root, then uneven points and notches.
      poly: [
        at(-0.15, -1, 5),
        at(0.45, -0.75, 8),
        at(0.5 + 0.5 * Math.abs(noise(9)), -0.3, 11),
        at(0.35, 0, 14),
        at(0.55 + 0.45 * Math.abs(noise(10)), 0.45, 17),
        at(0.3, 0.6, 20),
        at(-0.15, 1, 23),
      ],
    });
  }
  // Round a blast hole, tongues of torn plate curl inwards from every side of the rim that is left.
  for (const hole of holes) {
    if (!hole.torn) continue;
    const { aft, starboard, above } = hole.at,
      [along, , tall] = hole.size,
      sec = sectionAt(aft),
      way = Math.sign(starboard) || 1,
      at = (a: number, y: number) => onShip(a, way * (halfAt(a, y) - 0.25), y);
    for (let k = 0; k < 28; k++) {
      const turn = (k / 28) * 6.2832,
        // on the rim of the box, not of a circle
        out_ = 1 / Math.max(Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))),
        a = aft + (along / 2) * Math.cos(turn) * out_,
        y = above + (tall / 2) * Math.sin(turn) * out_;
      // where another part of the same tear has taken the plate, there is nothing to hang from
      if (
        holes.some(
          (o) =>
            o !== hole &&
            o.torn &&
            Math.abs(a - o.at.aft) < o.size[0] / 2 - 0.2 &&
            Math.abs(y - o.at.above) < o.size[2] / 2 - 0.2,
        )
      )
        continue;
      const into = norm(
        add(scale(sec.f, Math.cos(turn)), sec.u, -Math.sin(turn)),
      );
      tooth(
        at(a, y),
        into,
        norm(add(scale(sec.f, Math.sin(turn)), sec.u, Math.cos(turn))),
        scale(sec.r, -way * 1.3),
        17 + k,
        "torn",
      );
    }
  }
  for (const hole of holes) {
    if (hole.rim || hole.torn || Math.min(...hole.size) < 1.5) continue;
    const { aft, starboard, above } = hole.at,
      [along, across, tall] = hole.size,
      sec = sectionAt(aft),
      onDeck = Math.abs(above - deck(aft)) < 2.5 && Math.abs(starboard) < 6,
      onPort = starboard < -5,
      // The plate the tear is in: its second coordinate runs across the deck or up the side.
      at = (a: number, v: number) =>
        onDeck
          ? onShip(a, v, deck(a) - 0.1)
          : onShip(a, -halfAt(a, v) + 0.1, v);
    if (!onDeck && !onPort) continue;
    // Which way is out of the plate.
    const away = onDeck ? sec.u : scale(sec.r, -1);
    const [mid, half, up] = onDeck
      ? [starboard, across / 2, sec.r]
      : [above, tall / 2, sec.u];
    for (
      let a = aft - along / 2;
      a <= aft + along / 2;
      a += 1 + 0.7 * vn(a * 3.1, mid, 2)
    )
      for (const sign of [-1, 1]) {
        const v = mid + sign * half;
        if (h.plated(at(a, v + sign * 0.6)))
          tooth(at(a, v), scale(up, -sign), sec.f, away, 3);
      }
    for (
      let v = mid - half;
      v <= mid + half;
      v += 1 + 0.7 * vn(v * 3.1, aft, 4)
    )
      for (const sign of [-1, 1]) {
        const a = aft + (sign * along) / 2;
        if (h.plated(at(a + sign * 0.6, v)))
          tooth(at(a, v), scale(sec.f, sign), up, away, 7);
      }
  }
  for (const sec of h.sections)
    for (const [a, sign] of [
      [sec.a0 + 1.4, -1],
      [sec.a1 - 1.4, 1],
    ]) {
      if (a < 3 || a > L - 3) continue;
      for (let y = keel(a) + 0.8; y < deck(a); y += 1.1)
        for (const side of [-1, 1]) {
          const p = onShip(a, side * (halfAt(a, y) - 0.3), y);
          if (h.plated(p))
            tooth(p, scale(sec.f, -sign), sec.u, scale(sec.r, side), 11);
        }
    }
  return out;
}
