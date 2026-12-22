// Render targets: the multisampled scene, the HDR resolve and depth. Rebuilt when the canvas size or scale changes.
import { DF, HF } from "./gpu";

export interface Views {
  ms: GPUTextureView;
  hdr: GPUTextureView;
  dep: GPUTextureView;
}

export interface Targets {
  W: number;
  H: number;
  views: Views;
  /** The post-processing bind group, which reads the HDR and depth views. */
  bP: GPUBindGroup;
  /** Resizes to the canvas, scaled by `scale`. Does nothing when the size is unchanged. */
  resize(scale: number): void;
}

/** Creates the targets. `post` builds the post-processing bind group from the HDR and depth views. */
export function createTargets(
  dev: GPUDevice,
  cv: HTMLCanvasElement,
  post: (hdr: GPUTextureView, dep: GPUTextureView) => GPUBindGroup,
): Targets {
  let tex: Record<string, GPUTexture> = {};
  let views: Views | undefined;
  let bP: GPUBindGroup | undefined;
  // Reading the views or the bind group before the first resize is a bug, so it throws rather than returning nothing.
  const ready = <T>(v: T | undefined): T => {
    if (v === undefined) throw new Error("render targets are not sized yet");
    return v;
  };
  const tg: Targets = {
    W: 0,
    H: 0,
    get views() {
      return ready(views);
    },
    get bP() {
      return ready(bP);
    },
    resize: (scale: number) => {
      resizeTargets(scale);
    },
  };
  const resizeTargets = (scale: number) => {
    const r = Math.min(devicePixelRatio, 1.5) * scale,
      w = Math.max(2, Math.round(cv.clientWidth * r)),
      x = Math.max(2, Math.round(cv.clientHeight * r));
    if (w === tg.W && x === tg.H) return;
    tg.W = cv.width = w;
    tg.H = cv.height = x;
    for (const k in tex) tex[k].destroy();
    const mk = (f: GPUTextureFormat, s: number, u: number) =>
      dev.createTexture({
        size: [tg.W, tg.H],
        format: f,
        sampleCount: s,
        usage: u,
      });
    tex = { ms: mk(HF, 4, 16), hdr: mk(HF, 1, 20), dep: mk(DF, 4, 20) };
    views = {
      ms: tex.ms.createView(),
      hdr: tex.hdr.createView(),
      dep: tex.dep.createView(),
    };
    bP = post(views.hdr, views.dep);
  };
  return tg;
}
