// PROTOTYPE (#144), look "natural": growth as it stands on a real reef. Each stretch of rock belongs to one kind, which
// stands there thickly in all its sizes, thins out to bare rock, and gives way to another kind. Tops and rims carry the
// most, steep faces a few large fans, undersides almost nothing. The places are those already found for the growth.
import { hex } from "../maths/colour";
import { add, cross, dot, norm } from "../maths/vec";
import type { Vec3 } from "../maths/types";
import type { Growth } from "./place";
import { SPECIES, speciesIndex, speciesOf } from "./zoo";
import { fits } from "./wreck";
import type { WreckShape } from "../terrain/wreck";

interface Ground {
  distance: (p: Vec3) => number;
  gradient: (p: Vec3, e?: number) => number[];
  ships: WreckShape[];
}

const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
interface Kind {
  id: string;
  size: [number, number];
  /** Distance kept to others, as a share of size. */
  apart: number;
  /** Polyp and trunk colours, as natural light shows them. One pair is chosen for a whole stand. */
  colours: [string, string][];
  fan?: boolean;
}
const k = (id: string, lo: number, hi: number, apart: number, colours: Kind["colours"], fan = false): Kind =>
  ({ id, size: [lo, hi], apart, colours, fan });
// Colours read by eye from photographs of each species at or near the site (iNaturalist), not from other species.
const ANNELLA = k("annella-mollis", 1.0, 2.9, 0.3, [["#c06a2c", "#8a4020"], ["#a84426", "#702818"], ["#96703c", "#644824"]], true),
  KNOTTED = k("melithaea-tree", 0.6, 1.7, 0.26, [["#cc9c94", "#862a2c"], ["#b87060", "#7c2420"]]),
  GOLDEN = k("acanthogorgia", 0.35, 0.9, 0.28, [["#b08438", "#7c5a24"], ["#8c5c74", "#5c3448"]], true),
  CARNATION = k("dendronephthya", 0.28, 1.05, 0.22, [
    ["#c03468", "#d8a4ac"], ["#a02c74", "#c49ab4"], ["#8c3c90", "#b8a0c0"], ["#d05878", "#e0b4b0"], ["#b02c3c", "#d0948c"],
  ]),
  ORANGE_SOFT = k("scleronephthya", 0.25, 0.6, 0.24, [["#d08058", "#c06040"], ["#d8b898", "#c48c68"], ["#c0587c", "#c88c9c"]]),
  BLACK_SUN = k("tubastraea-micranthus", 0.8, 1.7, 0.22, [["#5c5834", "#1e281a"], ["#6c5028", "#2c2214"]]),
  CUPS = k("tubastraea-coccinea", 0.25, 0.6, 0.4, [["#d88820", "#a84420"]]),
  BARREL = k("xestospongia-testudinaria", 0.6, 1.5, 0.5, [["#a08088", "#64484e"], ["#8c7468", "#54403a"]]),
  TUBE = k("tube-sponge", 0.35, 0.95, 0.3, [["#8c84a0", "#565068"], ["#a09070", "#625440"]]),
  POCI = k("pocillopora", 0.35, 0.8, 0.42, [["#b08c80", "#6e5040"], ["#a0946c", "#5e5438"]]),
  HONEYCOMB = k("dipsastraea", 0.35, 0.95, 0.5, [["#6c7c5c", "#44503a"], ["#8c7860", "#54442f"], ["#64807c", "#3a504e"]]),
  MASSIVE = k("porites", 0.35, 1.05, 0.5, [["#94705c", "#5c3c30"], ["#8a6c94", "#523c60"], ["#a07078", "#603c44"], ["#8c7450", "#54402a"]]),
  TOADSTOOL = k("sarcophyton", 0.4, 1.1, 0.42, [["#b4a478", "#7c6c44"], ["#9c8c68", "#685838"]]),
  BLACK = k("antipathes", 0.5, 1.4, 0.3, [["#6e5c38", "#241c12"]]),
  WHIP = k("junceella", 0.7, 1.6, 0.16, [["#c8b898", "#94805c"], ["#b0603c", "#703020"]]),
  ENCRUST = k("encrusting-coral", 0.25, 0.75, 0.5, [["#8a7048", "#4c3820"], ["#7c6864", "#443438"]]),
  RED_SPONGE = k("monanchora-clathrata", 0.3, 0.8, 0.4, [["#94402c", "#682418"]]),
  FUR = k("hydroid", 0.35, 0.8, 0.24, [["#9a8a68", "#5a4a30"]]),
  LOW = k("turf", 0.3, 0.75, 0.24, [["#6c6438", "#3e3820"], ["#6e5038", "#402c1e"]]);
