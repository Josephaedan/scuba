// Schools: the flock buffers for each schooling species.
import type { Fish } from "../fish/base";
import type { School, SchoolEntry } from "../fish/types";
import { R, drawingFrom, namedStream } from "../maths/random";
import { rr } from "../maths/util";
import { add, norm } from "../maths/vec";
import { B, bg } from "../render/bindings";
import { buf, ST } from "../render/gpu";
import { drawLength } from "./size";

/**
 * Creates each school's flock: starting positions and the two flock buffers. The bind groups need the pipelines,
 * which may still be compiling, so `bind` adds them later. Everything random is drawn here and now.
 */
export function setupSchools(
  dev: GPUDevice,
  entries: SchoolEntry[],
  env: {
    /** Moves a starting place out of anything solid. */
    clear?: (p: number[]) => number[];
    gu: GPUBuffer;
    sdf: GPUTexture;
    FB: { b: GPUBuffer; n: number }[][];
  },
): {
  schools: School[];
  bind: (
    pB: GPUComputePipeline,
    pK: GPUComputePipeline,
    fb: (b: GPUBuffer, i: GPUBuffer, F: Fish) => GPUBindGroup,
    pBig?: GPUComputePipeline,
    curBuf?: GPUBuffer,
  ) => void;
} {
  const { clear = (p: number[]) => p, gu, sdf, FB } = env;
  const schools = entries.map((s): School => {
    const d = new Float32Array(s.k * 16),
      a = s.a(0),
      // a later species starts from a stream of its own, so that no other school moves with it
      rng = s.fish.own ? namedStream(`${s.fish.key} school`) : undefined;
    // A school of big animals sets off together, the way its centre is moving.
    const on = s.fish.giant && s.a(2),
      way = on && norm([on[0] - a[0], 0, on[2] - a[2]]);
    const heading = (x: number, z: number) =>
      norm(way ? [way[0] + x * 0.25, 0, way[2] + z * 0.25] : [x, 0, z]);
    const place = (i: number) => {
      const q = norm([rr(-1, 1), rr(-0.5, 0.5), rr(-1, 1)]);
      // Big animals start evenly through the wide, flat space they will keep to, not beyond it in the rock.
      const out = s.fish.giant ? s.h * 0.5 * Math.cbrt(rr(0, 1)) : rr(0, s.h);
      if (s.fish.giant) q[1] *= 0.5;
      d.set(
        [
          ...clear(add(a, q, out)),
          drawLength(s.z),
          ...heading(rr(-1, 1), rr(-1, 1)),
          R() * 6,
          // the fraction is how far it banks (shaders/spine.ts)
          s.fish.layer + (s.fish.supple?.bank ?? 0) / 8,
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
    // They can be copied from, to tell which fish the diver looks at (school-fish.ts).
    const FLOCK = ST | GPUBufferUsage.COPY_SRC,
      bufs = [buf(dev, d, FLOCK), buf(dev, d, FLOCK)];
    const u = dev.createBuffer({
      size: 112,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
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
    return Object.assign(s, {
      at: a,
      bufs,
      u,
      cg: [] as GPUBindGroup[],
      hi,
      lo,
      ar,
      a0,
      kg: [] as GPUBindGroup[],
      rg: [] as GPUBindGroup[][],
    });
  });
  return {
    schools,
    bind(pB, pK, fb, pBig, curBuf) {
      for (const s of schools) {
        const { bufs, u, hi, lo, ar } = s;
        s.cg = [0, 1].map((i) => {
          const base = [B(u), B(bufs[i]), B(bufs[1 - i]), sdf.createView()];
          if (curBuf) base.push(B(curBuf));
          return bg(dev, s.fish.giant ? pBig! : pB, ...base);
        });
        s.kg = [0, 1].map((i) =>
          bg(dev, pK, B(gu), B(bufs[i]), B(hi), B(lo), B(ar)),
        );
        s.rg = [0, 1].map((i) => [
          fb(bufs[i], hi, s.fish),
          fb(bufs[i], lo, s.fish),
        ]);
      }
    },
  };
}
