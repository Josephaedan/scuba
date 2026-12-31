// Pure swimming-kinematics and panic helpers shared by schools, solitary swimmers and giants.
// Keeps one rule for stride-matched tail beats across the whole simulation and deterministic panic per animal.
import type { FamilyName } from "../species/schema";
import { clamp } from "../maths/util";

/**
 * Default stride length (body lengths travelled per complete tail/wing/flipper beat cycle).
 * Teleost fish typically sit around 0.6 to 0.7 BL/beat (Bainbridge 1958; Videler 1993).
 * Larger sharks and pelagic cruisers cover slightly more per stroke; rowing turtles move slowly per cycle.
 */
export const DEFAULT_STRIDE: Record<FamilyName, number> = {
  // Pelagic & large sharks / mammals / reptiles
  hammerhead: 0.9,
  shark: 0.85,
  "whale-shark": 0.85,
  billfish: 0.9,
  dolphin: 0.72,
  manta: 0.85,
  turtle: 1.1,
  seal: 0.7,
  iguana: 0.55,
  // Fast reef cruisers & schooling fish
  jack: 0.72,
  barracuda: 0.7,
  fusilier: 0.68,
  snapper: 0.65,
  goatfish: 0.65,
  surgeonfish: 0.62,
  damselfish: 0.62,
  cardinalfish: 0.6,
  butterflyfish: 0.6,
  angelfish: 0.6,
  batfish: 0.6,
  "moorish-idol": 0.6,
  triggerfish: 0.6,
  parrotfish: 0.62,
  wrasse: 0.62,
  "humphead-wrasse": 0.5,
  squirrelfish: 0.62,
  grouper: 0.6,
  clownfish: 0.6,
  lionfish: 0.58,
  pufferfish: 0.55,
  boxfish: 0.55,
  porcupinefish: 0.55,
  goby: 0.6,
  pipefish: 0.55,
  moray: 0.5,
  "sea-snake": 0.55,
  // Benthic / invertebrates (rarely cruise steadily)
  cuttlefish: 0.6,
  octopus: 0.6,
  scorpionfish: 0.55,
  anglerfish: 0.55,
  remora: 0.65,
  lizardfish: 0.6,
  frogfish: 0.55,
  fangblenny: 0.55,
  "zebra-shark": 0.8,
  "sea-cucumber": 0.5,
  "sea-squirt": 0.5,
  ray: 0.8,
  "brittle-star": 0.5,
  lobster: 0.5,
  jellyfish: 0.5,
  urchin: 0.5,
  "sea-star": 0.5,
  "feather-star": 0.5,
  nudibranch: 0.5,
  shrimp: 0.5,
  "mantis-shrimp": 0.5,
  crab: 0.5,
  snail: 0.5,
  seahorse: 0.5,
};

/**
 * Default shyness per family in [0, 1].
 * Animals at or below 0.2 do not panic: they calmly turn away or stay put (whale shark, manta, turtles, frogfish).
 * Higher values flee earlier, burst faster and turn more sharply when the diver closes in.
 */
export const DEFAULT_SHYNESS: Record<FamilyName, number> = {
  // Bold or slow animals that do not panic
  "whale-shark": 0,
  manta: 0,
  turtle: 0,
  anglerfish: 0,
  scorpionfish: 0,
  "sea-cucumber": 0,
  "sea-squirt": 0,
  ray: 0.2,
  "brittle-star": 0,
  lobster: 0,
  jellyfish: 0,
  urchin: 0,
  "sea-star": 0,
  "feather-star": 0,
  octopus: 0,
  nudibranch: 0,
  shrimp: 0,
  "mantis-shrimp": 0,
  crab: 0,
  snail: 0,
  seahorse: 0,
  // Low shyness (calm turn away, no panic burst)
  iguana: 0.1,
  dolphin: 0.15,
  seal: 0.2,
  billfish: 0.2,
  clownfish: 0.15,
  lionfish: 0.1,
  moray: 0.1,
  "sea-snake": 0.1,
  pufferfish: 0.15,
  boxfish: 0.15,
  porcupinefish: 0.15,
  // Moderate
  jack: 0.35,
  grouper: 0.45,
  batfish: 0.35,
  angelfish: 0.45,
  "moorish-idol": 0.45,
  triggerfish: 0.45,
  parrotfish: 0.5,
  wrasse: 0.45,
  "humphead-wrasse": 0.45,
  cuttlefish: 0.4,
  pipefish: 0.35,
  goby: 0.4,
  "zebra-shark": 0.3,
  fangblenny: 0.4,
  frogfish: 0,
  lizardfish: 0.3,
  remora: 0.35,
  squirrelfish: 0.4,
  // Shy / skittish
  hammerhead: 0.65,
  shark: 0.55,
  barracuda: 0.55,
  snapper: 0.7,
  fusilier: 0.8,
  damselfish: 0.75,
  butterflyfish: 0.65,
  surgeonfish: 0.65,
  goatfish: 0.7,
  cardinalfish: 0.7,
};

/** Above this shyness an animal can enter a panicked escape burst. */
export const PANIC_THRESHOLD = 0.2;

export function strideFor(
  family: string | undefined,
  explicit?: number,
): number {
  if (explicit && explicit > 0) return explicit;
  if (family && family in DEFAULT_STRIDE)
    return DEFAULT_STRIDE[family as FamilyName];
  return 0.65;
}

export function shynessFor(
  family: string | undefined,
  explicit?: number,
): number {
  if (explicit !== undefined) return clamp(explicit, 0, 1);
  if (family && family in DEFAULT_SHYNESS)
    return DEFAULT_SHYNESS[family as FamilyName];
  return 0.35;
}

