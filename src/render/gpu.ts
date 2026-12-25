// WebGPU set-up: adapter, device and canvas, plus small buffer and shader helpers.

export const HF = "rgba16float";
export const DF = "depth32float";
// Written as numbers: GPUBufferUsage does not exist in a browser without WebGPU, and importing this must not throw.
export const VB = 0x20; // GPUBufferUsage.VERTEX
export const ST = 0x80; // GPUBufferUsage.STORAGE

export interface Gpu {
  dev: GPUDevice;
  ctx: GPUCanvasContext;
  fmt: GPUTextureFormat;
  hasTimestamps: boolean;
}

/** Get an adapter and device, and configure the canvas. Returns null if the browser offers no adapter. */
export async function openGpu(
  cv: HTMLCanvasElement,
  alphaMode: GPUCanvasAlphaMode = "opaque",
): Promise<Gpu | null> {
  const ad = await navigator.gpu.requestAdapter({
    powerPreference: "high-performance",
  });
  if (!ad) return null;
  const hasTimestamps = ad.features.has("timestamp-query");
  const dev = await ad.requestDevice(
    hasTimestamps ? { requiredFeatures: ["timestamp-query"] } : undefined,
  );
  dev.addEventListener("uncapturederror", (e) =>
    console.error("GPU: " + (e as GPUUncapturedErrorEvent).error.message),
  );
  try {
    const ctx = cv.getContext("webgpu");
    if (!ctx) throw new Error("The canvas gave no WebGPU context.");
    const fmt = navigator.gpu.getPreferredCanvasFormat();
    ctx.configure({ device: dev, format: fmt, alphaMode });
    return { dev, ctx, fmt, hasTimestamps };
  } catch (e) {
    dev.destroy(); // the caller never gets it, so no one else can
    throw e;
  }
}

/** A buffer holding d, created with the usage flags u plus COPY_DST. */
export function buf(dev: GPUDevice, d: ArrayBufferView, u: number): GPUBuffer {
  const b = dev.createBuffer({
    size: Math.max(16, d.byteLength),
    usage: u | GPUBufferUsage.COPY_DST,
  });
  dev.queue.writeBuffer(b, 0, d as ArrayBufferView<ArrayBuffer>);
  return b;
}

/**
 * Text to replace in each dive's shaders, for what differs from a pinnacle site: the colour of the water
 * and how a wreck stops the fish. A pinnacle site's shaders are used as they are written.
 */
export const shaderEdits = new WeakMap<GPUDevice, [string, string][]>();

/** A shader module. Compile errors are logged with their line numbers. */
export function mod(
  dev: GPUDevice,
  code: string,
  label: string,
): GPUShaderModule {
  const placed = (shaderEdits.get(dev) ?? []).reduce(
    (text, [from, to]) => text.replaceAll(from, to),
    code,
  );
  const m = dev.createShaderModule({ code: placed, label });
  m.getCompilationInfo().then((i) =>
    i.messages.forEach(
      (x) =>
        x.type === "error" &&
        console.error(`${label}:${x.lineNum}: ${x.message}`),
    ),
  );
  return m;
}
