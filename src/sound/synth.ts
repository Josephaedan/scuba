// Web Audio synthesizer for scuba dive sounds.
// Works identically with live AudioContext and OfflineAudioContext (BaseAudioContext).

import type { BreathParams } from "./breath";
import { createRecordedBreath, type RecordedBreath } from "./recorded";

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type NoiseColor = "white" | "pink" | "brown" | "reef";

/**
 * Generates a seamless looping AudioBuffer using an equal-power cosine crossfade
 * wrap-around so looping produces no audible click or jump at the join.
 */
export function makeLoopingNoiseBuffer(
  ctx: BaseAudioContext,
  durationSec: number,
  seed: number,
  color: NoiseColor,
): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.max(256, Math.floor(sr * durationSec));
  const xfade = Math.min(Math.floor(sr * 0.25), Math.floor(len * 0.25));
  const total = len + xfade;
  const raw = new Float32Array(total);
  const rng = makeRng(seed);

  if (color === "white") {
    for (let i = 0; i < total; i++) raw[i] = rng() * 2 - 1;
  } else if (color === "pink") {
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0;
    for (let i = 0; i < total; i++) {
      const w = rng() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else if (color === "brown") {
    let last = 0;
    for (let i = 0; i < total; i++) {
      const w = rng() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      raw[i] = last * 3.2;
    }
  } else {
    // Distant reef snapping-shrimp crackle: sparse soft micro-pops.
    let i = 0;
    while (i < total) {
      const gap = Math.floor(sr * (0.015 + Math.pow(rng(), 2) * 0.18));
      i += gap;
      if (i >= total) break;
      const amp = 0.15 + Math.pow(rng(), 2) * 0.85;
      const decay = Math.floor(sr * (0.0012 + rng() * 0.0028));
      const sign = rng() < 0.5 ? -1 : 1;
      for (let k = 0; k < decay && i + k < total; k++) {
        const env = Math.exp((-k / decay) * 4.5);
        raw[i + k] += sign * amp * env * (rng() * 0.8 + 0.2);
      }
    }
  }

  // Fold the tail onto the head with an equal-power cosine crossfade so the loop wraps cleanly.
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    out[i] = raw[i];
  }
  for (let i = 0; i < xfade; i++) {
    const u = i / xfade;
    const wHead = Math.sin(u * Math.PI * 0.5);
    const wTail = Math.cos(u * Math.PI * 0.5);
    out[i] = raw[i] * wHead + raw[len + i] * wTail;
  }
  return buf;
}

export interface DiveSynth {
  readonly input: GainNode;
  scheduleInhale(at: number, params: BreathParams): void;
  scheduleExhale(at: number, params: BreathParams): void;
  setInflating(level: number, now: number): void;
  setDeflating(level: number, now: number): void;
  dispose(): void;
}

/**
 * Builds the continuous dive sound graph (reef crackle, low rumble, inflator/deflator)
 * and exposes phase-synced schedulers for regulator inhale hiss and exhale bubbles.
 * With `breaths` those play a recording: nothing until it is there, and the made-up sound if it fails to load.
 */
