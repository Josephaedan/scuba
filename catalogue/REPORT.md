# Catalogue import report

Written by `npm run catalogue:build`; do not edit. Each value shown is the preferred one: a correction first, then an import.
A missing value is left missing. Monthly sightings are sightings, not how common an animal is.

## USAT Liberty

| Value | Preferred | From |
|---|---|---|
| position | -8.2739, 115.5926 | raw.githubusercontent.com |
| maximum depth | 30 m | correction |
| description | yes | raw.githubusercontent.com |
| temperature by month | 12/12 months, mean 29.2 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 17.1 m | geoserver-portal.aodn.org.au, gaps guessed |
| sightings by month | 7578 observations | api.inaturalist.org |
| species | 470 | api.inaturalist.org, geoserver-portal.aodn.org.au |
| animal sizes and depth ranges | 440 species | huggingface.co |
| waves by month | 12/12 months, mean 0.4 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 4.3 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** 
- visibility: yearly means of 17 / 17 / 33 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- description: 4 m down to 35 m; guide says 25 to 100 ft (7.6 to 30.5 m), stern at 5 m
- satellite visibility 28 to 38 m; guide says 10 to 25 m; 15 to 20 m

**Sources with no data:**
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site

## Richelieu Rock

| Value | Preferred | From |
|---|---|---|
| position | 9.3634, 98.0221 | raw.githubusercontent.com |
| maximum depth | 33 m | en.wikivoyage.org |
| description | yes | raw.githubusercontent.com |
| hazards | yes | en.wikivoyage.org |
| temperature by month | 12/12 months, mean 29.3 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 32.5 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 543 observations | api.inaturalist.org |
| species | 168 | api.inaturalist.org |
| animal sizes and depth ranges | 156 species | huggingface.co |
| waves by month | 12/12 months, mean 0.6 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 4.8 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.1 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), season notes, plants (kelp).

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- maximum depth 33 m (Wikivoyage); guide says dived to 40 m

**Sources with no data:**
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Whalers Cove (Point Lobos)

| Value | Preferred | From |
|---|---|---|
| position | 36.5200, -121.9386 | www.openstreetmap.org |
| maximum depth | 9 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 13.1 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 14.7 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 2804 observations | api.inaturalist.org |
| species | 204 | api.inaturalist.org, geoserver-portal.aodn.org.au |
| plants (kelp) | 11 | api.inaturalist.org |
| animal sizes and depth ranges | 179 species | huggingface.co |
| waves by month | 12/12 months, mean 1.7 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 4.4 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes.

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- surface temperature 11.6 to 15.1 °C; guide says dive logs 10 to 11 °C, 7 °C at depth

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site

## SS Thistlegorm

| Value | Preferred | From |
|---|---|---|
| position | 27.8141, 33.9200 | raw.githubusercontent.com |
| maximum depth | 32 m | correction |
| charted seabed depth (approximate) | 31 m | ows.emodnet-humanactivities.eu |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 25.2 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 38.0 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 427 observations | api.inaturalist.org |
| species | 132 | api.inaturalist.org |
| animal sizes and depth ranges | 114 species | huggingface.co |
| wind by month | 12/12 months, mean 5.4 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** hazards, season notes, plants (kelp), waves by month.

**Sources disagree:** 
- position: sources are up to 305 m away

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- UKHO position, 305 m from the above; guide says 27.81417, 33.92000
- satellite visibility, mean 38 m; guide says 15 to 25 m

**Sources with no data:**
- Wikivoyage: nothing for this site
- Reef Life Survey: nothing for this site
- WaveWatch III: nothing for this site

## Silfra

| Value | Preferred | From |
|---|---|---|
| position | 64.2552, -21.1169 | raw.githubusercontent.com |
| maximum depth | 18 m | correction |
| description | yes | raw.githubusercontent.com |
| temperature by month | the same every month, 3.0 °C | correction |
| visibility by month | the same every month, 100.0 m | correction |
| sightings by month | 25 observations | api.inaturalist.org |
| species | 4 | api.inaturalist.org |
| animal sizes and depth ranges | 4 species | huggingface.co |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp), waves by month, wind by month, tropical storms by month.

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site
- NOAA Coral Reef Watch: nothing for this site
- ESA OC-CCI: nothing for this site
- WaveWatch III: nothing for this site
- CCMP: nothing for this site
- IBTrACS: nothing for this site

## Blue Corner

| Value | Preferred | From |
|---|---|---|
| position | 7.1343, 134.2213 | raw.githubusercontent.com |
| maximum depth | 30 m | raw.githubusercontent.com |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 29.6 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 22.0 m | guess |
| sightings by month | 1025 observations | api.inaturalist.org |
| species | 221 | api.inaturalist.org |
| animal sizes and depth ranges | 218 species | huggingface.co |
| waves by month | 12/12 months, mean 1.2 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 5.2 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.5 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** 
- visibility: yearly means of 22 / 6 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility 5 to 7 m; guide says 16 m outgoing tide, 28 m or more incoming

**Sources with no data:**
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Sipadan

| Value | Preferred | From |
|---|---|---|
| position | 4.1147, 118.6288 | en.wikipedia.org |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 29.5 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 26.7 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 2477 observations | api.inaturalist.org |
| species | 221 | api.inaturalist.org |
| animal sizes and depth ranges | 213 species | huggingface.co |
| waves by month | 12/12 months, mean 0.4 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 3.3 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** maximum depth, charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Poor Knights Islands

| Value | Preferred | From |
|---|---|---|
| position | -35.4717, 174.7393 (approximate) | www.openstreetmap.org |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 18.6 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 4/12 months, mean 22.0 m | geoserver-portal.aodn.org.au |
| sightings by month | 4116 observations | api.inaturalist.org |
| species | 209 | api.inaturalist.org, geoserver-portal.aodn.org.au |
| plants (kelp) | 8 | api.inaturalist.org |
| animal sizes and depth ranges | 163 species | huggingface.co |
| waves by month | 12/12 months, mean 1.3 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 6.9 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.2 days a year | www.ncei.noaa.gov |

