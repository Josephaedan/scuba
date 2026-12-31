# PROTOTYPE: how photorealistic can the dive look? (issue #134)

An exploration, never to be merged. `?photoreal=` takes a comma-separated set of
`water, light, surface, animals, camera`, or `all`, or `best`. Without it the dive renders as before.

- Sheets: `reef-sheet.jpg`, `wreck-sheet.jpg`, `fish-sheet.jpg`, `coral-sheet.jpg`; single renders in `renders/`.
- Cost: `measurements.md` (raw rows in `measurements.json`).
- All textures are generated in shaders. Nothing was downloaded into the build.

Photographs to compare with (linked, not copied):

- Reef: https://commons.wikimedia.org/wiki/File:Fan_(121297623).jpg (Similan Islands)
- Wreck: https://commons.wikimedia.org/wiki/File:Liberty-wreck1.JPG
- Fish: https://commons.wikimedia.org/wiki/File:Cierva_coral_(Cephalopholis_miniata),_mar_Rojo,_Egipto,_2023-04-15,_DD_04.jpg (Red Sea)
- Coral: https://commons.wikimedia.org/wiki/File:A_strikingly_pretty_red_Dendronephthya_at_Elphinstone_Reef,_Red_Sea,_Egypt_SCUBA.jpg (Red Sea)
