# Richelieu Rock dive

A WebGPU dive over a reef described by a JSON configuration, written in TypeScript, paired with a Dive Atlas home page. Richelieu Rock is the default site. The build writes two pages in `dist/`: `index.html` (the Dive Atlas, no WebGPU required) and `dive.html` (the 3D WebGPU dive). Old links with `?site=` on `index.html` redirect to `dive.html` with all query options kept.

The atlas moves a little: soft light and faint animal shadows on the world map and on each site's map, a pulse where a dive starts, and a short zoom into a site, from its pin, the search or the Animals page. All of it stands still or is left out for visitors who ask for reduced motion, and rests in a hidden tab or out of view. On a site's map the shadow is of an animal recorded at that site, or a small school of fish.

**Not for dive planning or real diving.** Parts of the reef shapes are guessed, not surveyed. Fish positions are random. The dive computer's no-stop time is simulated with Bühlmann ZH-L16C (1995, air). Do not use this to plan a dive.

The original single-file version is kept as `richelieu-rock.html`. It is the comparison baseline.

## Requirements

- Node.js. The project was built and tested with Node 26.
- Google Chrome or Microsoft Edge, with WebGPU on.
- A GPU that supports WebGPU.

## Build, run and test

```sh
npm install          # once
npm run dev          # development server, with reload
npm run build        # writes dist/index.html (atlas) and dist/dive.html (dive)
npm run atlas:data   # rebuilds compact public/atlas-data/*.json from sites/ and catalogue/
npm run typecheck    # TypeScript check, no output files
npm run schema       # rewrites schema/*.json after a change to the site or species definition
npm test             # builds, then runs the browser tests in Chrome and Edge
```

To run the demo, open `dist/index.html` in Chrome or Edge. You can also open it straight from the file system.

`npm test` drives the built file in real Chrome, with every test, and in Microsoft Edge, with the dive test only. The tests press real keys, click the canvas and take screenshots. They fail on any script error, any GPU error or any extra network request. Screenshots go to `test-output/captures/`.

Keep the suite quick. It should take no more than 10 minutes.

- A test of how things move or what is said uses `openFast()`, which draws nothing and runs the dive's clock as fast as it can. Wait in it with `pass()`.
- Only a test that looks at a picture, or reads from the graphics card, uses `openDive()`. Three of these run at once (`tests/card.ts`; `CARD_TESTS` changes that), beside the others.
- Check what differs only in data, such as one coral from the next, without a browser, and open a dive for an example or two.

`npm run test:nocard` leaves out the tests that draw and runs the rest on the processor, for when something else has the graphics card. It keeps about eight cores busy.

To test another build of the demo, set the environment variable `RR_URL` to its address before running `npm test`.

The equivalence check compares a build with the original file. It is not part of `npm test`:

```sh
npm run equivalence -- --out test-output/equivalence
```

The original has only its own 22 species, so the build is given a bundle of those alone, with the record counts the original shows (`scripts/prototype-records.json`). The check also compares the species list and reads back the painted skin, normal and fin textures, which must be identical. The one shader it does not compare as text is `skins`, because the build makes it from species entries; the textures it paints are compared instead.

It runs both pages on a synthetic clock: an init script replaces `performance.now` and `requestAnimationFrame`, so each frame advances exactly 1000 / 60 ms. It then runs a fixed 180 frames and compares the CPU state (build statistics, fish positions, school centres, terrain samples, every buffer and texture upload hashed) and the shader text of each module. It also compares three screenshot pairs with a noise floor: the original is rendered twice, and the candidate is compared with the original. The report prints the maximum channel difference and the percentage of differing pixels for each pair. Use `--original` and `--candidate` to pick the two files.

All growth is deliberately unlike the prototype's now, so the check is no longer exact for it. It still requires, exactly: terrain, fish, the diver, and the place, size, turn and light of every piece of the prototype's growth; the colour and flex it gave anemones, hard coral, sun coral and turf; and every upload and shader module of the prototype apart from its seven growth meshes and its growth shader (`coral`, printed as `EXEMPT`). It does not compare growth meshes, textures, shaders, colour forms or instance rows, and it leaves the count of added pieces out of the build statistics line. To read the prototype's growth list, the script runs a copy of it that also puts the list on `window`.

It also runs a scripted swim: a fixed sequence of held keys that takes the diver along the reef wall. Every 10 frames it compares the diver, the other divers and each individual fish, and at the end every schooling fish (read back from the GPU), the uploads and a screenshot. To check a change against the build before it, keep a copy of that `dist/index.html` and pass it as `--original`.

**The ground looks different on purpose** (see Surfaces), so one thing is not compared: the `terrain` shader, and the new shaders that paint its materials (labels beginning `surfaces`). They are printed as `EXEMPT`. The materials are painted on the GPU, so they add no uploads, and every other shader, upload and state is compared as before. The screenshot pairs differ wherever the ground shows.

Three more comparisons are looser than "identical", because of the terrain query:

- **The light beams:** the build steps them more finely than the prototype, so that they show no dot pattern. The lines that do it are taken out of the `post` shader on both sides before it is compared, and the screenshot pairs differ a little wherever there are beams.
- **Shader text:** the terrain lookup is removed from both sides first (the appended query in the build; the lines that read the distance texture in the prototype). Every other character of every module must match.
- **Terrain samples:** 199 of the 200 points are inside the prototype's grid and must match exactly. The one above it is printed, not compared: the prototype repeated its top layer there, and the query now gives the real distance.

`npm run fps` compares the frame rate of the two at 2560 × 1440, then measures the USAT Liberty site. Close other programs that use the GPU first. `npm run fps -- --original <file>` compares with another build.

## Final check

The check of every published site (all of `sites/` but `minimal` and `piece-garden`), apart from `npm test`:

```sh
npm run final-check                          # every site, then the checks made once
npm run final-check -- --site usat-liberty   # one site (repeat, or separate with commas)
npm run final-check -- --once                # switching between sites, and the equivalence check
npm run final-check -- --report              # write the report again from what is there
```

It builds, then writes `report.md`, `report.json` and pictures to `.t3/kept-test-output/scuba/final-check` in your home folder, or to `--out <folder>`. Runs add to what the folder holds, so a long check can be split; results of an older commit are named as such. A site takes 3 to 6 minutes, and `--once` about 7. Frame rates and load times count only with nothing else using the graphics card. The exit code says whether the check ran through, not whether the sites passed: read the report.

Each site is loaded in every time slot, loaded twice to compare terrain and growth, timed at its start and at the slow views in `tests/final-check/slow-views.json`, and swum by an autopilot that sets the diver's speed (it does not press keys or kick): along every route through a wreck, past the boundary four ways, round the wreck and round the site; on a wreck site the last three keep above the masts. Where a beach stops the diver, that is as it should be if they can swim back out; the check then swims into the shallows and notes how far they stay above the seabed.

