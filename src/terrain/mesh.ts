// Surface mesh extracted from the distance field.
import { hypot3 } from "../maths/hypot";
import { createField, type Field } from "./field";
import { add, len, norm, sub } from "../maths/vec";
import type { Vec3 } from "../maths/types";
import { vn } from "../maths/noise";
import { Numbers } from "../maths/numbers";
import type { WreckShape } from "./wreck";
import { detailMesh, lumpMesh, type Scatter } from "./wreck-detail";
import { slabMesh } from "./slab";
import {
  crusted,
  growField,
  growSkin,
  settleSkin,
  type Crust,
  type Growing,
} from "./crust";
import { reject, type Site } from "../config/parse";

/**
 * What a vertex is made of, where a site has more than rock. It is carried as the length of the normal, so that
 * the vertex layout stays as it is. A wreck goes from 3 on its plates to 4 along its edges and rails.
 */
export const MATERIAL = { rock: 1, sand: 2, wreck: 3, edge: 4 } as const;

/** The reef surface: vertices, indices and the index of the first sand vertex. */
export interface Terrain {
  V: Float32Array;
  I: Uint32Array;
  reefN: number;
  /** The indices of the coarse sand sheet, far and under the sampled block. */
  sheet: { first: number; count: number };
  /** The corners of the skin grown over the thin parts of an old wreck. */
  crust?: { first: number; count: number };
  /** For a site with a wreck or slope: the hull coordinates of each vertex, the terrain's second buffer. */
  hull?: Float32Array;
  /** The distance field the surface was extracted from. */
  field: Field;
}

/** Rejects a site whose rock is cut open by the edge of the grid, or whose dive starts inside something solid. */
/** Directions up and around, for asking how open a place is. */
const SKY = [
  [0, 1, 0],
  [0.8, 0.6, 0],
  [-0.8, 0.6, 0],
  [0, 0.6, 0.8],
  [0, 0.6, -0.8],
  [0.98, 0.2, 0],
  [0, 0.2, 0.98],
  [0, 0.2, -0.98],
];

/** Three numbers per vertex: where it is on the wreck (see WreckShape.coords), or zeros off the wreck. */
function hullCoords(V: Float32Array, field: Field): Float32Array {
  const out = new Float32Array((V.length / 8) * 3);
  for (let i = 0; i < V.length / 8; i++) {
    const at = i * 8,
      x = V[at],
      y = V[at + 1],
      z = V[at + 2],
      p = [x, y, z];
    if (hypot3(V[at + 3], V[at + 4], V[at + 5]) < MATERIAL.wreck - 0.5) {
      // What is not the ship but lies inside it, the sand in the bottom of a hold, is dark as the plating there
      // is. It is marked below the keel, where nothing of the ship is: -1 in a whole hold, less under a fallen deck.
      const day = field.ships.reduce((d, s) => Math.min(d, s.daylight(p)), 1);
      if (day < 1) out[i * 3 + 2] = -(1 - day) / 0.7;
      continue;
    }
    const ship =
        field.ships.length === 1
          ? field.ships[0]
          : field.ships.reduce((a, b) =>
              b.distance(x, y, z) < a.distance(x, y, z) ? b : a,
            ),
      c = ship.coords(p);
    out[i * 3] = c[0];
    out[i * 3 + 1] = c[1];
    out[i * 3 + 2] = c[2];
  }
  return out;
}

/**
 * The baked light of each corner, evened out along the skin. It is worked out once for each half metre, which on
 * its own would show as squares.
 */