**Missing:** maximum depth, charted seabed depth (approximate), hazards, season notes.

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site

## Scapa Flow

| Value | Preferred | From |
|---|---|---|
| position | 58.9000, -3.0500 (approximate) | en.wikipedia.org |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 10.1 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 10/12 months, mean 13.8 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| values of separate wrecks | BRUMMER, COLN, DRESDEN, KARLSRUHE, KONIG, KRONPRINZ WILHELM, MARKGRAF | ows.emodnet-humanactivities.eu, raw.githubusercontent.com, codeload.github.com |
| sightings by month | 329 observations | api.inaturalist.org |
| species | 119 | api.inaturalist.org |
| plants (kelp) | 4 | api.inaturalist.org |
| animal sizes and depth ranges | 97 species | huggingface.co |
| waves by month | 12/12 months, mean 1.3 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 8.8 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** maximum depth, charted seabed depth (approximate), hazards, season notes.

**Sources disagree:** 
- KONIG position: sources are up to 1801 m away
- DRESDEN position: sources are up to 2493 m away
- COLN position: sources are up to 232 m away

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- Karlsruhe charted seabed 22 m; guide says 25 m; 26 m
- Cöln charted seabed 32 m; guide says 36 m

**Sources with no data:**
- Wikivoyage: nothing for this site
- Reef Life Survey: nothing for this site

## SAS Pietermaritzburg

| Value | Preferred | From |
|---|---|---|
| position | -34.2217, 18.4744 | en.wikivoyage.org |
| maximum depth | 22 m | en.wikivoyage.org |
| description | yes | en.wikivoyage.org |
| hazards | yes | en.wikivoyage.org |
| temperature by month | 12/12 months, mean 16.3 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 3/12 months, mean 6.3 m | geoserver-portal.aodn.org.au |
| sightings by month | 3458 observations | api.inaturalist.org |
| species | 208 | api.inaturalist.org, geoserver-portal.aodn.org.au |
| plants (kelp) | 10 | api.inaturalist.org |
| animal sizes and depth ranges | 135 species | huggingface.co |
| waves by month | 12/12 months, mean 3.0 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 7.3 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), season notes.

**Sources disagree:** 
- visibility: yearly means of 6 / 10 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility 8 to 13 m; guide says mostly 5 to 7 m

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikipedia: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site

## USS Spiegel Grove

| Value | Preferred | From |
|---|---|---|
| position | 25.0667, -80.3108 | codeload.github.com |
| maximum depth | 41 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 27.4 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 25.5 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 15 observations | api.inaturalist.org |
| species | 44 | api.inaturalist.org |
| animal sizes and depth ranges | 44 species | huggingface.co |
| waves by month | 12/12 months, mean 0.7 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 5.6 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.8 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** 
- position: sources are up to 1072 m away

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## USS Oriskany

| Value | Preferred | From |
|---|---|---|
| position | 30.0439, -87.0069 | codeload.github.com |
| maximum depth | 65 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 24.7 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 23.3 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| species | 19 | api.inaturalist.org |
| animal sizes and depth ranges | 19 species | huggingface.co |
| waves by month | 12/12 months, mean 0.8 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 5.3 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 1.2 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, sightings by month, plants (kelp).

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Um El Faroud

| Value | Preferred | From |
|---|---|---|
| position | 35.8176, 14.4496 | codeload.github.com |
| maximum depth | 36 m | correction |
| charted seabed depth (approximate) | 33 m | ows.emodnet-humanactivities.eu |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 21.4 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 20.0 m | guess |
| sightings by month | 65 observations | api.inaturalist.org |
| species | 41 | api.inaturalist.org |
| animal sizes and depth ranges | 40 species | huggingface.co |
| wind by month | 12/12 months, mean 6.2 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** hazards, season notes, plants (kelp), waves by month.

**Sources disagree:** 
- position: sources are up to 502 m away
- min depth: 18 / 10 m
- visibility: yearly means of 20 / 38 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 38 m; guide says 10 to 30 m
- minimum depth 10 m; guide says top of the bridge 18 m

**Sources with no data:**
- dive-sites-open: nothing for this site
- Wikivoyage: nothing for this site
- Reef Life Survey: nothing for this site
- WaveWatch III: nothing for this site

## Zenobia

| Value | Preferred | From |
|---|---|---|
| position | 34.8922, 33.6545 | correction |
| maximum depth | 42 m | correction |
| charted seabed depth (approximate) | 40 m | ows.emodnet-humanactivities.eu |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 22.6 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 36.1 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 32 observations | api.inaturalist.org |
| species | 21 | api.inaturalist.org |
| animal sizes and depth ranges | 21 species | huggingface.co |
| wind by month | 12/12 months, mean 4.5 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** hazards, season notes, plants (kelp), waves by month.

**Sources disagree:** 
- position: sources are up to 668 m away

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- position 34.8972, 33.6576; guide says 34°53'31.8"N 33°39'16.2"E, about 630 m

**Sources with no data:**
- Wikivoyage: nothing for this site
- Reef Life Survey: nothing for this site
- WaveWatch III: nothing for this site

## Donator (Porquerolles)

| Value | Preferred | From |
|---|---|---|
| position | 42.9941, 6.2783 | codeload.github.com |
| maximum depth | 52 m | correction |
| charted seabed depth (approximate) | 45 m | ows.emodnet-humanactivities.eu |
| temperature by month | 12/12 months, mean 18.8 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 31.8 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 58 observations | api.inaturalist.org |
| species | 56 | api.inaturalist.org |
| plants (kelp) | 1 | api.inaturalist.org |
| animal sizes and depth ranges | 48 species | huggingface.co |
| wind by month | 12/12 months, mean 6.5 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** description, hazards, season notes, waves by month.

**Sources disagree:** 
- position: sources are up to 369 m away

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- charted seabed 45 m; guide says 52 m

**Sources with no data:**
- dive-sites-open: nothing for this site
- Wikipedia: nothing for this site
- Wikivoyage: nothing for this site
- Reef Life Survey: nothing for this site
- WaveWatch III: nothing for this site

