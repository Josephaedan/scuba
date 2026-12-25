// The shaggy coat of a wreck overgrown by algae and hydroids: short stiff tufts on every face, thick and long in
// clumps along beams, posts and plate edges, so that their outline is ragged as in photographs. Drawn as plain
// blades of one triangle each, made in the vertex shader from one small record per tuft.
import { vn } from "../maths/noise";
import { MATERIAL, type Terrain } from "../terrain/mesh";
import { rng } from "./rng";

/** Floats per tuft: place and length; the face's normal and rank; light, shade, seed and how much of an edge. */
const ROW = 12;
/** Blades per tuft; the shader makes them. */
export const BLADES = 15;
/** The side of the cubes the tufts are drawn by, m. */
const CELL = 4;
/** Tufts wanted on a square metre of the thickest growth. */
const DENSITY = 90;

interface Cell {
  first: number;
  count: number;
  /** The middle of its tufts, and how far they reach from it. */
  at: [number, number, number];
  reach: number;
}

export interface Shag {
  /** How many tufts there are on the wreck. */
  count: number;
  /** `field` binds the distance field and its sampler. */
  use(pipe: GPURenderPipeline, field: GPUBindGroupEntry[]): void;
  draw(
    pass: GPURenderPassEncoder,
    eye: ArrayLike<number>,
    fwd: ArrayLike<number>,
    visR: number,
    far: number,
  ): void;
}

/** The share of the tufts still drawn at a distance of `d` m. The shader has the same line. */
const kept = (d: number, far: number) =>
  Math.min(1, Math.exp((6 - d) / (far * 0.55))) *
  Math.min(1, Math.max(0, (far - d) / (far * 0.25)));

/** The tufts, sorted by cube; within one they are in random order, so that any first part is an even thinning. */
export function placeShag(
  T: Terrain,
  length = 1,
): { rows: Float32Array; cells: Cell[] } {
  const R = rng("wreck shag"),
    { V, I } = T,
    { floorHeight } = T.field,
    byCell = new Map<string, number[][]>();
  const isShip = (k: number) =>
    Math.hypot(V[k * 8 + 3], V[k * 8 + 4], V[k * 8 + 5]) > MATERIAL.wreck - 0.4;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (!isShip(a) || !isShip(b) || !isShip(c)) continue;
    const A = V.subarray(a * 8, a * 8 + 8),
      B = V.subarray(b * 8, b * 8 + 8),
      C = V.subarray(c * 8, c * 8 + 8);
    // what each corner is made of; the normal between them is shorter than theirs, so it cannot tell
    const made3 = [A, B, C].map((q) => Math.hypot(q[3], q[4], q[5]));
    const ux = B[0] - A[0],
      uy = B[1] - A[1],
      uz = B[2] - A[2],
      wx = C[0] - A[0],
      wy = C[1] - A[1],
      wz = C[2] - A[2];
    const area =
      0.5 * Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
    let n = Math.floor(area * DENSITY + R.next());
    for (; n > 0; n--) {
      let u = R.next(),
        w = R.next();
      if (u + w > 1) {
        u = 1 - u;
        w = 1 - w;
      }
      const row = new Array<number>(8);
      for (let k = 0; k < 8; k++)
        row[k] = A[k] + (B[k] - A[k]) * u + (C[k] - A[k]) * w;
      const [x, y, z, nx, ny, nz, light, shade] = row,
        long = Math.hypot(nx, ny, nz),
        made = made3[0] + (made3[1] - made3[0]) * u + (made3[2] - made3[0]) * w,
        edge = Math.min(1, Math.max(0, (made - MATERIAL.wreck) * 1.6));
      if (y > -0.6 || y - floorHeight(x, z) < 0.12) continue;
      // Clumps about a metre across, and knots a hand wide in them.
      const clump =
          0.6 * vn(x * 1.1 + 40, y * 1.1, z * 1.1) +
          0.4 * vn(x * 3.7, y * 3.7 + 9, z * 3.7),
        thick = Math.min(1, Math.max(0, (clump - 0.3) / 0.35)),
        fed = 0.8 + 0.2 * Math.min(1, Math.max(light, 0) * 1.6);
      if (R.next() > (0.55 + 0.45 * Math.max(thick, edge)) * fed) continue;
      const size =
        (0.06 + 0.05 * R.next()) * (1 - edge) * (0.6 + 1.0 * thick) +
        edge * (0.07 + 0.2 * thick * (0.55 + 0.45 * R.next()));
      const key = `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
      const cell = byCell.get(key) ?? [];
      if (!cell.length) byCell.set(key, cell);
      cell.push([
        x,
        y,
        z,
        size * length,
        nx / long,
        ny / long,
        nz / long,
        R.next(),
        light,
        shade,
        R.next(),
        edge,
      ]);
    }
  }
  const all = [...byCell.values()],
    rows = new Float32Array(all.reduce((s, c) => s + c.length, 0) * ROW),
    cells: Cell[] = [];
  let first = 0;
  for (const cell of all) {
    cell.sort((p, q) => p[7] - q[7]);
    const at: [number, number, number] = [0, 0, 0];
    cell.forEach((r, k) => {
      r[7] = k / cell.length;
      rows.set(r, (first + k) * ROW);
      for (let j = 0; j < 3; j++) at[j] += r[j] / cell.length;
    });
    const reach =
      Math.sqrt(
        cell.reduce(
          (m, r) =>
            Math.max(
              m,
              (r[0] - at[0]) ** 2 + (r[1] - at[1]) ** 2 + (r[2] - at[2]) ** 2,
            ),
          0,
        ),
      ) + 0.3;
    cells.push({ first, count: cell.length, at, reach });
    first += cell.length;
  }
  return { rows, cells };
}

export function createShag(
  dev: GPUDevice,
  globals: GPUBuffer,
  T: Terrain,
  length?: number,
): Shag {
  const { rows, cells } = placeShag(T, length);
  const buffer = dev.createBuffer({
    size: Math.max(rows.byteLength, ROW * 4),
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
  });
  dev.queue.writeBuffer(buffer, 0, rows);
  let pipe: GPURenderPipeline | undefined, group: GPUBindGroup | undefined;
  return {
    count: rows.length / ROW,
    use(p, field) {
      pipe = p;
      group = dev.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: { buffer: globals } }, ...field],
      });
    },
    draw(pass, eye, fwd, visR, share) {
      if (!pipe || !group) return;
      const far = visR * 1.3;
      pass.setPipeline(pipe);
      pass.setBindGroup(0, group);
      pass.setVertexBuffer(0, buffer);
      for (const { first, count, at, reach } of cells) {
        const x = at[0] - eye[0],
          y = at[1] - eye[1],
          z = at[2] - eye[2],
          d = Math.hypot(x, y, z),
          near = Math.max(0, d - reach);
        // behind the eye, or well out of the widest view
        if (
          d > reach &&
          (x * fwd[0] + y * fwd[1] + z * fwd[2] + reach) / d < 0.3
        )
          continue;
        const n = Math.ceil(count * kept(near, far) * share);
        if (n > 0) pass.draw(BLADES * 3, n, 0, first);
      }
    },
  };
}