function evened(
  corners: ArrayLike<number>,
  lightOf: (k: number) => number[],
  count: number,
  passes = 6,
): Float32Array {
  const L = new Float32Array(count * 2);
  for (let k = 0; k < count; k++) {
    const l = lightOf(k);
    L[k * 2] = l[0];
    L[k * 2 + 1] = l[1];
  }
  const n = new Float32Array(count).fill(1),
    clen = corners.length;
  for (let t = 0; t < clen; t += 3) {
    n[corners[t]]++;
    n[corners[t + 1]]++;
    n[corners[t + 2]]++;
  }
  for (let k = 0; k < count; k++) n[k] = 1 / n[k];
  const sum = new Float32Array(count * 2);
  for (let pass = 0; pass < passes; pass++) {
    sum.set(L);
    for (let t = 0; t < clen; t += 3) {
      const a0 = corners[t] * 2,
        a1 = corners[t + 1] * 2,
        a2 = corners[t + 2] * 2;
      sum[a0] += L[a1];
      sum[a0 + 1] += L[a1 + 1];
      sum[a1] += L[a2];
      sum[a1 + 1] += L[a2 + 1];
      sum[a2] += L[a0];
      sum[a2 + 1] += L[a0 + 1];
    }
    for (let k = 0; k < count; k++) {
      const inv = n[k],
        j = k * 2;
      L[j] = sum[j] * inv;
      L[j + 1] = sum[j + 1] * inv;
    }
  }
  return L;
}

function checkFits(site: Site, field: Field): void {
  const { values: D, size: N, origin: O, cell: CELL } = field.block,
    NX = N[0],
    NXY = N[0] * N[1];
  let cutTop = false,
    cutSide = false;
  for (let k = 0; k < N[2]; k++)
    for (let a = 0; a < NX; a++) {
      const column = a + k * NXY;
      if (D[column + (N[1] - 1) * NX] < 0) cutTop = true;
      if (a > 0 && a < NX - 1 && k > 0 && k < N[2] - 1) continue;
      const floor = field.floorHeight(O[0] + a * CELL, O[2] + k * CELL);
      for (let j = 0; j < N[1]; j++)
        if (O[1] + j * CELL > floor + 1 && D[column + j * NX] < 0)
          cutSide = true;
    }
  const problems: string[] = [];
  if (cutTop)
    problems.push(
      "terrain.pieces: rock comes too close to the surface once roughness is added; use a deeper crest",
    );
  if (cutSide)
    problems.push(
      "terrain.pieces: rock reaches the edge of the reef; move it closer to the centre",
    );
  const { x, z, depth } = site.start;
  if (field.distance([x, -depth, z]) < 0.4)
    problems.push("start: is inside the rock or the floor");
  // Rails and booms are drawn on their own and are not in the field yet.
  if (field.ships.some((ship) => ship.standIn(x, -depth, z) < 0.4))
    problems.push("start: is inside a rail or a boom of the wreck");
  if (problems.length) reject(problems);
}

/** The corners of the surface in some layers of the block. */
export interface Corners {
  /** The cell each is in. */
  cells: Int32Array;
  /** Eight numbers each, as in Terrain.V. */
  v: Float64Array;
}

/** The thin parts of a ship that is grown over, ready to be lit. */
export interface ThinParts {
  skin: Crust;
  /** What is drawn as it is: position, normal and edge of every corner, and whether nothing darkens it. */
  plain: { d: ArrayLike<number>; lit: boolean }[];
}

/** Parts of the terrain that were worked out beforehand (app/groundwork.ts). They are the same either way. */
export interface TerrainReady {
  field: Field;
  /** The surface of the sampled block. */
  surface?: ReturnType<typeof blockSurface>;
  /** For the one ship of a site, where that is grown over. */
  thin?: ThinParts;
  /** The light on its thin parts, by lightKey(). */
  lights?: Map<number, number[]>;
}

/** True for a ship so long under water that its thin parts have grown together. */
export const grownOver = (ship: { overgrowth: number }): boolean =>
  ship.overgrowth > 0.6;

