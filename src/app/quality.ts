// Quality levels and the automatic quality controller.
// Controls render resolution, terrain detail/reach, growth density/distance/LOD, and fish/macro detail together.
// Pure controller logic has no DOM or WebGPU dependencies so it can be tested directly with synthetic timings.

export type QualityLevel = "low" | "medium" | "high" | "full";
export type QualityMode = "auto" | QualityLevel;

export const QUALITY_LEVELS: readonly QualityLevel[] = [
  "low",
  "medium",
  "high",
  "full",
];

export const QUALITY_MODES: readonly QualityMode[] = [
  "auto",
  ...QUALITY_LEVELS,
];

export interface QualityPreset {
  readonly level: QualityLevel;
  readonly label: string;
  /** Multiplier on top of min(devicePixelRatio, 1.5). 1.0 matches main. */
  readonly resScale: number;
  /** Minimum split index for reef-chunks.ts: 0 = 4x/2x/1x, 1 = 2x/1x, 2 = 1x base mesh only. */
  readonly reefMinSplit: number;
  /** Minimum tile level for seabed.ts: 0 = 16x16, 1 = 8x8, 2 = 4x4. */
  readonly seabedMinLevel: number;
  /** Fraction of growth pieces kept via stable per-instance hash. 1.0 keeps all. */
  readonly growthDensity: number;
  /** Multiplier on growth draw distance. 1.0 matches main. */
  readonly growthFar: number;
  /** Multiplier on growth LOD distance (> 1 switches to coarser meshes sooner). 1.0 matches main. */
  readonly growthLodBias: number;
  /** Multiplier on solitary fish and macro animal draw distance. 1.0 matches main. */
  readonly fishFar: number;
  /** Multiplier on solitary fish and macro animal high-detail mesh distance. 1.0 matches main. */
  readonly fishHi: number;
  /** When true, schooling fish in the near bucket draw with the lighter lo mesh. */
  readonly schoolLoOnly: boolean;
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityPreset> = {
  low: {
    level: "low",
    label: "Low",
    resScale: 0.6,
    reefMinSplit: 2,
    seabedMinLevel: 2,
    growthDensity: 0.35,
    growthFar: 0.55,
    growthLodBias: 2.0,
    fishFar: 0.75,
    fishHi: 0.0,
    schoolLoOnly: true,
  },
  medium: {
    level: "medium",
    label: "Med",
    resScale: 0.75,
    reefMinSplit: 1,
    seabedMinLevel: 1,
    growthDensity: 0.6,
    growthFar: 0.75,
    growthLodBias: 1.45,
    fishFar: 0.85,
    fishHi: 0.4,
    schoolLoOnly: true,
  },
  high: {
    level: "high",
    label: "High",
    resScale: 0.85,
    reefMinSplit: 1,
    seabedMinLevel: 0,
    growthDensity: 0.8,
    growthFar: 0.9,
    growthLodBias: 1.2,
    fishFar: 0.95,
    fishHi: 0.7,
    schoolLoOnly: false,
  },
  full: {
    level: "full",
    label: "Full",
    resScale: 1.0,
    reefMinSplit: 0,
    seabedMinLevel: 0,
    growthDensity: 1.0,
    growthFar: 1.0,
    growthLodBias: 1.0,
    fishFar: 1.0,
    fishHi: 1.0,
    schoolLoOnly: false,
  },
};

export function parseQualityMode(raw: string | null | undefined): QualityMode {
  if (!raw) return "auto";
  const lower = raw.toLowerCase();
  if (lower === "med") return "medium";
  if ((QUALITY_MODES as readonly string[]).includes(lower))
    return lower as QualityMode;
  return "auto";
}

export function checkQualityMode(mode: QualityMode): QualityMode {
  if (!(QUALITY_MODES as readonly string[]).includes(mode)) {
    throw new RangeError(
      `quality must be one of ${QUALITY_MODES.join(", ")}, not ${String(mode)}`,
    );
  }
  return mode;
}

/**
 * Stable per-piece value in [0, 1) derived purely from position.
 * Never consumes the shared random stream R(), so placement is identical at every quality level.
 */
export function growthKeep(p: readonly number[]): number {
  const s =
    Math.sin(p[0] * 12.9898 + p[1] * 78.233 + p[2] * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/** Width of the dithered fade band when thinning growth across a quality change. */
const FADE_BAND = 0.08;

/**
 * Per-piece fade multiplier for a given stable keep value and current density.
 * Returns 1 when density === 1 (full), 0 when thinned out, and smoothly ramps in (0, 1) across FADE_BAND.
 */
export function growthFade(keep: number, density: number): number {
  if (density >= 1) return 1;
  if (density <= 0) return 0;
  const edge = density - keep;
  if (edge >= FADE_BAND) return 1;
  if (edge <= 0) return 0;
  return edge / FADE_BAND;
}

/**
 * How much of a piece is drawn near the end of a shortened drawing distance: it thins out over the last fifth, so
 * that nothing springs up while still in clear view. At full quality the water has hidden it by there.
 */
export function edgeFade(
  distance: number,
  far: number,
  growthFar: number,
): number {
  if (growthFar >= 1) return 1;
  return Math.max(0, Math.min(1, (far - distance) / (far * 0.2)));
}

/** Active smoothed quality values applied by a frame. */
export interface QualityState {
  mode: QualityMode;
  level: QualityLevel;
  resScale: number;
  reefMinSplit: number;
  seabedMinLevel: number;
  growthDensity: number;
  growthFar: number;
  growthLodBias: number;
  fishFar: number;
  fishHi: number;
  schoolLoOnly: boolean;
}

export interface ControllerSample {
  /** Measured duration in milliseconds (GPU timestamp ms when source === "gpu", else frame interval ms). */
  ms: number;
  /** Which clock produced `ms`. */
  source: "gpu" | "frame";
  /** The frame interval in ms, when `ms` is the GPU's: a slow processor shows only here. */
  frameMs?: number;
  /** True when the tab is hidden; sample is ignored. */
  hidden?: boolean;
  /** True while the dive is still loading; sample is ignored. */
  loading?: boolean;
  /** Step delta in seconds (used for settling, hold timers, and smooth parameter easing). */
  dt: number;
}

export interface QualityControllerOptions {
  initialMode?: QualityMode;
  /** Called whenever mode or effective level changes. */
  onChange?: (mode: QualityMode, level: QualityLevel) => void;
  /** Seconds before auto mode starts reacting to measurements. */
  warmupS?: number;
  /** Seconds after any level change before another change is allowed. */
  settleS?: number;
  /** Seconds of sustained slow frames before stepping down. */
  downHoldS?: number;
  /** Seconds of sustained fast GPU frames before stepping up. */
  upHoldGpuS?: number;
  /** Seconds of sustained locked-vsync frame intervals before cautiously stepping up. */
  upHoldFrameS?: number;
  /** Cooldown after dropping from a level before auto mode may try it again (after first failure). */
  retryCooldownS?: number;
  /** After this many drops from a level, auto mode stops re-raising back to it. */
  maxRaiseFailures?: number;
  /** Seconds over which continuous quality values ease toward the target preset. */
  easeS?: number;
}

export interface QualityControllerSnapshot {
  mode: QualityMode;
  level: QualityLevel;
  emaMs: number;
  source: "gpu" | "frame";
  failures: Record<QualityLevel, number>;
  locked: QualityLevel[];
  elapsedS: number;
  settleLeftS: number;
}

export interface QualityController {
  readonly mode: QualityMode;
  readonly level: QualityLevel;
  readonly state: QualityState;
  setMode(mode: QualityMode, immediate?: boolean): void;
  /** Feed one measurement; returns true if the effective level changed. */
  update(sample: ControllerSample): boolean;
  /** Diagnostics for tests and readouts. */
  snapshot(): QualityControllerSnapshot;
}

// Thresholds in milliseconds.
// GPU timing (not vsync-capped): drop past 22 ms (~45 fps), raise only below 11 ms (~90 fps headroom).
const DOWN_GPU_MS = 22;
const UP_GPU_MS = 11;
// Frame-interval timing (may be vsync-capped at 16.67 ms on 60 Hz):
// drop past 26 ms (~38 fps), cautiously probe up only after sustained near-60fps lock (<= 18 ms).
const DOWN_FRAME_MS = 26;
const UP_FRAME_MS = 18;
// If the GPU is idle, frames are slow and a lower level does not make them at least this much shorter, then the
// browser or the display holds them back (a 30 Hz screen, a battery saver), and quality is not the cause.
const HELPED = 0.92;
// Reject bogus pauses and clamp single hitches so one spike cannot flip the level.
const MAX_SAMPLE_MS = 250;
const HITCH_CLAMP_MS = 100;
const EMA_ALPHA = 0.06;

const emptyFailures = (): Record<QualityLevel, number> => ({
  low: 0,
  medium: 0,
  high: 0,
  full: 0,
});

const emptyCooldowns = (): Record<QualityLevel, number> => ({
  low: 0,
  medium: 0,
  high: 0,
  full: 0,
});

export function createQualityController(
  opts: QualityControllerOptions = {},
): QualityController {
  const warmupS = opts.warmupS ?? 2.0;
  const settleS = opts.settleS ?? 2.5;
  const downHoldS = opts.downHoldS ?? 1.5;
  const upHoldGpuS = opts.upHoldGpuS ?? 4.0;
  const upHoldFrameS = opts.upHoldFrameS ?? 6.0;
  const retryCooldownS = opts.retryCooldownS ?? 15.0;
  const maxRaiseFailures = opts.maxRaiseFailures ?? 2;
  const easeS = opts.easeS ?? 0.75;

  let mode: QualityMode = checkQualityMode(opts.initialMode ?? "auto");
  let level: QualityLevel = mode === "auto" ? "full" : mode;
  let lastSource: "gpu" | "frame" = "frame";
  let emaMs = 16.67;
  let hasEma = false;
  let elapsedS = 0;
  let settleLeftS = warmupS;
  let badHoldS = 0;
  let goodHoldS = 0;
  let failures = emptyFailures();
  let cooldownUntil = emptyCooldowns();
  // For frame-interval timing, track how many frames in the good window were slow (hitchy) so we only
  // probe up on a truly steady vsync lock.
  let steadyFrameCount = 0;
  let emaFrameMs = 0;
  /** The frame interval and level before a step down made for the frame interval alone. */
  let trial: { ms: number; from: QualityLevel } | null = null;
  /** Frames are held back by something other than their cost, so their interval says nothing. */
  let capped = false;

  const preset = QUALITY_PRESETS[level];
  const state: QualityState = {
    mode,
    level,
    resScale: preset.resScale,
    reefMinSplit: preset.reefMinSplit,
    seabedMinLevel: preset.seabedMinLevel,
    growthDensity: preset.growthDensity,
    growthFar: preset.growthFar,
    growthLodBias: preset.growthLodBias,
    fishFar: preset.fishFar,
    fishHi: preset.fishHi,
    schoolLoOnly: preset.schoolLoOnly,
  };

  function applyDiscrete(target: QualityPreset): void {
    state.mode = mode;
    state.level = target.level;
    state.resScale = target.resScale;
    state.reefMinSplit = target.reefMinSplit;
    state.seabedMinLevel = target.seabedMinLevel;
    state.schoolLoOnly = target.schoolLoOnly;
  }

  function snapContinuous(target: QualityPreset): void {
    state.growthDensity = target.growthDensity;
    state.growthFar = target.growthFar;
    state.growthLodBias = target.growthLodBias;
    state.fishFar = target.fishFar;
    state.fishHi = target.fishHi;
  }

  function easeContinuous(target: QualityPreset, dt: number): void {
    if (dt <= 0) return;
    const rate = easeS > 0 ? Math.min(1, dt / easeS) : 1;
    const step = (cur: number, dst: number) =>
      Math.abs(dst - cur) < 0.002 ? dst : cur + (dst - cur) * rate;
    state.growthDensity = step(state.growthDensity, target.growthDensity);
    state.growthFar = step(state.growthFar, target.growthFar);
    state.growthLodBias = step(state.growthLodBias, target.growthLodBias);
    state.fishFar = step(state.fishFar, target.fishFar);
    state.fishHi = step(state.fishHi, target.fishHi);
  }

  function setLevel(next: QualityLevel, immediate: boolean): void {
    const prev = level;
    level = next;
    const target = QUALITY_PRESETS[level];
    applyDiscrete(target);
    if (immediate) snapContinuous(target);
    badHoldS = 0;
    goodHoldS = 0;
    steadyFrameCount = 0;
    settleLeftS = settleS;
    hasEma = false;
    emaFrameMs = 0;
    if (prev !== level) opts.onChange?.(mode, level);
  }

  function canRaiseTo(candidate: QualityLevel): boolean {
    if (failures[candidate] >= maxRaiseFailures) return false;
    if (elapsedS < cooldownUntil[candidate]) return false;
    return true;
  }

  return {
    get mode() {
      return mode;
    },
    get level() {
      return level;
    },
    state,
    setMode(next: QualityMode, immediate = false) {
      checkQualityMode(next);
      const prevMode = mode;
      const prevLevel = level;
      mode = next;
      trial = null;
      capped = false;
      emaFrameMs = 0;
      state.mode = mode;
      if (mode !== "auto") {
        level = mode;
        const target = QUALITY_PRESETS[level];
        applyDiscrete(target);
        if (immediate) snapContinuous(target);
        badHoldS = 0;
        goodHoldS = 0;
        steadyFrameCount = 0;
        settleLeftS = settleS;
        hasEma = false;
      } else {
        // Returning to auto resets failure history so the controller can re-evaluate freshly.
        failures = emptyFailures();
        cooldownUntil = emptyCooldowns();
        badHoldS = 0;
        goodHoldS = 0;
        steadyFrameCount = 0;
        settleLeftS = warmupS;
        hasEma = false;
      }
      if (prevMode !== mode || prevLevel !== level) {
        opts.onChange?.(mode, level);
      }
    },
    update({ ms, source, frameMs, hidden = false, loading = false, dt }) {
      const target = QUALITY_PRESETS[level];
      // Ease continuous values smoothly even when auto decisions are paused.
      if (!hidden && !loading) easeContinuous(target, dt);
      if (hidden || loading || mode !== "auto") return false;
      if (!Number.isFinite(ms) || ms <= 0 || ms > MAX_SAMPLE_MS) return false;

      const clampedDt = Math.max(0, Math.min(0.25, dt));
      elapsedS += clampedDt;
      lastSource = source;

      // Single-hitch damping: clamp extreme spikes before feeding EMA.
      const sampleMs = Math.min(ms, HITCH_CLAMP_MS);
      if (!hasEma) {
        emaMs = sampleMs;
        hasEma = true;
      } else {
        emaMs += (sampleMs - emaMs) * EMA_ALPHA;
      }

      if (source === "gpu" && frameMs && frameMs <= MAX_SAMPLE_MS) {
        const f = Math.min(frameMs, HITCH_CLAMP_MS);
        emaFrameMs = emaFrameMs ? emaFrameMs + (f - emaFrameMs) * EMA_ALPHA : f;
      }

      if (settleLeftS > 0) {
        settleLeftS = Math.max(0, settleLeftS - clampedDt);
        badHoldS = 0;
        goodHoldS = 0;
        steadyFrameCount = 0;
        return false;
      }

      const downThreshold = source === "gpu" ? DOWN_GPU_MS : DOWN_FRAME_MS;
      const upThreshold = source === "gpu" ? UP_GPU_MS : UP_FRAME_MS;
      const upHoldNeeded = source === "gpu" ? upHoldGpuS : upHoldFrameS;
      const idx = QUALITY_LEVELS.indexOf(level);

      if (trial) {
        const { ms: before, from } = trial;
        trial = null;
        if (emaFrameMs > before * HELPED && emaMs < UP_GPU_MS) {
          capped = true;
          failures[from] = Math.max(0, failures[from] - 1);
          cooldownUntil[from] = 0;
          setLevel(from, false);
          return true;
        }
      }
      // the GPU keeps up, but the frames do not: the processor has too much to draw
      const slowFrames =
        source === "gpu" && !capped && emaFrameMs > DOWN_FRAME_MS;

      if ((emaMs > downThreshold || slowFrames) && idx > 0) {
        goodHoldS = 0;
        steadyFrameCount = 0;
        badHoldS += clampedDt;
        if (badHoldS >= downHoldS) {
          failures[level]++;
          cooldownUntil[level] = elapsedS + retryCooldownS * failures[level];
          if (emaMs <= downThreshold) trial = { ms: emaFrameMs, from: level };
          setLevel(QUALITY_LEVELS[idx - 1], false);
          return true;
        }
      } else if (
        emaMs < upThreshold &&
        (capped || source === "frame" || emaFrameMs < UP_FRAME_MS + 3) &&
        idx < QUALITY_LEVELS.length - 1
      ) {
        const nextLevel = QUALITY_LEVELS[idx + 1];
        badHoldS = 0;
        if (!canRaiseTo(nextLevel)) {
          goodHoldS = 0;
          steadyFrameCount = 0;
          return false;
        }
        // For frame-interval timing, require individual samples to also stay under 21 ms so a noisy
        // borderline display does not look "vsync locked".
        if (source === "frame" && ms > 21) {
          goodHoldS = Math.max(0, goodHoldS - clampedDt * 2);
          steadyFrameCount = 0;
          return false;
        }
        steadyFrameCount++;
        goodHoldS += clampedDt;
        if (goodHoldS >= upHoldNeeded && steadyFrameCount >= 10) {
          setLevel(nextLevel, false);
          return true;
        }
      } else {
        // Dead band (hysteresis): decay timers so borderline frame rates never oscillate.
        badHoldS = Math.max(0, badHoldS - clampedDt);
        goodHoldS = Math.max(0, goodHoldS - clampedDt);
        if (emaMs >= upThreshold) steadyFrameCount = 0;
      }
      return false;
    },
    snapshot() {
      return {
        mode,
        level,
        emaMs,
        source: lastSource,
        failures: { ...failures },
        locked: QUALITY_LEVELS.filter((l) => failures[l] >= maxRaiseFailures),
        elapsedS,
        settleLeftS,
      };
    },
  };
}

/** Optional non-blocking GPU timestamp query timer from the start of the scene to the end of the finish. */
export interface GpuTimer {
  readonly supported: boolean;
  /** Returns timestampWrites for the first and the last pass when a query slot is free, else undefined. */
  begin():
    | {
        first: GPURenderPassTimestampWrites;
        last: GPURenderPassTimestampWrites;
      }
    | undefined;
  /** Call after the last pass ends and before queue.submit. */
  resolve(encoder: GPUCommandEncoder): void;
  /** Last completed GPU pass duration in ms, or null if none yet / unsupported. */
  readonly lastMs: number | null;
  /** Consumes and returns a newly completed GPU duration in ms, or null if no new sample arrived. */
  takeMs(): number | null;
}

export function createGpuTimer(dev: GPUDevice, supported: boolean): GpuTimer {
  if (!supported) {
    return {
      supported: false,
      begin: () => undefined,
      resolve: () => {},
      lastMs: null,
      takeMs: () => null,
    };
  }
  const querySet = dev.createQuerySet({ type: "timestamp", count: 2 });
  const resolveBuf = dev.createBuffer({
    size: 16,
    usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
  });
  const readBufs = [0, 1].map(() =>
    dev.createBuffer({
      size: 16,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    }),
  );
  const busy = [false, false];
  let active = -1;
  let lastMs: number | null = null;
  let freshMs: number | null = null;

  return {
    supported: true,
    begin() {
      const slot = busy.findIndex((b) => !b);
      if (slot < 0) return undefined;
      active = slot;
      return {
        first: { querySet, beginningOfPassWriteIndex: 0 },
        last: { querySet, endOfPassWriteIndex: 1 },
      };
    },
    resolve(encoder) {
      if (active < 0) return;
      const slot = active;
      active = -1;
      busy[slot] = true;
      const dst = readBufs[slot];
      encoder.resolveQuerySet(querySet, 0, 2, resolveBuf, 0);
      encoder.copyBufferToBuffer(resolveBuf, 0, dst, 0, 16);
      // Map asynchronously after submit completes on the next microtask.
      queueMicrotask(() => {
        dst
          .mapAsync(GPUMapMode.READ)
          .then(() => {
            const times = new BigUint64Array(dst.getMappedRange());
            const deltaNs = times[1] >= times[0] ? times[1] - times[0] : 0n;
            dst.unmap();
            const ms = Number(deltaNs) / 1e6;
            if (Number.isFinite(ms) && ms > 0 && ms < 1000) {
              lastMs = ms;
              freshMs = ms;
            }
          })
          .catch(() => {
            // Device closed or buffer destroyed while mapping.
          })
          .finally(() => {
            busy[slot] = false;
          });
      });
    },
    get lastMs() {
      return lastMs;
    },
    takeMs() {
      const v = freshMs;
      freshMs = null;
      return v;
    },
  };
}