## Terrain query

Everything that needs to know where the rock is asks `src/terrain/field.ts`: `distance(p)` (metres from rock or floor, negative inside), `gradient(p)` (the way out) and `floorHeight(x, z)`. It works at any position. The diver, the other divers, the fish, the species labels, growth placement and the reef mesh use it on the CPU. The schools and the torch shadows use its WGSL form, `terrainDistance(p)`, which is appended to their shaders.

Around the centre, a block 116 m square from 37 m down to 2.4 m down is sampled every 0.45 m when the reef is built, and the answer is interpolated from it. Beyond the block, including above it, the answer is worked out from the site's own shapes. In the first 2 m outside, the two are blended, so there is no step at the edge. Callers cannot tell which answer they got.

The reef mesh is still shaded from the block alone, as the prototype did it, so that the terrain is unchanged.

## Terrain as you swim

The diver is not stopped at the site's `boundary`. Past it the display asks them to turn back (not with `display: "off"`, and not while it is hidden), and the seabed goes on for as far as they care to swim.

The one thing that does stop them is a beach (`src/swim/shore.ts`). The diver is held at least 0.8 m down, so where the floor comes within 1.25 m of the surface they are slowed to a stop and told that the water is too shallow. Only the part of their way that climbs is taken from them: they slide along the shore and can always turn round. It reads the floor's height alone, so it works at any beach. In water under 1.8 m deep the diver also comes closer to the floor than elsewhere, down to 0.4 m.

**Near rock** (`src/terrain/reef-chunks.ts`, `src/shaders/detail.ts`). The reef mesh is built once, at load, from the 0.45 m grid: growth and fish are placed on its points, so it must not change. Its triangles are sorted into 6 m chunks. Each frame the chunks in view are split by distance, into 16 within 10 m and into 4 within 20 m, and the vertex shader gives the new points their shape: undercut ledges with overhangs, cracks and knobs. The shape fades with distance before each change of split, and a point the coarser split lacks slides onto its edge, so levels meet with no gap and nothing pops. Sand, and rock by the floor, are left flat.

**The fine shape is drawn, not queried.** The terrain query does not know it, so fish, divers and the torch behave as before. It was made shallow where that matters: it stands out from the queried surface by 0.06 m at most, far less than anything keeps from rock, and otherwise carves inwards, by up to about 0.7 m.

**Growth and animals on the shaped rock** (`src/terrain/seat.ts`). Growth is placed on the mesh's points, and the shape carves the rock from around them. At load the graphics card is asked once how far the rock moves under each piece; the piece moves with it, and sinks by up to 0.15 m towards the deepest rock under its rim. A piece that lies flat, such as an encrusting sponge, is raised towards the highest instead, or the rock would cover it. The shape is also held back at each piece's point, a little around the largest ones, and all the way where an animal lies or walks. Small animals are too small for any of it: where one creeps or hops, and under an anemone that has shrimps on it, the rock is drawn exactly as the mesh has it. Holding it back under every whole piece was not possible: growth covers nearly all of a wall, and no ledges would be left. So some gaps remain: about 1 in 10 of the wider corals and sponges, and 2 in 10 of the turf, have a rim more than 0.12 m off the rock, at most about 0.26 m. The raised flat pieces stand as far off at their lower edge.

**Beyond the sampled block** (`src/terrain/seabed.ts`) the seabed is made in 8 m tiles as the diver moves: 0.5 m cells near, 1 m from about 18 m and 2 m from about 36 m, morphing from one to the next. A tile is made finer 12 m before it must be and made coarser only well past, so that swimming to and fro rebuilds nothing. Tiles reach as far as can be seen, up to 96 m, where the ground fades into the water; tiles far behind are freed. A tile takes a fraction of a millisecond, so they are made on the main thread, a couple of milliseconds a frame. The reef mesh itself covers the block and is not unloaded.

**Wreck and slope sites** draw their own ground as before: the shaping of near rock, its chunks and the moving of growth are for reefs only. The seabed tiles replace the far sheet of sand outside the block, follow the slope, and are lit by light baked as the block's was.

**Outcrops** (`src/terrain/mounds.ts`) stand on the seabed at least 8 m past the boundary and never within 90 m of the centre. They are part of `floorHeight`, so the CPU and GPU queries, the diver and the mesh agree on them. They and their growth depend only on position: each tile has a random stream of its own, seeded by where it is, so leaving and returning gives the same seabed. The reef's own random stream is not touched.

**CPU and GPU agreement** (`tests/terrain.spec.ts` measures it on Richelieu Rock):

| Where                                                | GPU against CPU, stated tolerance      | Measured worst |
| ---------------------------------------------------- | -------------------------------------- | -------------- |
| More than 2 m beyond the block                       | 0.005 m                                | 0.0001 m       |
| Schools, inside the block and within 2 m of it       | 99 in 100 within 2.5 m, all within 4 m | 2.1 m, 3.5 m   |
| Torch shadows, inside the block and within 2 m of it | 99 in 100 within 2 m, all within 3 m   | 1.6 m, 2.1 m   |

The large figures inside the block are not rounding. The GPU reads a copy of the block at half resolution (0.9 m), as the prototype did: the schools take the nearest texel towards the block's corner, and the torch filters half a texel off. So the schools get the value of a point up to 0.9 m away on each axis, and the torch a blend of the eight samples around a point 0.45 m away on each axis. The test checks both, to within 2 mm and 2 cm. A wall thinner than about 1 m can be missed by either. The typical difference near rock is 0.5 m. This was kept on purpose, so that schools move and shadows fall exactly as before. A finer GPU lookup would change both.

A site with a wreck or a slope differs in three ways. Its block is fitted to the site rather than the fixed one above. The GPU gets every point of it (0.45 m), because half resolution misses a plate about 1 m thick: fish swim into it and the torch shines through it. And the torch's shadow ray takes shorter steps, more of them. `tests/wreck.spec.ts` checks that neither fish nor torchlight gets through the plating.

The GPU cannot use `vn` from the shaders for the roughness beyond the block: it is a different noise from the CPU's. The query rebuilds the CPU's noise table from the random seed instead.

## Surfaces

The rock, the sand and wrecks are covered with materials painted once, at load, by compute shaders: bare rock, coralline crust, turf algae, encrusting sponge, barnacles, oysters, sand with shell pieces, ship plating and rust. No image is downloaded or copied. They are two arrays of 768-pixel tiles with mipmaps (about 54 MB of graphics memory). `src/materials/` creates and releases them, `src/shaders/materials.ts` paints them, and `src/shaders/surfaces.ts` lays them on the ground: by world position from the sides a surface faces, one over another by height, placed by slope, depth, light and broad noise.

