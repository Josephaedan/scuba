# Richelieu Rock dive

A WebGPU dive over a reef described by a JSON configuration, written in TypeScript. Richelieu Rock is the default site. The build makes one HTML file. You can double-click it to run the demo. No server is needed.

**Not for dive planning.** Parts of the reef shapes are guessed, not surveyed. Fish positions are random. Do not use this to plan a dive.

The original single-file version is kept as `richelieu-rock.html`. It is the comparison baseline.

## Requirements

- Node.js. The project was built and tested with Node 26.
- Google Chrome or Microsoft Edge, with WebGPU on.
- A GPU that supports WebGPU.

## Build, run and test

```sh
npm install          # once
npm run dev          # development server, with reload
npm run build        # writes dist/index.html, one file
npm run typecheck    # TypeScript check, no output files
npm run schema       # rewrites schema/*.json after a change to the site or species definition
npm test             # builds, then runs the browser tests in Chrome and Edge
```

To run the demo, open `dist/index.html` in Chrome or Edge. You can also open it straight from the file system.

`npm test` drives the built file in real Chrome, with every test, and in Microsoft Edge, with the dive test only. The tests press real keys, click the canvas and take screenshots. They fail on any script error, any GPU error or any extra network request. Screenshots go to `test-output/captures/`.

To test another build of the demo, set the environment variable `RR_URL` to its address before running `npm test`.

The equivalence check compares a build with the original file. It is not part of `npm test`:

```sh
npm run equivalence -- --out test-output/equivalence
```

The original has only its own 22 species, so the build is given a bundle of those alone, with the record counts the original shows (`scripts/prototype-records.json`). The check also compares the species list and reads back the painted skin, normal and fin textures, which must be identical. The one shader it does not compare as text is `skins`, because the build makes it from species entries; the textures it paints are compared instead.

It runs both pages on a synthetic clock: an init script replaces `performance.now` and `requestAnimationFrame`, so each frame advances exactly 1000 / 60 ms. It then runs a fixed 180 frames and compares the CPU state (build statistics, fish positions, school centres, terrain samples, every buffer and texture upload hashed) and the shader text of each module. It also compares three screenshot pairs with a noise floor: the original is rendered twice, and the candidate is compared with the original. The report prints the maximum channel difference and the percentage of differing pixels for each pair. Use `--original` and `--candidate` to pick the two files.

`npm run fps` compares the frame rate of the two at 2560 × 1440. Close other programs that use the GPU first.

## Sites

Each site is one file, `sites/<id>.json`. The file name must match its `id`. All sites are built into the HTML file, and `?site=<id>` chooses one. The default is `richelieu-rock`. Under `npm run dev`, saving a site file reloads the page with the change. In a built file, run `npm run build` again.

The format is checked when the site loads. A wrong value is reported on the page with the name of the field. The format is published as [`schema/site.v1.schema.json`](schema/site.v1.schema.json). It is generated from `src/config/schema.ts`, which also gives the TypeScript types. A test fails if the two differ. Put `"$schema": "../schema/site.v1.schema.json"` in a site file to get completion in your editor. The published schema cannot state rules that compare two fields, such as "a crest is shallower than the sand". Loading checks those.

`sites/minimal.json` is the smallest useful configuration: `schemaVersion`, `id`, `name`, a sand depth and one pinnacle. A missing start point, macro rock or boundary is worked out from the rock, the same way on every visit.

Distances are in metres. `x` is east and `z` is south of the centre. Depths are positive numbers below the surface.

Any fact can have a `source`, or `"guess": true` if nobody knows it. In the Richelieu Rock file, "dive guides" means the general descriptions that the prototype was built from. No single guide is named.

What is drawn today:

- **Drawn:** `pinnacle` pieces, and one `bay` piece. Temperature, sighting records and season notes by month. Every listed species, and the coral list's names and record counts on the labels.
- **Accepted, not drawn yet:** other terrain pieces (`wall`, `slope`, `flat`, `channel`, `cave`, `sand`, `wreck`), visibility by month, time slots, landmarks, vegetation and the macro rock.
- **Limits of the current reef grid:** sand from 8 to 35 m, crests 3 m or deeper, and rock within 55 m of the centre. Roughness is added to the rock, so a shallow crest or rock near the edge can still be refused when the reef is built. So is a start point inside the rock.

The `species` list chooses which animals live at the site, and a site without one has none. Each item has an `id` from `species/`, and may give `records`, `abundance` (multiplies the number of animals in the entry, up to 10 times) and a `station`: the point where a school gathers, or the loop a cruising animal swims. Without a station the module picks a spot outside the rock. A site can list up to 256 species. If its schools are too big together, all of them are thinned and a message says so. The order of the list is the order fish are placed in, so changing it moves every fish. An item with `"stream": "own"` is placed and moved from a random stream of its own, so adding or removing it moves no other animal; every species added after the first 22 has it. An item may also give `size` (metres) and `depth` (`shallow` and `deep`, metres), which narrow where it is placed. A site with no anemones gets no anemonefish.

## Species

A species is a data entry, `species/<id>.json`, shared between sites. The ID is its common name in kebab-case. An entry names a family and gives the names, size, proportions, colours, body pattern, fin pattern, habitat and behaviour (on its own, or as a school). It holds numbers and names only, never shader code.

Each family is a class with the body shape, fins and way of moving its species share:

