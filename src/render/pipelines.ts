// Render and compute pipelines. Attribute layouts and blend settings are the prototype's, unchanged.
import { ANIMAL } from "../shaders/animal";
import { boidShader } from "../shaders/boids";
import { CORAL } from "../shaders/coral";
import { SOFTCORAL } from "../shaders/softcoral";
import { DIVER } from "../shaders/diver";
import { FISH, CULL } from "../shaders/fish";
import { POST } from "../shaders/post";
import { SKY } from "../shaders/sky";
import { SNOW } from "../shaders/snow";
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
  pA?: GPURenderPipeline;
}

/** Soft corals and sea fans: ten floats per vertex, sixteen per instance, with alpha to coverage for fine edges. */
export function softCoralPipeline(
  dev: GPUDevice,
  query: string,
): GPURenderPipeline {
  return pipe(
    dev,
    SOFTCORAL + query,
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

/** Terrain, coral, fish, sky, snow and post, in the prototype's order. `query` is the terrain's WGSL. */
export function scenePipelines(
  dev: GPUDevice,
  fmt: GPUTextureFormat,
  query: string,
  terrain: string,
) {
  // The ground, reef and seabed alike. Each instance is a triangle of the reef mesh, or marks a seabed tile.
  const pT = pipe(dev, terrain + query, "terrain", [
    {
      arrayStride: 4,
      stepMode: "instance",
      attributes: [{ shaderLocation: 0, offset: 0, format: "uint32" }],
    },
  ]);
  const pC = pipe(dev, CORAL + query, "coral", [
    { arrayStride: 32, attributes: fl([0, 3], [1, 3], [2, 2]) },
    {
      arrayStride: 56,
      stepMode: "instance",
      attributes: fl([3, 4], [4, 4], [5, 4], [6, 2]),
    },
  ]);
  const pF = pipe(
    dev,
    FISH + query,
    "fish",
    [{ arrayStride: 40, attributes: fl([0, 3], [1, 3], [2, 4]) }],
    { a2c: 1 },
  );
  const pS = pipe(dev, SKY + query, "sky", [], { nw: 1 });
  const pN = pipe(dev, SNOW + query, "snow", [], {
    nw: 1,
    top: "triangle-strip",
    blend: {
      color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
      alpha: { srcFactor: "one", dstFactor: "one" },
    },
  });
  const pP = pipe(dev, POST + query, "post", [], { post: 1, fmt });
  return { pT, pC, pF, pS, pN, pP };
}

export function boidsPipeline(
  dev: GPUDevice,
  query: string,
): GPUComputePipeline {
  return dev.createComputePipeline({
    layout: "auto",
    compute: {
      module: mod(dev, boidShader + query, "boids"),
      entryPoint: "main",
    },
  });
}

/** For species that move in other ways than a fish. Made only when a site has one. */
export function animalPipeline(
  dev: GPUDevice,
  query: string,
): GPURenderPipeline {
  return pipe(
    dev,
    ANIMAL + query,
    "animal",
    [{ arrayStride: 40, attributes: fl([0, 3], [1, 3], [2, 4]) }],
    { a2c: 1 },
  );
}

export function cullPipeline(
  dev: GPUDevice,
  query: string,
): GPUComputePipeline {
  return dev.createComputePipeline({
    layout: "auto",
    compute: { module: mod(dev, CULL + query, "cull"), entryPoint: "main" },
  });
}

export function diverPipeline(
  dev: GPUDevice,
  query: string,
): GPURenderPipeline {
  return pipe(dev, DIVER + query, "diver", [
    { arrayStride: 60, attributes: fl([0, 3], [1, 3], [2, 3], [3, 4], [4, 2]) },
  ]);
}
