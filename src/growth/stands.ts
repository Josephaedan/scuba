// Growth of the natural look (surfaces.look): as it stands on a real reef. It stands in patches that thin out to bare
// rock. In each a few kinds are commoner than elsewhere, but none has a patch to itself. Tops and rims carry the most,
// steep faces a few large fans, undersides almost nothing.
// Nothing is drawn at random from a stream: every choice comes from the place itself.
import { hex } from "../maths/colour";
import { add, cross, dot, norm } from "../maths/vec";
import type { Vec3 } from "../maths/types";
import type { Growth } from "./place";
import { SOFT, SPECIES, speciesIndex } from "./zoo";
import type { WreckShape } from "../terrain/wreck";

/** Somewhere growth can stand. `most` is the largest piece it bears, m. */
export type Place = Pick<Growth, "p" | "u" | "l" | "at"> & {
  y?: number;
  most?: number;
};

export interface Ground {
  distance: (p: Vec3) => number;
  gradient: (p: Vec3, e?: number) => number[];
  ships: WreckShape[];
}

export const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Size over distance under which a piece is not drawn: about four pixels on a large screen. */
const SMALL = 0.0036;
/** Faces that look up more than this are tops, the rest sides. */
const TOP = 0.72;
interface Kind {
  id: string;
  size: [number, number];
  /** Distance kept to others, as a share of size. */
  apart: number;
  /** Polyp and trunk colours, as natural light shows them. One pair is chosen for a whole stand. */
  colours: [string, string][];
  fan?: boolean;
}
const k = (
  id: string,
  lo: number,
  hi: number,
  apart: number,
  colours: Kind["colours"],
  fan = false,
): Kind => ({ id, size: [lo, hi], apart, colours, fan });
// Colours read by eye from photographs of each species at or near the site (iNaturalist), not from other species.
const ANNELLA = k(
    "annella-mollis",
    1.0,
    2.9,
    0.3,
    [
      ["#c06a2c", "#8a4020"],
      ["#a84426", "#702818"],
      ["#96703c", "#644824"],
    ],
    true,
  ),
  KNOTTED = k("melithaea-tree", 0.6, 1.7, 0.26, [
    ["#cc9c94", "#862a2c"],
    ["#b87060", "#7c2420"],
  ]),
  GOLDEN = k(
    "acanthogorgia",
    0.35,
    0.9,
    0.28,
    [
      ["#b08438", "#7c5a24"],
      ["#8c5c74", "#5c3448"],
    ],
    true,
  ),
  CARNATION = k("dendronephthya", 0.28, 1.05, 0.22, [
    ["#c03468", "#d8a4ac"],
    ["#a02c74", "#c49ab4"],
    ["#8c3c90", "#b8a0c0"],
    ["#d05878", "#e0b4b0"],
    ["#b02c3c", "#d0948c"],
  ]),
  ORANGE_SOFT = k("scleronephthya", 0.25, 0.6, 0.24, [
    ["#d08058", "#c06040"],
    ["#d8b898", "#c48c68"],
    ["#c0587c", "#c88c9c"],
  ]),
  BLACK_SUN = k("tubastraea-micranthus", 0.8, 1.7, 0.22, [
    ["#5c5834", "#1e281a"],
    ["#6c5028", "#2c2214"],
  ]),
  CUPS = k("tubastraea-coccinea", 0.25, 0.6, 0.4, [["#d88820", "#a84420"]]),
  BARREL = k("xestospongia-testudinaria", 0.6, 1.5, 0.5, [
    ["#a08088", "#64484e"],
    ["#8c7468", "#54403a"],
  ]),
  TUBE = k("tube-sponge", 0.35, 0.95, 0.3, [
    ["#8c84a0", "#565068"],
    ["#a09070", "#625440"],
  ]),
  POCI = k("pocillopora", 0.35, 0.8, 0.42, [
    ["#b08c80", "#6e5040"],
    ["#a0946c", "#5e5438"],
  ]),
  HONEYCOMB = k("dipsastraea", 0.35, 0.95, 0.5, [
    ["#6c7c5c", "#44503a"],
    ["#8c7860", "#54442f"],
    ["#64807c", "#3a504e"],
  ]),
  MASSIVE = k("porites", 0.35, 1.05, 0.5, [
    ["#94705c", "#5c3c30"],
    ["#8a6c94", "#523c60"],
    ["#a07078", "#603c44"],
    ["#8c7450", "#54402a"],
  ]),
  TOADSTOOL = k("sarcophyton", 0.4, 1.1, 0.42, [
    ["#b4a478", "#7c6c44"],
    ["#9c8c68", "#685838"],
  ]),
  BLACK = k("antipathes", 0.5, 1.4, 0.3, [["#6e5c38", "#241c12"]]),
  WHIP = k("junceella", 0.7, 1.6, 0.16, [
    ["#c8b898", "#94805c"],
    ["#b0603c", "#703020"],
  ]),
  ENCRUST = k("encrusting-coral", 0.25, 0.75, 0.5, [
    ["#8a7048", "#4c3820"],
    ["#7c6864", "#443438"],
  ]),
  RED_SPONGE = k("monanchora-clathrata", 0.3, 0.8, 0.4, [
    ["#94402c", "#682418"],
  ]),
  FUR = k("hydroid", 0.35, 0.8, 0.24, [["#9a8a68", "#5a4a30"]]),
  LOW = k("turf", 0.3, 0.75, 0.24, [
    ["#6c6438", "#3e3820"],
    ["#6e5038", "#402c1e"],
  ]);
