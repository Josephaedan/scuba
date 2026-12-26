// Single entry point for dive sound and optional lofi music.
// Keeps frame.ts, controls.ts, and hud.ts minimal and decoupled.

import { createBreathModel, type BreathSnapshot } from "./breath";
import { createMusicPlayer, type MusicPlayer } from "./music";
import { loadBreaths } from "./recorded";
import { loadSoundPrefs, saveSoundPrefs, type SoundPrefs } from "./storage";
import { createDiveSynth, type DiveSynth } from "./synth";
import { MUSIC_TRACKS, type MusicTrack } from "./tracks";

export type { MusicTrack } from "./tracks";
export { formatTrackCredit, MUSIC_TRACKS } from "./tracks";
export {
  createBreathModel,
  type BreathPhase,
  type BreathSnapshot,
} from "./breath";
export { makeLoopingNoiseBuffer, createDiveSynth } from "./synth";
export { MUSIC_HEADROOM, createMusicPlayer } from "./music";

export interface SoundState extends SoundPrefs {
  /** True once a user gesture has created/unlocked the AudioContext. */
  unlocked: boolean;
  /** True if the AudioContext exists and is actively running. */
  running: boolean;
  /** Number of tracks configured in the track list. */
  trackCount: number;
}

export interface DiveSound {
  /** Advance the breathing cycle (safe to call before any click; drives bubbles silently). */
  step(
    dt: number,
    effort: number,
    inflating: number,
    deflating: number,
  ): BreathSnapshot;
  /** Unlock and start Web Audio after an explicit user click. */
  unlock(): void;
  /** Toggle mute for everything (dive sounds + music). Bound to M key. */
  toggleMute(): boolean;
  setMuted(muted: boolean): void;
  setDiveVolume(volume: number): void;
  setMusicVolume(volume: number): void;
  setMusicEnabled(enabled: boolean): void;
  getState(): SoundState;
  getTracks(): readonly MusicTrack[];
  dispose(): void;
}

export interface DiveSoundOptions {
  tracks?: readonly MusicTrack[];
  crossfadeSec?: number;
  seed?: number;
}

export function createDiveSound(options: DiveSoundOptions = {}): DiveSound {
  const tracks = options.tracks ?? MUSIC_TRACKS;
  const breath = createBreathModel(options.seed ?? 1337);
  const prefs = loadSoundPrefs();

  let ac: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let diveGain: GainNode | null = null;
  let synth: DiveSynth | null = null;
  let music: MusicPlayer | null = null;
  let disposed = false;

  const persist = () => saveSoundPrefs(prefs);

  const syncGains = () => {
    if (!ac || !masterGain || !diveGain) return;
    const now = ac.currentTime;
    masterGain.gain.setTargetAtTime(prefs.muted ? 0 : 1, now, 0.03);
    diveGain.gain.setTargetAtTime(prefs.diveVolume, now, 0.03);
    music?.setVolume(prefs.musicVolume);
  };

  const ensureAudio = (): void => {
    if (disposed || ac) return;
    const Ctor =
      globalThis.AudioContext ??
      (globalThis as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return;
    ac = new Ctor();
    masterGain = ac.createGain();
    masterGain.gain.value = prefs.muted ? 0 : 1;
    masterGain.connect(ac.destination);

    diveGain = ac.createGain();
    diveGain.gain.value = prefs.diveVolume;
    diveGain.connect(masterGain);

    synth = createDiveSynth(ac, diveGain, loadBreaths(ac));
    music = createMusicPlayer(ac, masterGain, tracks, options.crossfadeSec);
    music.setVolume(prefs.musicVolume);
    if (prefs.musicEnabled && tracks.length > 0) {
      music.setEnabled(true);
    }
  };

  const unlock = (): void => {
    if (disposed) return;
    ensureAudio();
    if (!ac) return;
    if (ac.state === "suspended" && !prefs.muted) {
      void ac.resume().catch(() => {});
    }
    syncGains();
  };

  const setMuted = (muted: boolean): void => {
    prefs.muted = muted;
    persist();
    if (!ac) return;
    syncGains();
    if (muted) {
      if (ac.state === "running") void ac.suspend().catch(() => {});
    } else {
      if (ac.state === "suspended") void ac.resume().catch(() => {});
    }
  };

  return {
    step(dt, effort, inflating, deflating) {
      const snap = breath.step(dt, effort);
      if (ac && synth && ac.state === "running" && !prefs.muted) {
        const now = ac.currentTime;
        synth.setInflating(inflating, now);
        synth.setDeflating(deflating, now);
        for (const ev of snap.events) {
          if (ev.phase === "inhale") synth.scheduleInhale(now, ev.params);
          else if (ev.phase === "exhale") synth.scheduleExhale(now, ev.params);
        }
      }
      return snap;
    },
    unlock,
    toggleMute() {
      if (!ac) {
        // First press of M after load: unlock and unmute (or stay muted if saved muted).
        if (prefs.muted) {
          prefs.muted = false;
          persist();
        }
        unlock();
        return prefs.muted;
      }
      setMuted(!prefs.muted);
      return prefs.muted;
    },
    setMuted,
    setDiveVolume(v) {
      prefs.diveVolume = Math.max(0, Math.min(1, v));
      persist();
      syncGains();
    },
    setMusicVolume(v) {
      prefs.musicVolume = Math.max(0, Math.min(1, v));
      persist();
      syncGains();
    },
    setMusicEnabled(enabled) {
      prefs.musicEnabled = enabled;
      persist();
      if (enabled && tracks.length > 0) {
        ensureAudio();
        if (ac?.state === "suspended" && !prefs.muted) {
          void ac.resume().catch(() => {});
        }
      }
      music?.setEnabled(enabled && tracks.length > 0);
    },
    getState() {
      return {
        ...prefs,
        unlocked: ac !== null,
        running: ac?.state === "running",
        trackCount: tracks.length,
      };
    },
    getTracks() {
      return tracks;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      music?.dispose();
      synth?.dispose();
      void ac?.close().catch(() => {});
      ac = null;
      masterGain = null;
      diveGain = null;
      synth = null;
      music = null;
    },
  };
}
