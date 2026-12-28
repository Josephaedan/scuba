// Window hooks: the globals the test suite and the equivalence script read. They are declared once here,
// so the modules that set them need no casts. The dive reads only __zoom. With several dives on a page,
// they belong to the one loaded last.
import type { Camera, Keys } from "../input/controls";
import type { Individual, Show } from "../wildlife/population";
import type { SwimState } from "../swim/swim";
import type { DiverRig } from "../diver/pose";
import type { Buddy } from "../diver/buddies";
import type { Fish } from "../fish/base";
import type { School } from "../fish/types";
import type { Growth } from "../growth/place";
import type { directGiant, giantState } from "../wildlife/giants";
import type { Specimen } from "../growth/render";
import type { PlantSpecimen } from "../growth/vegetation";
import type { ReefHook } from "./reefhook";
import type { DiveBundle } from "../species/bundle";
import type { Site } from "../config/parse";
import type { Macro } from "../macro/macro";
import type { MacroRock } from "../macro/rock";
import type { Surfaces } from "../materials/surfaces";
import type { Reef } from "../terrain/reef-chunks";
import type { Seabed } from "../terrain/seabed";
import type { TimeSlot } from "../growth/zoo";
import type {
  QualityControllerSnapshot,
  QualityLevel,
  QualityMode,
} from "./quality";
import type { CurrentSample } from "../swim/current";

/** Diagnostics exposed on window.__quality for tests and measurement scripts. */
export interface QualityReadout extends QualityControllerSnapshot {
  resolution: { width: number; height: number; scale: number };
  reefChunks: number[] | null;
  seabedTiles: { held: number; byLevel: [number, number, number] };
  growthDrawn: { total: number; byLevel: [number, number, number] };
  fishDrawn: { hi: number; lo: number; schoolLoOnly: boolean };
  gpuMs: number | null;
  timestampsSupported: boolean;
}

/** What window.__dive() returns: depth below the surface (m), position, species and landmarks seen so far, frame rate, clock and torch. */
export interface DiveReadout {
  depth: number;
  position: number[];
  speciesSeen: string[];
  landmarksSeen: string[];
  fps: number;
  /** Simulation clock in seconds. Starts at ?t=. */
  time: number;
  torch: boolean;
  /** Active time-of-day slot. */
  timeSlot: TimeSlot;
  /** Selected quality mode ("auto" or fixed level). */
  quality: QualityMode;
  /** Currently active quality level. */
  qualityLevel: QualityLevel;
  /** Whether current & surge simulation is enabled. */
  currents: boolean;
  /** Local sheltered current vector & shelter at the diver's position. */
  current: CurrentSample;
  /** Open-water current vector at the diver's depth (drives plants, corals, schools, fish and snow). */
  openCurrent: CurrentSample;
  /** Accumulated marine snow displacement wrapped mod 16 m. */
  snowDrift: [number, number, number];
  /** Smoothed local current vector used by bubbles. */
  bubbleCurrent: [number, number, number];
}

declare global {
  interface Window {
    /** A bundle the host page sets before the dive starts. Without one, ?site= chooses. */
    __bundle?: DiveBundle;
    /** Set to 1 once the first frames are drawn. */
    __ready?: number;
    /** Zoom factor set by the page, default 1. */
    __zoom?: number;
    /** The loaded site, with its generated defaults. */
    __site: Site;
    __surfaces: Surfaces;
    __cam: Camera;
    __s: SwimState;
    __ob: number[];
    __K: Keys;
    __d: DiverRig;
    __b: Buddy[];
    __show: Show;
    __zoo: Fish[];
    /** What a big ocean animal is doing, and a way to send it on. */
    __giants: {
      state: typeof giantState;
      direct: typeof directGiant;
    };
    /** Where the fish of a species' schools near the diver are, and how long each is. */
    __schoolFish: (id: string) => { p: number[]; length: number }[];
    /** The small animals. */
    __macro: Macro;
    /** The site's macro rock, its position, kind and selected species keys. */
    __macroRock?: { rock: MacroRock; species: string[] };
    __fps: () => number;
    __dive: () => DiveReadout;
    __t: {
      indiv: Individual[];
      sch: School[];
      smp: (p: number[]) => number;
      growth: Growth[];
    };
    /** The coral shown alone by ?coral=. */
    __coral?: Specimen;
    /** The plant shown alone by ?plant=. */
    __plant?: PlantSpecimen;
    /** Vegetation diagnostics for tests. */
    __vegetation?: {
      count: number;
      hasCanopy: boolean;
      species: () => string[];
    };
    /** The reef's chunks, the seabed's tiles and the floor, for the tests. */
    __stream: {
      mesh: { V: Float32Array; I: Uint32Array };
      reef: Reef;
      seabed: Seabed;
      floorHeight: (x: number, z: number) => number;
      distance: (p: number[]) => number;
      eye?: () => number[];
      /** The way the picture is seen, a unit vector. */
      looking?: () => number[];
      /** Whether a piece of growth was drawn in the last frame. */
      drawn?: (o: Growth) => boolean;
      /** While magnified or not: how far a point is along the view, and what was drawn at its pixel, m. */
      depthAt?: (p: number[]) => Promise<{ drawn: number; along: number }>;
    };
    /** The growth added since the prototype, and what each piece is. */
    __reef: ReefHook;
    /** Active quality state and per-subsystem counts, for tests and measurements. */
    __quality: () => QualityReadout;
  }
  interface Navigator {
    /** Keyboard lock (Chromium). Not in every TypeScript DOM library. */
    keyboard?: {
      lock?: (keys?: string[]) => Promise<void>;
      unlock?: () => void;
    };
  }
}

/** Every global a dive sets. */
const HOOKS = [
  "__ready",
  "__site",
  "__cam",
  "__s",
  "__ob",
  "__K",
  "__d",
  "__b",
  "__show",
  "__zoo",
  "__giants",
  "__schoolFish",
  "__macro",
  "__macroRock",
  "__fps",
  "__dive",
  "__t",
  "__coral",
  "__plant",
  "__vegetation",
  "__stream",
  "__reef",
  "__surfaces",
  "__quality",
] as const satisfies readonly (keyof Window)[];

let owner: object | null = null;

/** Takes the hooks for one dive, dropping those of any dive before it. */
export function claimHooks(dive: object): void {
  owner = dive;
  for (const name of HOOKS) Reflect.deleteProperty(window, name);
}

/** Drops the hooks, if they are still this dive's. */
export function dropHooks(dive: object): void {
  if (owner !== dive) return;
  owner = null;
  for (const name of HOOKS) Reflect.deleteProperty(window, name);
}