/** What else is recorded at Richelieu Rock, mostly in its entry's own colours: a few of each, all over. */
const FEW: Kind[] = (
  [
    ["pavona-explanulata", 0.3, 0.7, 0.45],
    ["pavona-varians", 0.25, 0.6, 0.45],
    ["pavona-maldivensis", 0.25, 0.55, 0.45],
    ["leptastrea", 0.2, 0.5, 0.5],
    ["hydnophora", 0.3, 0.7, 0.45],
    ["gardineroseris-planulata", 0.3, 0.6, 0.5],
    ["acropora-table", 0.5, 1.2, 0.45],
    ["tubastraea-violacea", 0.18, 0.4, 0.4],
    ["acanthella-cavernosa", 0.18, 0.38, 0.35],
    ["parasphaerasclera", 0.14, 0.3, 0.3],
    ["euplexaura", 0.4, 0.9, 0.26, true],
    ["anthogorgia-caerulea", 0.3, 0.7, 0.26, true],
    ["melithaea-ochracea", 0.4, 0.9, 0.26, true],
    ["ctenocella-pectinata", 0.5, 1.1, 0.26, true],
  ] as [string, number, number, number, boolean?][]
).map(([id, lo, hi, apart, fan]) =>
  k(
    id,
    lo,
    hi,
    apart,
    id === "acropora-table"
      ? [
          ["#8c7a56", "#54452c"],
          ["#7a7c5a", "#464a30"],
        ]
      : SPECIES[speciesIndex(id)].data.morphs.map((m) => [m.polyp, m.trunk]),
    fan,
  ),
);
/**
 * Who stands together: the commonest of the patch, then those among it, and `all`, which may stand in any patch. Only
 * kinds the site records or lists.
 */
const PLACES: Record<
  "reef" | "wreck",
  { tops: Kind[][]; sides: Kind[][]; all: Kind[] }
