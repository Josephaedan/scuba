// Start-up: builds the reef, the fish, the diver and the pipelines in the prototype's order.
// The order of random draws is fixed. Changing it changes the whole reef.
import { sight } from "../lighting/sight";
import type { WreckLook } from "../shaders/terrain";
import { add } from "../maths/vec";
import { buildZoo, type AnimalLook } from "../fish/zoo";
import { fishOutline, fishParams } from "../fish/mesh";
import type { Fish } from "../fish/base";
import { compileSkins, paintSkins, TIERS } from "../fish/painter";
import { createBuddies } from "../diver/buddies";
import { makeDiver } from "../diver/pose";
import { makeSwim } from "../swim/swim";
import { skipShapes } from "../growth/shapes";
import { placeGrowth } from "../growth/place";
import { coatOf } from "../terrain/coat";
import { createReefChunks } from "../terrain/reef-chunks";
import { seatGrowth } from "../terrain/seat";
import { createSeabed } from "../terrain/seabed";
import { placeExtras, plantNaturally } from "../growth/extras";
import { openness, SPECIES, speciesOf } from "../growth/zoo";
import { createCorals } from "../growth/render";
import { createShag } from "../growth/shag";
import { createVegetation, siteHasCanopy } from "../growth/vegetation";
import { PLANTS } from "../growth/plant-species";
import { populate } from "../wildlife/population";
import { createMacro, pickMacro } from "../macro/macro";
import { selectRockSpecies, MACRO_DIVER } from "../macro/place";
import { buildMacroRock } from "../macro/rock";
import { meshSurface } from "../macro/surface";
import { createIdentifier } from "../wildlife/identify";
import { setupSchools } from "../wildlife/schools";
import { bigBoidShader, bigBoidShaderWithCurrent } from "../shaders/big-boids";
import { boidShader, boidShaderWithCurrent } from "../shaders/boids";
import { ZERO_CURRENT } from "../swim/current";
import { directGiant, giantState } from "../wildlife/giants";
import { initSchedule } from "../wildlife/schedule";
import { B, arr, bg } from "../render/bindings";
import { buf, shaderEdits, ST, VB, type Gpu } from "../render/gpu";
import { siteEdits } from "../shaders/water";
import {
  animalPipeline,
  supplePipeline,
  boidsPipeline,
  choosePipeline,
  cullPipeline,
  diverPipeline,
  macroPipelines,
  macroRockPipeline,
  scenePipelines,
  reefPipeline,
  seatPipeline,
  shagPipeline,
  softCoralPipeline,
  vegetationPipeline,
} from "../render/pipelines";
import { createTargets } from "../render/targets";
import type { Groundwork } from "./groundwork";
import type { FieldPlan } from "../terrain/field";
import { createMagnifier } from "./magnify";
import { isNatural } from "../materials/presets";
import { createSurfaces } from "../materials/surfaces";
import { createFinish } from "../render/finish";
import { CUTOUT_POST } from "../shaders/post";
import type { Camera } from "../input/controls";
import { createDisplay, type Settings } from "../ui/hud";
import { createDiveSound } from "../sound";
import type { TimeSlot } from "../growth/zoo";
import type { Stage } from "../ui/stage";
import type { Site } from "../config/parse";
import { rewindToReefStart } from "../maths/noise";
import {
  createGpuTimer,
  createQualityController,
  type QualityLevel,
  type QualityMode,
} from "./quality";
import type { Scene } from "./scene";

