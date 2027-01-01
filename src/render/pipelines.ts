// Render and compute pipelines. Attribute layouts and blend settings are the prototype's, unchanged.
import { ANIMAL, MOUTH } from "../shaders/animal";
import { boidShader } from "../shaders/boids";
import { CHOOSE } from "../shaders/choose";
import { reefShader } from "../shaders/reef";
import { softCoralShader } from "../shaders/softcoral";
import { VEGETATION } from "../shaders/vegetation";
import { DIVER } from "../shaders/diver";
import { FISH, CULL, SUPPLE_FISH } from "../shaders/fish";
import { graphic } from "../shaders/graphic";
import { MACRO, MACRO_SHADE } from "../shaders/macro";
import { macroRockVs } from "../macro/rock";
import { STRIDE } from "../macro/mesh";
import { POST } from "../shaders/post";
import { SKY } from "../shaders/sky";
import { shag } from "../shaders/shag";
import { SNOW } from "../shaders/snow";
import { TERRAIN_DEPTH } from "../shaders/terrain";
import { DF, HF, mod } from "./gpu";

/** The corals' colours on a wreck's ground, where it has the natural look (terrain/coat.ts). */
const COAT_BUFFER: GPUVertexBufferLayout = {
  arrayStride: 4,
  attributes: [{ shaderLocation: 4, offset: 0, format: "unorm8x4" }],
};

/* Every pipeline here is compiled off the graphics process's main thread, side by side. Compiled in place they
   queued behind each other, and everything else sent to the card waited. A dive closed while they compile is
   nobody's business, so a rejection is marked as handled; whoever awaits the promise still gets it. */
function quiet<T>(p: Promise<T>): Promise<T> {
  p.catch(() => {});
  return p;
}