A site may choose what grows on its rock and its wrecks with `surfaces`. A site that says nothing gets Richelieu Rock's choice (`src/materials/presets.ts`). Each list is laid on in order:

```json
"surfaces": {
  "rock": [
    { "material": "coralline", "colour": [0.46, 0.11, 0.25] },
    { "material": "barnacles", "amount": 0.5 }
  ],
  "wreck": [{ "material": "oysters" }]
}
```

`material` is `turf`, `coralline`, `sponge`, `barnacles` or `oysters`. `amount` runs from 0 to 2 and `colour` is linear red, green and blue.

**Ship plating** is a WGSL function, `shipSurface(p, n, hull, edge, on)`: the position, the smooth normal, a coordinate along and round the hull in metres, and how close the point is to a plate edge or rail (0 to 1), and `on`, 0 where there is no plating and the result is not used. It returns albedo, slope and crevice shading. Every wreck is drawn with it (`terrainLayered` in `src/shaders/terrain.ts`), which adds a dull old-paint tone, crust in lumps that is thicker and paler on edges and upward faces, turf, the seams between strakes with a row of rivet heads along each, and rust weeping from them. Rivets fade out between 5 and 11 m. `surfaces=plating` in the address shows the bare function on the ground of any site.

**The natural look** (`"look": "natural"` in `surfaces`, so far Richelieu Rock and the Fujikawa Maru) replaces the painted rock and growth with something closer to photographs:

- **Rock and old steel** use scans of real rock faces from Poly Haven (CC0, `src/materials/scans/`), coloured by the shader in `src/shaders/natural.ts`. Near rock breaks into blocks of no set size instead of even ledges.
- **Growth stands in mixed patches** (`src/growth/stands.ts`), with bare rock between. Each patch has its own commonest kind, about a third of its pieces. The rest are other kinds, some of them from anywhere on the site, so no stretch belongs to one coral. Sizes run from about 10 cm to a few giants. Every choice comes from the place itself, so a site always grows the same way.
- **Boulder corals are plump, uneven lobes.** Real ones have pits and small even knobs. Those are left out on purpose: clusters of small holes or bumps are unpleasant for many people to look at. Keep to this when adding corals.
- **Corals seen small are drawn light** (`src/growth/lighter.ts`). Two further levels of detail, at most about 360 and 75 triangles, are made from each coral's own shape and chosen by how large it looks.
- **Far corals have their colour on the rock** (`src/terrain/coat.ts`). While the site loads, each point of the rock or hull takes the colours of the corals on it, which show from about 6 m away. The corals are still drawn until they are about four pixels high, and grow out of that colour from nothing. Do not shorten that range to save time: corals then visibly spring up.
- **The graphics card chooses which corals to draw** (`src/shaders/choose.ts`, `src/growth/choose.ts`). Every frame it goes through all placed pieces, about 100,000 on the wreck, and writes out those in the picture at the right level of detail. The page still adds the seabed's growth and whatever the magnified view looks at. The page has the same rules for its own pieces (`levelsAt` in `src/growth/render.ts`), so change both together: a test compares their counts.

## Loading

A dive at Richelieu Rock, with 127 species, is ready in about 6 s on a desktop with a fast graphics card. Most of that is the reef and the meshes, built in one unbroken run on the page's thread. Shaders compile beside it:

- The skin painters start first, before the terrain is built. There is one shader for every eight species, so that they compile side by side.
- The other pipelines start as soon as the terrain query is known, all with `createRenderPipelineAsync` or `createComputePipelineAsync`. A pipeline made in place compiles on the graphics process's one thread, and everything sent to the card after it waits.
- `buildScene` does not await. Bind groups need the finished pipelines, so `finish()` makes them, and `load()` resolves once everything is compiled and painted. Nothing is painted after that.

## Sites

Each site is one file, `sites/<id>.json`. The file name must match its `id`. All sites are built into the HTML file, and `?site=<id>` chooses one. The default is `richelieu-rock`. Under `npm run dev`, saving a site file reloads the page with the change. In a built file, run `npm run build` again.

The format is checked when the site loads. A wrong value is reported on the page with the name of the field. The format is published as [`schema/site.v1.schema.json`](schema/site.v1.schema.json). It is generated from `src/config/schema.ts`, which also gives the TypeScript types. A test fails if the two differ. Put `"$schema": "../schema/site.v1.schema.json"` in a site file to get completion in your editor. The published schema cannot state rules that compare two fields, such as "a crest is shallower than the sand". Loading checks those.

`sites/minimal.json` is the smallest useful configuration: `schemaVersion`, `id`, `name`, a sand depth and one pinnacle. A missing start point, macro rock or boundary is worked out from the rock, the same way on every visit.

Distances are in metres. `x` is east and `z` is south of the centre. Depths are positive numbers below the surface.

Any fact can have a `source`, or `"guess": true` if nobody knows it. In the Richelieu Rock file, "dive guides" means the general descriptions that the prototype was built from. No single guide is named.

What is drawn today:

- **Drawn:** every terrain piece (`pinnacle`, `wreck`, `wall`, `flat`, `channel`, `cave`, `overhang`, `sand`, one `bay` and one `slope`). Temperature, sighting records, season notes and visibility by month. The light and visibility of each time slot. Named landmarks and the macro rock. Every listed species, and the coral list's names and record counts on the labels. Soft corals and sea fans grow only if listed, matched by `id` (`dendronephthya`, `annella-mollis`, `anthogorgia-caerulea` and the others under Corals below). Everything else under [Corals, anemones, sponges and turf](#corals-anemones-sponges-and-turf) grows on every site, and is labelled when its `id` is listed, or a coral of its `kind`; what grows on a wreck is described under [Wrecks and slopes](#wrecks-and-slopes). Where growth goes does not depend on the list.
- **Accepted, not drawn yet:** vegetation.
- **Limits of the terrain grid, on a site with only pinnacles:** sand from 8 to 35 m, crests 3 m or deeper, and rock within 55 m of the centre. Roughness is added to the rock, so a shallow crest or rock near the edge can still be refused when the reef is built. So is a start point inside the rock.

