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

**Missing:** position, charted seabed depth (approximate), hazards, season notes.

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
| temperature by month | 12/12 months, mean 3.0 °C | correction |
| visibility by month | 12/12 months, mean 100.0 m | correction |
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
| visibility by month | 12/12 months, mean 22.0 m | guess |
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

**Missing:** position, maximum depth, charted seabed depth (approximate), hazards, season notes.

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

**Missing:** position, maximum depth, charted seabed depth (approximate), hazards, season notes.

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
