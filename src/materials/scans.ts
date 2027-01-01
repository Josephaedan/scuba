// Scans of real rock for the natural look (surfaces.look), laid into the painted layers in place of the paint. Only that
// look's shader reads those layers. The pictures are from Poly Haven, CC0 (scans/README.md): lightness and height only,
// for the shader gives the colours.
import type { LayerName } from "../shaders/materials";

const at = (file: URL) => file.href;
/** Each scan's lightness and its height. Written out, so that the build finds the files. */
const PICTURES = {
  "rock-face-03": [
    at(new URL("./scans/rock-face-03-shade.webp", import.meta.url)),
    at(new URL("./scans/rock-face-03-height.webp", import.meta.url)),
  ],
  "cliff-side": [
    at(new URL("./scans/cliff-side-shade.webp", import.meta.url)),
    at(new URL("./scans/cliff-side-height.webp", import.meta.url)),
  ],
  "coral-fort-wall-02": [
    at(new URL("./scans/coral-fort-wall-02-shade.webp", import.meta.url)),
    at(new URL("./scans/coral-fort-wall-02-height.webp", import.meta.url)),
  ],
  "coral-mud-01": [
    at(new URL("./scans/coral-mud-01-shade.webp", import.meta.url)),
    at(new URL("./scans/coral-mud-01-height.webp", import.meta.url)),
  ],
  "coral-ground-02": [
    at(new URL("./scans/coral-ground-02-shade.webp", import.meta.url)),
    at(new URL("./scans/coral-ground-02-height.webp", import.meta.url)),
  ],
  "lichen-rock": [
    at(new URL("./scans/lichen-rock-shade.webp", import.meta.url)),
    at(new URL("./scans/lichen-rock-height.webp", import.meta.url)),
  ],
};
export interface Scan {
  file: keyof typeof PICTURES;
  size: number;
  relief: number;
}
/** What each layer becomes, the side of its tile and the height of its relief, m. */
export const SCANS: Partial<Record<LayerName, Scan>> = {
  rock: { file: "rock-face-03", size: 3.4, relief: 0.42 },
  plating: { file: "cliff-side", size: 4.6, relief: 0.7 },
  oysters: { file: "coral-fort-wall-02", size: 1.5, relief: 0.15 },
  coralline: { file: "coral-mud-01", size: 1.1, relief: 0.06 },
  turf: { file: "coral-ground-02", size: 1.9, relief: 0.07 },
  barnacles: { file: "lichen-rock", size: 2.3, relief: 0.16 },
};

const LAY = /*wgsl*/ `
@group(0)@binding(0) var o:texture_storage_2d<rgba16float,write>;
@group(0)@binding(1) var c:texture_2d<f32>;@group(0)@binding(2) var h:texture_2d<f32>;@group(0)@binding(3) var s:sampler;
@group(0)@binding(4) var<uniform> range:vec4f;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id)i:vec3u){
 let n=textureDimensions(o);if(any(i.xy>=n)){return;}
 // v runs up in the world and down in a picture
 var u=(vec2f(i.xy)+.5)/vec2f(n);u.y=1.-u.y;
 let a=textureSampleLevel(c,s,u,0.).rgb;let b=textureSampleLevel(h,s,u,0.).r;
 textureStore(o,i.xy,vec4f(pow(a.rrr,vec3f(2.2)),clamp((b-range.x)/(range.y-range.x),0.,1.)));}`;

export type LayScan = (
  pass: GPUComputePassEncoder,
  wet: GPUTexture,
  layer: LayerName,
  groups: number,
) => boolean;
export interface Scans {
  lay: LayScan;
  /** Lets go of the pictures, once what reads them has been handed to the card. */
  done: () => void;
}

export async function loadScans(dev: GPUDevice): Promise<Scans> {
  const pipe = await dev.createComputePipelineAsync({
      layout: "auto",
      compute: {
        module: dev.createShaderModule({ code: LAY, label: "scans" }),
        entryPoint: "main",
      },
    }),
    sampler = dev.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      addressModeU: "repeat",
      addressModeV: "repeat",
    }),
    picture = async (url: string) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`The rock scan ${url} could not be loaded.`);
      const image = await createImageBitmap(await r.blob()),
        t = dev.createTexture({
          size: [image.width, image.height],
          format: "rgba8unorm",
          usage: 2 | 4 | 16,
        });
      dev.queue.copyExternalImageToTexture({ source: image }, { texture: t }, [
        image.width,
        image.height,
      ]);
      return { image, t };
    };
  const ready = new Map<string, GPUBindingResource[]>(),
    held: { destroy: () => void }[] = [];
  await Promise.all(
    Object.entries(SCANS).map(async ([layer, { file }]) => {
      const [colour, height] = await Promise.all(PICTURES[file].map(picture));
      // the range the heights really use, without the last half per cent at either end
      const c = new OffscreenCanvas(256, 256).getContext("2d")!;
      c.drawImage(height.image, 0, 0, 256, 256);
      const d = c.getImageData(0, 0, 256, 256).data,
        v = Array.from({ length: 65536 }, (_, i) => d[i * 4]).sort(
          (a, b) => a - b,
        );
      colour.image.close();
      height.image.close();
      // filled as it is made: the pictures arrive in any order, and what goes through the queue keeps to one
      const b = dev.createBuffer({
        size: 16,
        usage: 64,
        mappedAtCreation: true,
      });
      new Float32Array(b.getMappedRange()).set([v[330] / 255, v[65200] / 255]);
      b.unmap();
      held.push(colour.t, height.t, b);
      ready.set(layer, [
        colour.t.createView(),
        height.t.createView(),
        sampler,
        { buffer: b },
      ]);
    }),
  );
  const lay: LayScan = (pass, wet, layer, groups) => {
    const r = ready.get(layer);
    if (!r) return false;
    pass.setPipeline(pipe);
    pass.setBindGroup(
      0,
      dev.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [wet.createView(), ...r].map((resource, binding) => ({
          binding,
          resource,
        })),
      }),
    );
    pass.dispatchWorkgroups(groups, groups);
    return true;
  };
  return { lay, done: () => held.forEach((h) => h.destroy()) };
}
