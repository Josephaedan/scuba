// Surface mesh extracted from the distance field.
import { createField, type Field } from "./field";
import { add, len, norm, sub } from "../maths/vec";
import type { Vec3 } from "../maths/types";
import { vn } from "../maths/noise";
import { detailMesh, lumpMesh, type Scatter } from "./wreck-detail";
import { slabMesh } from "./slab";
import { crusted, crustMesh } from "./crust";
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
    const [x, y, z, nx, ny, nz] = V.subarray(i * 8, i * 8 + 6);
    const p = [x, y, z];
    if (Math.hypot(nx, ny, nz) < MATERIAL.wreck - 0.5) {
      // What is not the ship but lies inside it, the sand in the bottom of a hold, is dark as the plating there
      // is. It is marked below the keel, where nothing of the ship is: -1 in a whole hold, less under a fallen deck.
      const day = field.ships.reduce((d, s) => Math.min(d, s.daylight(p)), 1);
      if (day < 1) out[i * 3 + 2] = -(1 - day) / 0.7;
      continue;
    }
    const ship = field.ships.reduce((a, b) =>
      b.distance(x, y, z) < a.distance(x, y, z) ? b : a,
    );
    out.set(ship.coords(p), i * 3);
  }
  return out;
}

/**
 * The baked light of each corner, evened out along the skin. It is worked out once for each half metre, which on
 * its own would show as squares.
 */