The `species` list chooses which animals live at the site, and a site without one has none. Each item has an `id` from `species/`, and may give `records`, `abundance` (multiplies the number of animals in the entry, up to 10 times) and a `station`: the point where a school gathers, or the loop a cruising animal swims. Without a station the module picks a spot outside the rock. A site can list up to 256 species. If its schools are too big together, all of them are thinned and a message says so. The order of the list is the order fish are placed in, so changing it moves every fish. An item with `"stream": "own"` is placed and moved from a random stream of its own, so adding or removing it moves no other animal; every species added after the first 22 has it. An item may also give `size` (metres) and `depth` (`shallow` and `deep`, metres), which narrow where it is placed. A site with no anemones gets no anemonefish.

## Wrecks and slopes

A `wreck` piece is a ship built from data: where it lies, its heading, lean and trim, length, beam and hull depth, where it broke, how much has fallen in (for the whole ship, or for each section), its holes, and its named parts. An optional `form` gives the hull's own lines (deck and bottom widths, sheer, raised decks, stem, stern and bulwarks), which the Liberty takes from its builder's plans; a part marked `only: "as-built"` or `"wreck"` belongs to that state alone. A `slope` piece tilts the sand floor. A site with either sizes its terrain grid to fit, and needs no pinnacle. Parts thinner than the terrain grid can hold (frames, coamings, deck plates, walls with window openings, `girder` beams) are drawn as triangles of their own. `disclaimer` puts a line under the site's name, `waterColour` can be `blue` or, for a deep Mediterranean site, `azure`, and `growth` multiplies the amount of each kind of growth. On a wreck, `gorgonians` sets sea fans on its high parts, `looseCorals`, `without` and `moundTint` keep tropical growth off a temperate one, and `crustTone` drabs the hull's crust to the dark of a deep wreck. A species that schools may gather in further places (`alsoAt`), its fish shared between them.

A wreck grows its own way (`src/growth/wreck.ts`): turf, encrusting coral and sponge, hydroids, barrel and tube sponges, sea fans, black and whip corals on the faces that see the light, on rails and on the guns, muted toward olive and tan. Nothing grows into the 2.5 m a diver swims through, or over a hatch or doorway. No boulders or anemones stand on the ship.

`sites/usat-liberty.json` is the first such site. `npm run accuracy` measures the wreck as built and writes `docs/accuracy/usat-liberty.md`, which sets each size and depth beside the researched value and lists what is disputed, guessed or weak.

## Species

A species is a data entry, `species/<id>.json`, shared between sites. The ID is its common name in kebab-case. An entry names a family and gives the names, size, proportions, colours, body pattern, fin pattern, habitat and behaviour (on its own, or as a school). It holds numbers and names only, never shader code.

Each family is a class with the body shape, fins and way of moving its species share:

- `src/fish/families.ts`: `jack`, `snapper`, `clownfish`, `angelfish`, `pufferfish`, `boxfish`, `billfish`, `shark`, `grouper`, `barracuda`, `damselfish`, `lionfish`, `batfish`, `moorish-idol`, `moray`.
- `src/fish/reef-families.ts`: `butterflyfish`, `surgeonfish`, `wrasse`, `parrotfish`, `triggerfish` (also filefish), `goatfish`, `fusilier`, `squirrelfish` (also soldierfish), `cardinalfish`, `goby` (also blennies), `scorpionfish` (also stonefish), `anglerfish` (frogfish, with a lure), `pipefish` (also ghost pipefish), `porcupinefish`.
- `src/fish/creatures.ts`: `cuttlefish`, `octopus`, `urchin`, `sea-star`, `feather-star`, `sea-cucumber`, `sea-squirt`. They build their own meshes.
- `src/fish/bottom.ts`: `ray` (also skates and guitarfish; `proportions.outline` picks the disc: `kite`, `oval`, `whip`, `skate` or `guitar`), `brittle-star`, `lobster` (spiny lobster) and `jellyfish` (a small bell; `tall`, `canals`, `tentacles` and `trail` shape it). A ray lies on open sand and, if its behaviour is `crawl`, now and then swims to another patch; brittle stars and lobsters tuck themselves against rock; jellies hang in open water.
- `src/macro/`: `nudibranch`, `shrimp`, `mantis-shrimp`, `crab`, `snail` and `seahorse`, the small animals. Their meshes carry the colours of the entry's marks, with no skin textures; see [Small animals](#small-animals).

A family has one definition of the traits it accepts, in `src/species/schema.ts`, written with zod. It gives the check at run time, the TypeScript types and the published `schema/species.v1.schema.json`. The patterns are named, parameterised WGSL in `src/species/patterns.ts` and `fins.ts`; `marks` and `painted` describe an animal as a list of bars, stripes, spots and nets. Animals that do not only swim by beating a tail (rippling fins, arms, sitting on rock) are drawn by `src/shaders/animal.ts`.

**To add a species that fits a family**, copy a relative's file in `species/`, change it, and list its ID in the site file. No code is needed. A few shape options add what one outline cannot: `frills` (ragged flaps of skin) and `headDown` (how steeply a hovering animal hangs), `spiny` (a hawkfish's first dorsal fin, on `goby`), `forked` (a swallow tail, on `cardinalfish` and `damselfish`, for surfperches), `spikes` (how many short spines stand on the hide, and how long), `crown` (bushy feeding tentacles, on `sea-cucumber`) and, on urchins, `bands` (bare bands between the spines). `proportions` may give the body length, outlines, eye and mouth; anything left out comes from the family.

The module is given one bundle (`DiveBundle`, in `src/species/bundle.ts`): the site configuration, and the entries for the species it lists.

- A listed species with no entry, but with `family`, `name` and `scientificName` in the list, gets its family's generic look (`src/fish/looks/`) and the label "approximate appearance".
- A species with no known family, or an invalid entry, is named in a message on the screen and in a `notice` event. The dive still runs.
- A species recorded near a site but never at it is listed with `"nearbyOnly": true` and no `records`, and is labelled "Seen nearby, never recorded at this site". Only the big ocean animals are listed this way so far.
- A species with no records is labelled "Not in the records for this site".

The demo page makes the bundle from `sites/` and `species/`, in `src/demo/sites.ts`. On the demo page only, a script can set `window.__bundle` before the dive starts to give another. The tests use this. A host of the module passes its bundle to `load`.

## Big ocean animals

Whale sharks, scalloped hammerheads, bottlenose dolphins, oceanic and reef mantas, green and hawksbill turtles and marine iguanas are species like the others, with families of their own (`src/fish/giants.ts`: `whale-shark`, `hammerhead`, `dolphin`, `manta`, `turtle`, `iguana`). Each builds its own mesh, and one named hide pattern (`src/species/hides.ts`) paints it, so an entry has `colours.iris` and `pattern` but no `proportions` or `fins`. `size` is the total length in metres, or a manta's width across the wings; the entry's `source` says where it comes from.

