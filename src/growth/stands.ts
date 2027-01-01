// PROTOTYPE (#144), look "natural": growth as it stands on a real reef. Each stretch of rock belongs to one kind, which
// stands there thickly in all its sizes, thins out to bare rock, and gives way to another kind. Tops and rims carry the
// most, steep faces a few large fans, undersides almost nothing. The places are those already found for the growth.
import { hex } from "../maths/colour";
import { add, cross, dot, norm } from "../maths/vec";
import type { Vec3 } from "../maths/types";
import type { Growth } from "./place";
import { SPECIES, speciesIndex, speciesOf } from "./zoo";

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
const OCHRE = k("paramuricea-clavata", 0.55, 1.5, 0.2, [["#d0903c", "#b06a2c"], ["#c46c38", "#a04e28"], ["#c0a050", "#94743a"]]),
  AMBER = k("eunicella-cavolini", 0.5, 1.2, 0.2, [["#d8b060", "#b88838"], ["#b88088", "#8c5660"]]),
  PURPLE = k("annella-mollis", 1.0, 3, 0.3, [["#4a3052", "#2e2036"], ["#403052", "#2a2036"], ["#50324a", "#322234"]], true),
  TAN = k("annella-mollis", 0.9, 2.4, 0.3, [["#765230", "#4c341c"], ["#6e3c2a", "#46241a"]], true),
  TUBE = k("tube-sponge", 0.4, 1.2, 0.3, [["#a08a62", "#5a4838"], ["#8a7480", "#4c3c48"], ["#94703e", "#553c22"]]),
  BARREL = k("xestospongia-testudinaria", 0.5, 1.35, 0.5, [["#8a6a5e", "#54382e"], ["#7a6c66", "#453a36"]]),
  STAG = k("acropora-staghorn", 0.6, 1.5, 0.36, [["#b8a682", "#6e5a38"], ["#a09068", "#5c4c2c"]]),
  TABLE = k("acropora-table", 0.8, 1.8, 0.42, [["#5e5238", "#4c4028"]]),
  BRAIN = k("dipsastraea", 0.35, 1.0, 0.5, [["#8c8460", "#544a2e"], ["#86745a", "#4e4030"]]),
  BOULDER = k("porites", 0.4, 1.3, 0.5, [["#8c7c58", "#5c4e34"], ["#7c7464", "#4c463a"]]),
  SOFT = k("dendronephthya", 0.3, 0.95, 0.24, [["#5a2c34", "#60504c"], ["#4c2c40", "#584a50"], ["#5e3a2c", "#625242"]]),
  BUSH = k("antipathes", 0.5, 1.4, 0.3, [["#6e5c38", "#241c12"], ["#5c6244", "#1e2014"]]),
  FUR = k("hydroid", 0.35, 0.8, 0.24, [["#9a8a68", "#5a4a30"]]),
  CRUST = k("monanchora-clathrata", 0.3, 0.8, 0.4, [["#6e3226", "#4a2016"], ["#6e4a2a", "#4a3018"]]),
  LOW = k("turf", 0.3, 0.75, 0.24, [["#6c6438", "#3e3820"], ["#6e5038", "#402c1e"]]);
/** Who stands together: the kind that holds the place, then those among it. */
const TOPS = [
    [OCHRE, AMBER, BRAIN, LOW, LOW],
    [STAG, LOW, BRAIN, BOULDER],
    [TUBE, OCHRE, LOW, STAG],
    [STAG, TUBE, LOW, TABLE],
    [PURPLE, OCHRE, TUBE, LOW],
    [TUBE, BRAIN, OCHRE, AMBER, LOW],
    [OCHRE, PURPLE, TUBE, FUR],
  ],
  WALLS = [
    [PURPLE, PURPLE, OCHRE, LOW],
    [BUSH, TAN, OCHRE],
    [SOFT, SOFT, OCHRE, LOW],
    [OCHRE, TUBE, AMBER, LOW],
    [LOW, TUBE, BARREL, CRUST],
  ],
  HULL = [
    [SOFT, LOW, CRUST, TUBE],
    [LOW, OCHRE, CRUST, FUR],
    [FUR, OCHRE, LOW, TUBE],
    [OCHRE, PURPLE, LOW, TUBE],
    [CRUST, LOW, SOFT, FUR],
    [TUBE, AMBER, LOW, BRAIN],
    [AMBER, FUR, LOW, CRUST],
  ];

