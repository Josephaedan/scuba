// Surface mesh extracted from the distance field.
import { createField, type Field } from "./field";
import { detailMesh, lumpMesh } from "./wreck-detail";
import { slabMesh } from "./slab";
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
    if (Math.hypot(nx, ny, nz) < MATERIAL.wreck - 0.5) continue;
    const p = [x, y, z];
    const ship = field.ships.reduce((a, b) =>
      b.distance(x, y, z) < a.distance(x, y, z) ? b : a,
    );
    out.set(ship.coords(p), i * 3);
  }
  return out;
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

export function buildTerrain(site: Site): Terrain {
  const field = createField(site);
  const { floorHeight, shade, bakeLight, layered, ships } = field;
  const { values: D, size: N, origin: O, cell: CELL } = field.block,
    NX = N[0],
    NXY = N[0] * N[1];
  /** The floor's unit normal, made as long as the number for sand. */
  const sandNormal = (x: number, z: number) =>
    (field.floorNormal?.(x, z) ?? [0, 1, 0]).map((n) => n * MATERIAL.sand);
  const material = (p: number[]): number => {
    const above = p[1] - floorHeight(p[0], p[2]);
    for (const s of ships)
      if (s.distance(p[0], p[1], p[2]) < Math.min(0.3, above))
        return MATERIAL.wreck + s.edge([p[0], p[1], p[2]]);
    return above < 0.7 ? MATERIAL.sand : MATERIAL.rock;
  };
  /**
   * How much of the water above can be seen from a point of the wreck, 0 to 1. The holds are nearly black by
   * day: the plain ambient light in the shaders knows nothing of the plating overhead.
   */
  const openness = (p: number[], n: number[]): number => {
    let seen = 0;
    for (const [x, y, z] of SKY) {
      // Start off the surface, so that a ray does not stop at the plate it leaves.
      let t = 1;
      for (; t < 14;) {
        const h = field.distance([
          p[0] + n[0] * 0.6 + x * t,
          p[1] + n[1] * 0.6 + y * t,
          p[2] + n[2] * 0.6 + z * t,
        ]);
        if (h < 0.1) break;
        t += Math.max(0.6, h);
      }
      if (
        t >= 14 &&
        !ships.some((s) =>
          s.shaded(
            [p[0] + n[0] * 0.3, p[1] + n[1] * 0.3, p[2] + n[2] * 0.3],
            [x, y, z],
            14,
          ),
        )
      )
        seen++;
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
        if (made >= MATERIAL.wreck) {
          const open = Math.min(1, openness(P, G) * 1.5) ** 1.3;
          L[0] *= 0.16 + 0.84 * open;
          L[1] *= 0.3 + 0.7 * open;
        }
        const day = daylight(P);
        L[0] *= day;
        L[1] *= day;
        id[i] = V.length / 8;
        V.push(...P, G[0] * made, G[1] * made, G[2] * made, ...L);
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
      V.push(x, floorHeight(x, z) - (inn ? 1.5 : 0.05), z, ...n, 1, 1);
    }
  for (let k = 0; k < M; k++)
    for (let a = 0; a < M; a++) {
      const i = b0 + a + k * (M + 1);
      I.push(i, i + M + 1, i + 1, i + 1, i + M + 1, i + M + 2);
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
      const open = Math.min(1, openness(p, n) * 1.5) ** 1.3;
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
  const extra = (d: number[], clear = 0) => {
    for (let i = 0; i < d.length; i += 7) {
      const p = d.slice(i, i + 3),
        n = d.slice(i + 3, i + 6);
      I.push(V.length / 8);
      V.push(
        ...p,
        ...n.map((x) => x * (MATERIAL.wreck + d[i + 6])),
        // A lump lies against the plate: its light is that of the water just over it.
        ...lightOn(
          p.map((x, k) => x + n[k] * clear),
          n,
        ),
      );
    }
  };
  for (const ship of ships) {
    // Low lumps of growth on the upper faces, thickest along the edges.
    const seats: { p: number[]; n: number[] }[] = [];
    for (let i = 0; i < V.length / 8; i++) {
      if (i >= b0) break;
      const v = V.slice(i * 8, i * 8 + 6),
        long = Math.hypot(v[3], v[4], v[5]);
      if (long < 2.5 || v[4] / long < 0.55) continue;
      seats.push({ p: v.slice(0, 3), n: v.slice(3).map((x) => x / long) });
    }
    extra(lumpMesh(seats), 0.7);
    // Rails and rods carry thick pale growth.
    extra(detailMesh(ship.tubes));
    const plates: number[] = [];
    for (const s of ship.slabs) slabMesh(s, plates);
    extra(plates);
  }
  field.addStandIns();
  const vertices = new Float32Array(V);
  return {
    V: vertices,
    I: new Uint32Array(I),
    reefN: b0,
    field,
    hull: layered ? hullCoords(vertices, field) : undefined,
  };
}
