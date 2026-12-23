// The reef mesh in chunks, drawn finer the nearer they are. The mesh itself is built once (mesh.ts), because
// growth and fish are placed on it. Here its triangles are sorted into cubes, and each frame the cubes in view
// are split by their distance: the vertex shader (shaders/detail.ts) shapes the new points.
import type { Terrain } from "./mesh";
import type { Growth } from "../growth/place";
import { COARSE, FINE, CARVE } from "../shaders/detail";
import { ST, VB } from "../render/gpu";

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

export type Reef = ReturnType<typeof createReefChunks>;

export function createReefChunks(dev: GPUDevice, T: Terrain, inst: Growth[]) {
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
      split: 1,
      distance: 0,
    });
    for (const t of list) ids.push(t);
  }
  // Growth stands on mesh points. There the shape carves less, so that nothing is left hanging over a hollow.
  const pins = new Float32Array(V.length / 8).fill(1);
  for (const o of inst)
    if (o.at !== undefined)
      pins[o.at] = Math.min(pins[o.at], o.k === 5 ? 0.6 : 0.25);
  const triangles = filled(dev, new Uint32Array(ids), VB),
    pin = filled(dev, pins, ST),
    patterns = SPLITS.map(({ n }) => {
      const p = pattern(n);
      return { n, b: filled(dev, p, GPUBufferUsage.INDEX), count: p.length };
    });

  let order: Chunk[] = [];
  return {
    pin,
    chunks,
    /**
     * Chooses what to draw from `eye`, looking along F, with `half` the angle from F to a corner of the view.
     */
    select(eye: number[], F: number[], half: number): void {
      order = [];
      for (const c of chunks) {
        const d = Math.hypot(
          ...eye.map((e, k) => Math.max(c.lo[k] - e, 0, e - c.hi[k])),
        );
        c.distance = d;
        c.split = SPLITS.find((s) => d < s.within)!.n;
        const to = eye.map((e, k) => (c.lo[k] + c.hi[k]) / 2 - e),
          far = Math.hypot(...to),
          size = Math.hypot(...c.hi.map((h, k) => h - c.lo[k])) / 2 + CARVE;
        if (far > size) {
          const off = Math.acos(
            Math.max(
              -1,
              Math.min(1, (to[0] * F[0] + to[1] * F[1] + to[2] * F[2]) / far),
            ),
          );
          if (off > half + Math.asin(size / far)) continue;
        }
        order.push(c);
      }
      // Near ones first, so that what is behind them fails the depth test early.
      order.sort((a, b) => a.distance - b.distance);
    },
    /** Draws the chunks chosen. The reef pipeline and its bind group are set. */
    draw(p: GPURenderPassEncoder): void {
      p.setVertexBuffer(0, triangles);
      for (const c of order) {
        const s = patterns.find((s) => s.n === c.split)!;
        p.setIndexBuffer(s.b, "uint32");
        p.drawIndexed(s.count, c.count, 0, 0, c.first);
      }
    },
    /** How many chunks were drawn at each split. */
    drawn: () =>
      SPLITS.map(({ n }) => order.filter((c) => c.split === n).length),
  };
}
