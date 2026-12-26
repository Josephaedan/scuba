// Written by scripts/build-breath.mjs: where each breath lies in breath.mp3, in seconds.
// Exhales from freesound.org/s/634225 (sbvitug), inhales from freesound.org/s/490661 (davi-sh), both CC0 1.0.

export interface Clip {
  at: number;
  secs: number;
}

export const EXHALES: readonly Clip[] = [
  { at: 0.25, secs: 3.45 },
  { at: 3.95, secs: 3.97 },
  { at: 8.17, secs: 4.1 },
  { at: 12.52, secs: 3.7 },
  { at: 16.47, secs: 3.9 },
];

export const INHALES: readonly Clip[] = [
  { at: 20.62, secs: 1.65 },
  { at: 22.52, secs: 1.5 },
  { at: 24.27, secs: 1.35 },
  { at: 25.87, secs: 1.4 },
];
