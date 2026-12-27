// The optional soundtrack's player: tracks in list order, each cross-fading into the next, looping.
// Off until turned on, and fetches nothing before that. Every fade is scheduled on the audio clock,
// so muting (which stops that clock) holds the list where it is.

import { trackGain, type MusicTrack } from "./tracks";

/** Keeps music quieter than breathing even when both sliders are at 100%. */
export const MUSIC_HEADROOM = 0.35;

/** How long before a cross-fade the next track is fetched, in seconds. */
const LEAD_SEC = 30;
const TICK_MS = 250;
/** Equal-power fade: two tracks crossing stay as loud as one. */
const RISE = Float32Array.from({ length: 33 }, (_, i) =>
  Math.sin((i / 32) * (Math.PI / 2)),
);
const FALL = RISE.slice().reverse();

export interface MusicPlayer {
  setEnabled(on: boolean): void;
  setVolume(volume: number): void;
  dispose(): void;
}

/** One stretch of music being on. Turning it off drops the whole of it. */
interface Session {
  out: GainNode;
  sources: Set<AudioBufferSourceNode>;
  /** The last track scheduled: its place in the list, and when it starts and ends. */
  last?: { index: number; start: number; end: number; fade: number };
  cueing: boolean;
  timer?: ReturnType<typeof setInterval>;
}

export function createMusicPlayer(
  ctx: AudioContext,
  destination: AudioNode,
  tracks: readonly MusicTrack[],
  crossfadeSec = 2.0,
): MusicPlayer {
  const bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(destination);
  let session: Session | null = null;
  let disposed = false;

  async function load(track: MusicTrack): Promise<AudioBuffer | null> {
    try {
      const res = await fetch(track.url);
      if (!res.ok) return null;
      return await ctx.decodeAudioData(await res.arrayBuffer());
    } catch {
      return null;
    }
  }

  function schedule(s: Session, index: number, buffer: AudioBuffer): void {
    const start = Math.max(
      ctx.currentTime,
      s.last ? s.last.end - s.last.fade : 0,
    );
    const end = start + buffer.duration;
    const fade = Math.min(crossfadeSec, buffer.duration * 0.4);

    const level = ctx.createGain();
    level.gain.value = trackGain(tracks[index]);
    const env = ctx.createGain();
    env.gain.value = 0;
    env.gain.setValueCurveAtTime(RISE, start, fade);
    env.gain.setValueCurveAtTime(FALL, end - fade, fade);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(env).connect(level).connect(s.out);
    source.onended = () => {
      s.sources.delete(source);
      level.disconnect();
    };
    source.start(start);
    s.sources.add(source);
    s.last = { index, start, end, fade };
  }

  /** Fetches and schedules the next track, passing over any that will not load. */
  async function cue(s: Session): Promise<void> {
    s.cueing = true;
    const after = s.last?.index ?? -1;
    for (let step = 1; step <= tracks.length; step++) {
      const index = (after + step) % tracks.length;
      const buffer = await load(tracks[index]);
      if (s !== session) return;
      if (!buffer) continue;
      schedule(s, index, buffer);
      s.cueing = false;
      return;
    }
    // None would load: stop asking. Turning music off and on tries again.
    clearInterval(s.timer);
  }

  function tick(s: Session): void {
    const last = s.last;
    if (s.cueing || !last) return;
    const now = ctx.currentTime;
    if (now >= last.start && now >= last.end - last.fade - LEAD_SEC)
      void cue(s);
  }

  function stop(fadeSec: number): void {
    const s = session;
    if (!s) return;
    session = null;
    clearInterval(s.timer);
    const now = ctx.currentTime;
    s.out.gain.setValueAtTime(1, now);
    s.out.gain.linearRampToValueAtTime(0, now + fadeSec);
    for (const source of s.sources) source.stop(now + fadeSec);
  }

  return {
    setEnabled(on) {
      if (disposed || on === (session !== null)) return;
      if (!on) return stop(0.4);
      if (tracks.length === 0) return;
      const out = ctx.createGain();
      out.connect(bus);
      const s: Session = { out, sources: new Set(), cueing: false };
      session = s;
      s.timer = setInterval(() => tick(s), TICK_MS);
      void cue(s);
    },
    setVolume(volume) {
      if (disposed) return;
      const level = Math.max(0, Math.min(1, volume)) * MUSIC_HEADROOM;
      bus.gain.setTargetAtTime(level, ctx.currentTime, 0.05);
    },
    dispose() {
      stop(0.05);
      disposed = true;
    },
  };
}
