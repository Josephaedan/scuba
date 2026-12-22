# Hand check of the trial import

Issue #27. Imported values were compared with pages opened on 2026-12-22, before any correction was made from them.
Only facts were read; no guide text is copied into the catalogue.

## Rules used

A value **agrees** if: temperature is within 2 °C of the guide's range; visibility's yearly mean is within 25% of the
guide's range; depth is within 3 m; position is within 200 m. Anything no opened page covers is **not checked**, and so is a value
for the whole year against a guide's figure for one dive (those rows are listed and not counted).

## Comparisons

| Site | Imported value | Guide says | Result | Page |
|---|---|---|---|---|
| USAT Liberty | position -8.27391, 115.59261 (OpenStreetMap) | beach entry 8°16'28.8"S 115°35'34.8"E, about 90 m away; wreck just over 30 m from the beach | agrees | [Alert Diver](https://alertdiver.eu/en_US/articles/cult-dive-the-usat-liberty/) |
| USAT Liberty | description: 4 m down to 35 m | 25 to 100 ft (7.6 to 30.5 m), stern at 5 m | **disagrees** | [Wikipedia](https://en.wikipedia.org/wiki/USAT_Liberty) |
| USAT Liberty | surface temperature 28.3 to 29.9 °C | 23 to 28 °C; diver logs 25 to 31 °C | agrees | [Alert Diver](https://alertdiver.eu/en_US/articles/cult-dive-the-usat-liberty/), [Duikersgids](https://www.duikersgids.nl/en/dive-spots/liberty-wreck) |
| USAT Liberty | satellite visibility 28 to 38 m | 10 to 25 m; 15 to 20 m | **disagrees** | [Alert Diver](https://alertdiver.eu/en_US/articles/cult-dive-the-usat-liberty/), [ZuBlu](https://zubludiving.com/articles/zublu-insights/diving-tulambens-usat-liberty-wreck) |
| USAT Liberty | diver visibility 15 to 20 m (Sep to Dec) | 15 to 20 m | agrees | [ZuBlu](https://zubludiving.com/articles/zublu-insights/diving-tulambens-usat-liberty-wreck) |
| Richelieu Rock | position 9.36341, 98.02206 | 9.36333, 98.02194 | agrees | [Wikipedia](https://en.wikipedia.org/wiki/Richelieu_Rock) |
| Richelieu Rock | maximum depth 33 m (Wikivoyage) | dived to 40 m | **disagrees** | [liveaboard.com](https://www.liveaboard.com/diving/thailand/richelieu-rock/scuba) |
| Richelieu Rock | surface temperature 28.5 to 30.4 °C | 26 to 29 °C; about 28 °C | agrees | [liveaboard.com](https://www.liveaboard.com/diving/thailand/richelieu-rock/scuba), [DivePhotoGuide](https://www.divephotoguide.com/underwater-photography-travel/article/iconic-dive-site-richelieu-rock-thailand) |
| Richelieu Rock | satellite visibility, mean 32 m | at best 30 m; 30 m or more in season | agrees | same two pages |
| SS Thistlegorm | position 27.81409, 33.92005 (OpenStreetMap) | 27.81417, 33.92000 | agrees | [Wikipedia](https://en.wikipedia.org/wiki/SS_Thistlegorm) |
| SS Thistlegorm | UKHO position, 305 m from the above | 27.81417, 33.92000 | **disagrees** | [Wikipedia](https://en.wikipedia.org/wiki/SS_Thistlegorm) |
| SS Thistlegorm | charted seabed 31 m | seabed 30 to 33 m | agrees | [Dive The World](https://dive-the-world.com/diving-sites-egypt-thistlegorm.php) |
| SS Thistlegorm | surface temperature 22.0 to 28.8 °C | 22 to 28 °C | agrees | [Dive The World](https://dive-the-world.com/diving-sites-egypt-thistlegorm.php) |
| SS Thistlegorm | satellite visibility, mean 38 m | 15 to 25 m | **disagrees** | [Dive The World](https://dive-the-world.com/diving-sites-egypt-thistlegorm.php) |
| Silfra | position 64.25519, -21.11694 | 64.25432, -21.11796, about 110 m away | agrees | [Wikipedia](https://en.wikipedia.org/wiki/Silfra) |
| Silfra | fish: a Thingvellir char, brown trout | Arctic char visit in August and September | agrees | [Wikipedia](https://en.wikipedia.org/wiki/Silfra) |
| Blue Corner | position 7.13432, 134.22131 | 7.13361, 134.22028 | agrees | [Wikipedia](https://en.wikipedia.org/wiki/Blue_Corner) |
| Blue Corner | maximum depth 30 m | about 30 m | agrees | [Dive The World](https://dive-the-world.com/diving-sites-palau-blue-corner.php) |
| Blue Corner | surface temperature 28.8 to 30.1 °C | 28 to 30 °C | agrees | [Dive The World](https://dive-the-world.com/diving-sites-palau-blue-corner.php) |
| Blue Corner | satellite visibility 5 to 7 m | 16 m outgoing tide, 28 m or more incoming | **disagrees** | [Dive The World](https://dive-the-world.com/diving-sites-palau-blue-corner.php) |
| Sipadan | surface temperature 28.7 to 30.0 °C | 26 to 30 °C | agrees | [Bluewater](https://www.bluewaterdivetravel.com/sipadan-dive-travel-guide) |
| Sipadan | satellite visibility, mean 27 m | 15 to 30 m | agrees | [Bluewater](https://www.bluewaterdivetravel.com/sipadan-dive-travel-guide) |
| Poor Knights | surface temperature 15.8 to 21.5 °C | 14 °C in winter to 22 °C in summer | agrees | [Wikivoyage](https://en.wikivoyage.org/wiki/Diving_the_Poor_Knights_Islands) |
| Poor Knights | diver visibility 19 to 28 m (4 months) | 15 to 40 m, can fall to 5 to 10 m from September to November | agrees | [Wikivoyage](https://en.wikivoyage.org/wiki/Diving_the_Poor_Knights_Islands) |
| Whalers Cove | surface temperature 11.6 to 15.1 °C | dive logs 10 to 11 °C, 7 °C at depth | **disagrees** | [Zentacle](https://www.zentacle.com/Beach/1510/whalers-cove-point-lobos) |
| Whalers Cove | satellite visibility, mean 15 m | 1.5 to 15 m, "often over 50 feet" | agrees | [Zentacle](https://www.zentacle.com/Beach/1510/whalers-cove-point-lobos) |
| Scapa Flow | surface temperature 7.2 to 13.4 °C | about 12 °C on one dive | not checked | [Tanked Up](https://tankedupmagazine.co.uk/archive/issue22/scapa-flow) |
| Scapa Flow | satellite visibility, mean 14 m | more than 10 m on one dive | not checked | [Tanked Up](https://tankedupmagazine.co.uk/archive/issue22/scapa-flow) |
| Scapa Flow | Karlsruhe charted seabed 22 m | 25 m; 26 m | **disagrees** | [Scapa Flow Wrecks](https://scapaflowwrecks.com/wrecks/karlsruhe/diving.php), [Divernet](https://divernet.com/scuba-diving/wreck-tours/wreck-tour-122-the-karlsruhe/) |
| Scapa Flow | Cöln charted seabed 32 m | 36 m | **disagrees** | [Tanked Up](https://tankedupmagazine.co.uk/archive/issue22/scapa-flow) |
| SAS Pietermaritzburg | maximum depth 22 m (Wikivoyage) | 22 m | agrees | [taucher.net](https://taucher.net/tauchplatz-simonstown__millers_point____sas_pietermaritzburg-haz3920) |
| SAS Pietermaritzburg | satellite visibility 8 to 13 m | mostly 5 to 7 m | **disagrees** | [taucher.net](https://taucher.net/tauchplatz-simonstown__millers_point____sas_pietermaritzburg-haz3920) |
| SAS Pietermaritzburg | diver visibility 4 to 8 m (3 months) | mostly 5 to 7 m | agrees | [taucher.net](https://taucher.net/tauchplatz-simonstown__millers_point____sas_pietermaritzburg-haz3920) |

## Error rate

**10 of 31 checked values disagree: 32%.**

| Kind | Checked | Disagree |
|---|---|---|
| Depth | 7 | 4 |
| Satellite visibility | 7 | 4 |
| Position | 6 | 1 |
| Surface temperature | 7 | 1 |
| Diver-recorded visibility | 3 | 0 |
| Species (Silfra) | 1 | 0 |

A first version of this check gave 8 of 32. A review found that it lacked the Thistlegorm satellite visibility,
passed a Whalers Cove temperature that breaks the 2 °C rule, and counted a Scapa Flow temperature from one dive.
The Scapa Flow visibility row rests on the same single dive, so it is no longer counted either. The tolerances are
unchanged.

## Animals the guides name

| Site | Seen at the site | Only "within 25 km" | Missing |
|---|---|---|---|
| USAT Liberty | trevally, barracuda, Napoleon wrasse, bumphead parrotfish | turtle | eagle ray |
| Richelieu Rock | barracuda, bigeye and giant trevally, pharaoh cuttlefish | whale shark, tigertail seahorse | manta ray, giant frogfish |
| SS Thistlegorm | batfish, crocodilefish, moray, lionfish, stonefish | turtle | barracuda, tuna |
| Silfra | Arctic char | | |
| Blue Corner | whitetip reef shark, Napoleon wrasse, barracuda, bigeye trevally, eagle ray | grey reef shark, bumphead parrotfish, turtle | |
| Sipadan | green turtle, barracuda, bigeye trevally, whitetip and grey reef shark, bumphead parrotfish | hawksbill turtle | |
| Poor Knights | stingray, kingfish, bronze whaler, manta ray, demoiselle, snapper | | sunfish |
| Whalers Cove | giant kelp, wolf eel, harbour seal, leopard shark | | |
| SAS Pietermaritzburg | shyshark, pipefish, klipfish, octopus, nudibranchs | | |

Of 54 named animals, 40 are recorded at the site, 8 only nearby and 6 not at all. Animals were matched by genus or
species name. Scapa Flow has no list, as no opened page named its animals.

## Limits of this check

- It is not blind: the same person built the import, chose the tolerances and did the comparison.
- Most values rest on one guide, often a dive business, and guides disagree among themselves.
- Not checked against any guide: waves, wind, storms, sightings by month, sizes and depth ranges, and descriptions.
- Surface temperature is not the temperature at depth, and no guide gave a reliable profile.
- Pages that refused the request were left alone (among them PADI, scubadiving.com, pointlobos.org and yachtway.com).