/** What a place on the surface is made of, and how much light reaches it. */
function lighting(site: Site, field: Field) {
  const { floorHeight, bakeLight, ships } = field;
  const hasRock = site.terrain.pieces.some(
    (p) => p.type !== "wreck" && p.type !== "slope" && p.type !== "sand",
  );
  const noBogusRock = !hasRock && ships.some((s) => s.overgrowth > 0.6);
  const material = (p: number[]): number => {
    const above = p[1] - floorHeight(p[0], p[2]);
    for (const s of ships)
      if (s.distance(p[0], p[1], p[2]) < Math.min(0.3, above))
        return MATERIAL.wreck + s.edge([p[0], p[1], p[2]]);
    // On concave hull/bulkhead seams of overgrown wrecks, marching-cubes interpolation can land
    // just past 0.3 m from the SDF; classify above-floor points as wreck so no rock fan appears.
    if (noBogusRock && above >= 0.7) {
      for (const s of ships)
        if (s.distance(p[0], p[1], p[2]) < 1.2)
          return MATERIAL.wreck + s.edge([p[0], p[1], p[2]]);
    }
    return above < 0.7 ? MATERIAL.sand : MATERIAL.rock;
  };
  /**
   * How much of the water above can be seen from a point of the wreck, 0 to 1. The holds are nearly black by
   * day: the plain ambient light in the shaders knows nothing of the plating overhead.
   */
  const openness = (
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number,
  ): number => {
    let seen = 0;
    const ox = px + nx * 0.6,
      oy = py + ny * 0.6,
      oz = pz + nz * 0.6;
    const sx = px + nx * 0.3,
      sy = py + ny * 0.3,
      sz = pz + nz * 0.3;
    for (let k = 0; k < SKY.length; k++) {
      const way = SKY[k],
        x = way[0],
        y = way[1],
        z = way[2];
      // Start off the surface, so that a ray does not stop at the plate it leaves.
      let t = 1;
      for (; t < 14;) {
        const h = field.distanceXYZ(ox + x * t, oy + y * t, oz + z * t);
        if (h < 0.1) break;
        t += Math.max(0.6, h);
      }
      if (t >= 14) {
        let blocked = false;
        for (let s = 0; s < ships.length; s++) {
          if (ships[s].shadedXYZ(sx, sy, sz, x, y, z, 14)) {
            blocked = true;
            break;
          }
        }
        if (!blocked) seen++;
      }
    }
    return seen / SKY.length;
  };
  const daylight = (p: number[]) =>
    ships.reduce((d, s) => Math.min(d, s.daylight(p)), 1);
  /** Light on a thin part of a wreck: baked as for the hull. */
  const thinLight = (p: number[], n: number[]): number[] => {
    const l = bakeLight(p, n),
      open =
        Math.min(1, openness(p[0], p[1], p[2], n[0], n[1], n[2]) * 1.5) ** 1.3,
      day = daylight(p);
    return [l[0] * (0.16 + 0.84 * open) * day, l[1] * (0.3 + 0.7 * open) * day];
  };
  return { material, openness, daylight, thinLight };
}

/**
 * The light on a thin part is worked out once for each half metre and facing: this is their number. A string for
 * each corner would be slow to make.
 */
function lightKey(x: number, y: number, z: number, n: ArrayLike<number>) {
  let key = Math.round(x * 1.6) + 2048;
  key = key * 4096 + Math.round(y * 1.6) + 2048;
  key = key * 4096 + Math.round(z * 1.6) + 2048;
  for (let k = 0; k < 3; k++) key = key * 3 + Math.round(n[k]) + 1;
  return key;
}

/** The places to work out the light on the thin parts at, in the order they are met: six numbers each. */
export function placesToLight({ skin, plain }: ThinParts): {
  keys: number[];
  places: Float64Array;
} {
  const seen = new Set<number>(),
    places: number[] = [];
  for (const d of [skin.v, ...plain.map((p) => p.d)])
    for (let i = 0; i < d.length; i += 7) {
      const n = [d[i + 3], d[i + 4], d[i + 5]],
        key = lightKey(d[i], d[i + 1], d[i + 2], n);
      if (seen.has(key)) continue;
      seen.add(key);
      places.push(d[i], d[i + 1], d[i + 2], n[0], n[1], n[2]);
    }
  return { keys: [...seen], places: Float64Array.from(places) };
}

