// Turns stroke lists into mipmapped texture arrays on the GPU, once, at load.
import { MIP, PAINT } from "../shaders/paint";
import { buf, mod, ST } from "../render/gpu";
import type { Strokes } from "./strokes";

/** A texture array with one layer per stroke list, `size` texels square, cleared to `clear` and painted over. */
export function paintLayers(
  dev: GPUDevice,
  lists: Strokes[],
  size: number,
  clear: GPUColor,
): GPUTexture {
  const format: GPUTextureFormat = "rgba8unorm",
    levels = Math.log2(size) + 1,
    tex = dev.createTexture({
      size: [size, size, lists.length],
      format,
      mipLevelCount: levels,
      usage:
        GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    });
  const paint = mod(dev, PAINT, "coral paint"),
    halve = mod(dev, MIP, "coral mips");
  const stroke = dev.createRenderPipeline({
    layout: "auto",
    vertex: { module: paint },
    fragment: {
      module: paint,
      targets: [
        {
          format,
          blend: {
            color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
            alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
          },
        },
      ],
    },
    primitive: { topology: "triangle-strip" },
  });
  const mip = dev.createRenderPipeline({
    layout: "auto",
    vertex: { module: halve },
    fragment: { module: halve, targets: [{ format }] },
    primitive: { topology: "triangle-strip" },
  });
  const smp = dev.createSampler({ minFilter: "linear", magFilter: "linear" });
  const view = (layer: number, level: number) =>
    tex.createView({
      dimension: "2d",
      baseArrayLayer: layer,
      arrayLayerCount: 1,
      baseMipLevel: level,
      mipLevelCount: 1,
    });
  const en = dev.createCommandEncoder();
  lists.forEach((list, layer) => {
    const b = buf(dev, new Float32Array(list.d), ST);
    for (let level = 0; level < levels; level++) {
      const p = en.beginRenderPass({
        colorAttachments: [
          {
            view: view(layer, level),
            loadOp: "clear",
            storeOp: "store",
            clearValue: clear,
          },
        ],
      });
      // Nothing to paint: the clear is enough, and the empty buffer could not be bound.
      if (!level && !list.d.length) {
        p.end();
        continue;
      }
      const pipe = level ? mip : stroke;
      p.setPipeline(pipe);
      p.setBindGroup(
        0,
        dev.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: level
            ? [
                { binding: 0, resource: view(layer, level - 1) },
                { binding: 1, resource: smp },
              ]
            : [{ binding: 0, resource: { buffer: b } }],
        }),
      );
      p.draw(4, level ? 1 : list.d.length / 8);
      p.end();
    }
  });
  dev.queue.submit([en.finish()]);
  return tex;
}
