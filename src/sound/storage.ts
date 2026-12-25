// Remembered sound preferences stored safely in localStorage.

export interface SoundPrefs {
  diveVolume: number;
  musicVolume: number;
  musicEnabled: boolean;
  muted: boolean;
}

const STORAGE_KEY = "scuba.sound.v1";

export const DEFAULT_PREFS: SoundPrefs = {
  diveVolume: 0.75,
  musicVolume: 0.5,
  musicEnabled: false,
  muted: false,
};

function clamp01(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

export function loadSoundPrefs(): SoundPrefs {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<SoundPrefs>;
    return {
      diveVolume: clamp01(parsed.diveVolume, DEFAULT_PREFS.diveVolume),
      musicVolume: clamp01(parsed.musicVolume, DEFAULT_PREFS.musicVolume),
      musicEnabled: Boolean(parsed.musicEnabled),
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveSoundPrefs(prefs: SoundPrefs): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Storage may be unavailable or blocked; keep running in memory.
  }
}