Hammerheads school, with a flocking pass that keeps room by their size (`src/shaders/big-boids.ts`). The others are moved by `src/wildlife/giants.ts`: round their station's `loop`, clear of rock, floor, surface and diver by their whole bodies. Dolphins, turtles and iguanas come up to breathe; turtles rest on level ground; iguanas start on shallow rock and graze it. How often they breathe is a guess, shortened so that a visit sees it.

A site item may give `"visit": { "everyMinutes": 8, "staysMinutes": 3 }`: the animal is then away most of the time, swims in from beyond what the diver can see, and swims off again. It never appears or vanishes in view. The months of its `monthlyRecords`, where given, make it rarer.

Darwin's Arch (`sites/darwin-arch.json`, `?site=darwin-arch`) is the foot of the two towers left by the arch, its "theatre" plateau, ledges, boulders and drop-off. Depths come from dive guides where its `source` says so; the layout is a guess.

## Small animals

Nudibranchs, shrimps, mantis shrimps, crabs, shelled snails and seahorses are entries like the others, with their own traits (`src/species/macro.ts`): the body's shape, its marks and the appendages, then `habitat` and `behaviour`. They creep or stand and pick at the rock. `habitat` says where they are put: `rock` (open rock), `shade` (the sides of the rock and under its ledges), `crevice` (low-lit hollows), `rubble` (near the foot of the rock), `anemone` (among the tentacles), `hydroid` (on the rock at the foot of one), or on growth itself: `fan` (the branches of a sea fan), `whip` (a sea whip's stalk) and `suncoral` (between a sun coral's cups). One that lives on growth rides it as it sways in the surge. Each species is placed from a stream of its own, only where there is open water for a diver to look from, so a dive with the same seed puts each where it was. None has a marker.

They keep the hours of their family, or of the entry's own `activity` (with a `source`, or `"guess": true`), by the month and time of day, as the fish do: nocturnal ones are few by day. None comes or goes in sight. All the activity patterns here are guesses.

The macro rock holds a limited number of species on each dive, taken family by family in turn, so that each dive starts further along the list.

They are drawn only near the eye: within 90 body lengths (7 m at most), with a lighter mesh beyond 28 lengths, and named within 45 lengths (4 m at most). Their meshes are built when one first comes that near, one to a frame. The diver is kept 0.75 m off the rock, so that is about as close as one can swim; the magnified view (below) shows one close, and counts its narrower angle as coming nearer, so these limits and the labels go by what it shows. `?fish=` also shows one close, by name or ID (`?fish=cuspivolva-tigris`).

Within a metre or so of the eye they are lit as in a diver's photograph: a lamp just off the eye gives back the reds and oranges that the water has taken from the sunlight. It is weaker with the torch off, and gone by 3 m. The colours were set by looking at photographs; none is copied or used as a texture.

A mark may have `fluorescence`, a colour given back in proportion to the blue light that reaches it, so it fades with depth and is nothing in the dark. It is on the cerata tips of the two aeolids only, and **both are guesses**. Betti, Bavestrello and Cattaneo-Vietti, "Preliminary evidence of fluorescence in Mediterranean heterobranchs", _Journal of Molluscan Studies_, 2021 ([doi:10.1093/mollus/eyaa040](https://doi.org/10.1093/mollus/eyaa040)) reports fluorescence mostly in aeolids and their relatives, often only in parts such as the cerata; it is about other species, and only a summary of it was read. No evidence was found for any of the species here, so the others, the shrimps among them, have none. (Fluorescence measured in _Pteraeolidia_ is that of the chlorophyll of the algae it keeps, not of its own skin.)

## The magnified view

Animals of a species differ in length: a bell curve round its usual length, with a standard deviation of 12%, cut off at 30% either way (`src/wildlife/size.ts`). The label of the animal in the crosshair, one fish of a school included, shows its length and where it lies on that curve.

`E` looks closely at what is in the crosshair, as a diver's macro lens does, on the reef, a wreck or the sand, in first or third person. The eye moves up its own line of sight and the view narrows, so it never enters rock; what is nearer or farther goes soft, and the torch comes up beside the lens. A small animal at the crosshair, or in third person near the diver's own line of sight, is picked out and fills more of the view; one that sits on a fan or a whip is seen from a side its host leaves open. From when it is asked for, the diver holds their place against surge and current, as with their fins or a hand on the rock, and takes and lets go the hold over about half a second. The mouse looks round the patch and no farther. `E` again, a kick, a turn or two fingers go back. With nothing within 2.3 m of the diver it does nothing. A hint says so the first time the reef is near.

The patch is found from the depth that was drawn (`app/magnify.ts`, `shaders/lens.ts`). Rock, sand, growth and wrecks get a finer grain, seen only where a pixel covers less than a millimetre (`shaders/closeup.ts`, `shaders/reef.ts`). The grain is made up in code and no photograph is used as a texture.

Growth the view rests on takes a second shape, built the first time it is looked at and before the eye moves: round tentacles on anemones and cup corals, smooth bulbs on the bubble-tip anemone, fine hairs for the turf's flat strips, and in the shader ridged septa on the corallites (`growth/`, `shaders/reef.ts`). The ordinary view draws none of it. While the view is magnified, or moving in or out, the growth looked at and the host an animal sits on stay drawn however near the diver.

So that what the view opened on can be seen, growth is not drawn where it is nearer the eye than about two thirds of the way there, or, when that is an animal, where it stands between the eye and the animal. The host the animal sits on stays (`shaders/flesh.ts`).

## Putting a dive on a page

The dive is a TypeScript module with no framework: [`src/app/dive.ts`](src/app/dive.ts). Import it from the source with [Vite](https://vite.dev), which also bundles the module's stylesheet. No package is published.

Give it an element with a size. It fills that element, and keeps its own styles and ids to itself. Give it a bundle: `{ site, entries }`, where `site` is a site configuration (see [Sites](#sites)) and `entries` holds the entries for the species it lists (see [Species](#species)), all as plain data.

<!-- example -->

```js
// import { createDive } from "./src/app/dive";
// siteJson is a parsed site file, such as sites/richelieu-rock.json, and
// speciesJson a list of the parsed species files for the species it lists.
const dive = createDive(document.querySelector("#reef"), { month: 3 });
dive.on("species", ({ name }) => console.log(`Saw ${name}`));
dive.on("depth", ({ depth }) => console.log(`Depth ${depth} m`));
dive.on("ended", ({ reason }) => console.log(`Dive ended: ${reason}`));
dive.on("notice", ({ message }) => console.log(message));
if (await dive.load({ site: siteJson, entries: speciesJson })) dive.start();
```

Call `dive.close()` when you take the dive off the page.

| Call                            | What it does                                                                                                                                                                                                                  |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createDive(element, options)`  | Makes a dive. Nothing is drawn until `load`.                                                                                                                                                                                  |
| `load(bundle)`                  | Checks the bundle and builds it, replacing any site loaded before. Resolves to the checked site, or to `null` if a later `load` or `close` took over. Rejects with a `DiveError`.                                             |
| `start({ intro? })`             | Starts the dive. Throws if no site is loaded, as before `load` and after `close`. With an `intro`, the diver waits at the start until `intro.until` settles, and `intro` is given the diver's mesh and pose to lead up to it. |
| `setMonth(1 to 12)`, `month`    | The month for sea temperature and sightings. Kept across loads. The setters do nothing after `close`, and throw a `RangeError` for a value that is not listed.                                                                |
| `setTimeSlot(slot)`, `timeSlot` | `"earlyMorning"`, `"afternoon"` (default) or `"night"`. It changes the light and visibility, opens and closes polyps and changes which animals are out.                                                                       |
| `setMagnified(on)`, `magnified` | Opens or closes the magnified view, as `E` does. It opens a few frames later, only once `start` has been called and something is near enough: listen for `magnified`.                                                         |
| `on(type, listener)`            | Listens. Returns a function that stops listening.                                                                                                                                                                             |
| `close()`                       | Releases graphics memory, listeners, sound, animation, full screen and the elements it added. Safe to call twice, and while loading. A closed dive cannot be used again.                                                      |

Options: `display` (`"shown"`, `"hidden"` until H is pressed, or `"off"`), `month`, `timeSlot`, `view` (`"first"` or `"third"`), `visibility` in metres, `torch`, and, for demos and tests, `camera`, `fish`, `coral`, `time`, `plating` (draws the ground as ship plating), `unscheduled` (animals take no notice of the month or time of day), `animals` (`"graphic"`, the default, or `"natural"`) and `light` (`"sunlit"`, the default, or `"prototype"`).

| Event                                | Sent                                                                                                                                                                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `species` `{ name, scientificName }` | Once for each species or coral, when the diver first identifies it.                                                                                                                                                            |
| `depth` `{ depth }`                  | When the depth changes by 0.1 m, at most twice a second.                                                                                                                                                                       |
| `timeSlot` `{ timeSlot }`            | When the slot changes.                                                                                                                                                                                                         |
| `magnified` `{ magnified }`          | When the magnified view opens or closes. It closes by itself when the diver swims off, and when the dive ends.                                                                                                                 |
| `notice` `{ code, message }`         | During `load`, once for each thing in the bundle that could not be used as listed. `"invalid-species"` is an entry that failed its check; `"species"` is anything else about the species list. Sent even with the display off. |
| `ended` `{ reason }`                 | A loaded dive is over: `"closed"`, `"replaced"`, `"device-lost"` or `"failed"`.                                                                                                                                                |
| `error` `{ error }`                  | Why a loaded dive failed, sent after its `ended`: `"device-lost"` or `"failed"` (a frame could not be drawn).                                                                                                                  |

A `DiveError` has a `code`: `"no-webgpu"`, `"invalid-site"` (the message names the field), `"invalid-bundle"` (not `{ site, entries }`), `"device-lost"`, `"closed"` or `"failed"`. The diver also sees a message in the element. An invalid species entry does not fail the load: it is reported as a notice, and the diver sees it unless the display is off.

A listener that throws is reported to the page and the others still run. One that closes the dive or removes a listener stops the event from reaching it.

A page can hold several dives. The keys drive the one started, clicked or focused last. Until the diver has clicked or focused a dive, it acts only on keys pressed with nothing else focused, and the page keeps what they do, so Space still scrolls. A click or focus elsewhere gives the keys back. Keys typed into the page's own text fields are left alone.

## Richelieu Rock's animals

The list holds every fish and every other animal of 5 cm or more recorded within 0.7 km in the imported catalogue (`catalogue/richelieu-rock/`). Corals, anemones and sponges are not listed as animals. Turtles, whale shark, rays and others recorded only within 25 km are not listed. Smaller crustaceans, sea slugs, shelled snails and the seahorse are listed as [small animals](#small-animals). The catalogue import did not ask for shelled snails, so the two egg cowries, the Arabian cowry, the ramose murex and the headshield slug come from a direct iNaturalist query over the same circle; the site file gives its address. The one seahorse record within 0.7 km is identified only to genus, so it is listed as _Hippocampus_ sp. and its look follows that photograph and others of the genus. Five more are identified only to genus (_Urocaridella_, _Tenellia_, _Hantazuia_, _Favartia_, _Epidendrium_); their entries follow photographs of the genus. Not built: two large bivalves (_Hyotissa hyotis_, _Spondylus varius_). iNaturalist and WoRMS file two sea slugs under _Phestilla sibogae_: a pale one that eats _Porites_ coral, and a lilac one that lives on hydroids, _Trinchesia sibogae_ (once _Cuthona sibogae_). The records within 0.7 km show the lilac one, so the entry `phestilla-sibogae` keeps the ID of its records but is drawn and labelled as _Trinchesia sibogae_, Sibogae Aeolid. Shapes and colours of the small animals were judged by eye against photographs on iNaturalist; none was copied or is part of this project. Their counts, their places and their sizes are guesses.

Depth ranges, and the sizes the site file gives, come from FishBase and SeaLifeBase (CC BY-NC 4.0): Froese, R. and D. Pauly (eds), FishBase, https://www.fishbase.org; Palomares, M.L.D. and D. Pauly (eds), SeaLifeBase, https://www.sealifebase.org. Full credits are in `catalogue/CREDITS.md`. Where an entry's colours and markings were written from a published description, its item in the site file says whose, under which licence.

Each species has its own skin textures. The first 24 listed are painted at full size; later ones at half size if they are 30 cm or longer, and at quarter size if shorter.

## Publishing

Every merge to `main` is published to <https://josephaedan.github.io/scuba/> by GitHub Actions. Each pull request is typechecked and built first. The tests that need no graphics card run there too, shared between eight machines. Those that draw run every night on Macs, and on a pull request given the label `drawing`. How smoothly the dive runs is only tested locally, by `npm test`.

## Differences from the prototype

All growth is new: see below.

A frame step can no longer be negative. In the prototype, the first frame after the reef is built could take a step of about -10 seconds, which threw the camera and the swimmer away. Nothing else in the simulation is changed.

## Soft corals and sea fans

They follow the same approach as the fish: a family is a class (`SoftCoral`, `SeaFan`), a species is a data entry (`growth/species.ts`, no functions or shader code, so it can move to JSON), and meshes and textures are generated at load. Shapes come from their own seeded random generator, so the reef's ordered stream, and with it every position, is unchanged.

- A soft coral is a bare lower trunk under slender branches that divide again and again, crowded with tufts of polyps. Every tuft sits on a limb, and the tufts stand in the same places at every detail level, so the branching outline holds from arm's length to 12 m. Each tuft is crossed cards (three, or two far off), so none reads as a flat disc.
- Each species has several shapes (four soft corals, three fans) and several colour forms. Which one a coral gets depends only on where it is.
- There are three detail levels by distance. Where they change over, the new level dithers in over the old one and then the old one dithers out, so nothing pops and the coral never turns see-through.
- One surge wave crosses the whole reef, so neighbours lean together. How far each bends is set per species (`sway`).
- Placement uses each species' shallowest depth, range of rock slope and, where the species has one, its preference for light (`habitat.light`: soft corals and fans take fewer places in full sun than in shade; the shares are guesses). Light also changes the drawn size.
- Richelieu Rock sets `growthLight: false`, which keeps every piece of the prototype's growth exactly where it was; there, light chooses only among the places of the pieces added since (black and whip corals, the small fans and the sponges). Every other reef site chooses by light throughout. A wreck grows its own way.
- Rock shades the torch on all growth. The shadow is worked out at the corners of each mesh, not at every pixel, and only within the torch's cone; the growth casts none on itself or on the rock.

## Corals, anemones, sponges and turf

Everything else that is fixed to the rock is built the same way: a family is a class, a species a data entry (`growth/reefspecies.ts`), and meshes are generated at load. These have no textures: corallites, pores, septa and feathers are worked out by the shader (`shaders/reef.ts`).

| Family      | Species (those marked \* are family looks, labelled "approximate appearance")                                                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anemones    | _Radianthus magnifica_, _Heteractis aurora_, _Entacmaea quadricolor_, _Stichodactyla mertensii_, _Rhodactis rhodostoma_ (a mushroom anemone)                                                                        |
| Cup corals  | _Tubastraea micranthus_, _T. coccinea_, _T. violacea_                                                                                                                                                               |
| Hard corals | _Pavona explanulata_, _P. maldivensis_\*, _P. varians_\*, _Porites_\*, _Dipsastraea_\*, _Gardineroseris planulata_\*, _Leptastrea_\*, _Hydnophora_\*, table _Acropora_\*, _Pocillopora_\*, encrusting _Montipora_\* |
| Soft corals | _Scleronephthya_\* (drawn with the carnation coral's polyps), _Parasphaerasclera_\*                                                                                                                                 |
| Sea fans    | _Anthogorgia caerulea_\*, _Melithaea ochracea_\* and _Acanthogorgia_\* (the giant fan's painted nets), _Euplexaura_\*, _Ctenocella pectinata_                                                                       |
| Sponges     | _Xestospongia testudinaria_, _Monanchora clathrata_, _Acanthella cavernosa_, tube sponge\*                                                                                                                          |
| Others      | black coral\*, whip coral\*, hydroid\*, turf algae\*                                                                                                                                                                |

Every coral and anemone that iNaturalist records within 3 km of Richelieu Rock is in the site file, with its record count (counts retrieved 2026-12-24 for the later ones; jellyfish are not counted here). Records known only to genus are family looks. _Dipsastraea_, _Porites_, _Acropora_, _Montipora_, tube sponge, black coral, whip coral, hydroid and turf are not in those records: they are guesses. Shapes and colours were compared by eye with research-grade iNaturalist photographs; none is copied, traced or used as a texture.

- The prototype placed anemones, hard coral, sun coral and turf as one shape each. Those pieces stay exactly where they were. Which species a piece now is depends only on where it is, and on the colour placement gave it (its green sun coral is _T. micranthus_). Some of the turf pieces are now encrusting sponge, encrusting coral or hydroid. Turf, encrusting growth and hydroids lie along the rock under them instead of at the prototype's tilt.
- Barrel, tube and cup sponges, black and whip corals and the small fans had no shape in the prototype. They are placed afterwards from their own seeded stream (`growth/extras.ts`), clear of anemones and of animals resting on the rock. The later recorded corals and anemones come after those in the same stream, and only where a site lists them by `id`, so nothing placed before them moves. Anemonefish live only in the _Radianthus_ and _Heteractis_ anemones.
- Polyps open by a value from 0 (closed) to 1, by when each species feeds (`growth/feeding.ts`, each with a source or marked as a guess) and the time slot (`openness` in `growth/zoo.ts`). Night feeders (sun corals and most hard corals) are nearly shut by day and all out at night. _Hydnophora_ and _Leptastrea_ draw in at night. _Pavona explanulata_, anemones, sea fans, soft, black and whip corals and hydroids stay out, some drawing in a little. Soft corals and the netted sea fans are drawn open at all hours.
- A shape is the same at all three detail levels: every random number is drawn whether or not a level builds what it shapes, and `tests/levels.spec.ts` compares where the levels put things.
- Turf has no label on the reef, or every other look at the rock would name it. `?coral=turf` shows and labels it.
- Anemonefish sit at 0.45 of the anemone's size above its foot, and the tentacles reach past that.

## Dive atlas

`index.html` is the dive atlas (no WebGPU required) and `dive.html` is the 3D dive. Old links with `?site=` on `index.html` redirect to `dive.html` with all query options kept.

- `src/atlas/` is the deep module (`openAtlas(source)`) with `createHttpAtlasSource` and `createMemoryAtlasSource`.
- `node scripts/build-breath.mjs <folder>` cuts the breathing clips into `src/sound/breath.mp3`. The exhales come from [a recording by sbvitug](https://freesound.org/s/634225/), the inhales from [one by davi-sh](https://freesound.org/s/490661/), both CC0 1.0 (checked 2026-12-26). The recording loads after the first click.
- The soundtrack is optional and off until the visitor turns it on in the dive menu, which then also has its own volume and the credits. Music sits below the breathing, tracks cross-fade and the list loops, and `M` mutes everything. No track ships yet, so the music controls stay hidden: [`docs/music-tracks.md`](docs/music-tracks.md) lists the approved ones and how to add one.
- `npm run atlas:data` runs `scripts/build-atlas-data.mjs` to generate compact JSON files under `public/atlas-data/` from `sites/*.json`, `catalogue/` (preferring resolved CC0/CC BY/CC BY-NC records), and heavily smoothed GMRT ocean bathymetry (CC BY 4.0, not for navigation). Site depth maps are computed at 0.4 m resolution from the dive's own terrain code.
- `scripts/record-cutouts.mjs` records 6 s animated WebP loops of our own 3D animals on a transparent background into `public/atlas-data/loops/` (`--ids=…`), and one still background picture per dive into `public/atlas-data/bg/` (`--bg`). A new dive needs its own background here and in `SITES_WITH_BG`. A still first frame is shown when `prefers-reduced-motion: reduce` is set.
- `src/atlas/buhlmann.ts` computes simulated no-stop times (Bühlmann ZH-L16C, 1995, air, sea level, GF 100/100). Not for real diving.

## Map of `src/`

- `main.ts`: the dive page's first script. It shows the loading screen (`loading/`) at once and then loads `demo/page.ts`, the demo's dive, which uses only the public interface.
- `app/`: the public interface (`dive.ts`), the start-up (`run.ts`), the frame loop (`frame.ts`), the automatic quality controller (`quality.ts`), the magnified view (`magnify.ts`), the shared scene state (`scene.ts`) and the window hooks used by the tests (`hooks.ts`).
- `config/`: the site format (`schema.ts`) and the checks and defaults (`parse.ts`).
- `terrain/`: the terrain query (`field.ts`, with its GPU form in `wgsl.ts`), the surface mesh built from it (`mesh.ts`), that mesh in chunks (`reef-chunks.ts`), the streamed seabed (`seabed.ts`) and its outcrops (`mounds.ts`).
- `fish/`: the `Fish` base class (`base.ts`), the families (`families.ts`, `reef-families.ts`, `creatures.ts`, listed in `registry.ts`) and their generic looks (`looks/`), and the types (`types.ts`). `zoo.ts` builds the roster from a bundle. `mesh.ts` builds each fish. `painter.ts` paints the skins.
- `species/`: what a species entry holds (`schema.ts`), the patterns (`patterns.ts`, `fins.ts`) and the bundle (`bundle.ts`). The entries themselves are in `species/` at the top level.
- `demo/`: the sites and species built into the demo page. The module does not import it.
- `macro/`: the small animals: their meshes (`nudibranch.ts`, `shrimp.ts`, `mantis.ts`, `crab.ts`, `snail.ts`, `seahorse.ts`, built with `mesh.ts` and `parts.ts` and coloured by `paint.ts`), where they are put (`place.ts`, and `hosts.ts` for those on growth), the surface they stand on (`surface.ts`) and their movement and drawing (`macro.ts`).
- `wildlife/`: where fish are placed (`population.ts`), schools (`schools.ts`), fish behaviour (`behaviour.ts`), resting and crawling animals (`animals.ts`, `spots.ts`), the big ocean animals (`giants.ts`) and the species label (`identify.ts`).
- `diver/`: the diver's skeleton, mesh, pose and the two buddy divers.
- `swim/`: the swimming physics.
- `growth/`: the growth placed on the reef (`place.ts`). Soft corals and sea fans: their species data (`species.ts`), families (`softcoral.ts`, `seafan.ts`), texture painting (`painter.ts`) and drawing (`render.ts`). Every other family is described above: `zoo.ts` is the roster, `builder.ts` the mesh builder, `anemone.ts`, `stony.ts`, `cup.ts`, `sponge.ts`, `feathery.ts` and `recorded.ts` the families, `feeding.ts` when each feeds, `extras.ts` the placement of added pieces, and `shapes.ts` keeps the prototype's random draws. Kelp, algae and seagrass: their species data (`plant-species.ts`), family classes (`plants.ts`) and placement, LOD and drawing (`vegetation.ts`, `shaders/vegetation.ts`).
- `materials/`: the surface materials, what a site may choose, and the default choice.
- `shaders/`: the WGSL shader text.
- `render/`: WebGPU setup, pipelines, render targets and bind groups.
- `input/`: keys, mouse, pointer lock and full screen.
- `ui/`: the dive's own part of the page with its messages (`stage.ts`, `dive.css`), the on-screen panel and the species log.
- `maths/`: random numbers, noise, vectors and colour.

Tests are in `tests/`. The equivalence and frame rate checks are in `scripts/`.

## URL options

Add these to the end of the address. Several can be combined.

- `site=id`: the site to dive. Default `richelieu-rock`.
- `cam=x,y,z,yaw,pitch`: start the camera here. Default: the site's start point.
- `fish=name`: show one of the site's species alone, slowly turning, in front of the camera. A name, an ID or a family works, and part of one too, for example `fish=clown` or `fish=shark`. `fish=all` shows every species.
- `coral=name`: show one of the site's corals alone, slowly turning, in front of the camera: `coral=carnation`, `coral=dendronephthya`, `coral=sea fan`, `coral=annella`, `coral=porites`, `coral=barrel` or `coral=turf`. An ID, part of a name or a family works.
- `plant=name`: show one of the site's plants alone, slowly turning, in front of the camera: `plant=macrocystis-pyrifera`, `plant=bull`, `plant=stalked`, `plant=boa` or `plant=surfgrass`. An ID, part of a name or a family works.
- `slot=earlyMorning`, `afternoon` or `night`: the time slot. Default `afternoon`.
- `quality=auto`, `low`, `medium`, `high` or `full`: rendering quality level. Default `auto`, which adjusts resolution, terrain detail, growth density/distance and fish detail together from the time the graphics card takes, where the browser gives it, and the time between frames. The 30 fps target on an ordinary laptop is currently **unproven**: the test machine has an Intel UHD Graphics 770 listed by the OS alongside an NVIDIA GeForce RTX 3080, but Chrome WebGPU selects the RTX 3080 even with `powerPreference: "low-power"` and `--force-low-power-gpu`.
- `hud=0`: hide the panel and the log.
- `month=1` to `12`: the month for the sea temperature and sightings. Default `2` (February).
- `t=seconds`: the start time of the simulation clock. Default `0`.
- `torch=0`: start with the torch off.
- `surfaces=plating`: draw the ground as ship plating, to look at that material.
- `loading=off`: leaves out the loading screen and the way down to the diver.
- `schedule=off`: animals take no notice of the month or time of day, as in the prototype. The comparison with the original uses it.
- `light=prototype`: the original's darker light and shorter sight, instead of the clear, sunlit look. The comparison with the original uses it.
- `animals=natural`: draw the animals with photographic hides instead of the graphic look (see `docs/animal-style.md`). The comparison with the original uses it.
- `view=first`: start in first person. Default is third person.
- `vis=metres`: how far the view reaches. Default `22`.

Keys: `W` and `S` swim forward and back. `A` and `D` turn. `Space` rises. `Ctrl` or `C` sinks. The arrow keys work too. Hold `R` to look around the diver. `T` toggles the torch, `V` switches view, `E` looks closely, `H` hides the panel and `M` toggles the sea sound. Click the canvas to start. The page asks for pointer lock first, then full screen.
