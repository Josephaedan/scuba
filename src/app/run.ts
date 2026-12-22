// Start-up: builds the reef, the fish, the diver and the pipelines in the prototype's order.
// The order of random draws is fixed. Changing it changes the whole reef.
import { ZOO, SCHOOLS } from "../fish/zoo";
import { fishOutline, fishParams } from "../fish/mesh";
import { paintSkins } from "../fish/painter";
import { createBuddies } from "../diver/buddies";
import { diverMesh } from "../diver/mesh";
import { makeDiver } from "../diver/pose";
import { makeSwim } from "../swim/swim";
import { N } from "../terrain/field";
import { buildTerrain } from "../terrain/mesh";
import { growthKinds } from "../growth/shapes";
import { growthBuckets, placeGrowth } from "../growth/place";
import { populate } from "../wildlife/population";
import { createIdentifier } from "../wildlife/identify";
import { setupSchools, uploadDistanceField } from "../wildlife/schools";
import { B, arr, bg } from "../render/bindings";
import { buf, ST, VB, type Gpu } from "../render/gpu";
import {
  boidsPipeline,
  cullPipeline,
  diverPipeline,
  scenePipelines,
} from "../render/pipelines";
import { createTargets } from "../render/targets";
import type { Camera } from "../input/controls";
import { createDisplay, type Settings } from "../ui/hud";
import type { Stage } from "../ui/stage";
import type { Site } from "../config/parse";
import { rewindToReefStart } from "../maths/noise";
import type { Scene } from "./scene";

export interface BuildOptions {
  site: Site;
  gpu: Gpu;
  stage: Stage;
  settings: Settings;
  /** "hidden" builds the display but hides it, "off" does not build it. */
  display: "shown" | "hidden" | "off";
  /** A starting camera in place of the site's start point. */
  camera?: { x: number; y: number; z: number; yaw: number; pitch: number };
  /** One species to show alone, or "all". */
  fish: string;
  /** Where the simulation clock starts, in seconds. */
  time: number;
  /** Told when the diver picks a month (0 to 11) on the display. */
  onMonth: (month: number) => void;
}

/**
 * Builds everything a dive draws. It does not await, so the draws from the shared random stream cannot
 * be interleaved with another dive's, and every load of a site gives the same reef.
 */
export function buildScene(o: BuildOptions): Scene {
  const { site, stage, settings } = o;
  const { dev, ctx, fmt } = o.gpu;
  const cv = stage.canvas;
  cv.setAttribute("aria-label", `3D underwater view of ${site.name}`);
  rewindToReefStart();

  // Terrain.
  const t0 = performance.now();
  const T = buildTerrain(site);
  const tv = buf(dev, T.V, VB),
    ti = buf(dev, T.I, GPUBufferUsage.INDEX);

  // Growth: the shapes, then where they go. Shapes draw from the random stream first.
  const kinds = growthKinds().map((a) =>
    a.map((m) => {
      const v = new Float32Array(m.v);
      return { b: buf(dev, v, VB), n: v.length / 8 };
    }),
  );
  const { inst, vtx } = placeGrowth(T);
  const { vis, VI } = growthBuckets(dev, kinds, inst);

  // Fish: every solitary fish is placed here.
  const pop = populate(dev, vtx, inst, T.field.floorY, o.fish);
  const { FB } = pop;

  // Pipelines.
  const sp = scenePipelines(dev, fmt);
  const pB = boidsPipeline(dev, T.field.sand);
  const h = N.map((n) => n >> 1),
    sdf = dev.createTexture({
      size: h,
      dimension: "3d",
      format: "r16float",
      usage: 6,
    }),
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
  const spb = buf(dev, fishParams(), ST),
    olb = buf(dev, fishOutline(), ST);
  const { tC, tD, tF, fsm } = paintSkins(dev, spb, olb);
  const pK = cullPipeline(dev);
  const pD = diverPipeline(dev);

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
  const bT = lg(sp.pT, B(gu)),
    bC = lg(sp.pC, B(gu)),
    bD = lg(pD, B(gu), B(dbn)),
    bX = buddies.map((b) => lg(pD, B(gu), B(b.b))),
    bS = bg(dev, sp.pS, B(gu)),
    bN = bg(dev, sp.pN, B(gu));
  const fb = (b: GPUBuffer, i: GPUBuffer) =>
    dev.createBindGroup({
      layout: sp.pF.getBindGroupLayout(0),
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

  // Distance field for the schools, then the schools themselves.
  uploadDistanceField(dev, sdf, h, T.field.D);
  for (const g of pop.groups) {
    g.gh = fb(g.b, g.hi);
    g.gl = fb(g.b, g.lo);
  }
  const schools = setupSchools(dev, { gu, sdf, pB, pK, FB, fb });

  console.log(
    `diver ${(dvn / 3) | 0} tris; fish ${ZOO.length} species, ${FB.map((b) => b.map((x) => (x.n / 3) | 0).join("/")).join(" ")} tris`,
  );
  console.log(
    `built in ${(performance.now() - t0).toFixed(0)} ms, ${(T.I.length / 3) | 0} reef triangles, ${inst.length} corals (${kinds.map((_, k) => inst.filter((o) => o.k === k).length)}), ${pop.indiv.length} fish, ${SCHOOLS.reduce((a, s) => a + s.k, 0)} schooling`,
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
    growth: { inst, vtx, vis, VI },
    T,
    tv,
    ti,
    pipes: { ...sp, pB, pK, pD },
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
    identify: createIdentifier(() => scene, hud),
    flip: 0,
  };

  // Hooks for the tests and for debugging.
  window.__b = buddies;
  window.__site = site;
  window.__zoo = ZOO;
  window.__show = pop.show;
  window.__s = me;
  window.__ob = ob;
  window.__K = K;
  window.__cam = cam;
  window.__d = diver;
  window.__fps = () => 1000 / clock.ema;
  window.__t = { indiv: pop.indiv, sch: schools, smp: T.field.smp };
  window.__dive = () => ({
    depth: -cam.p[1],
    position: [...cam.p],
    speciesSeen: [...scene.identify.seen.keys()],
    fps: 1000 / clock.ema,
    time: clock.t,
    torch: settings.torch === 1,
  });

  return scene;
}