/** The light at some of those places, two numbers each. */
export function lightPlaces(
  site: Site,
  field: Field,
  places: Float64Array,
): Float64Array {
  const { thinLight } = lighting(site, field),
    out = new Float64Array(places.length / 3);
  for (let i = 0, o = 0; i < places.length; i += 6) {
    const l = thinLight(
      [places[i], places[i + 1], places[i + 2]],
      [places[i + 3], places[i + 4], places[i + 5]],
    );
    out[o++] = l[0];
    out[o++] = l[1];
  }
  return out;
}

/** The thin parts of a ship that is grown over. `field` is the site's before they are added to it. */
export function thinParts(
  ship: WreckShape,
  field: Field,
  shares: Growing[] = [growField(ship)],
  plain = plainParts(ship),
): ThinParts {
  const skin = settleSkin(
    growSkin(shares),
    // The field as drawn, without the scraps that were taken out of it. It has none of the thin parts yet.
    (p) => field.distanceXYZ(p[0], p[1], p[2]) < 0,
  );
  return { skin, plain };
}

/** The thin parts of a ship that keep their own shape. */
export function plainParts(ship: WreckShape): ThinParts["plain"] {
  const plain: ThinParts["plain"] = [];
  for (const lit of [false, true])
    plain.push({
      d: detailMesh(ship.tubes.filter((t) => !crusted(t) && !!t.lit === lit)),
      lit,
    });
  for (const lit of [false, true]) {
    const straight: number[] = [];
    for (const s of ship.slabs)
      if (s.crisp && !!s.lit === lit) slabMesh(s, straight);
    plain.push({ d: straight, lit });
  }
  plain.push({ d: ship.crisp, lit: false });
  return plain;
}

/**
 * The corners of the surface, one in each cell of the block that it passes through. With `share`, only in every
 * `every`th layer of cells from `first` on.
 */
