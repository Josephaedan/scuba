// Start-up: builds the reef, the fish, the diver and the pipelines in the prototype's order.
// The order of random draws is fixed. Changing it changes the whole reef.
import { buildZoo } from "../fish/zoo";
import { fishOutline, fishParams } from "../fish/mesh";
import type { Fish } from "../fish/base";
import { compileSkins, paintSkins, TIERS } from "../fish/painter";
import { createBuddies } from "../diver/buddies";
import { diverMesh } from "../diver/mesh";
import { makeDiver } from "../diver/pose";
import { makeSwim } from "../swim/swim";
import { buildTerrain } from "../terrain/mesh";
import { growthKinds } from "../growth/shapes";
import { growthBuckets, placeGrowth } from "../growth/place";
import { createReefChunks } from "../terrain/reef-chunks";
import { createSeabed } from "../terrain/seabed";
import { createCorals } from "../growth/render";
import { populate } from "../wildlife/population";
import { createIdentifier } from "../wildlife/identify";
import { setupSchools } from "../wildlife/schools";
import { B, arr, bg } from "../render/bindings";
import { buf, ST, VB, type Gpu } from "../render/gpu";
import {
  animalPipeline,
  boidsPipeline,
  cullPipeline,
  diverPipeline,
  scenePipelines,
  softCoralPipeline,
} from "../render/pipelines";
import { createTargets } from "../render/targets";
import { createSurfaces } from "../materials/surfaces";
import type { Camera } from "../input/controls";
import { createDisplay, type Settings } from "../ui/hud";
import type { Stage } from "../ui/stage";
import type { Site } from "../config/parse";
import { rewindToReefStart } from "../maths/noise";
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
  /** Draws the ground as ship plating, to look at that material. */
  plating: boolean;
  /** Where the simulation clock starts, in seconds. */
  time: number;
  /** Told when the diver picks a month (0 to 11) on the display. */
  onMonth: (month: number) => void;
}

/** Something in the data the dive could not use as listed. The dive runs without it. */
export interface Notice {
  /** "invalid-species": an entry failed its check. "species": anything else about the species list. */
  code: "invalid-species" | "species";
  message: string;
}

/**
 * Builds everything a dive draws. It does not await, so the draws from the shared random stream cannot
 * be interleaved with another dive's, and every load of a site gives the same reef.
 *
 * Every buffer and texture must be made with `o.gpu.dev`: the session tracks what the device creates and
 * destroys it on close.
 */