export interface BuildOptions {
  site: Site;
  /** Species entries as data. Each is checked, and a bad one is reported in the notices. */
  entries: unknown[];
  gpu: Gpu;
  stage: Stage;
  settings: Settings;
  /** "hidden" builds the display but hides it, "off" does not build it. */
  display: "shown" | "hidden" | "off";
  /** A starting camera in place of the site's start point. */
  camera?: { x: number; y: number; z: number; yaw: number; pitch: number };
  /** One species to show alone, or "all". */
  fish: string;
  /** One soft coral or sea fan to show alone. */
  coral: string;
  /** One plant, kelp, algae, or seagrass species to show alone. */
  plant: string;
  /** Draws the ground as ship plating, to look at that material. */
  plating: boolean;
  /** Leaves out the wildlife's month and time of day. */
  unscheduled: boolean;
  /** How the animals are drawn. */
  animals: AnimalLook;
  /** "sunlit", or "prototype": the darker light and shorter sight that the comparison with the original needs. */
  light: "sunlit" | "prototype";
  /** Whether current & surge simulation pipelines are compiled (false for prototype equivalence). Default true. */
  currentsEnabled?: boolean;
  /** Where the simulation clock starts, in seconds. */
  time: number;
  /** Which dive number rotates the macro rock's species selection. */
  dive: number;
  /** Recording-only mode: draws only the ?fish= animal on a transparent background. */
  cutout?: boolean;
  /** Recording-only mode: draws the site background with no animals or divers. */
  noWorld?: boolean;
  /** Whether the diver has been told of the magnified view. */
  magnifyHint: { shown: boolean };
  /** Told when the diver picks a month (0 to 11) on the display. */
  onMonth: (month: number) => void;
  /** Told when the diver picks a time slot on the display. */
  onTimeSlot?: (slot: TimeSlot) => void;
  /** Told when the quality mode or active quality level changes. */
  onQuality?: (mode: QualityMode, level: QualityLevel) => void;
}

/** Something in the data the dive could not use as listed. The dive runs without it. */
export interface Notice {
  /** "invalid-species": an entry failed its check. "species": anything else about the species list. */
  code: "invalid-species" | "species";
  message: string;
}

/**
 * Starts everything that needs only the site and the plan of its terrain: every shader compiles, and the ground's
 * materials are painted, while the groundwork is done. It draws nothing from any random stream.
 */
