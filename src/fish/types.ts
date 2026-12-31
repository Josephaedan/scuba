// Types for the species anatomy, fins, the swimming parameters and the life (where and how many) of each fish.

/** A point on a curve: [position along the body 0..1, value]. */
export type Point = [s: number, value: number];

/** A range that always holds two numbers, such as a start and an end. */
export type Range = [number, number];

/** A curve as a list of points, from the snout (0) to the tail base (1). */
export type Curve = Point[];

/** A fleshy foil fin (a flat blade, not a ray fin). Positions are fractions of body length. */
export interface Foil {
  on?: "top" | "bot";
  /** Where the foil starts and ends along the body. Tail foils have none. */
  s?: Range;
  tip: number[];
  chord: number;
  y?: number;
  /** Non-zero: the foil is drawn on both sides. */
  side?: number;
  th?: number;
  curve?: number;
  tail?: number;
  root?: number;
  dir?: number[];
  /** A broad fin, its rear edge not hollowed. */
  full?: boolean;
  notch?: number;
  /** Painted short of its tip, so that a lobe keeps the fin colour where its partner has a mark there. */
  plain?: boolean;
}

/** A median fin along the top or bottom, drawn as rays. `s` is its start and end along the body. */
export interface RayFin {
  k: 0 | 1 | 5;
  on: "top" | "bot";
  s: Range;
  h: number[];
  lean: number;
  rays: number;
  pw?: number;
  lead?: number;
  web?: number;
  wide?: number;
  foil?: undefined;
  l?: undefined;
  ang?: undefined;
  y?: undefined;
  out?: undefined;
}

/** The tail fin. `ang` is the spread of the rays, `l` their lengths. */
export interface TailFin {
  k: 2;
  l: number[];
  ang: Range;
  rays: number;
  web?: undefined;
  on?: undefined;
  s?: undefined;
  h?: undefined;
  foil?: undefined;
}

/** A paired fin (pectoral, pelvic). `s` is the body position, `y` its side angle. */
export interface PairFin {
  k: 3 | 4;
  s: number;
  y: number;
  l: number[];
  ang: Range;
  out: number;
  rays: number;
  web?: undefined;
  on?: undefined;
  foil?: undefined;
}

/** A foil fin, see Foil. */
export interface FoilFin {
  k: number;
  foil: Foil;
  rays?: undefined;
  web?: undefined;
  on?: undefined;
  s?: undefined;
}

export type Fin = RayFin | TailFin | PairFin | FoilFin;

export interface Eye {
  s: number;
  y: number;
  r: number;
  iris: string;
  pupil: number;
  slit?: number;
}

export interface Mouth {
  len: number;
  y: number;
  from?: number;
  beak?: number;
}

/** Swimming parameters: a0 stiff sway, a1 tail beat, pow how far back the wave starts, k waves, flap pectorals, rate speed of the beat, stride body lengths per full beat cycle. */
export interface SwimParams {
  a0: number;
  a1: number;
  pow: number;
  k: number;
  flap: number;
  rate: number;
  stride?: number;
}

/** A path a cruising fish follows: a circle of radius r around centre c, rising by `rise` metres. */
export interface Path {
  c: number[];
  r: number[];
  rise: number;
}

/** A schooling flock: `k` fish, the centre `a(t)` over time, spread `h`, speed range `v` and behaviour `b`. */
export interface SchoolSpec {
  k: number;
  a: (t: number) => number[];
  h: number;
  v: Range;
  b: [number, number, number, number];
}

/** Behaviour of a fish that is not in a school. Cruise fish use a path. */
export type Behaviour =
  | "near"
  | "roam"
  | "hover"
  | "perch"
  | "anem"
  | "cruise"
  // lies on the rock, crawls over it, hangs in the water near one spot
  | "rest"
  | "crawl"
  | "drift";

/** A solitary fish that stays near the reef. */
export interface ResidentLife {
  n: number;
  size: number;
  v: number;
  b: Exclude<Behaviour, "cruise">;
  path?: undefined;
  school?: undefined;
}

/** A solitary fish that cruises round a path. It must have a path. */
export interface CruiseLife {
  n: number;
  size: number;
  v: number;
  b: "cruise";
  path: Path;
  school?: undefined;
}

/** A schooling fish. It must have a school, and has no single-fish fields. */
export interface SchoolLife {
  size: number;
  school: SchoolSpec;
  n?: undefined;
  v?: undefined;
  b?: undefined;
  path?: undefined;
}

export type Life = ResidentLife | CruiseLife | SchoolLife;

/** One entry in the schooling list: which species, and how its school moves. */
export interface SchoolEntry extends SchoolSpec {
  fish: import("./base").Fish;
  n: string;
  s: string;
  o: number;
  z: number;
}

/** A school ready to draw. setupSchools makes these from the schooling list. */
export interface School extends SchoolEntry {
  /** Where the school is now. Updated every frame. */
  at: number[];
  bufs: GPUBuffer[];
  u: GPUBuffer;
  cg: GPUBindGroup[];
  hi: GPUBuffer;
  lo: GPUBuffer;
  ar: GPUBuffer;
  a0: Uint32Array<ArrayBuffer>;
  kg: GPUBindGroup[];
  rg: GPUBindGroup[][];
}
