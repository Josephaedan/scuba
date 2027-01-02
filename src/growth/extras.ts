// The black corals, whip corals, sponges and small fans the prototype had none of. They are placed after
// everything else, from their own seeded stream, so nothing placed before them moves.
import type { Site } from "../config/parse";
import { hex } from "../maths/colour";
import { add, len, norm, sub } from "../maths/vec";
import type { Vec3 } from "../maths/types";
import type { Terrain } from "../terrain/mesh";
import type { Growth } from "./place";
import { rng } from "./rng";
import { cubeKey } from "../maths/cells";
import { stands } from "./stands";
import { placeWreckGrowth, plantWreck } from "./wreck";
import { amount, grows, speciesIndex, speciesOf, SPECIES, suits } from "./zoo";

/** How many of each are wanted. */
const WANT: [string, number][] = [
  ["xestospongia-testudinaria", 45],
  ["anthogorgia-caerulea", 70],
  ["antipathes", 75],
  ["junceella", 130],
  ["tube-sponge", 120],
  ["acanthella-cavernosa", 100],
];

/**
 * The rest of the corals and anemones a site may record, placed only where it lists them by id. They come after
 * all of the above, so nothing already there moves.
 */
const RECORDED: [string, number][] = [
  ["stichodactyla-mertensii", 8],
  ["entacmaea-quadricolor", 14],
  ["ctenocella-pectinata", 16],
  ["melithaea-ochracea", 40],
  ["acanthogorgia", 40],
  ["euplexaura", 45],
  ["scleronephthya", 90],
  ["parasphaerasclera", 70],
  ["rhodactis-rhodostoma", 35],
  ["pavona-maldivensis", 40],
  ["pavona-varians", 60],
  ["leptastrea", 60],
  ["hydnophora", 45],
  ["gardineroseris-planulata", 35],
  // Temperate kelp forest species (grown only when listed by id in site.corals).
  ["cribrinopsis-albopunctata", 48],
  ["urticina-piscivora", 40],
  ["balanophyllia-elegans", 55],
  ["tethya-californiana", 36],
  ["corynactis-californica", 60],
  ["epiactis-prolifera", 45],
  ["urtibrina-rimicola", 40],
  ["urticina-grebelnyi", 22],
  ["anthopleura-artemisia", 24],
  ["anthopleura-sola", 18],
  ["metridium-farcimen", 22],
];

/**
 * Everything a site with the natural look grows but its anemones, which are among `inst`. On a reef it stands where the
 * evenly scattered growth would have. `avoid` are places where an animal rests.
 */
export function plantNaturally(
  T: Terrain,
  site: Site,
  inst: Growth[],
  avoid: number[][],
): Growth[] {
  const isAnemone = (o: Growth) =>
      SPECIES[speciesOf(o)].data.kind === "anemone",
    anemones = inst.filter(isAnemone);
  if (T.field.ships.length) return plantWreck(T, site, anemones, avoid);
  const even = placeExtras(T, site, inst, avoid),
    more = even.filter(isAnemone),
    grown = stands(
      [...inst, ...even].filter((o) => !isAnemone(o)),
      T.field,
      [...anemones, ...more],
      avoid,
      () => true,
    );
  onNearest(T, grown);
  return [...more, ...grown];
}

/** Gives each piece the vertex now nearest to it, for a stand's pieces have moved along the rock. */
function onNearest(T: Terrain, pieces: Growth[]): void {
  const cells = new Map<number, number[]>(),
    { V, reefN } = T,
    at = (x: number) => Math.floor(x / 0.6);
  for (let i = 0; i < reefN; i++) {
    const k = cubeKey(V[i * 8] / 0.6, V[i * 8 + 1] / 0.6, V[i * 8 + 2] / 0.6);
    cells.get(k)?.push(i) ?? cells.set(k, [i]);
  }
  for (const o of pieces) {
    const [x, y, z] = o.p;
    let best = Infinity;
    for (let a = -1; a < 2; a++)
      for (let b = -1; b < 2; b++)
        for (let c = -1; c < 2; c++)
          for (const i of cells.get(cubeKey(at(x) + a, at(y) + b, at(z) + c)) ??
            []) {
            const d =
              (V[i * 8] - x) ** 2 +
              (V[i * 8 + 1] - y) ** 2 +
              (V[i * 8 + 2] - z) ** 2;
            if (d < best) ((best = d), (o.at = i));
          }
  }
}

/** `avoid` are places where an animal rests. */
export function placeExtras(
  T: Terrain,
  site: Site,
  inst: Growth[],
  avoid: number[][],
): Growth[] {
  // A wreck grows its own way.
  if (T.field.ships.length) return placeWreckGrowth(T, site, inst, avoid);
  const R = rng("extra growth"),
    { floorHeight } = T.field,
    out: Growth[] = [];
  // What is already there, by the cubic metre. Turf is low enough to grow through.
  const cells = new Map<number, Growth[]>(),
    key = cubeKey,
    note = (o: Growth) => {
      const k = key(o.p[0], o.p[1], o.p[2]);
      cells.get(k)?.push(o) ?? cells.set(k, [o]);
    };
  for (const o of inst) if (o.k !== 5 && o.k !== 0) note(o);
  const clear = (p: number[], r: number): boolean => {
    for (let x = -1; x < 2; x++)
      for (let y = -1; y < 2; y++)
        for (let z = -1; z < 2; z++)
          for (const o of cells.get(key(p[0] + x, p[1] + y, p[2] + z)) ?? []) {
            // the anemonefish need room round their anemone
            const room = o.k === 2 ? o.s * 0.6 + r : (o.r + r) * 0.62;
            if (len(sub(o.p, p)) < room) return false;
          }
    return avoid.every((a) => len(sub(a, p)) > r + 0.4);
  };
  const listed = new Set(site.corals?.map((c) => c.id));
  for (const [id, want] of [
    ...WANT,
    ...RECORDED.filter(([id]) => listed.has(id)),
  ]) {
    const sp = speciesIndex(id),
      { data } = SPECIES[sp];
    if (!grows(site, sp)) continue;
    const h = data.habitat,
      // Explicitly listed RECORDED species grow even when site.growth.<kind> suppresses tropical defaults.
      rawAmount = amount(site, sp),
      many = Math.round(want * (listed.has(id) ? rawAmount || 1 : rawAmount));
    let n = 0;
    for (let t = 0; t < many * 300 && n < many; t++) {
      const i = Math.floor(R.next() * T.reefN) * 8,
        p = [T.V[i], T.V[i + 1], T.V[i + 2]],
        raw: Vec3 = [T.V[i + 3], T.V[i + 4], T.V[i + 5]],
        // Where a normal's length names the material, take the length back off.
        normal = T.field.layered ? norm(raw) : raw;
      if (
        normal[1] <= h.normalY[0] ||
        normal[1] >= h.normalY[1] ||
        p[1] > -h.minDepth ||
        p[1] - floorHeight(p[0], p[2]) < 0.4 ||
        !suits(h, p, T.V[i + 7])
      )
        continue;
      const s = R.range(...data.size),
        r = s * 0.35;
      if (!clear(p, r)) continue;
      const o: Growth = {
        k: 6,
        sp,
        at: i / 8,
        p,
        r,
        s,
        u: norm(add(normal, [0, 0.55, 0])),
        y: R.range(0, 6.28),
        c: hex(data.morphs[R.int(0, data.morphs.length - 1)].polyp),
        l: [T.V[i + 6], T.V[i + 7]],
        f: data.sway,
      };
      out.push(o);
      note(o);
      n++;
    }
  }
  return out;
}