## James Eagan Layne

| Value | Preferred | From |
|---|---|---|
| position | 50.3267, -4.2452 | ows.emodnet-humanactivities.eu |
| maximum depth | 22 m | correction |
| charted seabed depth (approximate) | 17 m | ows.emodnet-humanactivities.eu |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 13.3 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 11.3 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 57 observations | api.inaturalist.org |
| species | 44 | api.inaturalist.org |
| animal sizes and depth ranges | 39 species | huggingface.co |
| waves by month | 12/12 months, mean 1.4 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 6.9 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** hazards, season notes, plants (kelp).

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- charted seabed 17 m; guide says 22 m; about 26 m with the tide

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikivoyage: nothing for this site
- Reef Life Survey: nothing for this site

## Fujikawa Maru (Chuuk Lagoon)

| Value | Preferred | From |
|---|---|---|
| position | 7.3446, 151.8844 | raw.githubusercontent.com |
| maximum depth | 37 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 29.4 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 21.0 m | guess |
| sightings by month | 19 observations | api.inaturalist.org |
| species | 25 | api.inaturalist.org |
| animal sizes and depth ranges | 22 species | huggingface.co |
| waves by month | 12/12 months, mean 1.6 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 5.7 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.6 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** 
- position: sources are up to 655 m away
- max depth: 37 / 27 m
- visibility: yearly means of 21 / 44 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 44 m; guide says about 25 m; 12 to 18 m in the lagoon
- maximum depth 27 m; guide says seabed 34 to 37 m

**Sources with no data:**
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## SS Yongala

| Value | Preferred | From |
|---|---|---|
| position | -19.3073, 147.6254 | codeload.github.com |
| maximum depth | 30 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 26.4 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 16.0 m | guess |
| sightings by month | 1998 observations | api.inaturalist.org |
| species | 217 | api.inaturalist.org |
| animal sizes and depth ranges | 206 species | huggingface.co |
| waves by month | 12/12 months, mean 0.8 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 6.2 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.6 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** 
- position: sources are up to 323 m away
- visibility: yearly means of 16 / 32 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 32 m; guide says 8 to 25 m

**Sources with no data:**
- dive-sites-open: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## SS President Coolidge

| Value | Preferred | From |
|---|---|---|
| position | -15.5231, 167.2352 | raw.githubusercontent.com |
| maximum depth | 73 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 28.6 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 1/12 months, mean 15.0 m | geoserver-portal.aodn.org.au |
| sightings by month | 321 observations | api.inaturalist.org |
| species | 258 | api.inaturalist.org, geoserver-portal.aodn.org.au |
| animal sizes and depth ranges | 247 species | huggingface.co |
| waves by month | 12/12 months, mean 0.6 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 6.7 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 1.6 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** 
- max depth: 73 / 70 m
- visibility: yearly means of 15 / 40 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site

## Ras Mohammed (Shark and Yolanda Reefs)

| Value | Preferred | From |
|---|---|---|
| position | 27.7257, 34.2590 | raw.githubusercontent.com |
| maximum depth | 40 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 26.0 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 30.0 m | guess |
| sightings by month | 881 observations | api.inaturalist.org |
| species | 201 | api.inaturalist.org |
| animal sizes and depth ranges | 185 species | huggingface.co |
| wind by month | 12/12 months, mean 6.0 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp), waves by month.

**Sources disagree:** 
- visibility: yearly means of 30 / 46 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 46 m; guide says 30 m

**Sources with no data:**
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site
- WaveWatch III: nothing for this site

## Blue Hole (Dahab)

| Value | Preferred | From |
|---|---|---|
| position | 28.5723, 34.5374 | raw.githubusercontent.com |
| maximum depth | 100 m | correction |
| description | yes | raw.githubusercontent.com |
| temperature by month | 12/12 months, mean 24.8 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 20.0 m | guess |
| sightings by month | 698 observations | api.inaturalist.org |
| species | 158 | api.inaturalist.org |
| animal sizes and depth ranges | 142 species | huggingface.co |
| wind by month | 12/12 months, mean 4.1 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp), waves by month.

**Sources disagree:** 
- visibility: yearly means of 20 / 48 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 48 m; guide says 10 to 30 m

**Sources with no data:**
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site
- WaveWatch III: nothing for this site

## Brother Islands

| Value | Preferred | From |
|---|---|---|
| position | 26.3137, 34.8449 (approximate) | www.openstreetmap.org |
| maximum depth | 40 m | correction |
| temperature by month | 12/12 months, mean 26.0 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 25.0 m | guess |
| values of separate wrecks | NUMIDIA, عايدة, محمية جزر الاخوة, موقع الغوص - جزيرة الاخ الاكبر, موقع الغوص - جزيرة الاخ الصغير, نوميديا | correction, ows.emodnet-humanactivities.eu, raw.githubusercontent.com, codeload.github.com |
| sightings by month | 623 observations | api.inaturalist.org |
| species | 156 | api.inaturalist.org |
| animal sizes and depth ranges | 146 species | huggingface.co |
| wind by month | 12/12 months, mean 5.9 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), description, hazards, season notes, plants (kelp), waves by month.

**Sources disagree:** 
- visibility: yearly means of 25 / 47 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 47 m; guide says 20 to 30 m
- Numidia charted seabed 50 m; guide says Numidia stern 90 m

**Sources with no data:**
- Wikipedia: nothing for this site
- Wikivoyage: nothing for this site
- Reef Life Survey: nothing for this site
- WaveWatch III: nothing for this site

## Sha'ab Rumi (Precontinent II)

| Value | Preferred | From |
|---|---|---|
| position | 19.9390, 37.4042 | raw.githubusercontent.com |
| maximum depth | 40 m | correction |
| description | yes | raw.githubusercontent.com |
| temperature by month | 12/12 months, mean 29.1 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 29.7 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 3 observations | api.inaturalist.org |
| species | 5 | api.inaturalist.org |
| animal sizes and depth ranges | 5 species | huggingface.co |
| wind by month | 12/12 months, mean 4.5 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp), waves by month.

