// PROTOTYPE (#144), look "natural": scanned rock (public/looks, CC0) laid into the painted layers in place of the
// paint. Only the look's own shader reads these layers afterwards.
import type { LayerName } from "../shaders/materials";

export interface Scan { file: string; size: number; relief: number }
/** What each layer becomes, the side of its tile and the height of its relief, m. */
export const SCANS: Partial<Record<LayerName, Scan>> = {
  rock: { file: "rock_face_03", size: 3.4, relief: 0.42 },
  plating: { file: "cliff_side", size: 4.6, relief: 0.7 },
  oysters: { file: "coral_fort_wall_02", size: 1.5, relief: 0.15 },
  coralline: { file: "coral_mud_01", size: 1.1, relief: 0.06 },
  turf: { file: "coral_ground_02", size: 1.9, relief: 0.07 },
  barnacles: { file: "lichen_rock", size: 2.3, relief: 0.16 },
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
 textureStore(o,i.xy,vec4f(pow(a,vec3f(2.2)),clamp((b-range.x)/(range.y-range.x),0.,1.)));}`;

export type LayScan = (pass: GPUComputePassEncoder, wet: GPUTexture, layer: LayerName, groups: number) => boolean;

export async function loadScans(dev: GPUDevice): Promise<LayScan> {
  const pipe = await dev.createComputePipelineAsync({
      layout: "auto",
      compute: { module: dev.createShaderModule({ code: LAY, label: "scans" }), entryPoint: "main" },
    }),
    sampler = dev.createSampler({ magFilter: "linear", minFilter: "linear", addressModeU: "repeat", addressModeV: "repeat" }),
    picture = async (file: string) => {
      const r = await fetch(`./looks/${file}.jpg`);
      if (!r.ok) throw new Error(`no scan ${file}`);
      const image = await createImageBitmap(await r.blob()),
        t = dev.createTexture({ size: [image.width, image.height], format: "rgba8unorm", usage: 2 | 4 | 16 });
      dev.queue.copyExternalImageToTexture({ source: image }, { texture: t }, [image.width, image.height]);
      return { image, t };
    };
  const ready = new Map<string, GPUBindingResource[]>();
  await Promise.all(
    Object.entries(SCANS).map(async ([layer, { file }]) => {
      const [colour, height] = await Promise.all([picture(`${file}_diff`), picture(`${file}_disp`)]);
      // the range the heights really use, without the last half per cent at either end
      const c = new OffscreenCanvas(256, 256).getContext("2d")!;
      c.drawImage(height.image, 0, 0, 256, 256);
      const d = c.getImageData(0, 0, 256, 256).data,
        v = Array.from({ length: 65536 }, (_, i) => d[i * 4]).sort((a, b) => a - b);
      const b = dev.createBuffer({ size: 16, usage: 64 | 8 });
      dev.queue.writeBuffer(b, 0, new Float32Array([v[330] / 255, v[65200] / 255, 0, 0]));
      ready.set(layer, [colour.t.createView(), height.t.createView(), sampler, { buffer: b }]);
    }),
  );
  return (pass, wet, layer, groups) => {
    const r = ready.get(layer);
    if (!r) return false;
    pass.setPipeline(pipe);
    pass.setBindGroup(0, dev.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [wet.createView(), ...r].map((resource, binding) => ({ binding, resource })),
    }));
    pass.dispatchWorkgroups(groups, groups);
    return true;
  };
}
