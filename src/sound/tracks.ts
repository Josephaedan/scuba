// Typed list of optional lofi soundtrack tracks.
// Kept empty until the owner selects approved tracks from the shortlist.
// Every track added here must have a named human artist, clear CC0/CC licence
// (no AI-generated music, no "no derivatives" clause), source page, and date checked.

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  /** Audio URL fetched lazily only when the visitor enables music. */
  url: string;
  /** Track's own source page URL for attribution. */
  sourceUrl: string;
  /** Licence label, e.g. "CC0 1.0" or "CC BY 4.0". */
  licence: string;
  /** Link to the licence deed. */
  licenceUrl: string;
  /** ISO date when licence and origin were verified, e.g. "2026-12-26". */
  checkedDate: string;
}

export const MUSIC_TRACKS: readonly MusicTrack[] = [];

/** Plain-text credit line for a track, used by the in-app credits list. */
export function formatTrackCredit(track: MusicTrack): string {
  return `${track.title} — ${track.artist} (${track.licence})`;
}