export function startScene(
  o: BuildOptions,
  plan: FieldPlan,
  stopped: () => boolean,
) {
  const { site } = o;
  const { dev, fmt } = o.gpu;
  const zoo = buildZoo(site, o.entries, o.animals);

  // Compiling is the longest wait, so every shader starts as early as it can and compiles while the reef is
  // built. The species of each texture size come first. The first size is always made, so that there is one
  // to bind.
  const tiers = TIERS.map((_, tier) => {
    const list = zoo.fish.filter((F) => F.tier === tier);
    return tier && !list.length ? undefined : list;
  });
  const compiled = tiers.map((list) => list && compileSkins(dev, list));
  // Fish skins, painted once per species.
  // Each texture size has its own parameter buffer, indexed by the species' layer among that size.
  const skins = tiers.map((list, tier) => {
    if (!list) return undefined;
    const spb = buf(dev, fishParams(list), ST),
      olb = buf(dev, fishOutline(list), ST);
    return {
      spb,
      ...paintSkins(dev, list, spb, olb, tier, compiled[tier]!),
    };
  });
  const painting = (async () => {
    for (const skin of skins) if (skin && !stopped()) await skin.paint(stopped);
  })();
  painting.catch(() => {}); // as with `compiling` below

  // The ground's materials, compiling and painting while the reef is built.
  const wrecks = site.terrain.pieces.filter((p) => p.type === "wreck");
  const wreckLook: WreckLook | undefined = wrecks.length
    ? {
        overgrowth: Math.max(...wrecks.map((w) => w.overgrowth ?? 0.35)),
        rust: Math.max(...wrecks.map((w) => w.rust ?? 0.25)),
        ...(wrecks.some((w) => w.fuzz)
          ? { fuzz: wrecks.find((w) => w.fuzz)!.fuzz }
          : {}),
        ...(wrecks.some((w) => w.parts?.some((p) => p.kind === "flag"))
          ? { flag: true }
          : {}),
        ...(wrecks.some((w) => w.parts?.some((p) => p.kind === "bridge"))
          ? { paint: true }
          : {}),
        solid: wrecks.some((w) => w.solidShading),
        tint: !wrecks.some((w) => w.solidTint === false),
        tone: wrecks.find((w) => w.crustTone)?.crustTone,
        // Tufts grow only on "algae"; "silt" is that wreck's colours without them.
        ...(wrecks.some((w) => w.growthKind === "algae")
          ? {
              growthKind: "algae" as const,
              softGrowth: wrecks.some((w) => w.softGrowth),
            }
          : wrecks.some((w) => w.growthKind === "silt")
            ? { growthKind: "silt" as const }
            : {}),
      }
    : undefined;
  const surfaces = createSurfaces(dev, site.surfaces, o.plating, wreckLook);

  const hasCanopy = siteHasCanopy(site);
  shaderEdits.set(
    dev,
    siteEdits(
      site.waterColour,
      plan.layered,
      hasCanopy,
      wrecks.some((w) => w.closeSchools),
      o.light === "sunlit",
    ),
  );
  // The rest of the pipelines need only the terrain's query.
  const useCurBoids = o.currentsEnabled !== false;
  const lit = plan.wgsl("sample");
  const compiling = Promise.all([
    scenePipelines(
      dev,
      fmt,
      lit,
      plan.layered ? surfaces.layered : surfaces.shader,
      plan.layered,
      o.animals === "graphic",
      isNatural(site),
    ),
    boidsPipeline(
      dev,
      plan.wgsl("load"),
      useCurBoids ? boidShaderWithCurrent : boidShader,
    ),
    cullPipeline(dev, lit),
    diverPipeline(dev, lit),
    zoo.fish.some((F) => F.motion)
      ? animalPipeline(dev, lit, o.animals === "graphic")
      : undefined,
    softCoralPipeline(dev, lit, isNatural(site)),
    reefPipeline(dev, lit, isNatural(site)),
    site.vegetation?.length || o.plant
      ? vegetationPipeline(dev, lit)
      : undefined,
    plan.layered ? undefined : seatPipeline(dev, lit, surfaces.shader),
    zoo.macro.length ? macroPipelines(dev, lit) : undefined,
    macroRockPipeline(
      dev,
      lit,
      plan.layered ? surfaces.layered : surfaces.shader,
      plan.layered,
      isNatural(site),
    ),
    zoo.schools.some((s) => s.fish.giant)
      ? boidsPipeline(
          dev,
          plan.wgsl("load"),
          useCurBoids ? bigBoidShaderWithCurrent : bigBoidShader,
        )
      : undefined,
    wreckLook?.growthKind === "algae"
      ? shagPipeline(dev, lit, wreckLook.softGrowth)
      : undefined,
    zoo.fish.some((F) => F.supple && !F.motion)
      ? supplePipeline(dev, lit, o.animals === "graphic")
      : undefined,
    o.light === "sunlit" && !o.cutout ? createFinish(dev, fmt, lit) : undefined,
    isNatural(site) ? choosePipeline(dev) : undefined,
  ]);
  compiling.catch(() => {}); // finish() hears of it; a build that failed first has no one waiting

  return {
    zoo,
    skins,
    painting,
    surfaces,
    useCurBoids,
    compiling,
  };
}

/**
 * Builds everything a dive draws. It does not await, so the draws from the shared random stream cannot
 * be interleaved with another dive's, and every load of a site gives the same reef.
 *
 * Every buffer and texture must be made with `o.gpu.dev`: the session tracks what the device creates and
 * destroys it on close.
 */
