// Plays the recorded breaths: a real inhale and exhale for each breath, never the same clip twice running.

import type { BreathParams } from "./breath";
import { EXHALES, INHALES, type Clip } from "./clips";

/** Fetches the recording. Called once the visitor has turned sound on, so a dive opens without it. */
export async function loadBreaths(ctx: BaseAudioContext): Promise<AudioBuffer> {
  const got = await fetch(new URL("./breath.mp3", import.meta.url));
  if (!got.ok) throw new Error(`breath.mp3: ${got.status}`);
  return ctx.decodeAudioData(await got.arrayBuffer());
}

export interface RecordedBreath {
  inhale(at: number, params: BreathParams): void;
  exhale(at: number, params: BreathParams): void;
}

export function createRecordedBreath(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  out: AudioNode,
): RecordedBreath {
  const last = new Map<readonly Clip[], number>();
  const pick = (clips: readonly Clip[], seed: number): Clip => {
    const before = last.get(clips) ?? -1;
    let i = seed % clips.length;
    if (i === before) i = (i + 1) % clips.length;
    last.set(clips, i);
    return clips[i];
  };

  /** One clip, held for `hold` seconds and then let run out over `tail` more. */
  const play = (
    clip: Clip,
    at: number,
    peak: number,
    rise: number,
    hold: number,
    tail: number,
    rate: number,
  ): void => {
    const start = Math.max(ctx.currentTime, at);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    // The microphone lay close to the mouth; the diver hears it duller, through water and hood.
    const dull = ctx.createBiquadFilter();
    dull.type = "lowpass";
    dull.frequency.value = 7000;
    dull.Q.value = -3;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(peak, start + rise);
    env.gain.setValueAtTime(peak, start + hold);
    env.gain.setTargetAtTime(0, start + hold, tail / 4);
    src.connect(dull).connect(env).connect(out);
    src.start(start, clip.at, clip.secs);
    src.stop(start + hold + tail * 1.5);
    src.onended = () => env.disconnect();
  };

  return {
    inhale(at, { duration, effort, tone, level, seed }) {
      const clip = pick(INHALES, seed);
      // It dies away just before the exhale starts: the lungs turn round, they do not switch.
      const tail = 0.3,
        hold = Math.max(0.35, duration - tail - 0.12);
      const rate = Math.min(
        1.2,
        Math.max(0.9, (clip.secs / (hold + tail)) * (0.94 + 0.06 * tone)),
      );
      play(
        clip,
        at,
        (0.6 + 0.3 * effort) * level,
        Math.min(0.22, hold * 0.4),
        hold,
        tail,
        rate,
      );
    },
    exhale(at, { duration, effort, tone, level, seed }) {
      // The last bubbles are still going up when the breath itself is over.
      play(
        pick(EXHALES, seed),
        at,
        (0.72 + 0.16 * effort) * level,
        0.07,
        duration * 0.8,
        1.3 - 0.5 * effort,
        (0.96 + 0.12 * effort) * (0.7 + 0.3 * tone),
      );
    },
  };
}