**Sources disagree:** 
- position: sources are up to 1470 m away

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site
- WaveWatch III: failed: HTTP 404: https://pae-paha.pacioos.hawaii.edu/erddap/griddap/ww3_global.csv?Thgt%5B(2021-01-01T00:00:00Z):73:(2025-12-31T00:00:00Z)%5D%5B(0.0):1:(0.0)%5D%5B(19.439):1:(20.439)%5D%5B(36.904):1:(37.904)%5D

## Great Blue Hole

| Value | Preferred | From |
|---|---|---|
| position | 17.3153, -87.5344 | en.wikipedia.org |
| maximum depth | 124 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 28.6 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 30.0 m | guess |
| sightings by month | 167 observations | api.inaturalist.org |
| species | 76 | api.inaturalist.org |
| plants (kelp) | 2 | api.inaturalist.org |
| animal sizes and depth ranges | 74 species | huggingface.co |
| waves by month | 12/12 months, mean 1.3 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 6.6 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 1.1 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes.

**Sources disagree:** 
- visibility: yearly means of 30 / 8 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 8 m; guide says 20 to 40 m

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Palancar Gardens (Cozumel)

| Value | Preferred | From |
|---|---|---|
| position | 20.3439, -87.0261 (approximate) | en.wikipedia.org |
| maximum depth | 21 m | correction |
| description | yes | en.wikivoyage.org |
| temperature by month | 12/12 months, mean 28.5 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 30.0 m | correction |
| sightings by month | 453 observations | api.inaturalist.org |
| species | 173 | api.inaturalist.org |
| plants (kelp) | 1 | api.inaturalist.org |
| animal sizes and depth ranges | 163 species | huggingface.co |
| waves by month | 12/12 months, mean 1.2 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 4.8 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 1.2 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes.

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikipedia: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Cenote Dos Ojos

| Value | Preferred | From |
|---|---|---|
| position | 20.3247, -87.3919 | en.wikipedia.org |
| maximum depth | 10 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | the same every month, 25.0 °C | correction |
| sightings by month | 41 observations | api.inaturalist.org |
| species | 32 | api.inaturalist.org |
| animal sizes and depth ranges | 31 species | huggingface.co |

**Missing:** charted seabed depth (approximate), hazards, visibility by month, season notes, plants (kelp), waves by month, wind by month, tropical storms by month.

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site
- NOAA Coral Reef Watch: nothing for this site
- ESA OC-CCI: nothing for this site
- WaveWatch III: nothing for this site
- CCMP: nothing for this site
- IBTrACS: nothing for this site

## 1000 Steps (Bonaire)

| Value | Preferred | From |
|---|---|---|
| position | 12.2109, -68.3219 | raw.githubusercontent.com |
| maximum depth | 30 m | correction |
| temperature by month | 12/12 months, mean 28.0 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 25.0 m | geoserver-portal.aodn.org.au, gaps guessed |
| sightings by month | 783 observations | api.inaturalist.org |
| species | 218 | api.inaturalist.org, geoserver-portal.aodn.org.au |
| plants (kelp) | 3 | api.inaturalist.org |
| animal sizes and depth ranges | 201 species | huggingface.co |
| waves by month | 12/12 months, mean 1.4 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 7.7 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.4 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), description, hazards, season notes.

**Sources disagree:** 
- visibility: yearly means of 25 / 25 / 43 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 43 m; guide says 10 to 30 m

**Sources with no data:**
- Wikipedia: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site

## Bloody Bay Wall

| Value | Preferred | From |
|---|---|---|
| position | 19.6896, -80.0764 (approximate) | www.openstreetmap.org |
| temperature by month | 12/12 months, mean 28.8 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 27.5 m | geoserver-portal.aodn.org.au, gaps guessed |
| sightings by month | 1720 observations | api.inaturalist.org |
| species | 247 | api.inaturalist.org, geoserver-portal.aodn.org.au |
| plants (kelp) | 2 | api.inaturalist.org |
| animal sizes and depth ranges | 212 species | huggingface.co |
| waves by month | 12/12 months, mean 1.0 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 6.3 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.8 days a year | www.ncei.noaa.gov |

**Missing:** maximum depth, charted seabed depth (approximate), description, hazards, season notes.

**Sources disagree:** 
- visibility: yearly means of 30 / 24 / 21 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 21 m; guide says usually 30 to 33 m, up to 66 m in summer

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikipedia: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site

## Casino Point (Catalina)

| Value | Preferred | From |
|---|---|---|
| position | 33.3489, -118.3249 | www.openstreetmap.org |
| maximum depth | 30 m | correction |
| temperature by month | 12/12 months, mean 17.6 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 26.3 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 1723 observations | api.inaturalist.org |
| species | 132 | api.inaturalist.org |
| plants (kelp) | 17 | api.inaturalist.org |
| animal sizes and depth ranges | 114 species | huggingface.co |
| waves by month | 12/12 months, mean 0.8 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 3.5 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), description, hazards, season notes.

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikipedia: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Monterey Breakwater

| Value | Preferred | From |
|---|---|---|
| position | 36.6101, -121.8958 (approximate) | www.openstreetmap.org |
| maximum depth | 18 m | correction |
| temperature by month | 12/12 months, mean 13.3 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 1/12 months, mean 6.0 m | geoserver-portal.aodn.org.au |
| sightings by month | 9280 observations | api.inaturalist.org |
| species | 218 | api.inaturalist.org, geoserver-portal.aodn.org.au |
| plants (kelp) | 6 | api.inaturalist.org |
| animal sizes and depth ranges | 186 species | huggingface.co |
| waves by month | 12/12 months, mean 1.7 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 4.4 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), description, hazards, season notes.

**Sources disagree:** 
- visibility: yearly means of 6 / 9 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikipedia: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site

## Darwin Island (Darwin's Arch)