> = {
  // Richelieu Rock: carnation corals everywhere there is current, giant fans on the deep sides
  reef: {
    tops: [
      [CARNATION, ORANGE_SOFT, LOW, HONEYCOMB],
      [CARNATION, POCI, LOW, ENCRUST],
      [CARNATION, KNOTTED, POCI, LOW],
      [KNOTTED, CARNATION, LOW, TUBE],
      [BLACK_SUN, CARNATION, LOW, CUPS],
      [POCI, CARNATION, HONEYCOMB, LOW],
    ],
    sides: [
      [CARNATION, ORANGE_SOFT, KNOTTED, LOW],
      [ANNELLA, CARNATION, KNOTTED, LOW],
      [KNOTTED, CARNATION, GOLDEN],
      [BLACK_SUN, CARNATION, CUPS, RED_SPONGE],
      [CARNATION, WHIP, LOW, KNOTTED],
      [BARREL, CARNATION, LOW, ENCRUST],
    ],
    all: [
      ...FEW,
      CARNATION,
      CARNATION,
      ORANGE_SOFT,
      LOW,
      TUBE,
      MASSIVE,
      BLACK,
      FUR,
      RED_SPONGE,
      GOLDEN,
      CUPS,
      WHIP,
    ],
  },
  // Chuuk: carnation and other soft corals on sides and rails, leather and hard corals on the sunlit tops
  wreck: {
    tops: [
      [TOADSTOOL, LOW, MASSIVE, CARNATION],
      [MASSIVE, HONEYCOMB, ENCRUST, CARNATION],
      [POCI, LOW, TOADSTOOL, ENCRUST],
      [TUBE, CARNATION, LOW, MASSIVE],
      [BLACK_SUN, CARNATION, LOW, TOADSTOOL],
    ],
    sides: [
      [CARNATION, ORANGE_SOFT, LOW, TUBE],
      [LOW, ENCRUST, CARNATION, TUBE, FUR],
      [ORANGE_SOFT, CARNATION, LOW, FUR],
      [BLACK_SUN, LOW, CARNATION, ENCRUST],
      [LOW, FUR, HONEYCOMB, BLACK],
      [GOLDEN, CARNATION, LOW, ENCRUST],
    ],
    all: [
      CARNATION,
      CARNATION,
      CARNATION,
      CARNATION,
      ORANGE_SOFT,
      TOADSTOOL,
      MASSIVE,
      HONEYCOMB,
      POCI,
      ENCRUST,
      TUBE,
      GOLDEN,
      BLACK,
      FUR,
      LOW,
    ],
  },
};

/** The ids of every kind it plants, on a wreck or on a reef. */
export function planted(wreck: boolean): Set<string> {
  const { tops, sides, all } = PLACES[wreck ? "wreck" : "reef"];
  return new Set([...tops, ...sides, all].flat().map((x) => x.id));
}

/** Of the pieces in a patch, the share that is its commonest kind, and that its others make up with it. */
const COMMONEST = 0.3,
  TOGETHER = 0.68;
/** Side of the cells within which the same kinds stand together, m. */
const COMPANY = 1.9;

/** The middle of the stand in each cell of the grid they lie on, its size and its number. */
type Middles = Map<number, [number, number, number, number, number]>;
function middle(middles: Middles, x: number, y: number, z: number) {
  const key = ((x + 4096) * 8192 + y + 4096) * 8192 + z + 4096;
  let m = middles.get(key);
  if (!m)
    middles.set(
      key,
      (m = [
        x + hash(x, y, z),
        y + hash(x, y + 31, z),
        z + hash(x, y, z + 57),
        0.45 + 0.5 * hash(x + 9, y, z),
        hash(x + 5, y + 7, z + 3),
      ]),
    );
  return m;
}

/** The stand a place is in, and how far out in it: 0 in the middle, 1 and over outside. */
function stand(middles: Middles, p: number[], cell: number) {
  const X = p[0] / cell,
    Y = p[1] / cell,
    Z = p[2] / cell,
    i = Math.floor(X),
    j = Math.floor(Y),
    k = Math.floor(Z);
  let best = 9,
    id = 0;
  for (let a = -1; a < 2; a++)
    for (let b = -1; b < 2; b++)
      for (let c = -1; c < 2; c++) {
        const m = middle(middles, i + a, j + b, k + c),
          dx = X - m[0],
          dy = Y - m[1],
          dz = Z - m[2],
          d = Math.sqrt(dx * dx + dy * dy + dz * dz) / m[3];
        if (d < best) ((best = d), (id = m[4]));
      }
  return { out: best, id };
}

