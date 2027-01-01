// Growth moves with the rock as it is drawn. The fine shape is known only to the reef's vertex shader, so the
// graphics card is asked once, at load, how far it moves the point under each piece: coarse and fine part apart,
// since they fade at different distances. growth/render.ts adds as much of each as the rock there has.
import type { Terrain } from "./mesh";
import type { Growth } from "../growth/place";
import { ST } from "../render/gpu";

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
  const seats = new Float32Array(on.length * 8);
  on.forEach((o, i) => {
    const at = o.at!,
      v = at * 8;
    // it may stand a little beside its vertex (growth/stands.ts)
    seats.set([o.p[0], o.p[1], o.p[2], pins[at]], i * 8);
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
