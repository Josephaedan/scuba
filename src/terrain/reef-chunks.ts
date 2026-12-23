// The reef mesh in chunks, drawn finer the nearer they are. The mesh itself is built once (mesh.ts), because
// growth and fish are placed on it. Here its triangles are sorted into cubes, and each frame the cubes in view
// are split by their distance: the vertex shader (shaders/detail.ts) shapes the new points.
import type { Growth } from "../growth/place";
import { onTriangle } from "../macro/surface";
import type { Vec3 } from "../maths/types";
import type { Terrain } from "./mesh";
import { COARSE, FINE, CARVE } from "../shaders/detail";
import { ST, VB } from "../render/gpu";

/** How much of the fine shape a mesh point takes where turf stands on it, and where anything else does. */
const TURF_PIN = 0.6,
  PIN = 0.25;
/** Growth this large, but for fans, which touch only at their stem, has the points around it held back too. */
const WIDE = 0.6,
  RING_PIN = 0.65;
/** The spacing of the reef mesh's points, m. */
const PIN_CELL = 0.45;
/** Side of a chunk, m. */
const SIDE = 6;
/** Splits of a triangle's side, finest first, and how near a chunk must be for each. */
const SPLITS = [
  { n: 4, within: FINE[1] },
  { n: 2, within: COARSE[1] },
  { n: 1, within: Infinity },
];

interface Chunk {
  lo: number[];
  hi: number[];
  /** Its triangles in the buffer of triangle numbers. */
  first: number;
  count: number;
  /** Which of SPLITS. */
  split: number;
  distance: number;
}

/** A buffer filled as it is made, so that nothing goes through the queue. */
export function filled(
  dev: GPUDevice,
  data: Uint32Array | Float32Array,
  usage: number,
): GPUBuffer {
  const b = dev.createBuffer({
    size: Math.max(16, data.byteLength),
    usage,
    mappedAtCreation: true,
  });
  const Kind = data.constructor as Float32ArrayConstructor;
  new Kind(b.getMappedRange(), 0, data.length).set(data as Float32Array);
  b.unmap();
  return b;
}

