// The shaggy coat of a wreck overgrown by algae and hydroids: short stiff tufts on every face, thick and long in
// clumps along beams, posts and plate edges, so that their outline is ragged as in photographs. Drawn as plain
// blades of one triangle each, made in the vertex shader from one small record per tuft.
import { hypot3 } from "../maths/hypot";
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

/** The placed tufts, in the order of their cubes. */
export interface Tufts {
  rows: Float32Array;
  cells: Cell[];
}

/** The number `k` of a point in the triangle of the corners that begin at a, b and c. */
const at = (
  V: Float32Array,
  a: number,
  b: number,
  c: number,
  k: number,
  u: number,
  w: number,
) => V[a + k] + (V[b + k] - V[a + k]) * u + (V[c + k] - V[a + k]) * w;

/** The tufts, sorted by cube; within one they are in random order, so that any first part is an even thinning. */
export function placeShag(
  T: Pick<Terrain, "V" | "I"> & {
    field: Pick<Terrain["field"], "floorHeight" | "floorTop" | "moundsFrom">;
  },
  length = 1,
): Tufts {
  const R = rng("wreck shag"),
    { V, I } = T,
    { floorHeight, floorTop, moundsFrom } = T.field;
  // What each corner is made of; 0 off the ship.
  const madeOf = new Float64Array(V.length / 8);
  for (let k = 0; k < madeOf.length; k++) {
    const made = hypot3(V[k * 8 + 3], V[k * 8 + 4], V[k * 8 + 5]);
    if (made > MATERIAL.wreck - 0.4) madeOf[k] = made;
  }
  // Every tuft found, ROW numbers each, and the tufts of each cube. There are hundreds of thousands.
  let found = new Float64Array(ROW << 16),
    n = 0;
  const byCell = new Map<number, number[]>();
  // One tuft is mostly in the same cube as the one before it.
  let lastKey = -1,
    cell: number[] = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      madeA = madeOf[a],
      madeB = madeOf[b],
      madeC = madeOf[c];
    if (!madeA || !madeB || !madeC) continue;
    const A = a * 8,
      B = b * 8,
      C = c * 8;
    const ux = V[B] - V[A],
      uy = V[B + 1] - V[A + 1],
      uz = V[B + 2] - V[A + 2],
      wx = V[C] - V[A],
      wy = V[C + 1] - V[A + 1],
      wz = V[C + 2] - V[A + 2];
    // Well above the floor the whole triangle over: then its height need not be asked for each tuft.
    const high =
      Math.min(V[A + 1], V[B + 1], V[C + 1]) > floorTop + 0.13 &&
      Math.max(
        Math.abs(V[A]) + Math.abs(V[A + 2]),
        Math.abs(V[B]) + Math.abs(V[B + 2]),
        Math.abs(V[C]) + Math.abs(V[C + 2]),
      ) < moundsFrom;
    const area =
      0.5 * hypot3(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
    for (let left = Math.floor(area * DENSITY + R.next()); left > 0; left--) {
      let u = R.next(),
        w = R.next();
      if (u + w > 1) {
        u = 1 - u;
        w = 1 - w;
      }
      // the normal between the corners is shorter than theirs, so it cannot tell what is there
      const x = V[A] + ux * u + wx * w,
        y = V[A + 1] + uy * u + wy * w,
        z = V[A + 2] + uz * u + wz * w,
        made = madeA + (madeB - madeA) * u + (madeC - madeA) * w,
        edge = Math.min(1, Math.max(0, (made - MATERIAL.wreck) * 1.6));
      if (y > -0.6 || (!high && y - floorHeight(x, z) < 0.12)) continue;
      const light = at(V, A, B, C, 6, u, w);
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
      const key =
        Math.floor(x / CELL) +
        512 +
        1024 *
          (Math.floor(y / CELL) + 512 + 1024 * (Math.floor(z / CELL) + 512));
      if (key !== lastKey) {
        lastKey = key;
        const known = byCell.get(key);
        if (known) cell = known;
        else byCell.set(key, (cell = []));
      }
      cell.push(n);
      const nx = at(V, A, B, C, 3, u, w),
        ny = at(V, A, B, C, 4, u, w),
        nz = at(V, A, B, C, 5, u, w),
        long = hypot3(nx, ny, nz);
      if ((n + 1) * ROW > found.length) {
        const more = new Float64Array(found.length * 2);
        more.set(found);
        found = more;
      }
      const o = n * ROW;
      found[o] = x;
      found[o + 1] = y;
      found[o + 2] = z;
      found[o + 3] = size * length;
      found[o + 4] = nx / long;
      found[o + 5] = ny / long;
      found[o + 6] = nz / long;
      found[o + 7] = R.next();
      found[o + 8] = light;
      found[o + 9] = at(V, A, B, C, 7, u, w);
      found[o + 10] = R.next();
      found[o + 11] = edge;
      n++;
    }
  }
  const rows = new Float32Array(n * ROW),
    cells: Cell[] = [];
  let first = 0;
  for (const tufts of byCell.values()) {
    // By rank, then by the order they were found in. A rank is a whole number of 2 ** -32, so both fit in one
    // number exactly, and numbers sort many times faster than anything that needs a rule.
    const cell = Float64Array.from(
      tufts,
      (k, j) => found[k * ROW + 7] * 2 ** 53 + j,
    )
      .sort()
      .map((x) => tufts[x - Math.floor(x / 2 ** 21) * 2 ** 21]);
    const middle: [number, number, number] = [0, 0, 0],
      count = cell.length;
    for (let k = 0; k < count; k++) {
      const from = cell[k] * ROW,
        to = (first + k) * ROW;
      for (let j = 0; j < ROW; j++) rows[to + j] = found[from + j];
      rows[to + 7] = k / count;
      for (let j = 0; j < 3; j++) middle[j] += found[from + j] / count;
    }
    let far = 0;
    for (const k of cell)
      far = Math.max(
        far,
        (found[k * ROW] - middle[0]) ** 2 +
          (found[k * ROW + 1] - middle[1]) ** 2 +
          (found[k * ROW + 2] - middle[2]) ** 2,
      );
    cells.push({ first, count, at: middle, reach: Math.sqrt(far) + 0.3 });
    first += count;
  }
  return { rows, cells };
}

export function createShag(
  dev: GPUDevice,
  globals: GPUBuffer,
  { rows, cells }: Tufts,
): Shag {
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
          d = hypot3(x, y, z),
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