export function cornersOf(
  site: Site,
  field: Field,
  share = { first: 0, every: 1 },
): Corners {
  const { shade, layered, ships } = field,
    { material, openness, daylight } = lighting(site, field),
    { values: D, size: N, origin: O, cell: CELL } = field.block,
    NX = N[0],
    NXY = N[0] * N[1],
    cells: number[] = [],
    V: number[] = [];
  const C = [0, 1, NX, NX + 1, NXY, NXY + 1, NXY + NX, NXY + NX + 1],
    E = [
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
      [0, 2],
      [1, 3],
      [4, 6],
      [5, 7],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ];
  for (let k = share.first; k < N[2] - 1; k += share.every)
    for (let j = 0; j < N[1] - 1; j++)
      for (let a = 0; a < NX - 1; a++) {
        const i = a + j * NX + k * NXY;
        let m = 0;
        for (let c = 0; c < 8; c++) if (D[i + C[c]] < 0) m |= 1 << c;
        if (m === 0 || m === 255) continue;
        let x = 0,
          y = 0,
          z = 0,
          n = 0;
        for (const [p, q] of E) {
          if (((m >> p) & 1) === ((m >> q) & 1)) continue;
          const u = D[i + C[p]],
            w = D[i + C[q]],
            t = u / (u - w);
          x += (p & 1) + ((q & 1) - (p & 1)) * t;
          y += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t;
          z += (p >> 2) + ((q >> 2) - (p >> 2)) * t;
          n++;
        }
        const P = [
            O[0] + (a + x / n) * CELL,
            O[1] + (j + y / n) * CELL,
            O[2] + (k + z / n) * CELL,
          ],
          { normal: G, light: L } = shade(P),
          made = layered ? material(P) : MATERIAL.rock;
        let cargo = 0;
        if (made >= MATERIAL.wreck) {
          for (let s = 0; s < ships.length; s++) {
            const c = ships[s].cargoAt(P[0], P[1], P[2]);
            if (c) {
              cargo = c;
              break;
            }
          }
          // The hull's own skin is not darkened by the hole beside it: that drew soft smudges round every one.
          const skin = ships.some(
            (s) =>
              (G[1] > -0.3 || s.solidShading) &&
              s.skin(P) &&
              (s.overgrowth <= 0.6 || s.outward(P, G)),
          );
          const open = Math.max(
            Math.min(1, openness(P[0], P[1], P[2], G[0], G[1], G[2]) * 1.5) **
              1.3,
            skin ? 0.7 : 0,
          );
          L[0] *= 0.16 + 0.84 * open;
          L[1] *= 0.3 + 0.7 * open;
          // Nor by the shadows that a rail or a spar would throw on a face the sun only grazes.
          if (skin) {
            L[0] = Math.max(L[0], 0.6);
            L[1] = Math.max(L[1], 0.4);
          }
        }
        // Sand under the overhang of a solid-shaded or bare-footed hull is not left black: it showed as teeth.
        else if (
          ships.some(
            (s) =>
              (s.solidShading || s.bareFoot) &&
              s.distance(P[0], P[1], P[2]) < 2,
          )
        ) {
          L[0] = Math.max(L[0], 0.55);
          L[1] = Math.max(L[1], 0.35);
        }
        const day = daylight(P);
        L[0] *= day;
        L[1] *= day;
        const long = cargo ? MATERIAL.wreck + cargo : made;
        cells.push(i);
        V.push(P[0], P[1], P[2], G[0] * long, G[1] * long, G[2] * long);
        V.push(L[0], L[1]);
      }
  return { cells: Int32Array.from(cells), v: Float64Array.from(V) };
}

/**
 * The surface of the sampled block and the sheet of sand round it. `shares` are its corners as cornersOf() gives them.
 */