/** The few colours there are, read once each. */
const read = new Map<string, number[]>();
function linear(colour: string): number[] {
  let c = read.get(colour);
  if (!c) read.set(colour, (c = hex(colour)));
  return c;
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
function scattered(o: Place, g: Ground): Place {
  const p = o.p as Vec3,
    n = norm(o.u as Vec3),
    a = norm(cross(n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
    b = cross(n, a),
    was = g.distance(p),
    turn = hash(p[0] + 3, p[1], p[2]) * 6.283;
  for (const far of [0.75, 0.4]) {
    const r = far * Math.sqrt(hash(p[0], p[1] + 3, p[2]));
    let q = add(add(p, a, Math.cos(turn) * r), b, Math.sin(turn) * r);
    for (let i = 0; i < 4; i++)
      q = add(q, g.gradient(q, 0.12) as Vec3, was - g.distance(q));
    const up = norm(g.gradient(q, 0.25) as Vec3);
    if (
      Math.abs(g.distance(q) - was) > 0.02 ||
      dot(up, n) < 0.75 ||
      Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) > far * 1.3
    )
      continue;
    return { ...o, p: q, u: up };
  }
  return o;
}

/**
 * Plants `places`. `anemones` stay where they are, for their fish live there, and nothing is planted over them or
 * where an animal rests (`avoid`). `fits` says whether a piece leaves the ways through a wreck open.
 */
export function stands(
  places: Place[],
  ground: Ground,
  anemones: Growth[],
  avoid: number[][],
  fits: (o: Growth) => boolean,
): Growth[] {
  let widest = 0;
  const wreck = ground.ships.length > 0,
    lists = PLACES[wreck ? "wreck" : "reef"],
    middles: Middles = new Map(),
    // kept clear whole: an anemone's fish swim about it, and a resting animal is not grown over
    kept = [
      ...anemones.map((o) => [...o.p, o.s * 0.6]),
      ...avoid.map((p) => [p[0], p[1], p[2], 0.42]),
    ],
    open = (p: number[], r: number) => {
      for (const k of kept) {
        const dx = k[0] - p[0],
          room = k[3] + r;
        if (dx > room || dx < -room) continue;
        const dy = k[1] - p[1],
          dz = k[2] - p[2];
        if (dx * dx + dy * dy + dz * dz <= room * room) return false;
      }
      return true;
    },
    out: Growth[] = [],
    // who stands in each cubic metre: x, y, z and room of each, side by side
    cells = new Map<number, number[]>(),
    keyOf = (x: number, y: number, z: number) =>
      ((x + 4096) * 8192 + y + 4096) * 8192 + z + 4096,
    clear = (p: number[], r: number) => {
      const [px, py, pz] = p,
        // no piece so far asks for more room than this
        reach = Math.min(
          1,
          Math.max(widest * 0.75 + r * 0.45, r * 0.75 + widest * 0.45),
        ),
        [x1, y1, z1] = [px + reach, py + reach, pz + reach];
      for (let x = Math.floor(px - reach); x <= x1; x++)
        for (let y = Math.floor(py - reach); y <= y1; y++)
          for (let z = Math.floor(pz - reach); z <= z1; z++) {
            const held = cells.get(keyOf(x, y, z));
            if (held)
              for (let k = 0; k < held.length; k += 4) {
                const dx = held[k] - px,
                  dy = held[k + 1] - py,
                  dz = held[k + 2] - pz,
                  o = held[k + 3],
                  room = o > r ? o * 0.75 + r * 0.45 : r * 0.75 + o * 0.45;
                if (dx * dx + dy * dy + dz * dz < room * room) return false;
              }
          }
      return true;
    },
    note = (p: number[], r: number) => {
      widest = Math.max(widest, r);
      const key = keyOf(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])),
        held = cells.get(key);
      if (held) held.push(p[0], p[1], p[2], r);
      else cells.set(key, [p[0], p[1], p[2], r]);
    };
  const order = places
    .map((place) => {
      const o = scattered(place, ground),
        [x, y, z] = o.p;
      return {
        o,
        h: hash(x + 1, y, z),
        age: hash(z + 7, x, y + 2),
        stand: stand(middles, o.p, o.u[1] > TOP ? 2.6 : 3.4),
        // worked out when it is first tried for
        mix: -1,
      };
    })
    .filter(({ o, stand: { out: far } }) => {
      const up = o.u[1],
        // where a stand thins out to bare rock
        end = wreck ? 1.45 : up > TOP ? 1.2 : up > 0.35 ? 0.72 : 0.42;
      return far + (hash(o.p[0] * 3, o.p[1], o.p[2]) - 0.5) * 0.5 <= end;
    })
    .sort((a, b) => a.h - b.h);
  // Each place has an age of its own: a few old giants, some grown, and many young ones. The largest are set first, so
  // that the small fill in round them; a place too tight for its size takes a small one.
  const taken = new Set<Place>(),
    company: Middles = new Map();
  for (const [from, to, share] of [
    [0.8, 1, 0.16],
    [0.5, 0.8, 0.5],
    [0.22, 0.5, 0.72],
    [0.04, 0.22, 0.85],
  ])
    for (const place of order) {
      const {
        o,
        age: old,
        stand: { out: far, id: patch },
      } = place;
      if (old > share || taken.has(o)) continue;
      if (place.mix < 0) place.mix = stand(company, o.p, COMPANY).id;
      const [x, y, z] = o.p,
        mixes = o.u[1] > TOP ? lists.tops : lists.sides,
        id = place.mix,
        list = mixes[Math.floor(id * mixes.length)],
        pick = hash(x, y * 3, z),
        // one of `from`, by how far `pick` lies between two shares
        one = (from: Kind[], lo: number, hi: number) =>
          from[Math.floor(((pick - lo) / (hi - lo)) * from.length)],
        kind =
          pick < COMMONEST
            ? list[0]
            : pick < TOGETHER
              ? one(list.slice(1), COMMONEST, TOGETHER)
              : one(lists.all, TOGETHER, 1),
        t = from + (to - from) * hash(x, y, z * 5),
        // some stands settled long ago, others lately
        age = 0.7 + 0.5 * ((patch * 17) % 1),
        [least, most] = [kind.size[0] * 0.65, kind.size[1] * 1.3],
        // smaller towards the edge of the stand
        s = Math.min(
          (least + (most - least) * t ** 1.25) *
            age *
            (1 - 0.3 * Math.min(1, far)) *
            (wreck ? 0.9 : 1),
          o.most ?? 1e3,
        ),
        r = s * kind.apart;
      if (!clear(o.p, r) || !open(o.p, r)) continue;
      const sp = speciesIndex(kind.id),
        { data } = SPECIES[sp],
        shade = 0.72 + 0.56 * hash(z, x, y),
        // a stand has one pair of colours; carnation corals are mixed
        turn =
          ((id * 31) % 1) * kind.colours.length +
          (kind === CARNATION ? hash(x, z, y) * 1.3 : 0),
        own = kind.colours[Math.floor(turn % kind.colours.length)].map((c) =>
          linear(c).map((v) => v * shade),
        ) as [number[], number[]],
        // a fan stands up, across the current that feeds it, as its neighbours do
        u =
          kind.fan || sp < SOFT.length
            ? norm(add(o.u as Vec3, [0, kind.fan ? 0.9 : 0.2, 0]))
            : o.u;
      const piece: Growth = {
        k: 6,
        at: o.at,
        p: o.p,
        r,
        s,
        u,
        y: kind.fan
          ? facing(u) + (hash(y, z, x) - 0.5) * 0.9
          : (o.y ?? hash(y + 5, z, x) * 6.283),
        c: linear(data.morphs[0].polyp),
        l: o.l,
        f: data.sway,
        sp,
        morph: 0,
        own,
        mute: wreck ? 0 : undefined,
        // beyond that its colour on the ground stands in for it (terrain/coat.ts)
        within: s / SMALL,
      };
      if (!fits(piece)) continue;
      out.push(piece);
      taken.add(o);
      note(o.p, r);
    }
  return out;
}
