# Richelieu Rock dive

A WebGPU dive over the Richelieu Rock reef, written in TypeScript. The build makes one HTML file. You can double-click it to run the demo. No server is needed.

**Not for dive planning.** Parts of the reef shape are guessed, not surveyed. Fish positions are random. Do not use this to plan a dive.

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
npm test             # builds, then runs the browser tests in Chrome and Edge
```

To run the demo, open `dist/index.html` in Chrome or Edge. You can also open it straight from the file system.

`npm test` drives the built file in real Chrome, with every test, and in Microsoft Edge, with the dive test only. The tests press real keys, click the canvas and take screenshots. They fail on any script error, any GPU error or any extra network request. Screenshots go to `test-output/captures/`.

To test another build of the demo, set the environment variable `RR_URL` to its address before running `npm test`.

The equivalence check compares a build with the original file. It is not part of `npm test`:

```sh
npm run equivalence -- --out test-output/equivalence
```

It runs both pages on a synthetic clock: an init script replaces `performance.now` and `requestAnimationFrame`, so each frame advances exactly 1000 / 60 ms. It then runs a fixed 180 frames and compares the CPU state (build statistics, fish positions, school centres, terrain samples, growth, buffer uploads hashed) and the shader text of each module.

Soft corals and sea fans are deliberately unlike the prototype's now, so the check is no longer exact for them. It still requires, exactly: terrain, fish, the diver, and the place, size, turn and light of every piece of growth; the colour, flex, meshes and instance rows of the other four kinds; and every upload and shader module of the prototype apart from the three soft coral and sea fan meshes. It does not compare coral colours, sway, meshes, textures, shader or instance rows. To read the prototype's growth list, the script runs a copy of it that also puts the list on `window`.

It also compares three screenshot pairs with a noise floor: the original is rendered twice, and the candidate is compared with the original. The report prints the maximum channel difference and the percentage of differing pixels for each pair. Use `--original` and `--candidate` to pick the two files.

`npm run fps` compares the frame rate of the two at 2560 × 1440. Close other programs that use the GPU first.

## Differences from the prototype

Soft corals (*Dendronephthya* sp.) and sea fans (*Annella mollis*) are new. See below.

A frame step can no longer be negative. In the prototype, the first frame after the reef is built could take a step of about -10 seconds, which threw the camera and the swimmer away. Nothing else in the simulation is changed.

## Soft corals and sea fans

They follow the same approach as the fish: a family is a class (`SoftCoral`, `SeaFan`), a species is a data entry (`growth/species.ts`, no functions or shader code, so it can move to JSON), and meshes and textures are generated at load. Shapes come from their own seeded random generator, so the reef's ordered stream, and with it every position, is unchanged.

- Each species has several shapes (four soft corals, three fans) and several colour forms. Which one a coral gets depends only on where it is.
- There are three detail levels by distance. Where they change over, each pixel comes from one level or the other in a dithered pattern, so nothing pops.
- One surge wave crosses the whole reef, so neighbours lean together. How far each bends is set per species (`sway`).
- Placement uses each species' shallowest depth and range of rock slope. Light does not decide where they grow; it changes the drawn size.
- The torch casts no shadow onto them. It is held by the eye, so shadows would mostly be hidden, and marching them cost more than the rest of the coral drawing.

## Map of `src/`

- `main.ts`: the entry point. It shows a message if the demo cannot start.
- `app/`: the start-up (`run.ts`), the frame loop (`frame.ts`), the shared scene state (`scene.ts`) and the window hooks used by the tests (`hooks.ts`).
- `site/`: the written site description (`recipe.ts`) and the monthly temperature and sightings (`data.ts`).
- `terrain/`: the distance field of the rock and the surface mesh built from it.
- `fish/`: the `Fish` base class (`base.ts`) and its types (`types.ts`). The species are in `predators.ts`, `reef.ts` and `slow.ts`. `zoo.ts` lists them. `mesh.ts` builds each fish. `painter.ts` paints the skins.
- `wildlife/`: where fish are placed (`population.ts`), schools (`schools.ts`), fish behaviour (`behaviour.ts`) and the species label (`identify.ts`).
- `diver/`: the diver's skeleton, mesh, pose and the two buddy divers.
- `swim/`: the swimming physics.
- `growth/`: the growth placed on the reef (`place.ts`). Soft corals and sea fans: their species data (`species.ts`), families (`softcoral.ts`, `seafan.ts`), texture painting (`painter.ts`) and drawing (`render.ts`). Anemones, hard coral, sun coral and turf are in `shapes.ts`.
- `shaders/`: the WGSL shader text.
- `render/`: WebGPU setup, pipelines, render targets and bind groups.
- `input/`: keys, mouse, pointer lock and full screen.
- `ui/`: the on-screen panel and the species log.
- `maths/`: random numbers, noise, vectors and colour.

Tests are in `tests/`. The equivalence and frame rate checks are in `scripts/`.

## URL options

Add these to the end of the address. Several can be combined.

- `cam=x,y,z,yaw,pitch`: start the camera here. Default `-1,-21,3,-0.35,0.24`.
- `fish=name`: show one species alone, slowly turning, in front of the camera. Part of a name works, for example `fish=clown` or `fish=shark`. `fish=all` shows every species.
- `coral=name`: show one coral alone, slowly turning, in front of the camera: `coral=carnation`, `coral=dendronephthya`, `coral=sea fan` or `coral=annella`.
- `hud=0`: hide the panel and the log.
- `month=1` to `12`: the month for the sea temperature and sightings. Default `2` (February).
- `t=seconds`: the start time of the simulation clock. Default `0`.
- `torch=0`: start with the torch off.
- `view=first`: start in first person. Default is third person.
- `vis=metres`: how far the view reaches. Default `22`.

Keys: `W` and `S` swim forward and back. `A` and `D` turn. `Space` rises. `Ctrl` or `C` sinks. The arrow keys work too. Hold `R` to look around the diver. `T` toggles the torch, `V` switches view, `H` hides the panel and `M` toggles the sea sound. Click the canvas to start. The page asks for pointer lock first, then full screen.
