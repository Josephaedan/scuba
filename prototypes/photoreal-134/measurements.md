# Measurements (PROTOTYPE, issue #134)

Intel UHD 770 (integrated), Chrome headless, 2560 x 1440 window, uncapped, one frame at a time.
The RTX 3080 was saturated by another job and its timings were unusable, so none are given.
Frame time is the 10th percentile; where a set ran more than once it is the median of those runs.

## reef: frame time, ms (change from current)

| set | low | medium | high | full |
|---|---|---|---|---|
| current | 123 | 185 | 243 | 326 |
| water | 117 (-5%) | 179 (-3%) | 226 (-7%) | 301 (-8%) |
| light | 119 (-3%) | 178 (-3%) | 236 (-3%) | 315 (-4%) |
| surface | 134 (+8%) | 201 (+9%) | 264 (+9%) | 362 (+11%) |
| animals | 126 (+2%) | 188 (+2%) | 248 (+2%) | 332 (+2%) |
| camera | 164 (+33%) | 248 (+34%) | 327 (+35%) | device lost |
| all | 195 (+58%) | 296 (+60%) | 388 (+60%) | 531 (+63%) |
| best | 118 (-4%) | 177 (-4%) | 232 (-4%) | 315 (-3%) |

## reef: load time, s

| set | low | medium | high | full |
|---|---|---|---|---|
| current | 8.4 | 9.0 | 7.5 | 9.2 |
| water | 8.9 | 8.2 | 9.4 | 8.9 |
| light | 29.1 | 8.8 | 8.0 | 50.6 |
| surface | 6.7 | 7.4 | 11.1 | 8.8 |
| animals | 7.4 | 7.3 | 11.3 | 8.5 |
| camera | 7.2 | 8.5 | 7.7 | device lost |
| all | 7.2 | 7.5 | 9.8 | 10.8 |
| best | 9.2 | 10.4 | 11.8 | 11.1 |

## wreck: frame time, ms (change from current)

| set | low | medium | high | full |
|---|---|---|---|---|
| current | 131 | 172 | 224 | 286 |
| water | 147 (+12%) | 163 (-6%) | 207 (-7%) | 262 (-8%) |
| light | 150 (+15%) | 182 (+5%) | 231 (+3%) | 292 (+2%) |
| surface | 144 (+10%) | 185 (+7%) | 236 (+6%) | 297 (+4%) |
| animals | 129 (-1%) | 175 (+2%) | 224 (+0%) | 289 (+1%) |
| camera | 157 (+20%) | 223 (+30%) | 286 (+28%) | 374 (+31%) |
| all | 203 (+56%) | 272 (+58%) | 345 (+54%) | 446 (+56%) |
| best | 138 (+5%) | 179 (+4%) | 228 (+2%) | 288 (+1%) |

## wreck: load time, s

| set | low | medium | high | full |
|---|---|---|---|---|
| current | 16.0 | 14.0 | 12.3 | 12.6 |
| water | 14.9 | 12.9 | 12.9 | 11.8 |
| light | 19.2 | 14.9 | 13.5 | 11.7 |
| surface | 17.6 | 13.3 | 11.9 | 12.5 |
| animals | 15.9 | 15.0 | 11.3 | 13.2 |
| camera | 16.2 | 14.2 | 12.8 | 13.0 |
| all | 15.0 | 13.6 | 13.1 | 13.8 |
| best | 19.8 | 11.2 | 13.0 | 13.2 |

## Lost graphics device

19 of 101 runs lost the device or never started, 7 of them with the current look. Cause not established.
By set: current 7/32, water 2/10, light 0/8, surface 0/8, animals 1/9, camera 5/13, all 3/12, best 1/9.

## Download and memory

| | raw | gzip -9 |
|---|---|---|
| page bundle, origin/main | 2,778,954 B | 625,235 B |
| page bundle, this branch | 2,799,203 B | 632,728 B |

Every set downloads the same bundle (+20 kB raw, +7.5 kB gzip). No textures or other assets are added.
