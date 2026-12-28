// The optional soundtrack. To add a track: put the file in src/sound/music/ and add one entry to
// MUSIC_TRACKS below, then list it in docs/music-tracks.md. Every track needs a named human artist,
// a clear Creative Commons licence (never "no derivatives"), its own source page and the date its
// licence was checked. Nothing is fetched until the visitor turns music on.

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  /** The audio file: new URL("./music/<file>.mp3", import.meta.url).href works below any base path. */
  url: string;
  /** Track's own source page URL for attribution. */
  sourceUrl: string;
  /** Licence label, e.g. "CC BY-NC 4.0". */
  licence: string;
  /** Link to the licence deed. */
  licenceUrl: string;
  /** ISO date when licence and origin were verified, e.g. "2026-12-27". */
  checkedDate: string;
  /** Integrated loudness of the shipped file in LUFS. Sets the track's gain: see docs/music-tracks.md. */
  loudness: number;
  /** What was changed from the original, as the licence asks. Left out if nothing was. */
  changes?: string;
}

export const MUSIC_TRACKS: readonly MusicTrack[] = [];

/** Every track is brought to this loudness before the music volume applies. */
export const MUSIC_TARGET_LUFS = -17;

/** Linear gain that brings a track to the common loudness. */
export function trackGain(track: MusicTrack): number {
  return 10 ** ((MUSIC_TARGET_LUFS - track.loudness) / 20);
}