| Value | Preferred | From |
|---|---|---|
| position | 1.6720, -91.9907 | en.wikipedia.org |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 26.3 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 20.0 m | geoserver-portal.aodn.org.au, gaps guessed |
| sightings by month | 862 observations | api.inaturalist.org |
| species | 144 | api.inaturalist.org, geoserver-portal.aodn.org.au |
| animal sizes and depth ranges | 130 species | huggingface.co |
| waves by month | 12/12 months, mean 1.7 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 5.2 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** maximum depth, charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** 
- visibility: yearly means of 20 / 20 / 38 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 38 m; guide says 10 to 30 m

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site

## Bajo Alcyone (Cocos Island)

| Value | Preferred | From |
|---|---|---|
| position | 5.5281, -87.0611 (approximate) | en.wikipedia.org |
| maximum depth | 35 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 28.2 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 25.0 m | guess |
| sightings by month | 134 observations | api.inaturalist.org |
| species | 108 | api.inaturalist.org, geoserver-portal.aodn.org.au |
| animal sizes and depth ranges | 100 species | huggingface.co |
| waves by month | 12/12 months, mean 1.5 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 4.8 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** 
- visibility: yearly means of 25 / 44 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 44 m; guide says to 35 m

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site

## Roca Partida (Revillagigedo)

| Value | Preferred | From |
|---|---|---|
| position | 18.9972, -112.0650 | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 25.9 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 53.3 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 25 observations | api.inaturalist.org |
| species | 26 | api.inaturalist.org |
| animal sizes and depth ranges | 24 species | huggingface.co |
| waves by month | 12/12 months, mean 2.0 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 5.0 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 6.2 days a year | www.ncei.noaa.gov |

**Missing:** maximum depth, charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Farne Islands

| Value | Preferred | From |
|---|---|---|
| position | 55.6220, -1.6280 (approximate) | en.wikipedia.org |
| maximum depth | 20 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 10.3 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 11/12 months, mean 9.1 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 543 observations | api.inaturalist.org |
| species | 86 | api.inaturalist.org |
| plants (kelp) | 1 | api.inaturalist.org |
| animal sizes and depth ranges | 72 species | huggingface.co |
| waves by month | 12/12 months, mean 1.3 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 7.0 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes.

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Hanifaru Bay

| Value | Preferred | From |
|---|---|---|
| position | 5.1740, 73.1442 (approximate) | www.openstreetmap.org |
| maximum depth | 15 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 29.1 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 22.1 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 7 observations | api.inaturalist.org |
| species | 26 | api.inaturalist.org |
| animal sizes and depth ranges | 26 species | huggingface.co |
| waves by month | 12/12 months, mean 1.1 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 4.9 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Maaya Thila

| Value | Preferred | From |
|---|---|---|
| position | 4.0914, 72.8620 | raw.githubusercontent.com |
| maximum depth | 30 m | correction |
| description | yes | raw.githubusercontent.com |
| temperature by month | 12/12 months, mean 29.2 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 21.8 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 289 observations | api.inaturalist.org |
| species | 159 | api.inaturalist.org |
| animal sizes and depth ranges | 142 species | huggingface.co |
| waves by month | 12/12 months, mean 1.0 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 4.8 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- Wikipedia: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Manta Reef (Tofo)

| Value | Preferred | From |
|---|---|---|
| position | -23.9813, 35.5228 | www.openstreetmap.org |
| maximum depth | 32 m | correction |
| temperature by month | 12/12 months, mean 26.0 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 23.3 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 32 observations | api.inaturalist.org |
| species | 35 | api.inaturalist.org |
| animal sizes and depth ranges | 32 species | huggingface.co |
| waves by month | 12/12 months, mean 1.6 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 6.3 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.5 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), description, hazards, season notes, plants (kelp).

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikipedia: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Aliwal Shoal

| Value | Preferred | From |
|---|---|---|
| position | -30.2669, 30.8872 (approximate) | en.wikipedia.org |
| maximum depth | 27 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 23.5 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 20.3 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 1955 observations | api.inaturalist.org |
| species | 214 | api.inaturalist.org |
| animal sizes and depth ranges | 198 species | huggingface.co |
| waves by month | 12/12 months, mean 2.3 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 6.6 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Two Mile Reef (Sodwana Bay)

| Value | Preferred | From |
|---|---|---|
| position | -27.5333, 32.6833 (approximate) | en.wikipedia.org |
| maximum depth | 18 m | correction |
| description | yes | en.wikivoyage.org |
| temperature by month | 12/12 months, mean 24.9 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 33.6 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 1729 observations | api.inaturalist.org |
| species | 234 | api.inaturalist.org |
| animal sizes and depth ranges | 221 species | huggingface.co |
| waves by month | 12/12 months, mean 1.9 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 6.0 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.1 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikipedia: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Koh Bon

| Value | Preferred | From |
|---|---|---|
| position | 8.8484, 97.8223 | correction |
| maximum depth | 40 m | correction |
| temperature by month | 12/12 months, mean 29.4 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 22.0 m | guess |
| species | 15 | api.inaturalist.org |
| animal sizes and depth ranges | 15 species | huggingface.co |
| waves by month | 12/12 months, mean 0.6 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 4.5 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.1 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), description, hazards, season notes, sightings by month, plants (kelp).

**Sources disagree:** 
- visibility: yearly means of 22 / 39 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 39 m; guide says 15 to 30 m

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikipedia: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Chumphon Pinnacle (Koh Tao)

| Value | Preferred | From |
|---|---|---|
| position | 10.1719, 99.7783 | raw.githubusercontent.com |
| maximum depth | 36 m | correction |
| temperature by month | 12/12 months, mean 29.3 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 33.6 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 174 observations | api.inaturalist.org |
| species | 70 | api.inaturalist.org |
| animal sizes and depth ranges | 61 species | huggingface.co |
| waves by month | 12/12 months, mean 0.6 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 4.7 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), description, hazards, season notes, plants (kelp).

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- Wikipedia: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Crystal Bay (Nusa Penida)

