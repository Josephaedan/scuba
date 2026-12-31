// Runs the finishing passes of the sunlit look (src/shaders/finish.ts) from the drawn scene to the canvas.
import { FINISH, FINISH_HALF, FINISH_QUARTER } from "../shaders/finish";
import { HF, mod } from "./gpu";

export interface Finish {
  /** Draws `hdr` and `dep` to `canvas`. `timing` goes on the last pass. */
  encode(
    en: GPUCommandEncoder,
    hdr: GPUTextureView,
    dep: GPUTextureView,
    width: number,
    height: number,
    canvas: GPUTextureView,
    timing?: GPURenderPassTimestampWrites,
  ): void;
}

export async function createFinish(
  dev: GPUDevice,
  format: GPUTextureFormat,
  query: string,
): Promise<(globals: GPUBuffer, field: GPUBindGroupEntry[]) => Finish> {
  const make = (code: string, label: string, to: GPUTextureFormat) => {
    const module = mod(dev, code + query, label);
    return dev.createRenderPipelineAsync({
      label,
      layout: "auto",
      vertex: { module },
      fragment: { module, targets: [{ format: to }] },
    });
  };
  const [pQuarter, pHalf, pFull] = await Promise.all([
    make(FINISH_QUARTER, "finish quarter", HF),
    make(FINISH_HALF, "finish half", HF),
    make(FINISH, "finish", format),
  ]);
  const smp = dev.createSampler({ magFilter: "linear", minFilter: "linear" });
  return (globals, field) => {
    let quarter: GPUTexture | undefined, half: GPUTexture | undefined;
    let made:
      | {
          hdr: GPUTextureView;
          dep: GPUTextureView;
          passes: [GPURenderPipeline, GPUBindGroup, GPUTextureView | null][];
        }
      | undefined;
    const target = (w: number, h: number) =>
      dev.createTexture({
        size: [w, h],
        format: HF,
        usage:
          GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
    const prepare = (
      hdr: GPUTextureView,
      dep: GPUTextureView,
      w: number,
      h: number,
    ) => {
      quarter?.destroy();
      half?.destroy();
      quarter = target(Math.ceil(w / 4), Math.ceil(h / 4));
      half = target(Math.ceil(w / 2), Math.ceil(h / 2));
      const q = quarter.createView(),
        a = half.createView();
      const scene: GPUBindGroupEntry[] = [
        { binding: 0, resource: { buffer: globals } },
        { binding: 1, resource: hdr },
        { binding: 2, resource: dep },
      ];
      const group = (p: GPURenderPipeline, more: GPUBindGroupEntry[]) =>
        dev.createBindGroup({
          layout: p.getBindGroupLayout(0),
          entries: [...scene, ...more],
        });
      const sampler = { binding: 3, resource: smp };
      return {
        hdr,
        dep,
        passes: [
          [pQuarter, group(pQuarter, [sampler, ...field]), q],
          [pHalf, group(pHalf, []), a],
          [
            pFull,
            group(pFull, [
              sampler,
              { binding: 4, resource: q },
              { binding: 5, resource: a },
              ...field,
            ]),
            null,
          ],
        ] as [GPURenderPipeline, GPUBindGroup, GPUTextureView | null][],
      };
    };
    return {
      encode(en, hdr, dep, width, height, canvas, timing) {
        if (made?.hdr !== hdr || made.dep !== dep)
          made = prepare(hdr, dep, width, height);
        for (const [pipeline, bind, view] of made.passes) {
          const pass = en.beginRenderPass({
            ...(!view && timing ? { timestampWrites: timing } : {}),
            colorAttachments: [
              { view: view ?? canvas, loadOp: "clear", storeOp: "store" },
            ],
          });
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, bind);
          pass.draw(3);
          pass.end();
        }
      },
    };
  };
}