export function createDiveSynth(
  ctx: BaseAudioContext,
  destination: AudioNode,
  breaths?: Promise<AudioBuffer>,
): DiveSynth {
  const input = ctx.createGain();
  input.gain.value = 1;

  // Gentle safety limiter so overlapping bubbles, valve hiss, and ambience never clip.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -5;
  limiter.knee.value = 8;
  limiter.ratio.value = 6;
  limiter.attack.value = 0.005;
  limiter.release.value = 0.08;
  input.connect(limiter);
  limiter.connect(destination);

  let recorded: RecordedBreath | "loading" | undefined = breaths && "loading";
  breaths?.then(
    (buffer) => (recorded = createRecordedBreath(ctx, buffer, input)),
    (e) => {
      recorded = undefined;
      console.warn("The recorded breathing is not available.", e);
    },
  );

  const pinkBuf = makeLoopingNoiseBuffer(ctx, 5.0, 101, "pink");
  const whiteBuf = makeLoopingNoiseBuffer(ctx, 4.0, 202, "white");
  const brownBuf = makeLoopingNoiseBuffer(ctx, 6.0, 303, "brown");
  const reefBuf = makeLoopingNoiseBuffer(ctx, 6.5, 404, "reef");

  const sources: AudioScheduledSourceNode[] = [];
  const startLoop = (buffer: AudioBuffer): AudioBufferSourceNode => {
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.start();
    sources.push(s);
    return s;
  };

  // --- Low underwater rumble ---
  const rumbleSrc = startLoop(brownBuf);
  const rumbleLP = ctx.createBiquadFilter();
  rumbleLP.type = "lowpass";
  rumbleLP.frequency.value = 115;
  rumbleLP.Q.value = 0.7;
  const rumbleGain = ctx.createGain();
  rumbleGain.gain.value = 0.07;
  rumbleSrc.connect(rumbleLP).connect(rumbleGain).connect(input);

  // --- Distant reef crackle (snapping shrimp) ---
  const reefSrc = startLoop(reefBuf);
  const reefBP = ctx.createBiquadFilter();
  reefBP.type = "bandpass";
  reefBP.frequency.value = 3400;
  reefBP.Q.value = 0.9;
  const reefGain = ctx.createGain();
  reefGain.gain.value = 0.035;
  reefSrc.connect(reefBP).connect(reefGain).connect(input);

  // --- BCD Inflator hiss (Space) ---
  const infSrc = startLoop(whiteBuf);
  const infBP = ctx.createBiquadFilter();
  infBP.type = "bandpass";
  infBP.frequency.value = 2650;
  infBP.Q.value = 1.6;
  const infGain = ctx.createGain();
  infGain.gain.value = 0;
  infSrc.connect(infBP).connect(infGain).connect(input);

  // --- BCD Deflator exhaust bubbles (Ctrl) ---
  const defSrc = startLoop(pinkBuf);
  const defBP = ctx.createBiquadFilter();
  defBP.type = "bandpass";
  defBP.frequency.value = 780;
  defBP.Q.value = 1.05;
  const defMod = ctx.createGain();
  defMod.gain.value = 0.55;
  const defLfo = ctx.createOscillator();
  defLfo.frequency.value = 15;
  const defLfoGain = ctx.createGain();
  defLfoGain.gain.value = 0.42;
  defLfo.connect(defLfoGain).connect(defMod.gain);
  defLfo.start();
  sources.push(defLfo);
  const defGain = ctx.createGain();
  defGain.gain.value = 0;
  defSrc.connect(defBP).connect(defMod).connect(defGain).connect(input);

  function scheduleInhale(at: number, params: BreathParams): void {
    if (recorded === "loading") return;
    if (recorded) return recorded.inhale(at, params);
    const start = Math.max(ctx.currentTime, at);
    const dur = Math.max(0.4, params.duration);
    const peak = (0.3 + 0.16 * params.effort) * params.level;
    const attack = Math.min(0.14, dur * 0.16);
    const release = Math.min(0.18, dur * 0.22);

    const src = ctx.createBufferSource();
    src.buffer = pinkBuf;
    src.loop = true;

    // Primary regulator demand-valve air rush.
    const bp1 = ctx.createBiquadFilter();
    bp1.type = "bandpass";
    bp1.frequency.setValueAtTime(
      (1350 + 380 * params.effort) * params.tone,
      start,
    );
    bp1.frequency.linearRampToValueAtTime(
      (1680 + 460 * params.effort) * params.tone,
      start + dur * 0.45,
    );
    bp1.frequency.linearRampToValueAtTime(
      (1180 + 260 * params.effort) * params.tone,
      start + dur,
    );
    bp1.Q.value = 1.15;

    // Subtle high regulator hiss.
    const bp2 = ctx.createBiquadFilter();
    bp2.type = "bandpass";
    bp2.frequency.value = 2850 * params.tone;
    bp2.Q.value = 2.0;
    const hiGain = ctx.createGain();
    hiGain.gain.value = 0.28;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peak, start + attack);
    env.gain.setValueAtTime(peak * 0.92, start + dur - release);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    src.connect(bp1).connect(env);
    src.connect(bp2).connect(hiGain).connect(env);
    env.connect(input);

    const offset = ((params.seed % 1000) / 1000) * pinkBuf.duration;
    src.start(start, offset);
    src.stop(start + dur + 0.04);
  }

  function scheduleExhale(at: number, params: BreathParams): void {
    if (recorded === "loading") return;
    if (recorded) return recorded.exhale(at, params);
    const start = Math.max(ctx.currentTime, at);
    const dur = Math.max(0.5, params.duration);
    const rng = makeRng(params.seed);
    const peak = (0.52 + 0.18 * params.effort) * params.level;
    const attack = Math.min(0.09, dur * 0.1);
    const release = Math.min(0.28, dur * 0.25);

    // Layer 1: broadband bubbling rush.
    const src = ctx.createBufferSource();
    src.buffer = pinkBuf;
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(420 * params.tone, start);
    bp.frequency.linearRampToValueAtTime(
      (560 + 180 * params.effort) * params.tone,
      start + dur * 0.35,
    );
    bp.frequency.linearRampToValueAtTime(340 * params.tone, start + dur);
    bp.Q.value = 0.85;

    // Gentle choppy modulation simulating clusters of escaping bubbles.
    const mod = ctx.createGain();
    mod.gain.value = 0.68;
    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.setValueAtTime(9 + rng() * 5 + 3 * params.effort, start);
    lfo.frequency.linearRampToValueAtTime(5 + rng() * 3, start + dur);
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 0.32;
    lfo.connect(lfoAmt).connect(mod.gain);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peak, start + attack);
    env.gain.setValueAtTime(
      peak * 0.85,
      start + Math.max(attack + 0.05, dur - release),
    );
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    src.connect(bp).connect(mod).connect(env).connect(input);
    const offset = ((params.seed % 997) / 997) * pinkBuf.duration;
    src.start(start, offset);
    lfo.start(start);
    src.stop(start + dur + 0.05);
    lfo.stop(start + dur + 0.05);

    // Layer 2: individual resonant rising bubble chirps ("bloop/glug").
    const count = Math.round(14 + 12 * params.effort + rng() * 6);
    for (let i = 0; i < count; i++) {
      const frac = i / count;
      const t0 = start + frac * (dur * 0.88) + rng() * 0.06;
      const bDur = 0.032 + rng() * 0.055;
      const f0 = (260 + rng() * 290) * params.tone;
      const f1 = f0 * (1.55 + rng() * 0.75);
      const bPeak =
        (0.07 + rng() * 0.065) *
        (0.65 + 0.35 * Math.sin(frac * Math.PI)) *
        params.level;

      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f0, t0);
      osc.frequency.exponentialRampToValueAtTime(f1, t0 + bDur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(bPeak, t0 + bDur * 0.22);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + bDur);

      osc.connect(g).connect(input);
      osc.start(t0);
      osc.stop(t0 + bDur + 0.01);
    }
  }

  function setInflating(level: number, now: number): void {
    const target = Math.max(0, Math.min(1, level)) * 0.14;
    infGain.gain.setTargetAtTime(target, now, 0.035);
  }

  function setDeflating(level: number, now: number): void {
    const target = Math.max(0, Math.min(1, level)) * 0.22;
    defGain.gain.setTargetAtTime(target, now, 0.035);
  }

  function dispose(): void {
    for (const s of sources) {
      try {
        s.stop();
      } catch {
        // Already stopped.
      }
    }
    input.disconnect();
    limiter.disconnect();
  }

  return {
    input,
    scheduleInhale,
    scheduleExhale,
    setInflating,
    setDeflating,
    dispose,
  };
}
