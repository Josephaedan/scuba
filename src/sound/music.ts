// Optional lofi music player with lazy loading and smooth crossfades.
// Off by default: fetches nothing until enabled by the visitor.

import type { MusicTrack } from "./tracks";

/** Keeps music quieter than breathing even when both sliders are at 100%. */
export const MUSIC_HEADROOM = 0.35;

export interface MusicPlayer {
  setEnabled(on: boolean): void;
  setVolume(volume: number): void;
  getCurrentIndex(): number;
  getLoadedCount(): number;
  dispose(): void;
}

/**
 * Plays a list of tracks in order, crossfading smoothly between them.
 * Accepts an injected fetch-free list so tests can pass a generated audio URL.
 */
export function createMusicPlayer(
  ctx: AudioContext,
  destination: AudioNode,
  tracks: readonly MusicTrack[],
  crossfadeSec = 2.0,
): MusicPlayer {
  const bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(destination);

  const buffers = new Map<string, AudioBuffer>();
  const pending = new Map<string, Promise<AudioBuffer | null>>();
  let enabled = false;
  let volume = 0.5;
  let currentIndex = -1;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let activeSource: AudioBufferSourceNode | null = null;
  let activeGain: GainNode | null = null;

  const targetBusGain = () => (enabled ? volume * MUSIC_HEADROOM : 0);

  async function loadTrack(track: MusicTrack): Promise<AudioBuffer | null> {
    const cached = buffers.get(track.id);
    if (cached) return cached;
    const inflight = pending.get(track.id);
    if (inflight) return inflight;
    const p = (async () => {
      try {
        const res = await fetch(track.url);
        if (!res.ok) return null;
        const ab = await res.arrayBuffer();
        const buf = await ctx.decodeAudioData(ab);
        buffers.set(track.id, buf);
        return buf;
      } catch {
        return null;
      } finally {
        pending.delete(track.id);
      }
    })();
    pending.set(track.id, p);
    return p;
  }

  function clearTimer(): void {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  }

  function stopActive(fadeSec = 0.4): void {
    clearTimer();
    const src = activeSource;
    const gain = activeGain;
    activeSource = null;
    activeGain = null;
    if (!src || !gain) return;
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + fadeSec);
    try {
      src.stop(now + fadeSec + 0.05);
    } catch {
      // Already stopped.
    }
  }

  async function startTrack(index: number): Promise<void> {
    if (disposed || !enabled || tracks.length === 0) return;
    const idx = ((index % tracks.length) + tracks.length) % tracks.length;
    const track = tracks[idx];
    const buf = await loadTrack(track);
    if (disposed || !enabled || !buf) return;

    currentIndex = idx;
    const now = ctx.currentTime;
    const fade = Math.min(crossfadeSec, buf.duration * 0.4);

    // Fade out previous track.
    const prevSrc = activeSource;
    const prevGain = activeGain;
    if (prevSrc && prevGain) {
      prevGain.gain.cancelScheduledValues(now);
      prevGain.gain.setValueAtTime(prevGain.gain.value, now);
      prevGain.gain.linearRampToValueAtTime(0, now + fade);
      try {
        prevSrc.stop(now + fade + 0.05);
      } catch {
        // Already stopped.
      }
    }

    // Fade in next track.
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1, now + fade);
    src.connect(gain).connect(bus);
    src.start(now);

    activeSource = src;
    activeGain = gain;

    // Schedule crossfade to next track before this one ends.
    const nextIdx = (idx + 1) % tracks.length;
    if (tracks.length > 1) {
      void loadTrack(tracks[nextIdx]);
    }
    const waitMs = Math.max(100, (buf.duration - fade) * 1000);
    clearTimer();
    timer = setTimeout(() => {
      void startTrack(nextIdx);
    }, waitMs);
  }

  return {
    setEnabled(on: boolean): void {
      if (disposed || on === enabled) return;
      enabled = on;
      const now = ctx.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setTargetAtTime(targetBusGain(), now, 0.08);
      if (on) {
        void startTrack(currentIndex >= 0 ? currentIndex : 0);
      } else {
        stopActive(0.4);
      }
    },
    setVolume(v: number): void {
      volume = Math.max(0, Math.min(1, v));
      if (disposed) return;
      const now = ctx.currentTime;
      bus.gain.setTargetAtTime(targetBusGain(), now, 0.05);
    },
    getCurrentIndex(): number {
      return currentIndex;
    },
    getLoadedCount(): number {
      return buffers.size;
    },
    dispose(): void {
      disposed = true;
      enabled = false;
      stopActive(0.05);
      bus.disconnect();
    },
  };
}
