// Schools: the flock buffers for each schooling species.
import type { Fish } from "../fish/base";
import type { School, SchoolEntry } from "../fish/types";
import { R, drawingFrom, namedStream } from "../maths/random";
import { rr } from "../maths/util";
import { add, norm } from "../maths/vec";
import { B, bg } from "../render/bindings";
import { buf, ST } from "../render/gpu";

/** Creates each school's flock: starting positions, the two flock buffers and the compute and draw bindings. */
export function setupSchools(
  dev: GPUDevice,
  entries: SchoolEntry[],
  env: {
    /** Moves a starting place out of anything solid. */
    clear?: (p: number[]) => number[];
    gu: GPUBuffer;
    sdf: GPUTexture;
    pB: GPUComputePipeline;
    pK: GPUComputePipeline;
    FB: { b: GPUBuffer; n: number }[][];
    fb: (b: GPUBuffer, i: GPUBuffer, F: Fish) => GPUBindGroup;
  },
): School[] {
  const { clear = (p: number[]) => p, gu, sdf, pB, pK, FB, fb } = env;
  return entries.map((s) => {
    const d = new Float32Array(s.k * 16),
      a = s.a(0),
      // a later species starts from a stream of its own, so that no other school moves with it
      rng = s.fish.own ? namedStream(`${s.fish.key} school`) : undefined;
    const place = (i: number) => {
      const q = norm([rr(-1, 1), rr(-0.5, 0.5), rr(-1, 1)]);
      d.set(
        [
          ...clear(add(a, q, rr(0, s.h))),
          s.z * rr(0.8, 1.15),
          ...norm([rr(-1, 1), 0, rr(-1, 1)]),
          R() * 6,
          s.fish.layer,
          rr(0.86, 1.1),
          0,
          R() * 6,
          0,
          0,
          0,
          s.v[0],
        ],
        i * 16,
      );
    };
    drawingFrom(rng, () => {
      for (let i = 0; i < s.k; i++) place(i);
    });
    // Built in locals, then attached to the entry. The creation order is the same as before.
    const bufs = [buf(dev, d, ST), buf(dev, d, ST)];
    const u = dev.createBuffer({
      size: 80,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const cg = [0, 1].map((i) =>
      bg(dev, pB, B(u), B(bufs[i]), B(bufs[1 - i]), sdf.createView()),
    );
    const ib = () => dev.createBuffer({ size: s.k * 4, usage: ST });
    const hi = ib();
    const lo = ib();
    const ar = dev.createBuffer({
      size: 32,
      usage: ST | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST,
    });
    const a0 = new Uint32Array([
      FB[s.fish.id][0].n,
      0,
      0,
      0,
      FB[s.fish.id][1].n,
      0,
      0,
      0,
    ]);
    const kg = [0, 1].map((i) =>
      bg(dev, pK, B(gu), B(bufs[i]), B(hi), B(lo), B(ar)),
    );
    const rg = [0, 1].map((i) => [
      fb(bufs[i], hi, s.fish),
      fb(bufs[i], lo, s.fish),
    ]);
    return Object.assign(s, { at: a, bufs, u, cg, hi, lo, ar, a0, kg, rg });
  });
}
