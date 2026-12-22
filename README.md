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
npm run schema       # rewrites schema/site.v1.schema.json after a change to the schema
npm test             # builds, then runs the browser tests in Chrome and Edge
```

To run the demo, open `dist/index.html` in Chrome or Edge. You can also open it straight from the file system.

`npm test` drives the built file in real Chrome, with every test, and in Microsoft Edge, with the dive test only. The tests press real keys, click the canvas and take screenshots. They fail on any script error, any GPU error or any extra network request. Screenshots go to `test-output/captures/`.

To test another build of the demo, set the environment variable `RR_URL` to its address before running `npm test`.

The equivalence check compares a build with the original file. It is not part of `npm test`:

```sh
npm run equivalence -- --out test-output/equivalence
```

It runs both pages on a synthetic clock: an init script replaces `performance.now` and `requestAnimationFrame`, so each frame advances exactly 1000 / 60 ms. It then runs a fixed 180 frames and compares the CPU state (build statistics, fish positions, school centres, terrain samples, every buffer and texture upload hashed) and the shader text of each module. It also compares three screenshot pairs with a noise floor: the original is rendered twice, and the candidate is compared with the original. The report prints the maximum channel difference and the percentage of differing pixels for each pair. Use `--original` and `--candidate` to pick the two files.

`npm run fps` compares the frame rate of the two at 2560 × 1440. Close other programs that use the GPU first.

## Sites

Each site is one file, `sites/<id>.json`. The file name must match its `id`. All sites are built into the HTML file, and `?site=<id>` chooses one. The default is `richelieu-rock`. Under `npm run dev`, saving a site file reloads the page with the change. In a built file, run `npm run build` again.

The format is checked when the site loads. A wrong value is reported on the page with the name of the field. The format is published as [`schema/site.v1.schema.json`](schema/site.v1.schema.json). It is generated from `src/config/schema.ts`, which also gives the TypeScript types. A test fails if the two differ. Put `"$schema": "../schema/site.v1.schema.json"` in a site file to get completion in your editor. The published schema cannot state rules that compare two fields, such as "a crest is shallower than the sand". Loading checks those.

`sites/minimal.json` is the smallest useful configuration: `schemaVersion`, `id`, `name`, a sand depth and one pinnacle. A missing start point, macro rock or boundary is worked out from the rock, the same way on every visit.

Distances are in metres. `x` is east and `z` is south of the centre. Depths are positive numbers below the surface.

Any fact can have a `source`, or `"guess": true` if nobody knows it. In the Richelieu Rock file, "dive guides" means the general descriptions that the prototype was built from. No single guide is named.

What is drawn today:

- **Drawn:** `pinnacle` pieces, and one `bay` piece. Temperature, sighting records and season notes by month. The species and coral lists give the record counts on the labels.
- **Accepted, not drawn yet:** other terrain pieces (`wall`, `slope`, `flat`, `channel`, `cave`, `sand`, `wreck`), visibility by month, time slots, landmarks, vegetation, abundance and the macro rock.
- **Limits of the current reef grid:** sand from 8 to 35 m, crests 3 m or deeper, and rock within 55 m of the centre. Roughness is added to the rock, so a shallow crest or rock near the edge can still be refused when the reef is built. So is a start point inside the rock.

The species list does not yet choose which fish appear. Every site gets the same fish, placed for its terrain, except that a site with no anemones gets no anemonefish. The school and patrol positions of some fish are still the ones chosen for Richelieu Rock.

## Putting a dive on a page

The dive is a TypeScript module with no framework: [`src/app/dive.ts`](src/app/dive.ts). Import it from the source with [Vite](https://vite.dev), which also bundles the module's stylesheet. No package is published.

Give it an element with a size. It fills that element, and keeps its own styles and ids to itself. Give it a site configuration (see [Sites](#sites)) as a plain object.

<!-- example -->

```js
// import { createDive } from "./src/app/dive";
// siteJson is a parsed site file, such as sites/richelieu-rock.json.
const dive = createDive(document.querySelector("#reef"), { month: 3 });
dive.on("species", ({ name }) => console.log(`Saw ${name}`));
dive.on("depth", ({ depth }) => console.log(`Depth ${depth} m`));
dive.on("ended", ({ reason }) => console.log(`Dive ended: ${reason}`));
if (await dive.load(siteJson)) dive.start();
```

Call `dive.close()` when you take the dive off the page.

| Call | What it does |
| --- | --- |
| `createDive(element, options)` | Makes a dive. Nothing is drawn until `load`. |
| `load(config)` | Checks the configuration and builds it, replacing any site loaded before. Resolves to the checked site, or to `null` if a later `load` or `close` took over. Rejects with a `DiveError`. |
| `start()` | Starts the dive. |
| `setMonth(1 to 12)`, `month` | The month for sea temperature and sightings. Kept across loads. |
| `setTimeSlot(slot)`, `timeSlot` | `"earlyMorning"`, `"afternoon"` (default) or `"night"`. Reported, but it does not change the picture yet. |
| `on(type, listener)` | Listens. Returns a function that stops listening. |
| `close()` | Releases graphics memory, listeners, sound, animation, full screen and the elements it added. Safe to call twice, and while loading. A closed dive cannot be used again. |

Options: `display` (`"shown"`, `"hidden"` until H is pressed, or `"off"`), `month`, `timeSlot`, `view` (`"first"` or `"third"`), `visibility` in metres, `torch`, and, for demos and tests, `camera`, `fish` and `time`.

| Event | Sent |
| --- | --- |
| `species` `{ name, scientificName }` | Once for each species or coral, when the diver first identifies it. |
| `depth` `{ depth }` | When the depth changes by 0.1 m, at most twice a second. |
| `timeSlot` `{ timeSlot }` | When the slot changes. |
| `ended` `{ reason }` | A loaded dive is over: `"closed"`, `"replaced"` or `"device-lost"`. |
| `error` `{ error }` | A failure after `load` succeeded: a lost graphics device. |

A `DiveError` has a `code`: `"no-webgpu"`, `"invalid-site"` (the message names the field), `"device-lost"`, `"closed"` or `"failed"`. The diver also sees a message in the element.

A page can hold several dives. The keys drive the one started or clicked last. Keys typed into the page's own text fields are left alone.

## Publishing

Every merge to `main` is published to <https://josephaedan.github.io/scuba/> by GitHub Actions. Each pull request is typechecked and built first. The browser tests need a real graphics card, so run `npm test` locally before merging.

## Differences from the prototype

A frame step can no longer be negative. In the prototype, the first frame after the reef is built could take a step of about -10 seconds, which threw the camera and the swimmer away. Nothing else in the simulation is changed.

## Map of `src/`

- `main.ts`: the demo page. It uses only the public interface.
- `app/`: the public interface (`dive.ts`), the start-up (`run.ts`), the frame loop (`frame.ts`), the shared scene state (`scene.ts`) and the window hooks used by the tests (`hooks.ts`).
- `config/`: the site format (`schema.ts`), loading and defaults (`parse.ts`) and the bundled sites (`sites.ts`).
- `terrain/`: the distance field of the rock and the surface mesh built from it.
- `fish/`: the `Fish` base class (`base.ts`) and its types (`types.ts`). The species are in `predators.ts`, `reef.ts` and `slow.ts`. `zoo.ts` lists them. `mesh.ts` builds each fish. `painter.ts` paints the skins.
- `wildlife/`: where fish are placed (`population.ts`), schools (`schools.ts`), fish behaviour (`behaviour.ts`) and the species label (`identify.ts`).
- `diver/`: the diver's skeleton, mesh, pose and the two buddy divers.
- `swim/`: the swimming physics.
- `growth/`: the corals, sea fans and anemones placed on the reef.
- `shaders/`: the WGSL shader text.
- `render/`: WebGPU setup, pipelines, render targets and bind groups.
- `input/`: keys, mouse, pointer lock and full screen.
- `ui/`: the dive's own part of the page (`stage.ts`, `dive.css`), the on-screen panel and the species log.
- `maths/`: random numbers, noise, vectors and colour.

Tests are in `tests/`. The equivalence and frame rate checks are in `scripts/`.

## URL options

Add these to the end of the address. Several can be combined.

- `site=id`: the site to dive. Default `richelieu-rock`.
- `cam=x,y,z,yaw,pitch`: start the camera here. Default: the site's start point.
- `fish=name`: show one species alone, slowly turning, in front of the camera. Part of a name works, for example `fish=clown` or `fish=shark`. `fish=all` shows every species.
- `hud=0`: hide the panel and the log.
- `month=1` to `12`: the month for the sea temperature and sightings. Default `2` (February).
- `t=seconds`: the start time of the simulation clock. Default `0`.
- `torch=0`: start with the torch off.
- `view=first`: start in first person. Default is third person.
- `vis=metres`: how far the view reaches. Default `22`.

Keys: `W` and `S` swim forward and back. `A` and `D` turn. `Space` rises. `Ctrl` or `C` sinks. The arrow keys work too. Hold `R` to look around the diver. `T` toggles the torch, `V` switches view, `H` hides the panel and `M` toggles the sea sound. Click the canvas to start. The page asks for pointer lock first, then full screen.
