# Soundtrack tracks

Rules (issue #74): a named human artist, a clear Creative Commons or CC0 licence, never "no derivatives",
no AI-generated music. The owner picks the tracks. The app's credits are built from the list in
`src/sound/tracks.ts`; this file records what was checked.

## In the app

None yet.

## Approved, not yet added

| Title          | Artist        | Source                                                                                                                                 | Licence                                                               | Checked    |
| -------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ---------- |
| Shipping Lanes | Chad Crouch   | [Free Music Archive](https://freemusicarchive.org/music/Chad_Crouch/Arps/Shipping_Lanes/)                                              | [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)       | 2026-12-27 |
| Mauldeth Rise  | Richard Ginns | [Free Music Archive](https://freemusicarchive.org/music/Richard_Ginns/Instagrambient_25_Sonic_Postcards/15-RichardGinns-MauldethRise/) | [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/) | 2026-12-27 |

Neither page forbids derivatives. Both files are missing because the pages' Download button asks for a
Free Music Archive login. Someone with an account has to download them.

The MP3 behind the Shipping Lanes page's player is tagged CC BY-NC 3.0, while the page says 4.0. Look at
the tag of the downloaded file. Both versions allow this use.

## Adding a track

1. Open the track's page, check the artist and licence again, and download the file there.
2. Put it in `src/sound/music/`. If you re-encode, about 128 kbps and under 4 MB is enough:
   `ffmpeg -i original.mp3 -vn -b:a 128k src/sound/music/<id>.mp3`
3. Measure its loudness (the `I:` line, in LUFS):
   `ffmpeg -nostats -i src/sound/music/<id>.mp3 -af ebur128 -f null -`
4. Add its entry to `MUSIC_TRACKS` in `src/sound/tracks.ts`, then move its row above.

```ts
{
  id: "mauldeth-rise",
  title: "Mauldeth Rise",
  artist: "Richard Ginns",
  url: new URL("./music/mauldeth-rise.mp3", import.meta.url).href,
  sourceUrl:
    "https://freemusicarchive.org/music/Richard_Ginns/Instagrambient_25_Sonic_Postcards/15-RichardGinns-MauldethRise/",
  licence: "CC BY-NC-SA 3.0",
  licenceUrl: "https://creativecommons.org/licenses/by-nc-sa/3.0/",
  checkedDate: "2026-12-27",
  loudness: 0, // step 3
  // Only if it was re-encoded. Mauldeth Rise's share-alike licence covers the changed file too.
  changes: "Re-encoded to 128 kbps MP3. Shared under CC BY-NC-SA 3.0.",
},
```

Every track is brought to -17 LUFS and then turned down by the player (`MUSIC_HEADROOM`), which leaves it
below the breathing (about -19 LUFS in the file) even with the music volume at full.
