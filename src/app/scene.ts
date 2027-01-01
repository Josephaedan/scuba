// The shared state of a running dive. Each module gets the parts it needs from here, rather than sharing globals.
import type { Camera, Keys } from "../input/controls";
import type { Display, Settings } from "../ui/hud";
import type { Stage } from "../ui/stage";
import type { Population } from "../wildlife/population";
import type { Pipelines } from "../render/pipelines";
import type { Targets } from "../render/targets";
import type { Growth, SurfacePoint } from "../growth/place";
import type { Terrain } from "../terrain/mesh";
import type { Reef } from "../terrain/reef-chunks";
import type { Seabed } from "../terrain/seabed";
import type { Corals } from "../growth/render";
import type { Shag } from "../growth/shag";
import type { Vegetation } from "../growth/vegetation";
import type { Site } from "../config/parse";
import type { Buddy } from "../diver/buddies";
import type { Identifier } from "../wildlife/identify";
import type { SwimState } from "../swim/swim";
import type { DiverRig } from "../diver/pose";
import type { School } from "../fish/types";
import type { Macro } from "../macro/macro";
import type { GpuTimer, QualityController } from "../app/quality";
import type { MacroRock } from "../macro/rock";
import type { Magnifier } from "./magnify";
import type { CurrentSample } from "../swim/current";
import type { DiveSound } from "../sound";

/** Time for the frame loop: `t` is the simulation clock, `last` the previous frame's timestamp. */
export interface Clock {
  last: number;
  t: number;
  start: number;
  ema: number;
  fr: number;
  slow: number;
  scale: number;
}

/** Where the viewpoint is, and how the camera is smoothed. */
export interface View {
  eye: number[];
  VF: number[];
  fol: number[];
  bv: number[];
  dist: number;
}

/** Bind groups the frame draws with. */
export interface Binds {
  bT: GPUBindGroup;
  /** For the ground's depth, where it has a pass of its own. */
  bDepth?: GPUBindGroup;
  bD: GPUBindGroup;
  bFP: GPUBindGroup;
  bX: GPUBindGroup[];
  bS: GPUBindGroup;
  bN: GPUBindGroup;
}

export interface Scene {
  magnify: Magnifier;
  /** Whether the diver has been told of it, kept from one load to the next. */
  magnifyHint: { shown: boolean };
  /** The post-processing bind group of a picture and the depth it was drawn with. */
  post: (hdr: GPUTextureView, depth: GPUTextureView) => GPUBindGroup;
  /** Recording-only transparent cut-out mode: draws only the shown animal with alpha. */
  cutout?: boolean;
  /** Recording-only site background mode: draws terrain/corals/water with no animals or divers. */
  noWorld?: boolean;
  /** The finishing passes of the sunlit look; without them the prototype's single pass is used. */
  finish?: import("../render/finish").Finish;
  /** Post pipeline for cutout mode (only created when cutout is true). */
  pCutout?: GPURenderPipeline;
  site: Site;
  stage: Stage;
  /** The built-in display, or null when the host turned it off. */
  hud: Display | null;
  dev: GPUDevice;
  ctx: GPUCanvasContext;
  cam: Camera;
  K: Keys;
  tap: Record<string, number>;
  ob: number[];
  input: { two: boolean };
  settings: Settings;
  clock: Clock;
  view: View;
  calm: boolean;
  swim: SwimState;
  pop: Population;
  macro: Macro;
  /** The site's macro rock: its high-detail mesh, SDF, marker anchor and GPU buffers. */
  macroRock?: {
    rock: MacroRock;
    v?: GPUBuffer;
    i?: GPUBuffer;
    h?: GPUBuffer;
    coat?: GPUBuffer;
    pipe?: GPURenderPipeline;
    bind?: GPUBindGroup;
    /** Species keys placed on the rock this dive (empty if site lists no macro species). */
    species: string[];
  };
  growth: {
    inst: Growth[];
    /** The pieces the prototype had none of. */
    added: Growth[];
    vtx: () => SurfacePoint;
    corals: Corals;
  };
  vegetation: Vegetation;
  /** The tufts on an algae-covered wreck. */
  shag?: Shag;
  T: Terrain;
  /** The reef mesh in chunks. None on a site with a wreck or slope, whose ground is drawn as it is. */
  reef?: Reef;
  seabed: Seabed;
  tv: GPUBuffer;
  ti: GPUBuffer;
  /** Hull coordinates, on a site with a wreck or slope. */
  th?: GPUBuffer;
  /** The corals' colours at its points, in the natural look (terrain/coat.ts). */
  coat?: GPUBuffer;
  pipes: Pipelines;
  diver: DiverRig;
  dvb: GPUBuffer;
  dvn: number;
  dm: {
    v: Float32Array;
    torchAt: number;
    tip: number[];
    fpViewAt: number;
    fpViewEnd: number;
  };
  dbn: GPUBuffer;
  fpbn: GPUBuffer;
  ventBuf: GPUBuffer;
  /** Shared current uniform (vx, vy, vz, speed) read by snow, bubbles, soft corals, kelp and schools. */
  curBuf: GPUBuffer;
  /** 12 floats: [open.xyzw, smoothedLocal.xyzw, snowDrift.xyz + enabled]. */
  curData: Float32Array;
  /** Latest sampled local sheltered current at the diver's position. */
  currentState: CurrentSample;
  /** Latest open-water current at the diver's depth (used by plants, corals, schools, fish and snow). */
  openCurrentState: CurrentSample;
  /** Accumulated marine snow displacement wrapped mod 16 m. */
  snowDrift: [number, number, number];
  /** Smoothed local current used for bubbles so released bubbles never jump sideways. */
  bubbleCurrent: [number, number, number];
  sound: DiveSound;
  buddies: Buddy[];
  bind: Binds;
  schools: School[];
  gu: GPUBuffer;
  gd: Float32Array;
  targets: Targets;
  identify: Identifier;
  quality: QualityController;
  gpuTimer: GpuTimer;
  flip: number;
}