/** The points of a triangle split n times along each side, three to a small triangle. */
function pattern(n: number): Uint32Array {
  const out: number[] = [],
    at = (i: number, j: number) => (n << 16) | (i << 8) | j;
  for (let i = 0; i < n; i++)
    for (let j = 0; i + j < n; j++) {
      out.push(at(i, j), at(i + 1, j), at(i, j + 1));
      if (i + j < n - 1) out.push(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
    }
  return new Uint32Array(out);
}

/**
 * Holds back the whole shape at the corners of every triangle that comes within a disk's radius of its centre, so
 * that what is drawn there is the mesh itself. A small animal stands on the mesh.
 */
function holdUnder(
  pins: Float32Array,
  V: Float32Array,
  I: Uint32Array,
  reefN: number,
  disks: number[],
) {
  // The disks by cubic metre. A triangle is under a metre across, so one that reaches a disk has its first corner in
  // a cube within a metre of it: the few hundred thousand others are passed over at once.
  const cells = new Map<number, number[]>(),
    key = (x: number, y: number, z: number) =>
      ((Math.floor(x) + 512) * 1024 + Math.floor(y) + 512) * 1024 +
      Math.floor(z) +
      512;
  for (let d = 0; d < disks.length; d += 4) {
    const [x, y, z, r] = [0, 1, 2, 3].map((j) => disks[d + j]),
      far = r + 1;
    for (let a = Math.floor(x - far); a <= x + far; a++)
      for (let b = Math.floor(y - far); b <= y + far; b++)
        for (let c = Math.floor(z - far); c <= z + far; c++) {
          const k = key(a, b, c);
          cells.get(k)?.push(d) ?? cells.set(k, [d]);
        }
  }
  const corner = (i: number): Vec3 => [V[i * 8], V[i * 8 + 1], V[i * 8 + 2]];
  for (let t = 0; t < I.length; t += 3) {
    const i = I[t],
      j = I[t + 1],
      k = I[t + 2];
    if (i >= reefN || j >= reefN || k >= reefN) continue;
    const near = cells.get(key(V[i * 8], V[i * 8 + 1], V[i * 8 + 2]));
    const reached = near?.some((d) => {
      const p: Vec3 = [disks[d], disks[d + 1], disks[d + 2]],
        q = onTriangle(p, corner(i), corner(j), corner(k));
      return Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < disks[d + 3];
    });
    if (reached) pins[i] = pins[j] = pins[k] = 0;
  }
}

/**
 * How much of the fine shape each point of the reef takes, 0 to 1: none within a resting animal's radius and a
 * little beyond, then more, up to all of it.
 */
function pinsFor(V: Float32Array, reefN: number, rests: number[]) {
  const pins = new Float32Array(V.length / 8).fill(1);
  // the points by the cubic metre, as linked lists
  const first = new Map<number, number>(),
    after = new Int32Array(reefN),
    key = (x: number, y: number, z: number) =>
      ((x + 512) * 1024 + y + 512) * 1024 + z + 512;
  for (let i = 0; i < reefN; i++) {
    const k = key(
      Math.floor(V[i * 8]),
      Math.floor(V[i * 8 + 1]),
      Math.floor(V[i * 8 + 2]),
    );
    after[i] = first.get(k) ?? -1;
    first.set(k, i);
  }
  for (let r = 0; r < rests.length; r += 4) {
    const [x, y, z, radius] = [0, 1, 2, 3].map((j) => rests[r + j]),
      // whole triangles under it are left alone, and the shape comes back over one more cell
      none = radius + PIN_CELL * 0.75,
      all = none + PIN_CELL;
    for (let a = Math.floor(x - all); a <= x + all; a++)
      for (let b = Math.floor(y - all); b <= y + all; b++)
        for (let c = Math.floor(z - all); c <= z + all; c++)
          for (let i = first.get(key(a, b, c)) ?? -1; i >= 0; i = after[i]) {
            const d = Math.hypot(
              V[i * 8] - x,
              V[i * 8 + 1] - y,
              V[i * 8 + 2] - z,
            );
            const t = Math.min(1, Math.max(0, (d - none) / (all - none)));
            pins[i] = Math.min(pins[i], t * t * (3 - 2 * t));
          }
  }
  return pins;
}

export type Reef = ReturnType<typeof createReefChunks>;

/**
 * `rests` holds x, y, z and a radius for each animal that lies on the rock: the fine shape leaves it solid there.
 * `still` holds the same for each small animal: there the drawn rock is the mesh's own surface, to the millimetre.
 */
export function createReefChunks(
  dev: GPUDevice,
  T: Terrain,
  rests: number[],
  growth: Growth[],
  still: number[],
) {
  const { V, I, reefN } = T;
  // The flat sand sheet under the block is not drawn: the seabed tiles take its place beyond the block.
  const sheetEnd = reefN + 101 * 101;
  const bins = new Map<number, number[]>();
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (a >= reefN && a < sheetEnd) continue;
    // a number, not text: there are a quarter of a million triangles to sort while the dive loads
    let key = 0;
    for (let k = 0; k < 3; k++)
      key =
        key * 1024 +
        Math.floor((V[a * 8 + k] + V[b * 8 + k] + V[c * 8 + k]) / 3 / SIDE) +
        512;
    let list = bins.get(key);
    if (!list) bins.set(key, (list = []));
    list.push(t / 3);
  }
  const ids: number[] = [],
    chunks: Chunk[] = [];
  for (const list of bins.values()) {
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (const t of list)
      for (let c = 0; c < 3; c++)
        for (let k = 0; k < 3; k++) {
          const x = V[I[t * 3 + c] * 8 + k];
          lo[k] = Math.min(lo[k], x);
          hi[k] = Math.max(hi[k], x);
        }
    chunks.push({
      lo,
      hi,
      first: ids.length,
      count: list.length,
      split: SPLITS.length - 1,
      distance: 0,
    });
    for (const t of list) ids.push(t);
  }
  const pins = pinsFor(V, reefN, rests);
  holdUnder(pins, V, I, reefN, still);
  // Growth stands on the mesh's points, which are carved less.
  for (const o of growth)
    if (o.at !== undefined)
      pins[o.at] = Math.min(pins[o.at], o.k === 5 ? TURF_PIN : PIN);
  // and under the widest, so are the points around
  const wide = new Uint8Array(reefN);
  for (const o of growth)
    if (o.at !== undefined && o.k !== 5 && o.k !== 1 && o.s >= WIDE)
      wide[o.at] = 1;
  for (let t = 0; t < I.length; t += 3)
    if (wide[I[t]] || wide[I[t + 1]] || wide[I[t + 2]])
      for (let c = 0; c < 3; c++)
        pins[I[t + c]] = Math.min(pins[I[t + c]], RING_PIN);
  const triangles = filled(dev, new Uint32Array(ids), VB),
    pin = filled(dev, pins, ST),
    patterns = SPLITS.map(({ n }) => {
      const p = pattern(n);
      return { n, b: filled(dev, p, GPUBufferUsage.INDEX), count: p.length };
    });

  // reused every frame, so that choosing makes no garbage
  const order: Chunk[] = [];
  const nearest = (a: Chunk, b: Chunk) => a.distance - b.distance;
  return {
    pin,
    pins,
    chunks,
    /**
     * Chooses what to draw from `eye`, looking along F, with `half` the angle from F to a corner of the view.
     * `minSplit` clamps the finest allowed split (0 = 4x, 1 = 2x, 2 = 1x base mesh).
     */
    select(eye: number[], F: number[], half: number, minSplit = 0): void {
      order.length = 0;
      const [x, y, z] = eye;
      for (const c of chunks) {
        const { lo, hi } = c,
          d = Math.hypot(
            Math.max(lo[0] - x, 0, x - hi[0]),
            Math.max(lo[1] - y, 0, y - hi[1]),
            Math.max(lo[2] - z, 0, z - hi[2]),
          );
        c.distance = d;
        c.split = 0;
        while (d >= SPLITS[c.split].within) c.split++;
        if (c.split < minSplit) c.split = Math.min(minSplit, SPLITS.length - 1);
        const tx = (lo[0] + hi[0]) / 2 - x,
          ty = (lo[1] + hi[1]) / 2 - y,
          tz = (lo[2] + hi[2]) / 2 - z,
          far = Math.hypot(tx, ty, tz),
          size =
            Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + CARVE;
        if (far > size) {
          const cos = (tx * F[0] + ty * F[1] + tz * F[2]) / far;
          if (
            Math.acos(Math.max(-1, Math.min(1, cos))) >
            half + Math.asin(size / far)
          )
            continue;
        }
        order.push(c);
      }
      // Near ones first, so that what is behind them fails the depth test early.
      order.sort(nearest);
    },
    /** Draws the chunks chosen. The reef pipeline and its bind group are set. */
    draw(p: GPURenderPassEncoder): void {
      p.setVertexBuffer(0, triangles);
      for (const c of order) {
        const s = patterns[c.split];
        p.setIndexBuffer(s.b, "uint32");
        p.drawIndexed(s.count, c.count, 0, 0, c.first);
      }
    },
    /** How many chunks were drawn at each split. */
    drawn: () =>
      SPLITS.map((_, i) => order.filter((c) => c.split === i).length),
  };
}
