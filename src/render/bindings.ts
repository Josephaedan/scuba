// Bind-group helpers.

/** A bind group for pipeline p, with the resources in order as bindings 0, 1, 2 and so on. */
export function bg(
  dev: GPUDevice,
  p: GPURenderPipeline | GPUComputePipeline,
  ...r: GPUBindingResource[]
): GPUBindGroup {
  return dev.createBindGroup({
    layout: p.getBindGroupLayout(0),
    entries: r.map((x, i) => ({ binding: i, resource: x })),
  });
}

/** A whole-buffer binding. */
export const B = (b: GPUBuffer): GPUBufferBinding => ({ buffer: b });

/** A 2D-array view of a texture. */
export const arr = (t: GPUTexture): GPUTextureView =>
  t.createView({ dimension: "2d-array" });