export function blockSurface(
  site: Site,
  field: Field,
  shares = [cornersOf(site, field)],
  bare = false,
) {
  const { daylight } = lighting(site, field);
  const { floorPlain, layered, ships } = field;
  const { values: D, size: N, origin: O, cell: CELL } = field.block,
    NX = N[0],
    NXY = N[0] * N[1];
  /** The floor's unit normal, made as long as the number for sand. */
  const sandNormal = (x: number, z: number) =>
    (field.floorNormal?.(x, z) ?? [0, 1, 0]).map((n) => n * MATERIAL.sand);
  checkFits(site, field);
  const id = new Int32Array(D.length).fill(-1),
    V = new Numbers(),
    I = new Numbers();
  // Every corner, in the order of the cells.
  const at = shares.map(() => 0);
  for (let k = 0; k < N[2] - 1; k++) {
    const which = k % shares.length,
      { cells, v } = shares[which],
      end = (k + 1) * NXY;
    let c = at[which];
    for (; c < cells.length && cells[c] < end; c++) {
      const o = V.room(8);
      id[cells[c]] = o / 8;
      for (let n = 0; n < 8; n++) V.a[o + n] = v[c * 8 + n];
    }
    at[which] = c;
  }
  // Four cells round an edge that goes through the surface make two triangles.
  for (let k = 1; k < N[2] - 1; k++)
    for (let j = 1; j < N[1] - 1; j++)
      for (let a = 1; a < NX - 1; a++) {
        const i = a + j * NX + k * NXY;
        if (id[i] < 0) continue;
        const s = D[i] < 0;
        const q4 = (
          A: number,
          B: number,
          CC: number,
          DD: number,
          flip: boolean,
        ) => {
          if (A < 0 || B < 0 || CC < 0 || DD < 0) return;
          if (flip) {
            I.push3(A, B, CC);
            I.push3(A, CC, DD);
          } else {
            I.push3(A, CC, B);
            I.push3(A, DD, CC);
          }
        };
        if (s !== D[i + 1] < 0)
          q4(id[i], id[i - NX], id[i - NX - NXY], id[i - NXY], s);
        if (s !== D[i + NX] < 0)
          q4(id[i], id[i - NXY], id[i - NXY - 1], id[i - 1], s);
        if (s !== D[i + NXY] < 0)
          q4(id[i], id[i - 1], id[i - 1 - NX], id[i - NX], s);
      }
  // coarse sand out to the visibility limit
  const b0 = V.length / 8,
    M = 100,
    W = 2.6;
  for (let k = 0; k <= M; k++)
    for (let a = 0; a <= M; a++) {
      const x = (a - M / 2) * W,
        z = (k - M / 2) * W,
        // Where the sampled block has its own floor, this sheet lies under it.
        inn =
          x > O[0] + 4 &&
          x < O[0] + (N[0] - 1) * CELL - 4 &&
          z > O[2] + 4 &&
          z < O[2] + (N[2] - 1) * CELL - 4;
      const n = layered ? sandNormal(x, z) : [0, 1, 0];
      const y = floorPlain(x, z) - (inn ? 1.5 : 0.05);
      const o = V.room(8);
      V.a.set([x, y, z, ...n, 1, 1], o);
    }
  const sheet = { first: I.length, count: M * M * 6 };
  for (let k = 0; k < M; k++)
    for (let a = 0; a < M; a++) {
      const i = b0 + a + k * (M + 1);
      I.push3(i, i + M + 1, i + 1);
      I.push3(i + 1, i + M + 1, i + M + 2);
    }
  if (!bare && ships.some((s) => s.overgrowth > 0.6)) {
    // The lips of the holes in an overgrown hull are round, so its light has no hard steps either.
    const own = Uint32Array.from(I.a.subarray(0, sheet.first)),
      v = V.a,
      light = evened(own, (k) => [v[k * 8 + 6], v[k * 8 + 7]], b0, 2);
    for (let k = 0; k < b0; k++)
      if (hypot3(v[k * 8 + 3], v[k * 8 + 4], v[k * 8 + 5]) > 2.5) {
        // and the back of a plate in open water has the light of the water round it
        const open = 0.42 * daylight([v[k * 8], v[k * 8 + 1], v[k * 8 + 2]]);
        v[k * 8 + 6] = Math.max(light[k * 2], open);
        v[k * 8 + 7] = light[k * 2 + 1];
      }
  }
  return { V, I, sheet, count: b0 };
}

