# MS Zenobia — Accuracy Notes

Researched 2026-12-26 (supplementing the 2026-12-22 summary in issue #30).
Every fact below lists its source; anything not confirmed by a primary source is marked **GUESS**.

## Identity & Position

| Item | Value | Status / Source |
|---|---|---|
| Vessel | *MS Zenobia*, *Challenger*-class ro-ro ferry (Rederi AB Nordö) | [Wikipedia][W], [HHV Ferry][HHV] |
| Builder | Kockums Varv AB, Malmö, Sweden; launched 1979 | [Wikipedia][W] |
| Sunk | 7 June 1980 on maiden voyage (computerized ballast-pump fault, capsized onto port side). No casualties. | [Wikipedia][W] |
| Coordinates | 34°53′22″N 33°39′03″E (`34.8894, 33.6508`), ~1.5 km off Larnaca, Cyprus | [Wikipedia][W] |
| Seabed | Sand, 42 m | [Wikipedia][W], [PADI][PADI], [GoToDive][GD] |
| Highest point | Starboard hull / rail ~16 m (sources range 15–18 m) | [Wikipedia][W], [GoToDive][GD], [Divernet][DN] |

## Dimensions & Orientation

| Item | Value | Status / Source |
|---|---|---|
| Length overall | 172.2 m (some guides round to 172 or list 178 m) | [Wikipedia][W] |
| Beam | 28.0 m (becomes vertical height lying on side) | [Wikipedia][W] |
| Draught | 13.01 m | [Wikipedia][W] |
| Hull depth (keel to upper deck) | 19.5 m | **GUESS** (not found in builder's plans; derived from draught and superstructure clearance) |
| Roll / lean | −90° (lying completely on her port side) | [Wikipedia][W], [Tanked Up][TU] |
| Heading | `000°` placeholder | **GUESS** (guides disagree: some describe north–south parallel to shore, others cite bow pointing east/northwest) |
| Embedded depth | `bottom: 43 m` (1 m into the 42 m sand) | **GUESS** (avoids gap / saw-tooth seam along seabed) |

## Structure, Openings & Cargo

- **Hull:** Boxy ro-ro hull with a pronounced bulbous bow (`Zenobia_2003_15.jpg`) and tall flat twin-skeg stern transom (`Zenobia_2003_5.jpg`). Original Kockums general-arrangement plans are not publicly downloadable online.
- **Twin propellers & rudder:** Upper starboard screw at ~24–26 m, lower port screw at ~34–36 m ([GoToDive][GD]); four wide rounded blades on a long horizontal shaft (`Zenobia_2003_3.jpg`, `Zenobia_2003_4.jpg`). Exact diameter (4.8 m) and blade width (1.5 m) are **GUESS**.
- **Superstructure:** Tall forward accommodation and bridge block typical of *Challenger*-class ferries ([HHV Ferry][HHV]); bridge at 21–28 m, dining room 21–30 m, cabins 21–36 m ([GoToDive][GD]); square framed windows and balcony railing visible in `Zenobia_2003_14.jpg`. Exact storey dimensions are **GUESS**.
- **Lifeboat & davits:** Open-compartment lifeboat resting in steel davits heavily coated in algae (`Zenobia_2003_9.jpg`).
- **Stern doors:** Two huge semi-slewing MacGregor stern ramps/doors ([HHV Ferry][HHV], [Tanked Up][TU]), swim gap around 28 m. Door opening sizes (6.5 × 6.5 m) are **GUESS**.
- **Car decks & daylight windows:** Three car-deck levels ([GoToDive][GD], [Divernet][DN]). Upper car deck open for swim-through. Three bright rectangular daylight windows in the starboard hull above the car deck (`Zenobia_2003_13.jpg`) and rounded arch opening (`Zenobia_2003_8.jpg`). Window and hatch dimensions are **GUESS**.
- **Lorries:** ~104–108 articulated lorries aboard ([Wikipedia][W], [Divernet][DN]). Model uses a representative subset of 8 lorries: 4 spilled onto the seabed beside the ship (`Zenobia_2003_6.jpg`, `Zenobia_2003_7.jpg`), 2 hanging on chains along the upper deck edge, and 2 inside the upper car deck. Exact poses and counts are **GUESS**.

## Surface, Growth & Water Colour

From all 16 Wikimedia Commons photographs (`Zenobia_2003_1.jpg`–`15.jpg`, CC BY-SA 3.0):
- Exterior steel is coated in **fuzzy olive-green to brown filamentous algae/turf** with shaggy tufts on rails, bollards, davits, lifeboat, and propellers — **not** tropical coral. Uses `growthKind: "algae"` adopted from `origin/t3/james-eagan-layne`.
- Interiors are dark with **warm orange-brown rust** where torchlight hits exposed steel (`Zenobia_2003_12.jpg`).
- Water is clear Levantine Mediterranean **cyan-blue** (`waterColour: "blue"`).

## Conditions

- **Sea surface temperature (°C)**, NOAA OISST v2 AVHRR 2020-03 to 2025-12, box 34.69–35.09 N, 33.45–33.85 E (cited in issue #30):
  Jan `18.8`, Feb `17.6`, Mar `17.6`, Apr `18.8`, May `21.2`, Jun `23.9`, Jul `26.9`, Aug `28.1`, Sep `27.7`, Oct `26.1`, Nov `23.6`, Dec `20.8`.
  Water at depth can be cooler with thermoclines ([GoToDive][GD], [Tanked Up][TU]).
- **Visibility:** 15–30 m reported ([Cyprus Spirit][CS], [Scuba Diver Life][SL], [Larnaca Region][LR]); monthly breakdown (`18–26 m`) is **GUESS**.
- **Current:** Mild to negligible in sheltered Larnaca Bay ([GoToDive][GD], [Larnaca Region][LR]). Exact model parameters (`0.12 m/s`, bearing `90°`, swing `25°`, surge `0.08`) are **GUESS**.

## Recorded Species (Levantine Mediterranean)

- **Exact species entries in `species/`:**
  - `indian-lionfish` (*Pterois miles*) — invasive Lessepsian species established on MS Zenobia since ~2015 ([GoToDive][GD], [DP Diving][DP]).
  - `green-turtle` (*Chelonia mydas*) — recorded visiting the superstructure/bridge ([GoToDive][GD]).
- **Family-look stand-ins (listed in PR):**
  - `mediterranean-chromis` (*Chromis chromis*, family `damselfish`) — dominant schooling fish visible in photos 1, 6, 7, 8, 10.
  - `mediterranean-barracuda` (*Sphyraena sphyraena*, family `barracuda`).
  - `dusky-grouper` (*Epinephelus marginatus*, family `grouper`).
  - `greater-amberjack` (*Seriola dumerili*, family `trevally`).
  - `mediterranean-moray` (*Muraena helena*, family `moray`).
  - `common-octopus` (*Octopus vulgaris*, family `octopus`).
  - `two-banded-bream` (*Diplodus vulgaris*, family `snapper`).

No tropical corals, reef butterflies, or Indo-Pacific reef fish are included.

## Respect & Rules

No crew died during the 1980 sinking ([Wikipedia][W]). Recreational and technical dives are run by local dive centres in Larnaca Bay. Because fatal penetration accidents have occurred inside the wreck over the years, interior routes and notes are presented respectfully.

[W]: https://en.wikipedia.org/wiki/MS_Zenobia
[HHV]: https://www.hhvferry.com/nordochallenger.html
[PADI]: https://www.padi.com/dive-site/cyprus/zenobia-wreck/
[GD]: https://gotodive.eu/guides/zenobia-by-depth/
[DN]: https://divernet.com/scuba-diving/unraveling-the-mystery-the-sinking-of-ms-zenobia/
[TU]: https://tankedupmagazine.co.uk/archive/issue6/zendives/index.php
[SL]: https://scubadiverlife.com/scuba-diving-ms-zenobia/
[CS]: https://www.cyprus-spirit.com/guides/zenobia-wreck-dive/
[LR]: https://larnakaregion.com/directory/product/zenobia-wreck
[DP]: https://dpdiving.com/zenobia-wreck-marine-life/