| Value | Preferred | From |
|---|---|---|
| position | -8.7155, 115.4575 (approximate) | www.openstreetmap.org |
| maximum depth | 35 m | correction |
| temperature by month | 12/12 months, mean 28.6 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 30.5 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 1854 observations | api.inaturalist.org |
| species | 233 | api.inaturalist.org |
| animal sizes and depth ranges | 223 species | huggingface.co |
| waves by month | 12/12 months, mean 1.8 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 4.5 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), description, hazards, season notes, plants (kelp).

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikipedia: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Batu Bolong (Komodo)

| Value | Preferred | From |
|---|---|---|
| position | -8.5370, 119.6136 | raw.githubusercontent.com |
| maximum depth | 40 m | correction |
| temperature by month | 12/12 months, mean 28.8 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 27.1 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 506 observations | api.inaturalist.org |
| species | 238 | api.inaturalist.org |
| animal sizes and depth ranges | 226 species | huggingface.co |
| waves by month | 12/12 months, mean 0.8 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 3.0 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.1 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), description, hazards, season notes, plants (kelp).

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- Wikipedia: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Cape Kri (Raja Ampat)

| Value | Preferred | From |
|---|---|---|
| position | -0.5563, 130.6915 | raw.githubusercontent.com |
| maximum depth | 40 m | correction |
| description | yes | raw.githubusercontent.com |
| temperature by month | 12/12 months, mean 29.6 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 3/12 months, mean 26.5 m | geoserver-portal.aodn.org.au |
| sightings by month | 735 observations | api.inaturalist.org |
| species | 460 | api.inaturalist.org, geoserver-portal.aodn.org.au |
| animal sizes and depth ranges | 444 species | huggingface.co |
| waves by month | the same every month, 0.1 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 3.9 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- Wikipedia: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site

## Lembeh Strait

| Value | Preferred | From |
|---|---|---|
| position | 1.4497, 125.2218 (approximate) | en.wikipedia.org |
| maximum depth | 30 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 29.2 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 10.0 m | guess |
| values of separate wrecks | NAD LEMBEH | raw.githubusercontent.com, codeload.github.com |
| sightings by month | 35525 observations | api.inaturalist.org |
| species | 239 | api.inaturalist.org |
| animal sizes and depth ranges | 213 species | huggingface.co |
| waves by month | 12/12 months, mean 0.8 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 3.7 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** 
- visibility: yearly means of 10 / 32 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 32 m; guide says 5 to 15 m

**Sources with no data:**
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Tubbataha Reefs

| Value | Preferred | From |
|---|---|---|
| position | 8.9533, 119.8675 (approximate) | en.wikipedia.org |
| maximum depth | 40 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 29.3 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 13.4 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 1930 observations | api.inaturalist.org |
| species | 210 | api.inaturalist.org |
| animal sizes and depth ranges | 208 species | huggingface.co |
| waves by month | 12/12 months, mean 0.7 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 4.9 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.3 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Kimud and Monad Shoals (Malapascua)

| Value | Preferred | From |
|---|---|---|
| position | 11.3134, 124.1947 (approximate) | www.openstreetmap.org |
| temperature by month | 12/12 months, mean 29.2 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 29.6 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| values of separate wrecks | KIMUD SHOAL, MONAD SHOAL, MONAD SHOEL | correction, raw.githubusercontent.com, codeload.github.com, www.openstreetmap.org |
| sightings by month | 953 observations | api.inaturalist.org |
| species | 222 | api.inaturalist.org |
| animal sizes and depth ranges | 212 species | huggingface.co |
| waves by month | 12/12 months, mean 0.3 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 5.3 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 1.7 days a year | www.ncei.noaa.gov |

**Missing:** maximum depth, charted seabed depth (approximate), description, hazards, season notes, plants (kelp).

**Sources disagree:** 
- MONAD SHOAL max depth: 30 / 50 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- Monad Shoal maximum depth 50 m; guide says shark dives at 30 m or more

**Sources with no data:**
- Wikipedia: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## German Channel

| Value | Preferred | From |
|---|---|---|
| position | 7.1272, 134.2842 | en.wikipedia.org |
| maximum depth | 40 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 29.6 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 18.0 m | guess |
| sightings by month | 357 observations | api.inaturalist.org |
| species | 220 | api.inaturalist.org |
| animal sizes and depth ranges | 206 species | huggingface.co |
| waves by month | 12/12 months, mean 1.2 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 5.2 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.5 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** 
- visibility: yearly means of 18 / 7 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 7 m; guide says average about 18 m

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Cod Hole (Ribbon Reefs)

| Value | Preferred | From |
|---|---|---|
| position | -14.6637, 145.6635 | raw.githubusercontent.com |
| maximum depth | 30 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 27.7 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 23.9 m | geoserver-portal.aodn.org.au, gaps guessed |
| sightings by month | 540 observations | api.inaturalist.org |
| species | 323 | api.inaturalist.org, geoserver-portal.aodn.org.au |
| animal sizes and depth ranges | 318 species | huggingface.co |
| waves by month | 12/12 months, mean 1.6 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 7.9 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 1.3 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** 
- visibility: yearly means of 25 / 22 / 11 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 11 m; guide says 15 to 40 m

**Sources with no data:**
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site

## Navy Pier (Exmouth)

| Value | Preferred | From |
|---|---|---|
| position | -21.8164, 114.1915 | correction |
| maximum depth | 14 m | correction |
| temperature by month | 12/12 months, mean 25.6 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 8.0 m | guess |
| sightings by month | 1067 observations | api.inaturalist.org |
| species | 220 | api.inaturalist.org |
| animal sizes and depth ranges | 201 species | huggingface.co |
| waves by month | 12/12 months, mean 1.1 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 6.5 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 1.0 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), description, hazards, season notes, plants (kelp).

**Sources disagree:** 
- visibility: yearly means of 8 / 16 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 16 m; guide says 5 to 10 m; 7 to 12 m

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikipedia: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Tiputa Pass (Rangiroa)

