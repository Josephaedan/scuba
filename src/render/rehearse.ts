// Shows the graphics card what it is about to draw, a little at a time, before it has to draw all of it at once.
//
// The first use of a pipeline costs a card far more than any later one: it finishes the shader only then. On a slow
// card the whole first frame took four to six seconds in one go, and the system then often took the card away.
import { DF, HF } from "./gpu";

/** As small as it can be and still be drawn: only the first use matters, not the picture. */
const SIDE = 16;

type Call = (p: GPURenderPassEncoder) => void;

export interface Rehearsal {
  /** Takes the draws of a pass down, in place of a real one. */
  pass: GPURenderPassEncoder;
  /** Draws them all out of sight, one pipeline after another, and waits for the card after each. */
  run(stopped: () => boolean): Promise<void>;
}

export function rehearse(dev: GPUDevice): Rehearsal {
  /** What each pipeline was given to do, with all that was set at the time. */
  const parts = new Map<GPURenderPipeline, Call[]>();
  const state = new Map<string, Call>();
  let part: Call[] = [];
  const set = (slot: string, call: Call) => {
    state.set(slot, call);
    part.push(call);
  };
  const drawn = new Set<GPURenderPipeline>();
  let current: GPURenderPipeline | undefined;
  const draw = (call: Call) => {
    // Only the first draw of each pipeline is needed to warm it up on the card.
    if (!current || drawn.has(current)) return;
    drawn.add(current);
    part.push(call);
  };
  const pass: Partial<GPURenderPassEncoder> = {
    setPipeline(pipeline) {
      current = pipeline;
      const known = parts.get(pipeline);
      part = known ?? [];
      if (!known) parts.set(pipeline, part);
      part.push((p) => p.setPipeline(pipeline), ...state.values());
    },
    setBindGroup(index: number, group: GPUBindGroup | null) {
      set(`group ${index}`, (p) => p.setBindGroup(index, group));
    },
    setVertexBuffer(slot, ...rest) {
      set(`vertices ${slot}`, (p) => p.setVertexBuffer(slot, ...rest));
    },
    setIndexBuffer(...a) {
      set("indices", (p) => p.setIndexBuffer(...a));
    },
    draw: (vertexCount, _instanceCount, firstVertex, firstInstance) =>
      void draw((p) =>
        p.draw(Math.min(vertexCount, 3), 1, firstVertex, firstInstance),
      ),
    drawIndexed: (
      indexCount,
      _instanceCount,
      firstIndex,
      baseVertex,
      firstInstance,
    ) =>
      void draw((p) =>
        p.drawIndexed(
          Math.min(indexCount, 3),
          1,
          firstIndex,
          baseVertex,
          firstInstance,
        ),
      ),
    drawIndirect: (...a) => void draw((p) => p.drawIndirect(...a)),
    drawIndexedIndirect: (...a) =>
      void draw((p) => p.drawIndexedIndirect(...a)),
  };
  return {
    pass: pass as GPURenderPassEncoder,
    async run(stopped) {
      const target = (format: GPUTextureFormat) =>
          dev.createTexture({
            size: [SIDE, SIDE],
            format,
            sampleCount: 4,
            usage: 16,
          }),
        colour = target(HF),
        depth = target(DF);
      for (const calls of parts.values()) {
        const en = dev.createCommandEncoder(),
          p = en.beginRenderPass({
            colorAttachments: [
              {
                view: colour.createView(),
                loadOp: "clear",
                storeOp: "discard",
              },
            ],
            depthStencilAttachment: {
              view: depth.createView(),
              depthLoadOp: "clear",
              depthStoreOp: "discard",
              depthClearValue: 1,
            },
          });
        for (const call of calls) call(p);
        p.end();
        dev.queue.submit([en.finish()]);
        await dev.queue.onSubmittedWorkDone();
        if (stopped()) return;
      }
      colour.destroy();
      depth.destroy();
    },
  };
}
