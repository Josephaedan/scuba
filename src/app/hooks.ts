// Window hooks: the globals the test suite and the equivalence script read. They are declared once here,
// so the modules that set them need no casts. The dive reads only __zoom.
import type { Camera, Keys } from "../input/controls";
import type { Individual, Show } from "../wildlife/population";
import type { SwimState } from "../swim/swim";
import type { DiverRig } from "../diver/pose";
import type { Buddy } from "../diver/buddies";
import type { Fish } from "../fish/base";
import type { School } from "../fish/types";
import type { Growth } from "../growth/place";
import type { Specimen } from "../growth/render";
import type { DiveBundle } from "../species/bundle";
import type { Site } from "../config/parse";

/** What window.__dive() returns: depth below the surface (m), position, species seen so far, frame rate, clock and torch. */
export interface DiveReadout {
  depth: number;
  position: number[];
  speciesSeen: string[];
  fps: number;
  /** Simulation clock in seconds. Starts at ?t=. */
  time: number;
  torch: boolean;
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
    __cam: Camera;
    __s: SwimState;
    __ob: number[];
    __K: Keys;
    __d: DiverRig;
    __b: Buddy[];
    __show: Show;
    __zoo: Fish[];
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
  }
  interface Navigator {
    /** Keyboard lock (Chromium). Not in every TypeScript DOM library. */
    keyboard?: { lock?: (keys?: string[]) => Promise<void> };
  }
}

export {};
