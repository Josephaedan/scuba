// Growth moves with the rock as it is drawn. The fine shape is known only to the reef's vertex shader, so the
// graphics card is asked once, at load, how far it moves the point under each piece: coarse and fine part apart,
// since they fade at different distances. growth/render.ts adds as much of each as the rock there has.
import type { Terrain } from "./mesh";
import { dot, sub } from "../maths/vec";
import type { Vec3 } from "../maths/types";
import type { Growth } from "../growth/place";
import { ST } from "../render/gpu";

/**
 * How far the rock's shape is held back at each piece's own place. A piece may stand a little beside its vertex
 * (growth/stands.ts), where the rock is held less than at the vertex itself.
 */
function heldAt(T: Terrain, pins: Float32Array, pieces: Growth[]): number[] {
  const { V, I } = T,
    around = new Map<number, number[]>(pieces.map((o) => [o.at!, []]));
  for (let t = 0; t < I.length; t += 3)
    for (let c = 0; c < 3; c++) around.get(I[t + c])?.push(t);
  const point = (i: number): Vec3 => [V[i * 8], V[i * 8 + 1], V[i * 8 + 2]];
  return pieces.map((o) => {
    const at = o.at!,
      a = point(at),
      d = sub(o.p, a);
    let held = pins[at],
      // the triangle it stands on is the one whose sides it lies between, or most nearly so
      outside = Infinity;
    if (dot(d, d) < 1e-8) return held;
    for (const t of around.get(at)!) {
      const [b, c] = [I[t], I[t + 1], I[t + 2]].filter((i) => i !== at),
        e = sub(point(b), a),
        f = sub(point(c), a),
        [ee, ef, ff] = [dot(e, e), dot(e, f), dot(f, f)],
        det = ee * ff - ef * ef;
      if (det < 1e-12) continue;
      const u = (ff * dot(d, e) - ef * dot(d, f)) / det,
        v = (ee * dot(d, f) - ef * dot(d, e)) / det,
        out = Math.max(0, -u, -v, u + v - 1);
      if (out >= outside) continue;
      outside = out;
      const x = Math.min(1, Math.max(0, u)),
        y = Math.min(1 - x, Math.max(0, v));
      held = pins[at] * (1 - x - y) + pins[b] * x + pins[c] * y;
    }
    return held;
  });
}

export async function seatGrowth(
  dev: GPUDevice,
  pipeline: GPUComputePipeline,
  T: Terrain,
  pins: Float32Array,
  pieces: Growth[],
  /** How far from its point a piece is looked under, m; below zero for one that lies flat. */
  footing: (o: Growth) => number,
): Promise<void> {
  const on = pieces.filter((o) => o.at !== undefined);
  if (!on.length) return;
  const seats = new Float32Array(on.length * 8),
    held = heldAt(T, pins, on);
  on.forEach((o, i) => {
    const at = o.at!,
      v = at * 8;
    seats.set([o.p[0], o.p[1], o.p[2], held[i]], i * 8);
    seats.set([T.V[v + 3], T.V[v + 4], T.V[v + 5], footing(o)], i * 8 + 4);
  });
  const size = seats.byteLength,
    given = dev.createBuffer({ size, usage: ST | GPUBufferUsage.COPY_DST }),
    moved = dev.createBuffer({
      size,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    }),
    read = dev.createBuffer({
      size,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
  try {
    dev.queue.writeBuffer(given, 0, seats);
    const encoder = dev.createCommandEncoder(),
      pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      dev.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 10, resource: { buffer: given } },
          { binding: 11, resource: { buffer: moved } },
        ],
      }),
    );
    pass.dispatchWorkgroups(Math.ceil(on.length / 64));
    pass.end();
    encoder.copyBufferToBuffer(moved, 0, read, 0, size);
    dev.queue.submit([encoder.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const all = new Float32Array(read.getMappedRange().slice(0));
    on.forEach((o, i) => (o.seat = all.subarray(i * 8, i * 8 + 8)));
  } finally {
    for (const b of [given, moved, read]) b.destroy();
  }
}