/** Every kind it plants. */
export const PLANTED = new Set([ANNELLA, KNOTTED, GOLDEN, CARNATION, ORANGE_SOFT, BLACK_SUN, CUPS, BARREL, TUBE, POCI, HONEYCOMB, MASSIVE, TOADSTOOL, BLACK, WHIP, ENCRUST, RED_SPONGE, FUR, LOW].map((x) => x.id));
/** Who stands together: the kind that holds the place, then those among it. Only kinds the site records or lists. */
const PLACES: Record<"reef" | "wreck", { tops: Kind[][]; sides: Kind[][] }> = {
  // Richelieu Rock: carnation corals everywhere there is current, giant fans on the deep sides
  reef: {
    tops: [
      [CARNATION, CARNATION, ORANGE_SOFT, LOW],
      [CARNATION, POCI, LOW, ENCRUST],
      [CARNATION, KNOTTED, POCI, LOW],
      [KNOTTED, CARNATION, LOW, TUBE],
      [BLACK_SUN, CARNATION, LOW, CUPS],
      [POCI, CARNATION, HONEYCOMB, LOW],
    ],
    sides: [
      [CARNATION, CARNATION, CARNATION, ORANGE_SOFT],
      [ANNELLA, ANNELLA, CARNATION, KNOTTED],
      [KNOTTED, CARNATION, GOLDEN],
      [BLACK_SUN, CARNATION, CUPS, RED_SPONGE],
      [CARNATION, WHIP, LOW, KNOTTED],
      [BARREL, CARNATION, LOW, ENCRUST],
    ],
  },
  // Chuuk: carnation and other soft corals on sides and rails, leather and hard corals on the sunlit tops
  wreck: {
    tops: [
      [TOADSTOOL, TOADSTOOL, LOW, MASSIVE],
      [MASSIVE, HONEYCOMB, ENCRUST, CARNATION],
      [POCI, LOW, TOADSTOOL, ENCRUST],
      [TUBE, CARNATION, LOW, MASSIVE],
      [BLACK_SUN, CARNATION, LOW, TOADSTOOL],
    ],
    sides: [
      [CARNATION, CARNATION, ORANGE_SOFT, LOW],
      [LOW, ENCRUST, CARNATION, TUBE, FUR],
      [ORANGE_SOFT, CARNATION, LOW, FUR],
      [BLACK_SUN, LOW, CARNATION, ENCRUST],
      [LOW, FUR, HONEYCOMB, BLACK],
      [GOLDEN, CARNATION, LOW, ENCRUST],
    ],
  },
};

/** The middle of the stand in each cell of the grid they lie on, its size and its number. */
const middles = new Map<number, [number, number, number, number, number]>();
function middle(x: number, y: number, z: number) {
  const key = ((x + 4096) * 8192 + y + 4096) * 8192 + z + 4096;
  let m = middles.get(key);
  if (!m)
    middles.set(key, (m = [x + hash(x, y, z), y + hash(x, y + 31, z), z + hash(x, y, z + 57), 0.45 + 0.5 * hash(x + 9, y, z), hash(x + 5, y + 7, z + 3)]));
  return m;
}

