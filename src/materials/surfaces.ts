// The surface materials of one dive: painted once at load into two texture arrays with mipmaps, and the
// terrain shader that uses them. Nothing is uploaded and no random numbers are drawn.
import type { z } from "zod";
import { MIPS } from "../fish/painter";
import { mod } from "../render/gpu";
import { arr } from "../render/bindings";
import {
  DERIVE_SURFACES,
  LAYERS,
  PAINT_SURFACES,
  SIZE,
  TILES,
} from "../shaders/materials";
import {
  terrainLayered,
  terrainShader,
  type WreckLook,
} from "../shaders/terrain";
import { chosen } from "./presets";
import { loadScans, SCANS } from "./scans";
import type { Surfaces as Choice } from "./schema";

export interface Surfaces {
  /** Square roots of linear colour, with height in alpha. One layer per material. */
  colour: GPUTexture;
  /** Slope, occlusion and cover. */
  detail: GPUTexture;
  /** The terrain shader for this site, without the terrain query. */
  shader: string;
  /** The same for a site with a wreck or a slope. */
  layered: string;
  /** Bindings 1 to 3 of the terrain bind group. */
  bindings: GPUBindingResource[];
  /** Texture memory held while the dive is open, in bytes. The session frees it with the rest. */
  bytes: number;
  /** Settles once everything is painted. */
  painted: Promise<void>;
}

/** Layers whose shapes stand on whatever is under them. */
const SCATTERED = new Set(["barnacles", "oysters"]);

/** Paints every layer and its mipmaps. The shaders compile off the main thread while the caller builds the reef. */
async function paint(
  dev: GPUDevice,
  colour: GPUTexture,
  detail: GPUTexture,
  mips: number,
  natural: boolean,
): Promise<void> {
  // Height and colour before the slopes are worked out. Only needed while painting.
  const wet = dev.createTexture({
    size: [SIZE, SIZE],
    format: "rgba16float",
    usage: 4 | 8,
  });
  const module = (code: string, label: string) => mod(dev, code, label);
  const pipeline = (module: GPUShaderModule, entryPoint: string) =>
    dev.createComputePipelineAsync({
      layout: "auto",
      compute: { module, entryPoint },
    });
  const painter = module(PAINT_SURFACES, "surfaces-paint");
  // Compiled side by side, off the main thread, while the caller builds the reef.
  const scans = natural ? await loadScans(dev) : undefined;
  const [derive, mip, ...paints] = await Promise.all([
    pipeline(module(DERIVE_SURFACES, "surfaces-derive"), "main"),
    pipeline(module(MIPS, "surfaces-mips"), "main"),
    ...LAYERS.map((name) => pipeline(painter, `${name}_paint`)),
  ]);
  const view = (t: GPUTexture, layer: number, level: number) =>
    t.createView({
      dimension: "2d",
      baseArrayLayer: layer,
      arrayLayerCount: 1,
      baseMipLevel: level,
      mipLevelCount: 1,
    });
  const group = (p: GPUComputePipeline, entries: [number, object][]) =>
    dev.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: entries.map(([binding, resource]) => ({
        binding,
        resource: resource as GPUBindingResource,
      })),
    });
  const spent: GPUBuffer[] = [];
  /** A uniform filled as it is made, so that nothing goes through the queue. */
  const uniform = (scatter: number, slope: number) => {
    const b = dev.createBuffer({
      size: 16,
      usage: GPUBufferUsage.UNIFORM,
      mappedAtCreation: true,
    });
    const range = b.getMappedRange();
    new Uint32Array(range)[0] = scatter;
    new Float32Array(range)[1] = slope;
    b.unmap();
    spent.push(b);
    return { buffer: b };
  };
  const groups = Math.ceil(SIZE / 8);
  try {
    for (let layer = 0; layer < LAYERS.length; layer++) {
      const name = LAYERS[layer];
      // One submission per material, waiting for the card between them so a slow GPU is never held for long (#152).
      const en = dev.createCommandEncoder(),
        c = en.beginComputePass();
      const scan = scans?.lay(c, wet, name, groups) ? SCANS[name] : undefined;
      if (!scan) {
        c.setPipeline(paints[layer]);
        c.setBindGroup(0, group(paints[layer], [[0, wet.createView()]]));
        c.dispatchWorkgroups(groups, groups);
      }
      c.setPipeline(derive);
      c.setBindGroup(
        0,
        group(derive, [
          [
            0,
            uniform(
              SCATTERED.has(name) && !scan ? 1 : 0,
              (scan ?? TILES[name]).relief / (scan ?? TILES[name]).size,
            ),
          ],
          [1, wet.createView()],
          [2, view(colour, layer, 0)],
          [3, view(detail, layer, 0)],
        ]),
      );
      c.dispatchWorkgroups(groups, groups);
      c.setPipeline(mip);
      for (const t of [colour, detail])
        for (let level = 1; level < mips; level++) {
          c.setBindGroup(
            0,
            group(mip, [
              [0, view(t, layer, level - 1)],
              [1, view(t, layer, level)],
            ]),
          );
          const n = Math.ceil((SIZE >> level) / 8);
          c.dispatchWorkgroups(n, n);
        }
      c.end();
      dev.queue.submit([en.finish()]);
      await dev.queue.onSubmittedWorkDone();
    }
  } finally {
    wet.destroy();
    scans?.done();
    for (const b of spent) b.destroy();
  }
}

/**
 * Paints the materials. `choice` is the site's `surfaces`. `plating` draws the ground as ship plating, to
 * look at that material on a site with no wreck.
 */
export function createSurfaces(
  dev: GPUDevice,
  choice?: z.infer<typeof Choice>,
  plating = false,
  wreckLook?: WreckLook,
): Surfaces {
  const mips = Math.floor(Math.log2(SIZE)) + 1,
    make = () =>
      dev.createTexture({
        label: "surfaces",
        size: [SIZE, SIZE, LAYERS.length],
        mipLevelCount: mips,
        format: "rgba8unorm",
        // TEXTURE_BINDING, STORAGE_BINDING and COPY_SRC, so that tests can read them back.
        usage: 4 | 8 | 1,
      }),
    colour = make(),
    detail = make();
  const painted = paint(dev, colour, detail, mips, choice?.look === "natural");
  painted.catch(() => {}); // whoever waits for it is told; a build that failed first has no one waiting
  const sampler = dev.createSampler({
    addressModeU: "repeat",
    addressModeV: "repeat",
    magFilter: "linear",
    minFilter: "linear",
    mipmapFilter: "linear",
    maxAnisotropy: 4,
  });
  let texels = 0;
  for (let level = 0; level < mips; level++) texels += (SIZE >> level) ** 2;
  return {
    colour,
    detail,
    shader: terrainShader(chosen(choice), plating),
    layered: terrainLayered(chosen(choice), wreckLook),
    bindings: [arr(colour), arr(detail), sampler],
    bytes: texels * 4 * LAYERS.length * 2,
    painted,
  };
}