/** `bare` leaves the growth off a wreck, to compare its form with its plans. */
export function buildTerrain(
  site: Site,
  bare = false,
  ready?: TerrainReady,
): Terrain {
  const field = ready?.field ?? createField(site),
    { floorHeight, ships, layered } = field,
    { daylight, thinLight } = lighting(site, field),
    {
      V,
      I,
      sheet,
      count: b0,
    } = ready?.surface ?? blockSurface(site, field, undefined, bare);
  // The thin parts of wrecks, lit like the rest. Then they go into the field, to be bumped into.
  const lights = ready?.lights ?? new Map<number, number[]>();
  /** Light on a thin part, once for each half metre and facing. */
  const lightOn = (p: number[], n: number[]) => {
    const key = lightKey(p[0], p[1], p[2], n);
    let l = lights.get(key);
    if (!l) lights.set(key, (l = thinLight(p, n)));
    return l;
  };
  /** Adds triangles given as position, normal and how much of an edge each corner is. */
  const extra = (d: ArrayLike<number>, lit = false) => {
    let to = V.room((d.length / 7) * 8),
      corner = to / 8,
      o = I.room(d.length / 7);
    const v = V.a;
    for (let i = 0; i < d.length; i += 7, to += 8) {
      const n = [d[i + 3], d[i + 4], d[i + 5]],
        made = MATERIAL.wreck + d[i + 6],
        l = lightOn([d[i], d[i + 1], d[i + 2]], n);
      I.a[o++] = corner++;
      v[to] = d[i];
      v[to + 1] = d[i + 1];
      v[to + 2] = d[i + 2];
      v[to + 3] = n[0] * made;
      v[to + 4] = n[1] * made;
      v[to + 5] = n[2] * made;
      // A thing lit as though nothing hung over it: its sides do not fall into the dark under the hull.
      v[to + 6] = lit ? Math.max(l[0], 0.75) : l[0];
      v[to + 7] = l[1];
    }
  };
  let crust: Terrain["crust"];
  const fell: Vec3[] = [];
  /** Light on the skin of the thin parts. Out in the open even the back of a beam has the light of the water round it. */
  const _p3: number[] = [0, 0, 0],
    _n3: number[] = [0, 0, 0];
  const litOutside = (p: number[], n: number[]) => {
    const [sky, sun] = lightOn(p, n);
    if (ships.some((s) => s.solidShading && !s.outward(p, n)))
      return [sky, sun];
    return [Math.max(sky, 0.42 * daylight(p)), sun];
  };
  for (const ship of ships) {
    // Growth on the hull: a few low lumps on what faces up, small clumps and sponges all over the outside, and
    // the thickest of it along the edges of the deck and the upper rail.
    const up: { p: number[]; n: number[]; light?: number[] }[] = [],
      all: typeof up = [],
      rim: typeof up = [],
      rail: typeof up = [];
    for (let i = 0, v = V.a; i < b0 * 8; i += 8) {
      const long = hypot3(v[i + 3], v[i + 4], v[i + 5]);
      if (long < 2.5) continue;
      const seat = {
        p: [v[i], v[i + 1], v[i + 2]],
        n: [v[i + 3] / long, v[i + 4] / long, v[i + 5] / long],
        light: [v[i + 6], v[i + 7]],
      };
      if (seat.n[1] < -0.2 || !ship.skin(seat.p)) continue;
      // No clumps standing out just over the sand, where they read as a saw edge along a bedded hull.
      const [x, y, z] = seat.p;
      if (ship.bareFoot && y < floorHeight(x, z) + 0.9) continue;
      all.push(seat);
      if (seat.n[1] > 0.55) up.push(seat);
      if (ship.edge(seat.p as Vec3) > 0.6) rim.push(seat);
    }
    for (const t of ship.tubes) {
      if (!t.grown) continue;
      const run = sub(t.b, t.a),
        steps = Math.ceil(len(run) / 0.2);
      for (let i = 0; i <= steps; i++) {
        const p = add(t.a, run, i / steps),
          n = vn(p[0] * 4, p[1] * 4, p[2] * 4);
        rail.push({ p, n: norm([n, 1, -n]) });
      }
    }
    // A clump is lit as the plate it stands on: tracing the light to each of its corners is slow.
    const lumps = (seats: typeof up, scatter: Scatter) => {
      if (bare) return;
      lumpMesh(seats, scatter, ({ p, n, light }, dome) => {
        const l = light ?? lightOn(add(p as Vec3, n as Vec3, 0.7), n);
        let to = V.room((dome.length / 7) * 8),
          o = I.room(dome.length / 7);
        const v = V.a;
        for (let i = 0; i < dome.length; i += 7, to += 8) {
          I.a[o++] = to / 8;
          const made = MATERIAL.wreck + dome[i + 6];
          v[to] = dome[i];
          v[to + 1] = dome[i + 1];
          v[to + 2] = dome[i + 2];
          v[to + 3] = dome[i + 3] * made;
          v[to + 4] = dome[i + 4] * made;
          v[to + 5] = dome[i + 5] * made;
          v[to + 6] = l[0];
          v[to + 7] = l[1];
        }
      });
    };
    const ov = bare ? 0 : ship.overgrowth;
    lumps(up, {
      every: ov > 0.6 ? 2.0 : 2.4,
      radius: [0.2, 0.48],
      tall: ov > 0.6 ? 0.52 : 0.3,
      bare: ov > 0.6 ? 0.25 : 0.45,
    });
    lumps(all, {
      every: ov > 0.6 ? 0.72 : 0.8,
      radius: [0.1, 0.42],
      tall: ov > 0.6 ? 0.68 : 0.45,
      bare: ov > 0.6 ? 0.16 : 0.3,
      patchy: ov <= 0.6,
    });
    lumps(rim, {
      every: ov > 0.6 ? 0.46 : 0.55,
      radius: [0.09, 0.32],
      tall: ov > 0.6 ? 1.05 : 0.8,
      bare: ov > 0.6 ? 0.1 : 0.2,
    });
    if (!bare && grownOver(ship)) {
      const first = V.length / 8,
        { skin, plain } = ready?.thin ?? thinParts(ship, field),
        light = evened(
          skin.i,
          (k) => {
            const j = k * 7;
            _p3[0] = skin.v[j];
            _p3[1] = skin.v[j + 1];
            _p3[2] = skin.v[j + 2];
            _n3[0] = skin.v[j + 3];
            _n3[1] = skin.v[j + 4];
            _n3[2] = skin.v[j + 5];
            return litOutside(_p3, _n3);
          },
          skin.v.length / 7,
        );
      let to = V.room((skin.v.length / 7) * 8);
      const v = V.a;
      for (let j = 0, l = 0; j < skin.v.length; j += 7, l += 2, to += 8) {
        const made = MATERIAL.wreck + skin.v[j + 6];
        v[to] = skin.v[j];
        v[to + 1] = skin.v[j + 1];
        v[to + 2] = skin.v[j + 2];
        v[to + 3] = skin.v[j + 3] * made;
        v[to + 4] = skin.v[j + 4] * made;
        v[to + 5] = skin.v[j + 5] * made;
        v[to + 6] = light[l];
        v[to + 7] = light[l + 1];
      }
      const o = I.room(skin.i.length);
      for (let k = 0; k < skin.i.length; k++) I.a[o + k] = first + skin.i[k];
      crust = { first, count: skin.v.length / 7 };
      for (const p of skin.fell) fell.push(p);
      for (const { d, lit } of plain) extra(d, lit);
      continue;
    }
    lumps(rail, { every: 0.3, radius: [0.08, 0.24], tall: 1, bare: 0.3 });
    // Rails and rods carry thick pale growth.
    extra(detailMesh(ship.tubes, bare));
    const plates: number[] = [];
    for (const s of ship.slabs) slabMesh(s, plates);
    extra(plates);
    extra(ship.crisp);
  }
  // A little light left round what must be made out in a dark hold.
  for (const { c, r } of ships.flatMap((s) => s.glows))
    for (let i = 0, v = V.a; i < V.length; i += 8) {
      if (Math.abs(v[i] - c[0]) > r || Math.abs(v[i + 2] - c[2]) > r) continue;
      const long = hypot3(v[i + 3], v[i + 4], v[i + 5]);
      if (long < 2.5) continue;
      const near =
        1 - hypot3(v[i] - c[0], v[i + 1] - c[1], v[i + 2] - c[2]) / r;
      if (near <= 0) continue;
      const lit = Math.min(1, near * 2);
      v[i + 6] = Math.max(v[i + 6], 0.9 * lit);
      v[i + 7] = Math.max(v[i + 7], 0.3 * lit);
    }
  field.addStandIns(fell);
  const vertices = new Float32Array(V.used());
  const hull = layered ? hullCoords(vertices, field) : undefined;
  return {
    V: vertices,
    I: new Uint32Array(I.used()),
    reefN: b0,
    sheet,
    crust,
    field,
    hull,
  };
}