/** The stand a place is in, and how far out in it: 0 in the middle, 1 and over outside. */
function stand(p: number[], cell: number) {
  const q = p.map((x) => x / cell),
    i = q.map(Math.floor);
  let best = 9, id = 0;
  for (let a = -1; a < 2; a++)
    for (let b = -1; b < 2; b++)
      for (let c = -1; c < 2; c++) {
        const [x, y, z] = [i[0] + a, i[1] + b, i[2] + c],
          r = 0.45 + 0.5 * hash(x + 9, y, z),
          d = Math.hypot(
            q[0] - x - hash(x, y, z),
            q[1] - y - hash(x, y + 31, z),
            q[2] - z - hash(x, y, z + 57),
          ) / r;
        if (d < best) (best = d), (id = hash(x + 5, y + 7, z + 3));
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

export function stands(pieces: Growth[], wreck: boolean): Growth[] {
  const out: Growth[] = [],
    cells = new Map<string, { p: number[]; r: number }[]>(),
    cellOf = (p: number[]) => p.map(Math.floor),
    clear = (p: number[], r: number) => {
      const [x, y, z] = cellOf(p);
      for (let a = -1; a < 2; a++)
        for (let b = -1; b < 2; b++)
          for (let c = -1; c < 2; c++)
            for (const o of cells.get(`${x + a},${y + b},${z + c}`) ?? [])
              if (Math.hypot(o.p[0] - p[0], o.p[1] - p[1], o.p[2] - p[2]) < Math.max(o.r, r) * 0.75 + Math.min(o.r, r) * 0.45)
                return false;
      return true;
    },
    note = (p: number[], r: number) => {
      const key = cellOf(p).join();
      cells.get(key)?.push({ p, r }) ?? cells.set(key, [{ p, r }]);
    };
  const order = pieces
    .map((o) => ({ o, h: hash(o.p[0] + 1, o.p[1], o.p[2]) }))
    .sort((a, b) => a.h - b.h);
  // anemones keep their place: their fish live there
  for (const { o } of order)
    if (SPECIES[speciesOf(o)].data.kind === "anemone") out.push(o), note(o.p, o.s * 0.5);
  // three rounds, largest first, so that small ones fill in round the large
  for (const [from, to] of [[0.62, 1], [0.25, 0.62], [0, 0.25]])
    for (const { o } of order) {
      if (SPECIES[speciesOf(o)].data.kind === "anemone") continue;
      const [x, y, z] = o.p,
        up = o.u[1],
        top = up > 0.72,
        { out: far, id } = stand(o.p, top ? 2.6 : 3.4),
        ragged = far + (hash(x * 3, y, z) - 0.5) * 0.5;
      if (ragged > (wreck ? 1.45 : top ? 1.2 : up > 0.35 ? 0.72 : 0.42)) continue;
      const from_ = top ? TOPS : wreck ? HULL : WALLS,
        list = from_[Math.floor(id * from_.length)],
        pick = hash(x, y * 3, z),
        kind = pick < 0.66 ? list[0] : list[1 + Math.floor(((pick - 0.66) / 0.34) * (list.length - 1))],
        level = kind !== TABLE || o.u[1] > 0.93,
        t = from + (to - from) * hash(x, y, z * 5),
        // smaller towards the edge of the stand
        s = (kind.size[0] + (kind.size[1] - kind.size[0]) * t * t) * (1 - 0.3 * Math.min(1, far)) * (wreck ? 0.9 : 1),
        r = s * kind.apart;
      if (!level || !clear(o.p, r)) continue;
      const sp = speciesIndex(kind.id),
        { data } = SPECIES[sp],
        shade = 0.72 + 0.56 * hash(z, x, y),
        pair = kind.colours[Math.floor(((id * 31) % 1) * kind.colours.length)].map((c) => hex(c).map((v) => v * shade)) as [number[], number[]],
        // a fan stands up, across the current that feeds it, as its neighbours do
        u = kind.fan || sp < 6 ? norm(add(o.u, [0, kind.fan ? 0.9 : 0.2, 0])) : o.u;
      out.push({
        ...o, k: 6, sp, morph: 0, s, r, u, own: pair,
        y: kind.fan ? facing(u) + (hash(y, z, x) - 0.5) * 0.9 : o.y,
        c: hex(data.morphs[0].polyp),
        f: data.sway,
        mute: wreck ? 0 : undefined,
        tint: undefined, seated: false, within: undefined,
      });
      note(o.p, r);
    }
  console.log(`stands ${out.length} of ${pieces.length}`);
  return out;
}
