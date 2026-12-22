// Render and compute pipelines. Attribute layouts and blend settings are the prototype's, unchanged.
import { BOID } from "../shaders/boids";
import { CORAL } from "../shaders/coral";
import { SOFTCORAL } from "../shaders/softcoral";
import { DIVER } from "../shaders/diver";
import { FISH, CULL } from "../shaders/fish";
import { POST } from "../shaders/post";
import { SKY } from "../shaders/sky";
import { SNOW } from "../shaders/snow";
import { TERR } from "../shaders/terrain";
import { DF, HF, mod } from "./gpu";

/** Vertex attributes: [shader location, number of float32 components]. */
export function fl(...n: [number, number][]): GPUVertexAttribute[] {
  let o = 0;
  const f = [
    "",
    "",
    "float32x2",
    "float32x3",
    "float32x4",
  ] as GPUVertexFormat[];
  return n.map(([l, k]) => {
    const a = { shaderLocation: l, offset: o, format: f[k] };
    o += k * 4;
    return a;
  });
}

export interface PipeOpts {
  fmt?: GPUTextureFormat;
  blend?: GPUBlendState;
  top?: GPUPrimitiveTopology;
  nw?: number;
  a2c?: number;
  post?: number;
}

export function pipe(
  dev: GPUDevice,
  code: string,
  label: string,
  buffers: GPUVertexBufferLayout[],
  o: PipeOpts = {},
): GPURenderPipeline {
  const m = mod(dev, code, label);
  return dev.createRenderPipeline({
    label,
    layout: "auto",
    vertex: { module: m, buffers },
    fragment: { module: m, targets: [{ format: o.fmt || HF, blend: o.blend }] },
    primitive: { topology: o.top || "triangle-list", cullMode: "none" },
    ...(o.post
      ? {}
      : {
          depthStencil: {
            format: DF,
            depthWriteEnabled: !o.nw,
            depthCompare: "less-equal",
          },
          multisample: { count: 4, alphaToCoverageEnabled: !!o.a2c },
        }),
  });
}

export interface Pipelines {
  pT: GPURenderPipeline;
  pC: GPURenderPipeline;
  pF: GPURenderPipeline;
  pS: GPURenderPipeline;
  pN: GPURenderPipeline;
  pP: GPURenderPipeline;
  pB: GPUComputePipeline;
  pK: GPUComputePipeline;
  pD: GPURenderPipeline;
}

/** Soft corals and sea fans: ten floats per vertex, sixteen per instance, with alpha to coverage for fine edges. */
export function softCoralPipeline(dev: GPUDevice): GPURenderPipeline {
  return pipe(
    dev,
    SOFTCORAL,
    "soft coral",
    [
      { arrayStride: 40, attributes: fl([0, 3], [1, 3], [2, 2], [3, 2]) },
      {
        arrayStride: 64,
        stepMode: "instance",
        attributes: fl([4, 4], [5, 4], [6, 4], [7, 4]),
      },
    ],
    { a2c: 1 },
  );
}

/** Terrain, coral, fish, sky, snow and post, in the prototype's order. */
export function scenePipelines(dev: GPUDevice, fmt: GPUTextureFormat) {
  const pT = pipe(dev, TERR, "terrain", [
    { arrayStride: 32, attributes: fl([0, 3], [1, 3], [2, 2]) },
  ]);
  const pC = pipe(dev, CORAL, "coral", [
    { arrayStride: 32, attributes: fl([0, 3], [1, 3], [2, 2]) },
    {
      arrayStride: 56,
      stepMode: "instance",
      attributes: fl([3, 4], [4, 4], [5, 4], [6, 2]),
    },
  ]);
  const pF = pipe(
    dev,
    FISH,
    "fish",
    [{ arrayStride: 40, attributes: fl([0, 3], [1, 3], [2, 4]) }],
    { a2c: 1 },
  );
  const pS = pipe(dev, SKY, "sky", [], { nw: 1 });
  const pN = pipe(dev, SNOW, "snow", [], {
    nw: 1,
    top: "triangle-strip",
    blend: {
      color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
      alpha: { srcFactor: "one", dstFactor: "one" },
    },
  });
  const pP = pipe(dev, POST, "post", [], { post: 1, fmt });
  return { pT, pC, pF, pS, pN, pP };
}

export function boidsPipeline(dev: GPUDevice): GPUComputePipeline {
  return dev.createComputePipeline({
    layout: "auto",
    compute: { module: mod(dev, BOID, "boids"), entryPoint: "main" },
  });
}

export function cullPipeline(dev: GPUDevice): GPUComputePipeline {
  return dev.createComputePipeline({
    layout: "auto",
    compute: { module: mod(dev, CULL, "cull"), entryPoint: "main" },
  });
}

export function diverPipeline(dev: GPUDevice): GPURenderPipeline {
  return pipe(dev, DIVER, "diver", [
    { arrayStride: 60, attributes: fl([0, 3], [1, 3], [2, 3], [3, 4], [4, 2]) },
  ]);
}