/** The stand a place is in, and how far out in it: 0 in the middle, 1 and over outside. */
function stand(p: number[], cell: number) {
  const X = p[0] / cell, Y = p[1] / cell, Z = p[2] / cell, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z);
  let best = 9, id = 0;
  for (let a = -1; a < 2; a++)
    for (let b = -1; b < 2; b++)
      for (let c = -1; c < 2; c++) {
        const m = middle(i + a, j + b, k + c), dx = X - m[0], dy = Y - m[1], dz = Z - m[2],
          d = Math.sqrt(dx * dx + dy * dy + dz * dz) / m[3];
        if (d < best) (best = d), (id = m[4]);
      }
  return { out: best, id };
}

/** The turn that sets a fan's flat side to the current, which runs along z. */
function facing(u: number[]): number {
  const U = u as Vec3,
    a = norm(cross(U, Math.abs(U[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
    b = cross(U, a),
    // the fan lies in X and U, so X is put along x
    x: Vec3 = [1, 0, 0];
  return Math.atan2(dot(x, b), dot(x, a));
}

/**
 * The places lie at the corners of the hull's regular mesh, and so in rows. Each moves a random way along the face, by
 * up to about the distance between two rows, and back onto the surface. It stays where it was if the face ends there.
 */
function scattered(o: Growth, g: Ground): Growth {
  const p = o.p as Vec3, n = norm(o.u as Vec3),
    a = norm(cross(n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross(n, a),
    was = g.distance(p), turn = hash(p[0] + 3, p[1], p[2]) * 6.283;
  for (const far of [0.75, 0.4]) {
    const r = far * Math.sqrt(hash(p[0], p[1] + 3, p[2]));
    let q = add(add(p, a, Math.cos(turn) * r), b, Math.sin(turn) * r);
    for (let i = 0; i < 4; i++) q = add(q, g.gradient(q, 0.12) as Vec3, was - g.distance(q));
    const up = norm(g.gradient(q, 0.25) as Vec3);
    if (Math.abs(g.distance(q) - was) > 0.02 || dot(up, n) < 0.75 || Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) > far * 1.3) continue;
    return { ...o, p: q, u: up };
  }
  return o;
}

export function stands(places: Growth[], ground: Ground): Growth[] {
  const wreck = ground.ships.length > 0;
  let moved = 0;
  const pieces = places.map((o) => {
    if (SPECIES[speciesOf(o)].data.kind === "anemone") return o;
    const q = scattered(o, ground);
    if (q !== o) moved++;
    return q;
  });
  const out: Growth[] = [],
    // who stands in each cubic metre: x, y, z and room of each, side by side
    cells = new Map<number, number[]>(),
    keyOf = (x: number, y: number, z: number) => ((x + 4096) * 8192 + y + 4096) * 8192 + z + 4096,
    clear = (p: number[], r: number) => {
      const [px, py, pz] = p, x = Math.floor(px), y = Math.floor(py), z = Math.floor(pz);
      for (let a = -1; a < 2; a++)
        for (let b = -1; b < 2; b++)
          for (let c = -1; c < 2; c++) {
            const held = cells.get(keyOf(x + a, y + b, z + c));
            if (held)
              for (let k = 0; k < held.length; k += 4) {
                const dx = held[k] - px, dy = held[k + 1] - py, dz = held[k + 2] - pz, o = held[k + 3],
                  room = o > r ? o * 0.75 + r * 0.45 : r * 0.75 + o * 0.45;
                if (dx * dx + dy * dy + dz * dz < room * room) return false;
              }
          }
      return true;
    },
    note = (p: number[], r: number) => {
      const key = keyOf(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])), held = cells.get(key);
      if (held) held.push(p[0], p[1], p[2], r);
      else cells.set(key, [p[0], p[1], p[2], r]);
    };
  const order = pieces
    .map((o) => ({ o, h: hash(o.p[0] + 1, o.p[1], o.p[2]), age: hash(o.p[2] + 7, o.p[0], o.p[1] + 2), in: undefined as ReturnType<typeof stand> | undefined, done: false }))
    .sort((a, b) => a.h - b.h);
  // anemones keep their place: their fish live there
  for (const { o } of order)
    if (SPECIES[speciesOf(o)].data.kind === "anemone") out.push(o), note(o.p, o.s * 0.5);
  // Each place has an age of its own: a few old giants, some grown, and many young ones. The largest are set first, so
  // that the small fill in round them; a place too tight for its size takes a small one.
  for (const [from, to, share] of [[0.8, 1, 0.16], [0.5, 0.8, 0.5], [0.22, 0.5, 0.72], [0.04, 0.22, 0.85]])
    for (const place of order) {
      const { o } = place;
      if (place.done || place.age > share) continue;
      if (SPECIES[speciesOf(o)].data.kind === "anemone") continue;
      const [x, y, z] = o.p;
      const up = o.u[1],
        top = up > 0.72,
        { out: far, id } = (place.in ??= stand(o.p, top ? 2.6 : 3.4)),
        ragged = far + (hash(x * 3, y, z) - 0.5) * 0.5;
      if (ragged > (wreck ? 1.45 : top ? 1.2 : up > 0.35 ? 0.72 : 0.42)) { place.done = true; continue; }
      const lists = PLACES[wreck ? "wreck" : "reef"],
        from_ = top ? lists.tops : lists.sides,
        list = from_[Math.floor(id * from_.length)],
        pick = hash(x, y * 3, z),
        kind = pick < 0.66 ? list[0] : list[1 + Math.floor(((pick - 0.66) / 0.34) * (list.length - 1))],
        t = from + (to - from) * hash(x, y, z * 5),
        // some stands settled long ago, others lately
        age = 0.7 + 0.5 * ((id * 17) % 1),
        [least, most] = [kind.size[0] * 0.65, kind.size[1] * 1.3],
        // smaller towards the edge of the stand
        s = (least + (most - least) * t ** 1.25) * age * (1 - 0.3 * Math.min(1, far)) * (wreck ? 0.9 : 1),
        r = s * kind.apart;
      if (!clear(o.p, r)) continue;
      const sp = speciesIndex(kind.id),
        { data } = SPECIES[sp],
        shade = 0.72 + 0.56 * hash(z, x, y),
        pair = kind.colours[Math.floor((((id * 31) % 1) * kind.colours.length + (kind === CARNATION ? hash(x, z, y) * 1.3 : 0)) % kind.colours.length)].map((c) => hex(c).map((v) => v * shade)) as [number[], number[]],
        // a fan stands up, across the current that feeds it, as its neighbours do
        u = kind.fan || sp < 6 ? norm(add(o.u, [0, kind.fan ? 0.9 : 0.2, 0])) : o.u;
      const piece: Growth = {
        ...o, k: 6, sp, morph: 0, s, r, u, own: pair,
        y: kind.fan ? facing(u) + (hash(y, z, x) - 0.5) * 0.9 : o.y,
        c: hex(data.morphs[0].polyp),
        f: data.sway,
        mute: wreck ? 0 : undefined,
        tint: undefined, seated: false, within: undefined,
      };
      if (wreck && !fits(ground.ships, piece)) continue;
      out.push(piece);
      // its own place is taken now
      place.done = true;
      note(o.p, r);
    }
  (globalThis as unknown as { __stands: unknown }).__stands = out.map((o) => ({ id: SPECIES[speciesOf(o)].data.id, p: o.p, u: o.u, s: o.s, l: o.l }));
  const spread = new Map<string, number[]>();
  for (const o of out) { const id = SPECIES[speciesOf(o)].data.id; spread.get(id)?.push(o.s) ?? spread.set(id, [o.s]); }
  for (const [id, all] of spread) { all.sort((a, b) => a - b); console.log("size", id, all.length, [0, 0.25, 0.5, 0.9, 1].map((q) => all[Math.min(all.length - 1, Math.floor(q * all.length))].toFixed(2)).join(" ")); }
  console.log(`stands ${out.length} of ${pieces.length}, ${moved} moved`);
  return out;
}