/** Vertex attributes: [shader location, number of float32 components]. */
export function fl(...n: [number, number][]): GPUVertexAttribute[] {
  let o = 0;
  const f = [
    "",
    "float32",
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
  /** The vertex shader, where the module has more than one. */
  vs?: string;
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
): Promise<GPURenderPipeline> {
  const m = mod(dev, code, label);
  const pipeline = dev.createRenderPipelineAsync({
    label,
    layout: "auto",
    vertex: { module: m, buffers, entryPoint: o.vs },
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
  return quiet(pipeline);
}

export interface Pipelines {
  pT: GPURenderPipeline;
  pSea?: GPURenderPipeline;
  /** The ground of a wreck or slope site again, depth only. */
  pDepth?: GPURenderPipeline;
  pF: GPURenderPipeline;
  pS: GPURenderPipeline;
  pN: GPURenderPipeline;
  pP: GPURenderPipeline;
  pB: GPUComputePipeline;
  pK: GPUComputePipeline;
  pD: GPURenderPipeline;
  pA?: GPURenderPipeline;
  /** The flocking of big animals, where a site has a school of them. */
  pBig?: GPUComputePipeline;
  /** The big swimmers that move as fish do. */
  pSupple?: GPURenderPipeline;
}

/** Soft corals and sea fans: ten floats per vertex, sixteen per instance, with alpha to coverage for fine edges. */
export function softCoralPipeline(
  dev: GPUDevice,
  query: string,
  natural = false,
): Promise<GPURenderPipeline> {
  return pipe(
    dev,
    softCoralShader(natural) + query,
    "soft coral",
    [
      { arrayStride: 40, attributes: fl([0, 3], [1, 3], [2, 2], [3, 2]) },
      {
        arrayStride: 80,
        stepMode: "instance",
        attributes: fl([4, 4], [5, 4], [6, 4], [7, 4]),
      },
    ],
    { a2c: 1 },
  );
}

/** Every other coral, sponge and the turf: fourteen floats per vertex, twenty per instance. */
export function reefPipeline(
  dev: GPUDevice,
  query: string,
  natural = false,
): Promise<GPURenderPipeline> {
  return pipe(
    dev,
    reefShader(natural) + query,
    "reef growth",
    [
      {
        arrayStride: 56,
        attributes: fl([0, 3], [1, 3], [2, 2], [3, 2], [8, 3], [9, 1]),
      },
      {
        arrayStride: 80,
        stepMode: "instance",
        attributes: fl([4, 4], [5, 4], [6, 4], [7, 4], [10, 4]),
      },
    ],
    { a2c: 1 },
  );
}

/** Kelp, algae, and seagrass: fourteen floats per vertex, twenty per instance. */
export function vegetationPipeline(
  dev: GPUDevice,
  query: string,
): Promise<GPURenderPipeline> {
  return pipe(
    dev,
    VEGETATION + query,
    "vegetation",
    [
      {
        arrayStride: 56,
        attributes: fl([0, 3], [1, 3], [2, 2], [3, 2], [8, 3], [9, 1]),
      },
      {
        arrayStride: 80,
        stepMode: "instance",
        attributes: fl([4, 4], [5, 4], [6, 4], [7, 4], [10, 4]),
      },
    ],
    { a2c: 1 },
  );
}

/** The tufts of an algae-covered wreck: twelve floats per tuft, its blades made in the shader. */
export function shagPipeline(
  dev: GPUDevice,
  query: string,
  soft = false,
): Promise<GPURenderPipeline> {
  return pipe(dev, shag(soft) + query, "shag", [
    {
      arrayStride: 48,
      stepMode: "instance",
      attributes: fl([0, 4], [1, 4], [2, 4]),
    },
  ]);
}

/** Writes the ground's depth and no colour, from the first of its vertex buffers. */
function depthPipeline(dev: GPUDevice): Promise<GPURenderPipeline> {
  const m = mod(dev, TERRAIN_DEPTH, "terrain depth");
  return quiet(
    dev.createRenderPipelineAsync({
      label: "terrain depth",
      layout: "auto",
      vertex: {
        module: m,
        buffers: [{ arrayStride: 32, attributes: fl([0, 3]) }],
      },
      // the pass has a colour target, which this leaves alone
      fragment: { module: m, targets: [{ format: HF, writeMask: 0 }] },
      depthStencil: {
        format: DF,
        depthWriteEnabled: true,
        depthCompare: "less-equal",
      },
      multisample: { count: 4 },
    }),
  );
}

/** Terrain, fish, sky, snow and post, in the prototype's order. `query` is the terrain's WGSL. */
export function scenePipelines(
  dev: GPUDevice,
  fmt: GPUTextureFormat,
  query: string,
  terrain: string,
  layered: boolean,
  /** The animals in the graphic look. */
  drawn: boolean,
  /** The ground in the natural look. */
  natural: boolean,
) {
  const ground = terrain;
  // The ground, reef and seabed alike. Each instance is a triangle of the reef mesh, or marks a seabed tile.
  const pT = pipe(
    dev,
    ground + query,
    "terrain",
    [
      ...(layered
        ? [
            { arrayStride: 32, attributes: fl([0, 3], [1, 3], [2, 2]) },
            { arrayStride: 12, attributes: fl([3, 3]) },
            ...(natural ? [COAT_BUFFER] : []),
          ]
        : [
            {
              arrayStride: 4,
              stepMode: "instance" as const,
              attributes: [
                { shaderLocation: 0, offset: 0, format: "uint32" as const },
              ],
            },
          ]),
    ],
    { vs: layered ? "vs" : "vsReef" },
  );
  // Where the ground is drawn from vertex buffers, the seabed tiles, which are not, have a pipeline of their own.
  const pSea = layered
    ? pipe(dev, ground + query, "terrain", [], { vs: "vsSea" })
    : undefined;
  const pDepth = layered ? depthPipeline(dev) : undefined;
  const pF = pipe(
    dev,
    (drawn ? graphic(FISH) : FISH) + query,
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
  return quiet(
    Promise.all([pT, pF, pS, pN, pP, pSea, pDepth]).then(
      ([pT, pF, pS, pN, pP, pSea, pDepth]) => ({
        pT,
        pSea,
        pDepth,
        pF,
        pS,
        pN,
        pP,
      }),
    ),
  );
}

/** Asks where the drawn rock is under each piece of growth. `terrain` is the ground's shader. */
export function seatPipeline(
  dev: GPUDevice,
  query: string,
  terrain: string,
): Promise<GPUComputePipeline> {
  return quiet(
    dev.createComputePipelineAsync({
      layout: "auto",
      compute: {
        module: mod(dev, terrain + query, "seat"),
        entryPoint: "seat",
      },
    }),
  );
}

/** Chooses which growth is drawn (shaders/choose.ts). Made only for the natural look. */
export function choosePipeline(dev: GPUDevice): Promise<GPUComputePipeline> {
  return quiet(
    dev.createComputePipelineAsync({
      layout: "auto",
      compute: {
        module: mod(dev, CHOOSE, "choose growth"),
        entryPoint: "choose",
      },
    }),
  );
}

export function boidsPipeline(
  dev: GPUDevice,
  query: string,
  code = boidShader,
): Promise<GPUComputePipeline> {
  return quiet(
    dev.createComputePipelineAsync({
      layout: "auto",
      compute: {
        module: mod(dev, code + query, "boids"),
        entryPoint: "main",
      },
    }),
  );
}

/** The big swimmers that move as fish do, curved in their turns. Made only when a site has one. */
export function supplePipeline(
  dev: GPUDevice,
  query: string,
  /** In the graphic look. */
  drawn: boolean,
): Promise<GPURenderPipeline> {
  return pipe(
    dev,
    (drawn ? graphic(SUPPLE_FISH) : SUPPLE_FISH) + query,
    "supple fish",
    [{ arrayStride: 40, attributes: fl([0, 3], [1, 3], [2, 4]) }],
    { a2c: 1 },
  );
}

/** For species that move in other ways than a fish. Made only when a site has one. */
export function animalPipeline(
  dev: GPUDevice,
  query: string,
  /** In the graphic look. */
  drawn: boolean,
): Promise<GPURenderPipeline> {
  return pipe(
    dev,
    (drawn ? graphic(ANIMAL, MOUTH) : ANIMAL) + query,
    "animal",
    [{ arrayStride: 40, attributes: fl([0, 3], [1, 3], [2, 4]) }],
    { a2c: 1 },
  );
}

export function cullPipeline(
  dev: GPUDevice,
  query: string,
): Promise<GPUComputePipeline> {
  return quiet(
    dev.createComputePipelineAsync({
      layout: "auto",
      compute: { module: mod(dev, CULL + query, "cull"), entryPoint: "main" },
    }),
  );
}

export function diverPipeline(
  dev: GPUDevice,
  query: string,
): Promise<GPURenderPipeline> {
  return pipe(dev, DIVER + query, "diver", [
    { arrayStride: 60, attributes: fl([0, 3], [1, 3], [2, 3], [3, 4], [4, 2]) },
  ]);
}

/** The instance rows of the small animals: six vec4 to an animal (macro/macro.ts). */
const macroRows: GPUVertexBufferLayout = {
  arrayStride: 96,
  stepMode: "instance",
  attributes: fl([4, 4], [5, 4], [6, 4], [7, 4], [9, 4], [10, 4]),
};

/** High-detail macro rock pipeline reusing the site's terrain fragment shader. */
export function macroRockPipeline(
  dev: GPUDevice,
  query: string,
  terrain: string,
  layered: boolean,
  natural: boolean,
): Promise<GPURenderPipeline> {
  const code = (layered ? terrain : terrain + macroRockVs(natural)) + query;
  return pipe(
    dev,
    code,
    "surfaces-macro-rock",
    layered
      ? [
          { arrayStride: 32, attributes: fl([0, 3], [1, 3], [2, 2]) },
          { arrayStride: 12, attributes: fl([3, 3]) },
          ...(natural ? [COAT_BUFFER] : []),
        ]
      : [{ arrayStride: 32, attributes: fl([0, 3], [1, 3], [2, 2]) }],
    { vs: layered ? "vs" : "vsMacroRock" },
  );
}

/** The small animals, and the shade under them. Made only when a site has one. */
export function macroPipelines(
  dev: GPUDevice,
  query: string,
): Promise<{ body: GPURenderPipeline; shade: GPURenderPipeline }> {
  const body = pipe(dev, MACRO + query, "macro", [
    {
      arrayStride: STRIDE,
      attributes: [
        ...fl([0, 3], [1, 3]),
        { shaderLocation: 2, offset: 24, format: "unorm8x4" },
        { shaderLocation: 3, offset: 28, format: "float32x4" },
        { shaderLocation: 8, offset: 44, format: "unorm8x4" },
      ],
    },
    macroRows,
  ]);
  // multiplies what is behind it, after the rock is drawn
  const shade = pipe(dev, MACRO_SHADE, "macro shade", [macroRows], {
    nw: 1,
    blend: {
      color: { srcFactor: "zero", dstFactor: "src" },
      alpha: { srcFactor: "zero", dstFactor: "one" },
    },
  });
  return quiet(
    Promise.all([body, shade]).then(([body, shade]) => ({ body, shade })),
  );
}