function evened(
  I: number[],
  lightOf: (k: number) => number[],
  count: number,
  passes = 6,
): Float32Array {
  let L = new Float32Array(count * 2);
  for (let k = 0; k < count; k++) L.set(lightOf(k), k * 2);
  for (let pass = 0; pass < passes; pass++) {
    const sum = L.slice(),
      n = new Float32Array(count).fill(1);
    for (let t = 0; t < I.length; t += 3)
      for (let c = 0; c < 3; c++) {
        const a = I[t + c],
          b = I[t + ((c + 1) % 3)];
        sum[a * 2] += L[b * 2];
        sum[a * 2 + 1] += L[b * 2 + 1];
        n[a]++;
      }
    for (let k = 0; k < count; k++) {
      const inv = 1 / n[k];
      L[k * 2] = sum[k * 2] * inv;
      L[k * 2 + 1] = sum[k * 2 + 1] * inv;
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

/** `bare` leaves the growth off a wreck, to compare its form with its plans. */
export function buildTerrain(site: Site, bare = false): Terrain {
  const field = createField(site);
  const { floorHeight, floorPlain, shade, bakeLight, layered, ships } = field;
  const { values: D, size: N, origin: O, cell: CELL } = field.block,
    NX = N[0],
    NXY = N[0] * N[1];
  /** The floor's unit normal, made as long as the number for sand. */
  const sandNormal = (x: number, z: number) =>
    (field.floorNormal?.(x, z) ?? [0, 1, 0]).map((n) => n * MATERIAL.sand);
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
      const [x, y, z] = SKY[k];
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
  checkFits(site, field);
  const daylight = (p: number[]) =>
    field.ships.reduce((d, s) => Math.min(d, s.daylight(p)), 1);
  const id = new Int32Array(D.length).fill(-1),
    V: number[] = [],
    I: number[] = [];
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
  for (let k = 0; k < N[2] - 1; k++)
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
        id[i] = V.length / 8;
        const outMade = cargo ? MATERIAL.wreck + cargo : made;
        V.push(...P, G[0] * outMade, G[1] * outMade, G[2] * outMade, ...L);
        if (a && j && k) {
          const s = D[i] < 0;
          const q4 = (
            A: number,
            B: number,
            CC: number,
            DD: number,
            flip: boolean,
          ) => {
            if (A < 0 || B < 0 || CC < 0 || DD < 0) return;
            flip ? I.push(A, B, CC, A, CC, DD) : I.push(A, CC, B, A, DD, CC);
          };
          if (s !== D[i + 1] < 0)
            q4(id[i], id[i - NX], id[i - NX - NXY], id[i - NXY], s);
          if (s !== D[i + NX] < 0)
            q4(id[i], id[i - NXY], id[i - NXY - 1], id[i - 1], s);
          if (s !== D[i + NXY] < 0)
            q4(id[i], id[i - 1], id[i - 1 - NX], id[i - NX], s);
        }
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
      V.push(x, floorPlain(x, z) - (inn ? 1.5 : 0.05), z, ...n, 1, 1);
    }
  const sheet = { first: I.length, count: M * M * 6 };
  for (let k = 0; k < M; k++)
    for (let a = 0; a < M; a++) {
      const i = b0 + a + k * (M + 1);
      I.push(i, i + M + 1, i + 1, i + 1, i + M + 1, i + M + 2);
    }
  if (!bare && ships.some((s) => s.overgrowth > 0.6)) {
    // The lips of the holes in an overgrown hull are round, so its light has no hard steps either.
    const own = I.slice(0, sheet.first),
      light = evened(own, (k) => [V[k * 8 + 6], V[k * 8 + 7]], b0, 2);
    for (let k = 0; k < b0; k++)
      if (Math.hypot(V[k * 8 + 3], V[k * 8 + 4], V[k * 8 + 5]) > 2.5) {
        // and the back of a plate in open water has the light of the water round it
        const open = 0.42 * daylight([V[k * 8], V[k * 8 + 1], V[k * 8 + 2]]);
        V[k * 8 + 6] = Math.max(light[k * 2], open);
        V[k * 8 + 7] = light[k * 2 + 1];
      }
  }
  // The thin parts of wrecks, lit like the rest. Then they go into the field, to be bumped into.
  const lights = new Map<number, number[]>();
  /** Light on a thin part: baked as for the hull, once for each half metre and facing. */
  const lightOn = (p: number[], n: number[]) => {
    // One number for the place and the facing: a string for each corner is slow to make.
    let key = 0;
    for (let k = 0; k < 3; k++)
      key = key * 4096 + Math.round(p[k] * 1.6) + 2048;
    for (let k = 0; k < 3; k++) key = key * 3 + Math.round(n[k]) + 1;
    let l = lights.get(key);
    if (!l) {
      l = bakeLight(p, n);
      const open =
        Math.min(1, openness(p[0], p[1], p[2], n[0], n[1], n[2]) * 1.5) ** 1.3;
      const day = daylight(p);
      lights.set(
        key,
        (l = [
          l[0] * (0.16 + 0.84 * open) * day,
          l[1] * (0.3 + 0.7 * open) * day,
        ]),
      );
    }
    return l;
  };
  /** Adds triangles given as position, normal and how much of an edge each corner is. */
  const extra = (d: number[], clear = 0, lit = false) => {
    for (let i = 0; i < d.length; i += 7) {
      const p = d.slice(i, i + 3),
        n = d.slice(i + 3, i + 6);
      I.push(V.length / 8);
      V.push(
        ...p,
        ...n.map((x) => x * (MATERIAL.wreck + d[i + 6])),
        // A lump lies against the plate: its light is that of the water just over it.
        ...openly(
          lightOn(
            p.map((x, k) => x + n[k] * clear),
            n,
          ),
          lit,
        ),
      );
    }
  };
  /** A thing lit as though nothing hung over it: its sides do not fall into the dark under the hull. */
  const openly = ([sky, sun]: number[], lit: boolean) =>
    lit ? [Math.max(sky, 0.75), sun] : [sky, sun];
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
    for (let i = 0; i < b0; i++) {
      const v = V.slice(i * 8, i * 8 + 6),
        long = Math.hypot(v[3], v[4], v[5]);
      if (long < 2.5) continue;
      const seat = {
        p: v.slice(0, 3),
        n: v.slice(3).map((x) => x / long),
        light: [V[i * 8 + 6], V[i * 8 + 7]],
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
        for (let i = 0; i < dome.length; i += 7) {
          I.push(V.length / 8);
          const facing = dome.slice(i + 3, i + 6);
          V.push(
            ...dome.slice(i, i + 3),
            ...facing.map((x) => x * (MATERIAL.wreck + dome[i + 6])),
            ...l,
          );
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
    if (ov > 0.6) {
      // So long under water that its thin parts have grown together.
      const first = V.length / 8,
        skin = crustMesh(
          ship.slabs.filter((s) => !s.crisp),
          ship.tubes.filter(crusted),
          (p) =>
            // The field as drawn, without the scraps that were taken out of it. It has none of the thin parts yet.
            field.distanceXYZ(p[0], p[1], p[2]) < 0,
        ),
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
      for (let k = 0; k < skin.v.length / 7; k++) {
        const j = k * 7,
          made = MATERIAL.wreck + skin.v[j + 6];
        V.push(
          skin.v[j],
          skin.v[j + 1],
          skin.v[j + 2],
          skin.v[j + 3] * made,
          skin.v[j + 4] * made,
          skin.v[j + 5] * made,
          light[k * 2],
          light[k * 2 + 1],
        );
      }
      for (let k = 0; k < skin.i.length; k++) I.push(first + skin.i[k]);
      crust = { first, count: skin.v.length / 7 };
      for (const p of skin.fell) fell.push(p);
      for (const lit of [false, true])
        extra(
          detailMesh(
            ship.tubes.filter((t) => !crusted(t) && !!t.lit === lit),
            bare,
          ),
          0,
          lit,
        );
      for (const lit of [false, true]) {
        const straight: number[] = [];
        for (const s of ship.slabs)
          if (s.crisp && !!s.lit === lit) slabMesh(s, straight);
        extra(straight, 0, lit);
      }
      extra(ship.crisp);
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
    for (let i = 0; i < V.length; i += 8) {
      if (Math.abs(V[i] - c[0]) > r || Math.abs(V[i + 2] - c[2]) > r) continue;
      const long = Math.hypot(V[i + 3], V[i + 4], V[i + 5]);
      if (long < 2.5) continue;
      const near =
        1 - Math.hypot(V[i] - c[0], V[i + 1] - c[1], V[i + 2] - c[2]) / r;
      if (near <= 0) continue;
      const lit = Math.min(1, near * 2);
      V[i + 6] = Math.max(V[i + 6], 0.9 * lit);
      V[i + 7] = Math.max(V[i + 7], 0.3 * lit);
    }
  field.addStandIns(fell);
  const vertices = new Float32Array(V);
  const hull = layered ? hullCoords(vertices, field) : undefined;
  return {
    V: vertices,
    I: new Uint32Array(I),
    reefN: b0,
    sheet,
    crust,
    field,
    hull,
  };
}