- `src/fish/families.ts`: `jack`, `snapper`, `clownfish`, `angelfish`, `pufferfish`, `boxfish`, `billfish`, `shark`, `grouper`, `barracuda`, `damselfish`, `lionfish`, `batfish`, `moorish-idol`, `moray`.
- `src/fish/reef-families.ts`: `butterflyfish`, `surgeonfish`, `wrasse`, `parrotfish`, `triggerfish` (also filefish), `goatfish`, `fusilier`, `squirrelfish` (also soldierfish), `cardinalfish`, `goby` (also blennies), `scorpionfish` (also stonefish and frogfish), `pipefish` (also ghost pipefish), `porcupinefish`.
- `src/fish/creatures.ts`: `cuttlefish`, `octopus`, `urchin`, `sea-star`, `feather-star`, `sea-cucumber`. They build their own meshes.

A family has one definition of the traits it accepts, in `src/species/schema.ts`, written with zod. It gives the check at run time, the TypeScript types and the published `schema/species.v1.schema.json`. The patterns are named, parameterised WGSL in `src/species/patterns.ts` and `fins.ts`; `marks` and `painted` describe an animal as a list of bars, stripes, spots and nets. Animals that do not only swim by beating a tail (rippling fins, arms, sitting on rock) are drawn by `src/shaders/animal.ts`.

**To add a species that fits a family**, copy a relative's file in `species/`, change it, and list its ID in the site file. No code is needed. `proportions` must give the body length, outlines, eye and mouth; anything else left out comes from the family.

The module is given one bundle (`DiveBundle`, in `src/species/bundle.ts`): the site configuration, and the entries for the species it lists.

- A listed species with no entry, but with `family`, `name` and `scientificName` in the list, gets its family's generic look (`src/fish/looks/`) and the label "approximate appearance".
- A species with no known family, or an invalid entry, is named in a message on the screen. The dive still runs.
- A species only recorded nearby is not listed: a site file has no way to say so yet.
- A species with no records is labelled "Not in the records for this site".

The demo page makes the bundle from `sites/` and `species/`, in `src/demo/sites.ts`. A host page can set `window.__bundle` before the dive starts to give its own.

## Richelieu Rock's animals

The list holds every fish and every other animal of 5 cm or more recorded within 0.7 km in the imported catalogue (`catalogue/richelieu-rock/`). Corals, anemones and sponges are not listed as animals, and crustaceans and sea slugs are left to later macro work, whatever their size. Turtles, whale shark, rays and others recorded only within 25 km are not listed.

Each species has its own skin textures. The first 24 listed are painted at full size; later ones at half size if they are 30 cm or longer, and at quarter size if shorter.

## Publishing

Every merge to `main` is published to <https://josephaedan.github.io/scuba/> by GitHub Actions. Each pull request is typechecked and built first. The browser tests need a real graphics card, so run `npm test` locally before merging.

## Differences from the prototype

A frame step can no longer be negative. In the prototype, the first frame after the reef is built could take a step of about -10 seconds, which threw the camera and the swimmer away. Nothing else in the simulation is changed.

## Map of `src/`

- `main.ts`: the entry point. It shows a message if the demo cannot start.
- `app/`: the start-up (`run.ts`), the frame loop (`frame.ts`), the shared scene state (`scene.ts`) and the window hooks used by the tests (`hooks.ts`).
- `config/`: the site format (`schema.ts`) and the checks and defaults (`parse.ts`).
- `terrain/`: the distance field of the rock and the surface mesh built from it.
- `fish/`: the `Fish` base class (`base.ts`), the families (`families.ts`, `reef-families.ts`, `creatures.ts`, listed in `registry.ts`) and their generic looks (`looks/`), and the types (`types.ts`). `zoo.ts` builds the roster from a bundle. `mesh.ts` builds each fish. `painter.ts` paints the skins.
- `species/`: what a species entry holds (`schema.ts`), the patterns (`patterns.ts`, `fins.ts`) and the bundle (`bundle.ts`). The entries themselves are in `species/` at the top level.
- `demo/`: the sites and species built into the demo page.
- `wildlife/`: where fish are placed (`population.ts`), schools (`schools.ts`), fish behaviour (`behaviour.ts`), resting and crawling animals (`animals.ts`, `spots.ts`) and the species label (`identify.ts`).
- `diver/`: the diver's skeleton, mesh, pose and the two buddy divers.
- `swim/`: the swimming physics.
- `growth/`: the corals, sea fans and anemones placed on the reef.
- `shaders/`: the WGSL shader text.
- `render/`: WebGPU setup, pipelines, render targets and bind groups.
- `input/`: keys, mouse, pointer lock and full screen.
- `ui/`: the on-screen panel and the species log.
- `maths/`: random numbers, noise, vectors and colour.

Tests are in `tests/`. The equivalence and frame rate checks are in `scripts/`.

## URL options

Add these to the end of the address. Several can be combined.

- `site=id`: the site to dive. Default `richelieu-rock`.
- `cam=x,y,z,yaw,pitch`: start the camera here. Default: the site's start point.
- `fish=name`: show one of the site's species alone, slowly turning, in front of the camera. A name, an ID or a family works, and part of one too, for example `fish=clown` or `fish=shark`. `fish=all` shows every species.
- `hud=0`: hide the panel and the log.
- `month=1` to `12`: the month for the sea temperature and sightings. Default `2` (February).
- `t=seconds`: the start time of the simulation clock. Default `0`.
- `torch=0`: start with the torch off.
- `view=first`: start in first person. Default is third person.
- `vis=metres`: how far the view reaches. Default `22`.

Keys: `W` and `S` swim forward and back. `A` and `D` turn. `Space` rises. `Ctrl` or `C` sinks. The arrow keys work too. Hold `R` to look around the diver. `T` toggles the torch, `V` switches view, `H` hides the panel and `M` toggles the sea sound. Click the canvas to start. The page asks for pointer lock first, then full screen.