| Value | Preferred | From |
|---|---|---|
| position | -14.9730, -147.6290 | correction |
| maximum depth | 46 m | correction |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 28.2 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 27.0 m | guess |
| sightings by month | 1266 observations | api.inaturalist.org |
| species | 217 | api.inaturalist.org |
| animal sizes and depth ranges | 213 species | huggingface.co |
| waves by month | 12/12 months, mean 1.2 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 6.4 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.1 days a year | www.ncei.noaa.gov |

**Missing:** charted seabed depth (approximate), hazards, season notes, plants (kelp).

**Sources disagree:** 
- visibility: yearly means of 27 / 54 m

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): 
- satellite visibility, mean 54 m; guide says 15 to 40 m

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Beqa Lagoon

| Value | Preferred | From |
|---|---|---|
| position | -18.4000, 178.1333 (approximate) | en.wikipedia.org |
| description | yes | en.wikipedia.org |
| temperature by month | 12/12 months, mean 27.6 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 12/12 months, mean 24.3 m (satellite estimate) | oceanwatch.pifsc.noaa.gov |
| sightings by month | 4689 observations | api.inaturalist.org |
| species | 228 | api.inaturalist.org |
| plants (kelp) | 1 | api.inaturalist.org |
| animal sizes and depth ranges | 221 species | huggingface.co |
| waves by month | 12/12 months, mean 1.2 m | pae-paha.pacioos.hawaii.edu |
| wind by month | 12/12 months, mean 5.7 m/s | oceanwatch.pifsc.noaa.gov |
| tropical storms by month | 0.8 days a year | www.ncei.noaa.gov |

**Missing:** maximum depth, charted seabed depth (approximate), hazards, season notes.

**Sources disagree:** no conflict found by the automatic check.

**Differs from guide pages, checked by hand** (docs/catalogue-handcheck.md): nothing recorded.

**Sources with no data:**
- dive-sites-open: nothing for this site
- opendiving-commons: nothing for this site
- Wikivoyage: nothing for this site
- UKHO wrecks (EMODnet): nothing for this site
- Reef Life Survey: nothing for this site

## Region: Red Sea

Listed sites: ss-thistlegorm, ras-mohammed, blue-hole-dahab, brother-islands, shaab-rumi.

| Value | Preferred | From |
|---|---|---|
| where it is | The Red Sea coasts of Egypt and Sudan, with Ras Mohammed, Dahab, the offshore Brothers islands and the Sudanese reefs: warm, clear, desert-bordered water. | guess |
| temperature by month | by site, yearly means 24.8 to 29.1 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 25.0 m | guess |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 25 | listed sites |

**Missing:** waves by month.

**Sites differ widely:** temperature by month: by site, yearly means 24.8 to 29.1 °C.

## Region: Caribbean and Mexico

Listed sites: great-blue-hole, palancar-gardens, cenote-dos-ojos, 1000-steps, bloody-bay-wall.

| Value | Preferred | From |
|---|---|---|
| where it is | The western Caribbean (Cozumel, Belize, Cayman, Bonaire) and the Yucatan cenotes. | guess |
| temperature by month | 12/12 months, mean 28.4 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 25.0 m | guess |
| waves by month | 12/12 months, mean 1.2 m | pae-paha.pacioos.hawaii.edu |
| tropical storms by month | 0.9 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 40 | listed sites |

**Missing:** nothing.

**Sites differ widely:** no.

## Region: Florida

Listed sites: uss-spiegel-grove, uss-oriskany.

| Value | Preferred | From |
|---|---|---|
| where it is | Wrecks sunk as artificial reefs in the Florida Keys and off Pensacola in the Panhandle. | guess |
| temperature by month | 12/12 months, mean 26.1 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 5/12 months, mean 21.0 m | guess |
| waves by month | 12/12 months, mean 0.8 m | pae-paha.pacioos.hawaii.edu |
| tropical storms by month | 1.0 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 14 | listed sites |

**Missing:** nothing.

**Sites differ widely:** no.

## Region: California

Listed sites: whalers-cove, casino-point, monterey-breakwater.

| Value | Preferred | From |
|---|---|---|
| where it is | Southern and central California: kelp forest and rocky reef at Catalina Island and Monterey. | guess |
| temperature by month | by site, yearly means 13.1 to 17.6 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 10.0 m | guess |
| waves by month | 12/12 months, mean 1.4 m | pae-paha.pacioos.hawaii.edu |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 40 | listed sites |

**Missing:** nothing.

**Sites differ widely:** temperature by month: by site, yearly means 13.1 to 17.6 °C.

## Region: Eastern Pacific

Listed sites: darwin-arch, cocos-bajo-alcyone, roca-partida.

| Value | Preferred | From |
|---|---|---|
| where it is | Oceanic islands of the eastern Pacific: Galapagos, Cocos and the Revillagigedo (Socorro) group. | guess |
| temperature by month | 12/12 months, mean 26.8 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 18.0 m | guess |
| waves by month | 12/12 months, mean 1.7 m | pae-paha.pacioos.hawaii.edu |
| tropical storms by month | 2.0 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 35 | listed sites |

**Missing:** nothing.

**Sites differ widely:** no.

## Region: Mediterranean

Listed sites: um-el-faroud, zenobia, donator.

| Value | Preferred | From |
|---|---|---|
| where it is | Malta, Cyprus and the south coast of France, mostly wreck diving. | guess |
| temperature by month | 12/12 months, mean 20.9 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 25.0 m | guess |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 25 | listed sites |

**Missing:** waves by month.

**Sites differ widely:** no.

## Region: UK and Ireland

Listed sites: scapa-flow, james-eagan-layne, farne-islands.

| Value | Preferred | From |
|---|---|---|
| where it is | Cold-water diving around Britain: the Channel, the Farne Islands and Scapa Flow in Orkney. | guess |
| temperature by month | 12/12 months, mean 11.3 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 10.0 m | guess |
| waves by month | 12/12 months, mean 1.3 m | pae-paha.pacioos.hawaii.edu |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 25 | listed sites |

**Missing:** nothing.

**Sites differ widely:** no.

## Region: Maldives

Listed sites: hanifaru-bay, maaya-thila.

