# Credits for the dive site catalogue

Each value in `catalogue/` names its source, licence and retrieval date. Files of different licence groups are
separate and must stay separate: ODbL records are not merged with CC BY-SA or CC BY-NC values.

| File | Source | Wording to show | Licence |
|---|---|---|---|
| `odbl.json` | dive-sites-open (raw.githubusercontent.com) | © OpenStreetMap contributors (https://www.openstreetmap.org/copyright); data from dive-sites-open | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), contents under [DbCL 1.0](https://opendatacommons.org/licenses/dbcl/1-0/) |
| `odbl.json`, `open.json` | OpenDiving Commons (codeload.github.com) | © OpenStreetMap contributors; data from OpenDiving Commons | ODbL 1.0, or CC0 1.0 for the records marked so |
| `cc-by-sa.json` | English Wikipedia (en.wikipedia.org) | Text from Wikipedia, by its contributors; the article is linked as the source. Shortened to its first paragraph. | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `cc-by-sa.json` | English Wikipedia coordinates of an area (en.wikipedia.org) | Coordinates from Wikipedia; approximate, of the area and not of a dive | CC BY-SA 4.0 |
| `odbl.json` | OpenStreetMap objects (www.openstreetmap.org) | © OpenStreetMap contributors (https://www.openstreetmap.org/copyright) | ODbL 1.0 |
| `cc-by-sa.json` | Wikivoyage (en.wikivoyage.org) | Text from Wikivoyage, by its contributors; the page is linked as the source. Shortened. | CC BY-SA 4.0 |
| `cc-by.json` | UK Hydrographic Office wrecks through EMODnet Human Activities (ows.emodnet-humanactivities.eu) | Wreck data from the UK Hydrographic Office, made available by EMODnet Human Activities. Not to be used for navigation. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), as stated on the layer's metadata record |
| `cc-by.json` | Reef Life Survey through the Australian Ocean Data Network (geoserver-portal.aodn.org.au) | Data sourced from Australia's Integrated Marine Observing System (IMOS), enabled by the National Collaborative Research Infrastructure Strategy (NCRIS). Reef Life Survey data were collected by Reef Life Survey divers. | CC BY 4.0 |
| `cc-by-nc.json` | iNaturalist observers (api.inaturalist.org); counts of CC0, CC BY and CC BY-NC observations only | Observation counts from iNaturalist (https://www.inaturalist.org) and its observers. Non-commercial use only. | [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) |
| `cc-by-nc.json` | FishBase and SeaLifeBase, parquet copy (huggingface.co/datasets/cboettig/fishbase, v23.05) | Froese, R. and D. Pauly (eds), FishBase, https://www.fishbase.org; Palomares, M.L.D. and D. Pauly (eds), SeaLifeBase, https://www.sealifebase.org | CC BY-NC 4.0 |
| `open.json` | NOAA Coral Reef Watch, served by PacIOOS (pae-paha.pacioos.hawaii.edu) | NOAA Coral Reef Watch | Public domain |
| `open.json` | ESA Ocean Colour CCI, served by NOAA OceanWatch (oceanwatch.pifsc.noaa.gov) | The European Space Agency (ESA) Climate Change Initiative (CCI) Ocean Colour data are developed and produced through funding and resources from ESA, Copernicus Climate Change Service (C3S) and the NERC EO Data Analysis and AI Service (NEODAAS). | ESA CCI data policy: free and open access |
| `open.json` | WaveWatch III, served by PacIOOS | WaveWatch III global wave model, via the Pacific Islands Ocean Observing System (PacIOOS), funded through NOAA. Not for legal use; may contain inaccuracies. | Free to use and redistribute |
| `open.json` | CCMP winds, served by NOAA OceanWatch | Cross-Calibrated Multi-Platform (CCMP) wind vector analysis, Remote Sensing Systems, https://www.remss.com | Public use with citation |
| `open.json` | IBTrACS (www.ncei.noaa.gov) | Knapp, K. R., et al. (2010), The International Best Track Archive for Climate Stewardship (IBTrACS), Bull. Amer. Meteor. Soc., 91, 363-376; NOAA NCEI | No formal licence stated |
| `species/`, `sites/` | Fishes of Australia (fishesofaustralia.net.au), for the colours and markings of the species whose site entry names it | Bray, D.J. and Gomon, M.F. (eds), Fishes of Australia, Museums Victoria and OzFishNet, https://fishesofaustralia.net.au | CC BY 4.0 |
| `corrections.json` | Dive guides and reference pages, linked by each value | Facts read from the linked page; none of its text or drawings is copied | Not applicable |
| `public/atlas-data/world.json` | Global Multi-Resolution Topography (GMRT) synthesis (gmrt.org) | Ryan, W. B. F. et al. (2009), Global Multi-Resolution Topography (GMRT) synthesis data set, Geochem. Geophys. Geosyst., 10, Q03014, doi:10.1029/2008GC002332. Data doi: 10.1594/IEDA.100001. Heavily smoothed into three soft bands; not for navigation. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/atlas-data/world.json` | Natural Earth coastline vector outline | Natural Earth (naturalearthdata.com) | Public domain |
| `src/atlas/buhlmann.ts` | Bühlmann ZH-L16C decompression model parameters | Bühlmann, A. A. (1995), Tauchmedizin (4th ed., Springer). Air, sea level, GF 100/100; simulated only, not for real diving. | Published scientific parameters |

Files under `regions/` are summed up from the site files above and keep their licence groups and these credits:
`open.json`, `cc-by.json` and `cc-by-nc.json` are derived, and `corrections.json` is hand-made.
