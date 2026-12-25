// Pure breathing cycle model: natural scuba rhythm with inhale, exhale, pause,
// per-breath variation, and exertion response (rises with hard kicking, settles at rest).
// Zero DOM or Web Audio dependencies so both frame.ts and offline tests share it.

export type BreathPhase = "inhale" | "exhale" | "pause";

export interface BreathParams {
  /** Duration of the current phase, in seconds. */
  duration: number;
  /** Breath intensity (0 = calm rest, 1 = hard kicking). */
  effort: number;
  /** Per-breath filter variation multiplier (roughly 0.85..1.15). */
  tone: number;
  /** Per-breath gain variation multiplier (roughly 0.85..1.15). */
  level: number;
  /** Seed for per-breath bubble micro-events. */
  seed: number;
}

export interface BreathEvent {
  phase: BreathPhase;
  params: BreathParams;
  /** Simulation time of the transition (seconds). */
  at: number;
}

export interface BreathSnapshot {
  phase: BreathPhase;
  /** Seconds since the start of the most recent exhale (advances continuously until the next exhale). */
  breathAge: number;
  /** Ages of the two alternating breath slots so a new exhale never cuts off rising bubbles. */
  ages: readonly [number, number];
  /** Which alternating slot (0 or 1) holds the most recent exhale. */
  activeSlot: 0 | 1;
  /** Seconds elapsed inside the current phase. */
  phaseTime: number;
  /** Duration of the current phase. */
  phaseDuration: number;
  /** Smoothed exertion level (0 = rest, 1 = hard kicking). */
  effort: number;
  /** Current breath number (increments each exhale). */
  count: number;
  /** Any phase transitions that occurred during this step. */
  events: BreathEvent[];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Simple deterministic Mulberry32 PRNG so breath variation is reproducible in tests. */
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BreathModel {
  step(dt: number, rawEffort: number): BreathSnapshot;
  reset(seed?: number): void;
  readonly breathAge: number;
  readonly phase: BreathPhase;
  readonly effort: number;
}

/**
 * Creates a breath cycle controller.
 * Starts at the beginning of a calm exhale (`breathAge = 0`) so bubbles and sound align from frame 1.
 */
export function createBreathModel(initialSeed = 1337): BreathModel {
  let rng = makeRng(initialSeed);
  let effort = 0;
  let simTime = 0;
  let phase: BreathPhase = "exhale";
  let phaseTime = 0;
  let breathAge = 0;
  let activeSlot: 0 | 1 = 0;
  const ages: [number, number] = [0, 5.11];
  let count = 1;
  let nextSeed = (rng() * 0xffffffff) >>> 0;

  const jitter = (amt: number): number => 1 + (rng() * 2 - 1) * amt;

  const durationFor = (p: BreathPhase, e: number): number => {
    if (p === "inhale") {
      // Rest ~1.55 s, hard kicking ~1.05 s
      const base = 1.55 - 0.5 * e;
      return Math.max(0.75, base * jitter(0.14));
    }
    if (p === "exhale") {
      // Rest ~2.10 s, hard kicking ~1.40 s
      const base = 2.1 - 0.7 * e;
      return Math.max(0.95, base * jitter(0.15));
    }
    // Natural pause after exhale: rest ~1.45 s, hard kicking ~0.30 s
    const base = 1.45 - 1.15 * e;
    return Math.max(0.15, base * jitter(0.28));
  };

  let phaseDuration = durationFor("exhale", 0);

  return {
    get breathAge() {
      return breathAge;
    },
    get phase() {
      return phase;
    },
    get effort() {
      return effort;
    },
    reset(seed = initialSeed) {
      rng = makeRng(seed);
      effort = 0;
      simTime = 0;
      phase = "exhale";
      phaseTime = 0;
      breathAge = 0;
      activeSlot = 0;
      ages[0] = 0;
      ages[1] = 5.11;
      count = 1;
      phaseDuration = durationFor("exhale", 0);
    },
    step(dt: number, rawEffort: number): BreathSnapshot {
      const clampedDt = Math.max(0, Math.min(0.25, dt));
      const target = clamp01(rawEffort);
      // Exertion rises faster than it settles, like real underwater breathing.
      const rate = target > effort ? 0.55 : 0.16;
      effort += (target - effort) * (1 - Math.exp(-clampedDt * rate));

      const events: BreathEvent[] = [];
      simTime += clampedDt;
      phaseTime += clampedDt;
      breathAge += clampedDt;
      ages[0] = Math.min(5.11, ages[0] + clampedDt);
      ages[1] = Math.min(5.11, ages[1] + clampedDt);

      while (phaseTime >= phaseDuration) {
        const overflow = phaseTime - phaseDuration;
        const transitionAt = simTime - overflow;
        phaseTime = overflow;

        if (phase === "exhale") {
          phase = "pause";
        } else if (phase === "pause") {
          phase = "inhale";
        } else {
          phase = "exhale";
          breathAge = overflow;
          activeSlot = activeSlot === 0 ? 1 : 0;
          ages[activeSlot] = overflow;
          count++;
        }

        phaseDuration = durationFor(phase, effort);
        nextSeed = (rng() * 0xffffffff) >>> 0;
        const params: BreathParams = {
          duration: phaseDuration,
          effort,
          tone: jitter(0.12),
          level: jitter(0.12),
          seed: nextSeed,
        };
        events.push({ phase, params, at: transitionAt });
      }

      return {
        phase,
        breathAge,
        ages: [ages[0], ages[1]],
        activeSlot,
        phaseTime,
        phaseDuration,
        effort,
        count,
        events,
      };
    },
  };
}