export function buildScene(
  o: BuildOptions,
  started: ReturnType<typeof startScene>,
  ready: Groundwork,
): {
  scene: Scene;
  notices: Notice[];
  /**
   * Waits for the pipelines and the ground's materials, binds them, paints the skins and sets the test hooks.
   * The dive can start when it resolves. `stopped` says that the dive is over, and then nothing more is done.
   * The scene is complete only once this has resolved.
   */
  finish: (stopped: () => boolean) => Promise<void>;
} {
  const { site, stage, settings } = o;
  const { dev, ctx, fmt } = o.gpu;
  const cv = stage.canvas;
  cv.setAttribute("aria-label", `3D underwater view of ${site.name}`);
  rewindToReefStart();

  const { zoo, skins, painting, surfaces, useCurBoids, compiling } = started;
  const notices = zoo.problems.map((message, i): Notice => ({
    code: i < zoo.rejected ? "invalid-species" : "species",
    message,
  }));

  // Terrain.
  const t0 = performance.now();
  const T = ready.terrain;
  const tv = buf(dev, T.V, VB | ST),
    ti = buf(dev, T.I, ST | GPUBufferUsage.INDEX),
    th = T.hull && buf(dev, T.hull, VB);

  // Growth: the prototype's draws for its shapes, then where everything goes.
  skipShapes();
  const { inst, vtx } = placeGrowth(T, site);

  // Fish: every solitary fish is placed here.
  const shown = pickMacro(o.fish, zoo.macro, zoo.fish);
  const pop = populate(
    dev,
    vtx,
    inst,
    T.field,
    shown ? "" : o.fish,
    zoo.fish,
    ready.animals,
  );
  const { FB } = pop;
  // Sponges and the like the prototype had none of, clear of the animals that sit on the rock.
  const resting = pop.indiv
      .filter((f) => f.b === "rest" || f.b === "crawl")
      .map((f) => f.p),
    natural = isNatural(site),
    added = (natural ? plantNaturally : placeExtras)(T, site, inst, resting);
  // there the scattered growth only gave its places, and its anemones
  if (natural)
    inst.splice(
      0,
      inst.length,
      ...inst.filter((o) => SPECIES[speciesOf(o)].data.kind === "anemone"),
    );

  // Small animals, from streams of their own.
  // Pick a rotating subset of the site's own macro species for the macro rock (never invent species).
  const rockSpecies = selectRockSpecies(zoo.macro, o.dive);
  const needAnemone = rockSpecies.some((s) => s.entry.habitat === "anemone");
  const rock = buildMacroRock(site, T, needAnemone);
  if (rock.hasMesh) T.field.addMacroRock(rock);
  const rockV = rock.hasMesh ? buf(dev, rock.V, VB) : undefined,
    rockI = rock.hasMesh ? buf(dev, rock.I, GPUBufferUsage.INDEX) : undefined,
    rockH = rock.hasMesh && rock.hull ? buf(dev, rock.hull, VB) : undefined;

  const macro = createMacro({
    dev,
    species: zoo.macro,
    ground: {
      surface: meshSurface(T.V, T.I, T.reefN),
      growth: [...inst, ...added],
      floorY: T.field.floorHeight,
      distance: T.field.distance,
    },
    rock: rockSpecies.length
      ? {
          ground: {
            surface: rock.surface,
            growth: rock.growth,
            floorY: T.field.floorHeight,
            distance: T.field.distance,
            clearance: MACRO_DIVER,
          },
          species: new Set(rockSpecies.map((s) => s.key)),
        }
      : undefined,
    shown,
    all: pop.sq === "all",
    firstId: zoo.fish.length,
    schedule: o.unscheduled ? undefined : { site, settings },
  });
  // the corals' colours on the ground, for where they are too far off to be drawn
  const coat = natural ? buf(dev, coatOf(T.V, added), VB | ST) : undefined,
    rockCoat =
      natural && rockV
        ? buf(dev, new Uint32Array(rock.V.length / 8), VB)
        : undefined;
  // Add the macro rock's small growth after createMacro so it never alters reef anemone hosts.
  added.push(...rock.growth);
  if (shown) settings.third = false;

  const sdf = T.field.createTexture(dev),
    smpl = dev.createSampler({ magFilter: "linear", minFilter: "linear" });

  // Diver and buddies.
  const dm = ready.diver,
    dvb = buf(dev, dm.v, VB),
    dvn = dm.v.length / 15,
    diver = makeDiver(
      [0, 0, 0],
      [0.72, 0.68, 0.7],
      [1.0, 0.095, 0.055],
      [1.0, 0.095, 0.055],
    );
  diver.tip = dm.tip;
  const dbn = buf(dev, diver.out, ST);
  const fpbn = buf(dev, new Float32Array(16 * 16), ST);
  const buddies = createBuddies(dev, dm.tip);

  const gd = new Float32Array(72),
    gu = buf(dev, gd, GPUBufferUsage.UNIFORM);
  const ventBuf = buf(dev, new Float32Array(16), GPUBufferUsage.UNIFORM);
  const curData = new Float32Array(12);
  const curBuf = buf(dev, curData, GPUBufferUsage.UNIFORM);
  const corals = createCorals(dev, {
    globals: gu,
    pieces: [...inst, ...added],
    site,
    param: o.coral,
    normal: T.field.gradient,
    shadow: T.field.shadowAt,
    shapes: ready.shapes,
  });
  if (corals.specimen) settings.third = false;
  const vegetation = createVegetation(dev, gu, T, site, o.plant);
  if (vegetation.specimen) settings.third = false;
  // The reef mesh in chunks, to be drawn finer near the eye. Its fine shape leaves the rock whole where animals
  // lie or walk; growth moves with the rock instead (terrain/seat.ts).
  // A wreck or slope site's ground is drawn as it is, so there is nothing to shape or to seat.
  const rests: number[] = [];
  for (const f of pop.indiv)
    if (f.b === "rest" || f.b === "perch")
      // the smallest are looked under a little beyond their own length
      rests.push(...f.h, Math.max(0.25, f.z * 0.5));
    // a walker keeps within a couple of metres of home each way
    else if (f.b === "crawl") rests.push(...f.h, 2);
  // Small animals creep and hop within a few times their length of home, on the mesh's own surface. One on an
  // anemone goes with it, so the anemone must not be moved either.
  const still: number[] = [];
  for (const { show, home, z, perch } of macro.animals)
    if (perch.rim) still.push(...perch.rim.centre, perch.rim.radius);
    else if (!show && !perch.mount) still.push(...home, 0.3 + z);
  // so do the fish of an anemone
  for (const { b, A } of pop.indiv)
    if (b === "anem" && A) still.push(...A.p, 0.5 * A.s);
  const reef = T.field.layered
    ? undefined
    : createReefChunks(dev, T, rests, [...inst, ...added], still);

  // The seabed beyond the reef mesh. finish() makes what is near the start, the rest as the diver swims.
  let ground: (points: GPUBuffer) => GPUBindGroup;
  const seabed = createSeabed(dev, T.field, {
    layered: T.field.layered,
    grows: [0, 1, 2, 3, 4, 5].map((k) => inst.some((g) => g.k === k)),
    removed: (g) => corals.forget(g),
    group: (points) => ground(points),
  });

  // Distance field for the schools, then the schools themselves.
  T.field.upload(dev, sdf);
  const { schools, bind: bindSchools } = setupSchools(dev, zoo.schools, {
    gu,
    sdf,
    FB,
    // On a wreck site a school may gather against the plating: no fish starts inside it.
    clear: T.field.layered
      ? (p) => {
          for (let i = 0; i < 12 && T.field.distance(p) < 0.3; i++)
            p = add(p, T.field.gradient(p), 0.35);
          return p;
        }
      : undefined,
  });

  console.log(
    `diver ${(dvn / 3) | 0} tris; fish ${zoo.fish.length} species, ${FB.map((b) => b.map((x) => (x.n / 3) | 0).join("/")).join(" ")} tris`,
  );
  console.log(
    `built in ${(performance.now() - t0).toFixed(0)} ms, ${(T.I.length / 3) | 0} reef triangles, ${inst.length} corals (${[0, 1, 2, 3, 4, 5].map((k) => inst.filter((o) => o.k === k).length)}), ${added.length} added, ${pop.indiv.length} fish, ${zoo.schools.reduce((a, s) => a + s.k, 0)} schooling`,
  );
  if (vegetation.count > 0)
    console.log(`vegetation: ${vegetation.count} plants`);

  // Camera and display.
  const cq = o.camera,
    cam: Camera = {
      p: cq
        ? [cq.x, cq.y, cq.z]
        : [site.start.x, -site.start.depth, site.start.z],
      yaw: cq ? cq.yaw : site.start.yaw,
      pit: cq ? cq.pitch : site.start.pitch,
      v: [0, 0, 0],
    };
  if (!o.unscheduled)
    initSchedule(
      pop,
      schools,
      site,
      settings.month,
      settings.timeSlot,
      sight(settings),
      cam.p,
      T.field,
    );
  const K: Record<string, number> = {},
    tap: Record<string, number> = {},
    ob = [0, 0],
    me = makeSwim(cam.yaw);
  const clock = {
    last: 0,
    t: o.time,
    start: 0,
    ema: 16,
    fr: 0,
    slow: 0,
    scale: 1,
  };
  const view = {
    eye: [...cam.p],
    VF: [0, 0, -1],
    fol: [...cam.p],
    bv: [0, 0, 0],
    dist: 2.7,
  };
  const input = { two: false };
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const gpuTimer = createGpuTimer(dev, o.gpu.hasTimestamps);
  const quality = createQualityController({
    initialMode: settings.quality,
    onChange: (mode, level) => {
      settings.quality = mode;
      hud?.setQuality(mode);
      o.onQuality?.(mode, level);
    },
  });
  const sound = createDiveSound();
  const hud =
    o.display === "off"
      ? null
      : createDisplay(
          stage,
          site,
          settings,
          o.display === "hidden",
          o.onMonth,
          o.onTimeSlot,
          (mode) => quality.setMode(mode, false),
          sound,
        );

  // Render targets and the post-processing bind group. The targets are first sized by the first frame, after
  // finish(), so the pipeline is there by then.
  let post: (hdr: GPUTextureView, dep: GPUTextureView) => GPUBindGroup;
  const targets = createTargets(dev, cv, (hdr, dep) => post(hdr, dep));

  // The identifier reads the scene when it updates, so it takes a getter. That lets the object be typed as Scene.
  const built: Omit<Scene, "pipes" | "bind"> = {
    site,
    stage,
    hud,
    dev,
    ctx,
    cam,
    K,
    tap,
    ob,
    input,
    settings,
    clock,
    view,
    calm,
    swim: me,
    pop,
    macro,
    macroRock: {
      rock,
      v: rockV,
      i: rockI,
      h: rockH,
      coat: rockCoat,
      species: rockSpecies.map((s) => s.key),
    },
    growth: { inst, added, vtx, corals },
    vegetation,
    shag: undefined,
    T,
    reef,
    seabed,
    tv,
    ti,
    th,
    coat,
    diver,
    dvb,
    dvn,
    dm,
    dbn,
    fpbn,
    ventBuf,
    curBuf,
    curData,
    currentState: ZERO_CURRENT,
    openCurrentState: ZERO_CURRENT,
    snowDrift: [0, 0, 0],
    bubbleCurrent: [0, 0, 0],
    sound,
    buddies,
    schools,
    gu,
    gd,
    targets,
    identify: createIdentifier(
      () => scene,
      zoo.fish.length + zoo.macro.length,
      hud,
      dev,
    ),
    quality,
    gpuTimer,
    magnify: createMagnifier(dev),
    magnifyHint: o.magnifyHint,
    // finish() makes the groups, once the pipeline is there
    post: (hdr, dep) => post(hdr, dep),
    flip: 0,
    cutout: o.cutout ?? false,
    noWorld: o.noWorld ?? false,
  };
  // finish() adds the pipelines and what is bound to them.
  const scene = built as Scene;
  const cutoutReady = o.cutout
    ? (() => {
        const mod = dev.createShaderModule({
          label: "cutout-post",
          code: CUTOUT_POST,
        });
        return dev.createRenderPipelineAsync({
          label: "cutout-post",
          layout: "auto",
          vertex: { module: mod, entryPoint: "vs" },
          fragment: {
            module: mod,
            entryPoint: "fs",
            targets: [{ format: fmt }],
          },
          primitive: { topology: "triangle-list" },
        });
      })()
    : undefined;

  window.__surfaces = surfaces;
  // Hooks for the tests and for debugging, set once the skins are painted.
  const publish = () => {
    window.__b = buddies;
    window.__site = site;
    window.__zoo = zoo.fish;
    window.__giants = { state: giantState, direct: directGiant };
    window.__schoolFish = (id) => scene.identify.schoolFish(id);
    window.__show = pop.show;
    window.__macro = macro;
    window.__macroRock = scene.macroRock && {
      rock: scene.macroRock.rock,
      species: scene.macroRock.species,
    };
    window.__s = me;
    window.__ob = ob;
    window.__K = K;
    window.__cam = cam;
    window.__d = diver;
    window.__fps = () => 1000 / clock.ema;
    window.__t = {
      indiv: pop.indiv,
      sch: schools,
      smp: T.field.distance,
      growth: inst,
    };
    window.__reef = {
      added,
      species: (g) => SPECIES[speciesOf(g)].data.id,
      reach: (g) => corals.reach(speciesOf(g)),
      open: (id) =>
        openness(
          SPECIES.find((x) => x.data.id === id)!.data,
          settings.timeSlot,
        ),
      shadowStats: () => corals.shadowStats(),
      counted: corals.counted,
    };
    window.__coral = corals.specimen;
    window.__plant = vegetation.specimen;
    window.__vegetation = {
      count: vegetation.count,
      hasCanopy: vegetation.hasCanopy,
      species: () => [
        ...new Set(vegetation.instances.map((i) => PLANTS[i.sp].id)),
      ],
    };
    window.__stream = {
      mesh: { V: T.V, I: T.I },
      // none on a wreck or slope site, whose ground is not shaped
      reef: reef!,
      seabed,
      floorHeight: T.field.floorHeight,
      distance: T.field.distance,
      eye: () => [...view.eye],
      looking: () => [...view.VF],
      drawn: (o) => corals.drew(o),
      depthAt: (p) => scene.magnify.depthAt(p),
    };
    window.__dive = () => ({
      depth: -cam.p[1],
      position: [...cam.p],
      speciesSeen: [...scene.identify.seen.keys()],
      landmarksSeen: [...scene.identify.seenLandmarks.keys()],
      fps: 1000 / clock.ema,
      time: clock.t,
      torch: settings.torch === 1,
      timeSlot: settings.timeSlot,
      quality: quality.mode,
      qualityLevel: quality.level,
      currents: settings.currents,
      current: scene.currentState,
      openCurrent: scene.openCurrentState,
      snowDrift: [...scene.snowDrift],
      bubbleCurrent: [...scene.bubbleCurrent],
    });
    window.__quality = () => {
      const st = seabed.stats();
      const byLevel: [number, number, number] = [0, 0, 0];
      for (const t of st.tiles) byLevel[t.level]++;
      let fishHi = 0,
        fishLo = 0;
      for (const q of pop.groups) {
        fishHi += q.nh;
        fishLo += q.nl;
      }
      return {
        ...quality.snapshot(),
        resolution: {
          width: targets.W,
          height: targets.H,
          scale: quality.state.resScale,
        },
        reefChunks: reef ? reef.drawn() : null,
        seabedTiles: {
          held: st.held,
          byLevel,
        },
        growthDrawn: corals.drawnStats(),
        fishDrawn: {
          hi: fishHi,
          lo: fishLo,
          schoolLoOnly: quality.state.schoolLoOnly,
        },
        gpuMs: gpuTimer.lastMs,
        timestampsSupported: gpuTimer.supported,
      };
    };
  };

  /** The bind groups, once there are pipelines to make them for. */
  const bind = ([
    sp,
    pB,
    pK,
    pD,
    pA,
    pSoft,
    pReef,
    pVeg,
    ,
    pM,
    pMR,
    pBig,
    pShag,
    pSupple,
    finishing,
    pChoose,
  ]: Awaited<typeof compiling>): void => {
    // Bindings 8 and 9 are the distance field and its sampler, which every reef-facing pass reads.
    const lg = (p: GPURenderPipeline, ...x: GPUBindingResource[]) =>
      dev.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: [
          ...x.map((resource, binding) => ({ binding, resource })),
          { binding: 8, resource: sdf.createView() },
          { binding: 9, resource: smpl },
        ],
      });
    const fb = (b: GPUBuffer, i: GPUBuffer, F: Fish) => {
      const { spb, tC, tD, tF, fsm } = skins[F.tier]!;
      return dev.createBindGroup({
        layout: (F.motion
          ? pA!
          : F.supple
            ? pSupple!
            : sp.pF
        ).getBindGroupLayout(0),
        entries: [
          B(gu),
          B(b),
          B(i),
          B(spb),
          arr(tC),
          arr(tD),
          arr(tF),
          fsm,
          sdf.createView(),
          smpl,
        ].map((resource, binding) => ({
          binding,
          resource,
        })),
      });
    };
    // The ground reads its points from a buffer: the reef mesh's, or a seabed tile's.
    ground = (points) =>
      reef
        ? lg(
            sp.pT,
            B(gu),
            ...surfaces.bindings,
            B(points),
            B(reef.pin),
            B(ti),
            ...(coat ? [B(coat)] : []),
          )
        : lg(sp.pSea!, B(gu), ...surfaces.bindings, B(points));
    // The seabed near the start is made now.
    seabed.update(
      cam.p,
      sight(settings),
      Infinity,
      quality.state.seabedMinLevel,
    );
    scene.pipes = { ...sp, pB, pK, pD, pA, pBig, pSupple };
    scene.bind = {
      bT: reef ? ground(tv) : lg(sp.pT, B(gu), ...surfaces.bindings),
      bDepth: sp.pDepth && bg(dev, sp.pDepth, B(gu)),
      bD: lg(pD, B(gu), B(dbn)),
      bFP: lg(pD, B(gu), B(fpbn)),
      bX: buddies.map((b) => lg(pD, B(gu), B(b.b))),
      bS: bg(dev, sp.pS, B(gu)),
      bN: bg(dev, sp.pN, B(gu), B(ventBuf), B(curBuf)),
    };
    post = (hdr, dep) =>
      o.cutout && scene.pCutout
        ? bg(dev, scene.pCutout, B(gu), hdr, dep)
        : lg(sp.pP, B(gu), hdr, dep);
    scene.finish = finishing?.(gu, [
      { binding: 8, resource: sdf.createView() },
      { binding: 9, resource: smpl },
    ]);
    if (pM) macro.use(pM, lg(pM.body, B(gu)), gu);
    if (scene.macroRock) {
      scene.macroRock.pipe = pMR;
      scene.macroRock.bind = lg(pMR, B(gu), ...surfaces.bindings);
    }
    corals.use(
      pSoft,
      pReef,
      [
        { binding: 8, resource: sdf.createView() },
        { binding: 9, resource: smpl },
      ],
      curBuf,
      pChoose,
    );
    if (pVeg) vegetation.use(pVeg, curBuf);
    if (pShag)
      scene.shag?.use(pShag, [
        { binding: 8, resource: sdf.createView() },
        { binding: 9, resource: smpl },
      ]);
    for (const g of pop.groups) {
      g.gh = fb(g.b, g.hi, g.F);
      g.gl = fb(g.b, g.lo, g.F);
    }
    bindSchools(pB, pK, fb, pBig, useCurBoids ? curBuf : undefined);
  };

  /* The long work, left to run outside this function so that the build stays one unbroken run. The loading
     message stays until the graphics card is done, not a still picture. */
  const finish = async (stopped: () => boolean): Promise<void> => {
    // Asks where the drawn rock is under the growth, while the skins are still being painted.
    const seating = compiling.then(async (p) => {
      if (reef && !stopped())
        await seatGrowth(
          dev,
          p[8]!,
          reef.under,
          [...inst, ...added],
          // the rock is held stiller under the natural look's pieces, so they need not be sunk as far into it
          (o) => corals.footing(o) * (o.own ? 0.5 : 1),
        ).catch((e) => {
          // closing while this waits rejects it, which is of no account then
          if (!stopped()) throw e;
        });
    });
    const [pipelines, map, tufts] = await Promise.all([
      compiling,
      ready.map,
      ready.tufts,
      seating,
      surfaces.painted,
      corals.painted,
      painting,
    ]);
    if (stopped()) return;
    if (map) hud?.setMap(map);
    if (tufts) {
      scene.shag = createShag(dev, gu, tufts);
      console.log(`wreck tufts: ${scene.shag.count}`);
    }
    if (cutoutReady) scene.pCutout = await cutoutReady;
    if (stopped()) return;
    bind(pipelines);
    // closing while this waits rejects it, which is of no account then
    if (stopped()) return;
    await dev.queue.onSubmittedWorkDone();
    if (!stopped()) publish();
  };

  return { scene, notices, finish };
}