| Value | Preferred | From |
|---|---|---|
| where it is | The atolls of the Maldives, thilas, channels and manta aggregation bays. | guess |
| temperature by month | 12/12 months, mean 29.2 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 20.0 m | guess |
| waves by month | 12/12 months, mean 1.1 m | pae-paha.pacioos.hawaii.edu |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 25 | listed sites |

**Missing:** nothing.

**Sites differ widely:** no.

## Region: East Africa and the Indian Ocean

Listed sites: sas-pietermaritzburg, manta-reef-tofo, aliwal-shoal, sodwana-two-mile-reef.

| Value | Preferred | From |
|---|---|---|
| where it is | The south-western Indian Ocean coast: Aliwal Shoal and Sodwana Bay in South Africa and Tofo in Mozambique. | guess |
| temperature by month | by site, yearly means 16.3 to 26.0 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 18.0 m | guess |
| waves by month | 12/12 months, mean 2.2 m | pae-paha.pacioos.hawaii.edu |
| tropical storms by month | 0.2 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 44 | listed sites |

**Missing:** nothing.

**Sites differ widely:** temperature by month: by site, yearly means 16.3 to 26.0 °C.

## Region: Thailand

Listed sites: richelieu-rock, koh-bon, chumphon-pinnacle.

| Value | Preferred | From |
|---|---|---|
| where it is | The Andaman Sea islands (Similans and Richelieu Rock) and Koh Tao in the Gulf of Thailand. | guess |
| temperature by month | 12/12 months, mean 29.3 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 20.0 m | guess |
| waves by month | 12/12 months, mean 0.6 m | pae-paha.pacioos.hawaii.edu |
| tropical storms by month | 0.1 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 25 | listed sites |

**Missing:** nothing.

**Sites differ widely:** no.

## Region: Indonesia

Listed sites: usat-liberty, crystal-bay, batu-bolong, cape-kri, lembeh-strait.

| Value | Preferred | From |
|---|---|---|
| where it is | Bali, Nusa Penida, Komodo, Sulawesi and Raja Ampat, on and around the Coral Triangle. | guess |
| temperature by month | 12/12 months, mean 29.1 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 20.0 m | guess |
| waves by month | by site, yearly means 0.1 to 1.8 m | pae-paha.pacioos.hawaii.edu |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 45 | listed sites |

**Missing:** nothing.

**Sites differ widely:** waves by month: by site, yearly means 0.1 to 1.8 m.

## Region: Philippines

Listed sites: tubbataha-reefs, malapascua-shoals.

| Value | Preferred | From |
|---|---|---|
| where it is | The Visayas and the offshore Tubbataha atolls in the Sulu Sea. | guess |
| temperature by month | 12/12 months, mean 29.3 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | 4/12 months, mean 25.0 m | guess |
| waves by month | 12/12 months, mean 0.5 m | pae-paha.pacioos.hawaii.edu |
| tropical storms by month | 1.0 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 25 | listed sites |

**Missing:** nothing.

**Sites differ widely:** no.

## Region: Micronesia

Listed sites: blue-corner, fujikawa-maru, german-channel.

| Value | Preferred | From |
|---|---|---|
| where it is | Palau and Chuuk (Truk) Lagoon in the western Pacific: reef channels and wartime wrecks. | guess |
| temperature by month | 12/12 months, mean 29.6 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 25.0 m | guess |
| waves by month | 12/12 months, mean 1.3 m | pae-paha.pacioos.hawaii.edu |
| tropical storms by month | 0.5 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 25 | listed sites |

**Missing:** nothing.

**Sites differ widely:** no.

## Region: Australia

Listed sites: ss-yongala, cod-hole, exmouth-navy-pier.

| Value | Preferred | From |
|---|---|---|
| where it is | The Great Barrier Reef and its wrecks, Ningaloo in Western Australia, and the Navy Pier at Exmouth. | guess |
| temperature by month | 12/12 months, mean 26.6 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 15.0 m | guess |
| waves by month | 12/12 months, mean 1.1 m | pae-paha.pacioos.hawaii.edu |
| tropical storms by month | 1.0 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 48 | listed sites |

**Missing:** nothing.

**Sites differ widely:** no.

## Region: South Pacific

Listed sites: poor-knights, ss-president-coolidge, tiputa-pass, beqa-lagoon.

| Value | Preferred | From |
|---|---|---|
| where it is | French Polynesia, Fiji, Vanuatu and the Poor Knights Islands of New Zealand. | guess |
| temperature by month | by site, yearly means 18.6 to 28.6 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 25.0 m | guess |
| waves by month | 12/12 months, mean 1.1 m | pae-paha.pacioos.hawaii.edu |
| tropical storms by month | 0.7 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 50 | listed sites |

**Missing:** nothing.

**Sites differ widely:** temperature by month: by site, yearly means 18.6 to 28.6 °C.

## Region: Iceland

Listed sites: silfra.

| Value | Preferred | From |
|---|---|---|
| where it is | The Silfra fissure, a fresh-water site in Thingvellir National Park. | guess |
| temperature by month | the same every month, 3.0 °C | by hand |
| visibility by month | the same every month, 100.0 m | by hand |
| season notes | yes | by hand |
| typical species | 3 | listed sites |

**Missing:** nothing.

**Does not apply (fresh water):** waves by month, tropical storms by month.

**Sites differ widely:** no.

## Region: Malaysia

Listed sites: sipadan.

| Value | Preferred | From |
|---|---|---|
| where it is | Sipadan, an island in the Celebes Sea off Sabah, Malaysian Borneo. | guess |
| temperature by month | 12/12 months, mean 29.5 °C | pae-paha.pacioos.hawaii.edu |
| visibility by month | the same every month, 22.0 m | guess |
| waves by month | 12/12 months, mean 0.4 m | pae-paha.pacioos.hawaii.edu |
| tropical storms by month | 0.0 days a year | www.ncei.noaa.gov |
| season notes | yes | by hand |
| typical species | 25 | listed sites |

**Missing:** nothing.

**Sites differ widely:** no.