/**
 * Angular frequency (rad/s) for a swimmer moving at `speed` m/s with body length `size` m
 * and stride `stride` body lengths per full beat cycle.
 * Smoothly limits visible beat frequency via tanh so small fish glide naturally instead of wriggling frantically
 * (calm cap ~3.2 Hz, burst cap ~5.0 Hz). Big animals stay well below the cap and keep their exact stride.
 */
export function beatOmega(
  speed: number,
  size: number,
  stride: number,
  alarm = 0,
): number {
  return 2 * Math.PI * beatHz(speed, size, stride, alarm);
}

/** Beat frequency in Hz (cycles per second) with a smooth calm/burst cap. */
export function beatHz(
  speed: number,
  size: number,
  stride: number,
  alarm = 0,
): number {
  const rawHz = Math.max(0, speed) / Math.max(stride * size, 0.02);
  const maxHz = 3.2 + (5.0 - 3.2) * clamp(alarm, 0, 1);
  return maxHz * Math.tanh(rawHz / maxHz);
}

/** Travel per full tail/wing/flipper beat cycle, as a fraction of body length. */
export function travelPerBeat(
  speed: number,
  size: number,
  omega: number,
): number {
  if (omega <= 1e-6 || size <= 1e-6) return 0;
  return (speed * 2 * Math.PI) / (omega * size);
}

/** Closing speed (m/s) above which a diver is treated as rushing and triggers panic from farther away. */
export const RUSH_CLOSING_SPEED = 0.7;

/**
 * Burst speed multiplier, short flight radius (for a calm/hovering diver), and longer rush radius
 * (when the diver closes faster than RUSH_CLOSING_SPEED).
 */
export function panicParams(shyness: number, size: number) {
  const s = clamp(shyness, 0, 1);
  const canPanic = s > PANIC_THRESHOLD;
  return {
    shyness: s,
    canPanic,
    burstMul: canPanic ? 1 + 1.4 * s : 1,
    /** Short flight distance: a hovering/slow diver only bolts fish right next to them (~1–1.5 m for small reef fish). */
    flightRadius: 0.7 + 0.8 * s + size * 0.5,
    /** Longer reaction distance when the diver rushes at them. */
    panicRadius: 2.0 + 3.5 * s + size * 1.1,
  };
}

export interface PanicState {
  /** 0 = calm, 1 = full panicked burst. */
  alarm: number;
  /** Signed erratic lateral turn bias in [-1, 1]. */
  turnBias: number;
  /** Seconds until choosing a new turn direction while panicked. */
  turnTimer: number;
}

export function createPanicState(): PanicState {
  return { alarm: 0, turnBias: 0, turnTimer: 0 };
}

/**
 * Updates one animal's panic state from diver distance and closing speed (m/s, positive = approaching).
 * Uses `rng` (each animal's seeded stream) so the same seed always produces identical turns.
 */
export function updatePanicState(
  st: PanicState,
  dt: number,
  diverDist: number,
  closingSpeed: number,
  shyness: number,
  size: number,
  rng: () => number,
): number {
  const p = panicParams(shyness, size);
  if (!p.canPanic) {
    st.alarm = Math.max(0, st.alarm * Math.exp(-dt * 1.2));
    st.turnBias = 0;
    st.turnTimer = 0;
    return 0;
  }
  const near =
    diverDist < p.flightRadius
      ? (p.flightRadius - diverDist) / p.flightRadius
      : 0;
  const approachWindow = p.panicRadius * 1.6;
  const rushing = closingSpeed > RUSH_CLOSING_SPEED;
  const approach =
    rushing && diverDist < approachWindow
      ? Math.min(1, (closingSpeed - RUSH_CLOSING_SPEED) * 0.65 + 0.35) *
        (1 - diverDist / approachWindow)
      : 0;
  const trig = near + approach;
  if (trig > 0.04) {
    const spike = clamp(trig * 1.25 + 0.3, 0, 1);
    if (spike > st.alarm) {
      st.alarm = spike;
      // Sudden start: pick an immediate erratic turn direction.
      if (st.turnTimer <= 0) {
        st.turnBias = (rng() * 2 - 1) * 1.0;
        st.turnTimer = 0.22 + rng() * 0.42;
      }
    }
  }
  st.turnTimer -= dt;
  if (st.alarm > 0.12 && st.turnTimer <= 0) {
    st.turnBias = (rng() * 2 - 1) * 1.0;
    st.turnTimer = 0.22 + rng() * 0.42;
  }
  // Decay slowly back to calm once the diver stops closing in.
  st.alarm = Math.max(0, st.alarm * Math.exp(-dt * 0.42));
  if (st.alarm < 0.01) {
    st.alarm = 0;
    st.turnBias = 0;
  }
  return st.alarm;
}

/**
 * Advances a position along `dir` by `dist` metres using small substeps so fast burst escapes
 * never tunnel through thin rock walls or wreck plates.
 */
export function safeStep(
  p: number[],
  dir: number[],
  dist: number,
  minClear: number,
  distance: (pt: number[]) => number,
  maxStep = 0.12,
): number[] {
  const steps = Math.max(1, Math.ceil(dist / maxStep));
  const stepDist = dist / steps;
  let cur = p;
  let curD = distance(cur);
  for (let i = 0; i < steps; i++) {
    const next = [
      cur[0] + dir[0] * stepDist,
      cur[1] + dir[1] * stepDist,
      cur[2] + dir[2] * stepDist,
    ];
    const nextD = distance(next);
    if (nextD > minClear || nextD > curD) {
      cur = next;
      curD = nextD;
    } else {
      break;
    }
  }
  return cur;
}