export function buildScene(o: BuildOptions): {
  scene: Scene;
  notices: Notice[];
  /**
   * Waits for the ground's materials and paints the skins, then sets the test hooks. The dive can start when it resolves. `stopped` says that the
   * dive is over, and then nothing more is done.
   */
  finish: (stopped: () => boolean) => Promise<void>;
} {
  const { site, stage, settings } = o;
  const { dev, ctx, fmt } = o.gpu;
  const cv = stage.canvas;
  cv.setAttribute("aria-label", `3D underwater view of ${site.name}`);
  rewindToReefStart();

  const zoo = buildZoo(site, o.entries);
  const notices = zoo.problems.map((message, i): Notice => ({
    code: i < zoo.rejected ? "invalid-species" : "species",
    message,
  }));

  // The ground's materials, compiling and painting while the reef is built.
  const surfaces = createSurfaces(dev, site.surfaces, o.plating);

  // Terrain.
  const t0 = performance.now();
  const T = buildTerrain(site);
  const tv = buf(dev, T.V, VB | ST),
    ti = buf(dev, T.I, ST);

  // Growth: the shapes, then where they go. Shapes draw from the random stream first.
  const kinds = growthKinds().map((a) =>
    a.map((m) => {
      const v = new Float32Array(m.v);
      return { b: buf(dev, v, VB), n: v.length / 8 };
    }),
  );
  const { inst, vtx } = placeGrowth(T, site);
  const { vis, VI } = growthBuckets(dev, kinds, inst);
  // The reef mesh in chunks, to be drawn finer near the eye.
  const reef = createReefChunks(dev, T, inst);

  // Fish: every solitary fish is placed here.
  const pop = populate(dev, vtx, inst, T.field.floorHeight, o.fish, zoo.fish);
  const { FB } = pop;

  // Pipelines.
  const lit = T.field.wgsl("sample");
  // The species of each texture size. The first size is always made, so that there is one to bind.
  const tiers = TIERS.map((_, tier) => {
    const list = zoo.fish.filter((F) => F.tier === tier);
    return tier && !list.length ? undefined : list;
  });
  const compiled = tiers.map((list) => list && compileSkins(dev, list, lit));
  const sp = scenePipelines(dev, fmt, lit, surfaces.shader);
  const pB = boidsPipeline(dev, T.field.wgsl("load"));
  const sdf = T.field.createTexture(dev),
    smpl = dev.createSampler({ magFilter: "linear", minFilter: "linear" });

  // Diver and buddies.
  const dm = diverMesh(),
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
  const buddies = createBuddies(dev, dm.tip);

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
  const pK = cullPipeline(dev, lit);
  const pD = diverPipeline(dev, lit);
  const pA = zoo.fish.some((F) => F.motion)
    ? animalPipeline(dev, lit)
    : undefined;

  // Bind groups.
  const gd = new Float32Array(56),
    gu = buf(dev, gd, GPUBufferUsage.UNIFORM);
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
  // The ground reads its points from a buffer: the reef mesh's, or a seabed tile's.
  const ground = (points: GPUBuffer) =>
    lg(sp.pT, B(gu), ...surfaces.bindings, B(points), B(reef.pin), B(ti));
  const bT = ground(tv),
    bC = lg(sp.pC, B(gu)),
    bD = lg(pD, B(gu), B(dbn)),
    bX = buddies.map((b) => lg(pD, B(gu), B(b.b))),
    bS = bg(dev, sp.pS, B(gu)),
    bN = bg(dev, sp.pN, B(gu));
  const pR = softCoralPipeline(dev, lit),
    corals = createCorals(
      dev,
      pR,
      (...r) => bg(dev, pR, ...r),
      gu,
      inst,
      site,
      o.coral,
    );
  if (corals.specimen) settings.third = false;
  // The seabed beyond the reef mesh. What is near the start is made now, the rest as the diver swims.
  const seabed = createSeabed(dev, T.field, {
    grows: [0, 1, 2, 3, 4, 5].map((k) => inst.some((g) => g.k === k)),
    removed: (g) => corals.forget(g),
    group: ground,
  });
  const fb = (b: GPUBuffer, i: GPUBuffer, F: Fish) => {
    const { spb, tC, tD, tF, fsm } = skins[F.tier]!;
    return dev.createBindGroup({
      layout: (F.motion ? pA! : sp.pF).getBindGroupLayout(0),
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

  // Distance field for the schools, then the schools themselves.
  T.field.upload(dev, sdf);
  for (const g of pop.groups) {
    g.gh = fb(g.b, g.hi, g.F);
    g.gl = fb(g.b, g.lo, g.F);
  }
  const schools = setupSchools(dev, zoo.schools, {
    gu,
    sdf,
    pB,
    pK,
    FB,
    fb,
  });

  console.log(
    `diver ${(dvn / 3) | 0} tris; fish ${zoo.fish.length} species, ${FB.map((b) => b.map((x) => (x.n / 3) | 0).join("/")).join(" ")} tris`,
  );
  console.log(
    `built in ${(performance.now() - t0).toFixed(0)} ms, ${(T.I.length / 3) | 0} reef triangles, ${inst.length} corals (${kinds.map((_, k) => inst.filter((o) => o.k === k).length)}), ${pop.indiv.length} fish, ${zoo.schools.reduce((a, s) => a + s.k, 0)} schooling`,
  );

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
  seabed.update(cam.p, settings.visR, Infinity);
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
  const hud =
    o.display === "off"
      ? null
      : createDisplay(stage, site, settings, o.display === "hidden", o.onMonth);

  // Render targets and the post-processing bind group.
  const targets = createTargets(dev, cv, (hdr, dep) =>
    lg(sp.pP, B(gu), hdr, dep),
  );

  // The identifier reads the scene when it updates, so it takes a getter. That lets the object be typed as Scene.
  const scene: Scene = {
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
    growth: { inst, vtx, vis, VI, corals },
    T,
    reef,
    seabed,
    pipes: { ...sp, pB, pK, pD, pA },
    diver,
    dvb,
    dvn,
    dm,
    dbn,
    buddies,
    bind: { bT, bC, bD, bX, bS, bN },
    schools,
    gu,
    gd,
    targets,
    identify: createIdentifier(() => scene, zoo.fish.length, hud),
    flip: 0,
  };

  window.__surfaces = surfaces;
  // Hooks for the tests and for debugging, set once the skins are painted.
  const publish = () => {
    window.__b = buddies;
    window.__site = site;
    window.__zoo = zoo.fish;
    window.__show = pop.show;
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
    window.__coral = corals.specimen;
    window.__terrain = {
      mesh: { V: T.V, I: T.I },
      reef,
      seabed,
      floorHeight: T.field.floorHeight,
      distance: T.field.distance,
    };
    window.__dive = () => ({
      depth: -cam.p[1],
      position: [...cam.p],
      speciesSeen: [...scene.identify.seen.keys()],
      fps: 1000 / clock.ema,
      time: clock.t,
      torch: settings.torch === 1,
    });
  };

  /* The long work, left to run outside this function so that the build stays one unbroken run. The loading
     message stays until the graphics card is done, not a still picture. */
  const finish = async (stopped: () => boolean): Promise<void> => {
    const paintSkins = async () => {
      for (const skin of skins)
        if (skin && !stopped()) await skin.paint(stopped);
    };
    await Promise.all([surfaces.painted, paintSkins()]);
    if (stopped()) return;
    await dev.queue.onSubmittedWorkDone();
    if (!stopped()) publish();
  };

  return { scene, notices, finish };
}
