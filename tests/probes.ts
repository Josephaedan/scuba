// Test only: init scripts that watch what a dive takes from the browser, so a test can see it given back.
import type { Page } from "@playwright/test";

export interface Probe {
  devices: GPUDevice[];
  destroyedDevices: number;
  /** Live buffers and textures, with their size in bytes. */
  buffers: Map<GPUBuffer, number>;
  textures: Map<GPUTexture, number>;
  /** Listeners on window, document, canvases and the dive's host, element and shadow root, not yet removed. */
  listeners: Set<string>;
  audio: AudioContext[];
  frames: number;
  /** FNV-1a hash and size of every upload since they were last reset. */
  hash: number;
  bytes: number;
  /** Set to lose the next device as soon as it is handed out. */
  loseNext: boolean;
}

declare global {
  interface Window {
    __probe: Probe;
  }
}

export async function installProbes(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const probe: Probe = {
      devices: [],
      destroyedDevices: 0,
      buffers: new Map(),
      textures: new Map(),
      listeners: new Set(),
      audio: [],
      frames: 0,
      hash: 0x811c9dc5,
      bytes: 0,
      loseNext: false,
    };
    window.__probe = probe;

    const requestDevice = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (d) {
      const device = await requestDevice.call(this, d);
      probe.devices.push(device);
      if (probe.loseNext) {
        probe.loseNext = false;
        device.destroy();
      }
      return device;
    };
    const destroyDevice = GPUDevice.prototype.destroy;
    const destroyed = new WeakSet<GPUDevice>();
    GPUDevice.prototype.destroy = function () {
      if (!destroyed.has(this)) probe.destroyedDevices++;
      destroyed.add(this);
      destroyDevice.call(this);
    };

    const createBuffer = GPUDevice.prototype.createBuffer;
    GPUDevice.prototype.createBuffer = function (d) {
      const b = createBuffer.call(this, d);
      probe.buffers.set(b, b.size);
      return b;
    };
    const createTexture = GPUDevice.prototype.createTexture;
    GPUDevice.prototype.createTexture = function (d) {
      const t = createTexture.call(this, d);
      const texel = { rgba16float: 8, r16float: 2 }[t.format as string] ?? 4;
      let bytes = 0;
      for (let m = 0; m < t.mipLevelCount; m++)
        bytes +=
          Math.max(1, t.width >> m) *
          Math.max(1, t.height >> m) *
          (t.dimension === "3d"
            ? Math.max(1, t.depthOrArrayLayers >> m)
            : t.depthOrArrayLayers) *
          t.sampleCount *
          texel;
      probe.textures.set(t, bytes);
      return t;
    };
    const destroyBuffer = GPUBuffer.prototype.destroy;
    GPUBuffer.prototype.destroy = function () {
      probe.buffers.delete(this);
      destroyBuffer.call(this);
    };
    const destroyTexture = GPUTexture.prototype.destroy;
    GPUTexture.prototype.destroy = function () {
      probe.textures.delete(this);
      destroyTexture.call(this);
    };

    const mix = (d: GPUAllowSharedBufferSource) => {
      const u = ArrayBuffer.isView(d)
        ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength)
        : new Uint8Array(d);
      let h = probe.hash;
      for (let i = 0; i < u.length; i++)
        h = Math.imul(h ^ u[i], 16777619) >>> 0;
      probe.hash = h;
      probe.bytes += u.length;
    };
    const writeBuffer = GPUQueue.prototype.writeBuffer;
    GPUQueue.prototype.writeBuffer = function (
      to: GPUBuffer,
      at: number,
      data: GPUAllowSharedBufferSource,
      from?: number,
      size?: number,
    ) {
      mix(data);
      writeBuffer.call(this, to, at, data, from, size);
    };
    const writeTexture = GPUQueue.prototype.writeTexture;
    GPUQueue.prototype.writeTexture = function (
      to: GPUTexelCopyTextureInfo,
      data: GPUAllowSharedBufferSource,
      layout: GPUTexelCopyBufferLayout,
      size: GPUExtent3DStrict,
    ) {
      mix(data);
      writeTexture.call(this, to, data, layout, size);
    };

    const ids = new WeakMap<object, number>();
    let next = 0;
    const id = (o: object) => ids.get(o) ?? (ids.set(o, ++next), next);
    /** What to call a target that is watched. The host element is the demo page's #dive. */
    const watched = (t: EventTarget): string | null => {
      if (t === window) return "window";
      if (t === document) return "document";
      if (t instanceof HTMLCanvasElement) return "canvas";
      if (t instanceof ShadowRoot) return "shadow root";
      if (!(t instanceof Element)) return null;
      if (t.localName === "scuba-dive") return "dive element";
      return t.id === "dive" ? "host element" : null;
    };
    const key = (
      t: EventTarget,
      type: string,
      l: object,
      o?: boolean | EventListenerOptions,
    ) =>
      `${watched(t)} ${type} ${id(t)} ${id(l)} ${typeof o === "boolean" ? o : !!o?.capture}`;
    const add = EventTarget.prototype.addEventListener;
    const remove = EventTarget.prototype.removeEventListener;
    EventTarget.prototype.addEventListener = function (type, l, o) {
      add.call(this, type, l, o);
      // Playwright's own click and key checks are on the window too. They are not the dive's.
      const playwright =
        type.startsWith("__playwright") ||
        String(l).includes("_hitTargetInterceptor");
      if (!l || !watched(this) || playwright) return;
      const k = key(this, type, l, o);
      const signal = typeof o === "object" ? o.signal : undefined;
      if (signal?.aborted) return;
      probe.listeners.add(k);
      if (signal) add.call(signal, "abort", () => probe.listeners.delete(k));
    };
    EventTarget.prototype.removeEventListener = function (type, l, o) {
      remove.call(this, type, l, o);
      if (l && watched(this)) probe.listeners.delete(key(this, type, l, o));
    };

    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        probe.audio.push(this);
      }
    };
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) =>
      raf((now) => {
        probe.frames++;
        f(now);
      });
  });
}

/** What is held right now. */
export const held = (page: Page) =>
  page.evaluate(() => {
    const p = window.__probe;
    const sum = (m: Map<unknown, number>) =>
      [...m.values()].reduce((a, b) => a + b, 0);
    return {
      devices: p.devices.length - p.destroyedDevices,
      buffers: p.buffers.size,
      bufferBytes: sum(p.buffers),
      textures: p.textures.size,
      textureBytes: sum(p.textures),
      listeners: p.listeners.size,
      openAudio: p.audio.filter((a) => a.state !== "closed").length,
    };
  });

export const NOTHING = {
  devices: 0,
  buffers: 0,
  bufferBytes: 0,
  textures: 0,
  textureBytes: 0,
  listeners: 0,
  openAudio: 0,
};
