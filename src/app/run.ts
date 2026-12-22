// Start-up: builds the reef, the fish, the diver and the pipelines in the prototype's order, then starts the frame loop.
// The order of random draws is fixed. Changing it changes the whole reef.
import { buildZoo } from "../fish/zoo";
import type { DiveBundle } from "../species/bundle";
import { fishOutline, fishParams } from "../fish/mesh";
import type { Fish } from "../fish/base";
import { paintSkins, TIERS } from "../fish/painter";
import { createBuddies } from "../diver/buddies";
import { diverMesh } from "../diver/mesh";
import { makeDiver } from "../diver/pose";
import { makeSwim } from "../swim/swim";
import { N } from "../terrain/field";
import { parseSite } from "../config/parse";
import { buildTerrain } from "../terrain/mesh";
import { growthKinds } from "../growth/shapes";
import { growthBuckets, placeGrowth } from "../growth/place";
import { populate } from "../wildlife/population";
import { createIdentifier } from "../wildlife/identify";
import { setupSchools, uploadDistanceField } from "../wildlife/schools";
import { B, arr, bg } from "../render/bindings";
import { buf, openGpu, ST, VB } from "../render/gpu";
import {
  animalPipeline,
  boidsPipeline,
  cullPipeline,
  diverPipeline,
  scenePipelines,
} from "../render/pipelines";
import { createTargets } from "../render/targets";
import { bindControls, type Camera } from "../input/controls";
import { bindPanel, fail, notices, showSite, type Settings } from "../ui/hud";
import { createFrame } from "./frame";
import type { Scene } from "./scene";

/** Builds the dive and starts it. Returns once the first frame has been requested. */
export async function run(bundle: DiveBundle): Promise<void> {
  if (!navigator.gpu)
    return fail(
      "This dive needs WebGPU. Open it in a current version of Chrome or Edge.",
    );
  const q = new URLSearchParams(location.search);
  const site = parseSite(bundle.site);
  showSite(site);
  const cv = document.getElementById("c") as HTMLCanvasElement;
  const gpu = await openGpu(cv);
  if (!gpu) return;
  const { dev, ctx, fmt } = gpu;
  await new Promise((r) => setTimeout(r, 40));

  const zoo = buildZoo(site, bundle.entries);
  notices(zoo.problems);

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
  const pop = populate(
    dev,
    vtx,
    inst,
    T.field.floorY,
    q.get("fish") || "",
    zoo.fish,
  );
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
  window.__b = buddies;

  // Fish skins, painted once per species.
  // Each texture size has its own parameter buffer, indexed by the species' layer among that size.
  const skins = TIERS.map((_, tier) => {
    const list = zoo.fish.filter((F) => F.tier === tier);
    if (tier && !list.length) return undefined;
    const spb = buf(dev, fishParams(list), ST),
      olb = buf(dev, fishOutline(list), ST);
    return { spb, ...paintSkins(dev, list, spb, olb, tier) };
  });
  for (const paint of await Promise.all(skins.map((s) => s?.ready))) paint?.();
  const pK = cullPipeline(dev);
  const pD = diverPipeline(dev);
  const pA = zoo.fish.some((F) => F.motion) ? animalPipeline(dev) : undefined;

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
  uploadDistanceField(dev, sdf, h, T.field.D);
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

  // Camera, controls and panel.
  const cq = (q.get("cam") || "").split(",").map(Number),
    cam: Camera = {
      p:
        cq.length > 4
          ? cq.slice(0, 3)
          : [site.start.x, -site.start.depth, site.start.z],
      yaw: cq.length > 4 ? cq[3] : site.start.yaw,
      pit: cq.length > 4 ? cq[4] : site.start.pitch,
      v: [0, 0, 0],
    };
  const K: Record<string, number> = {},
    tap: Record<string, number> = {},
    ob = [0, 0],
    me = makeSwim(cam.yaw);
  const settings: Settings = {
    torch: q.get("torch") === "0" ? 0 : 1,
    visR: +(q.get("vis") || 22),
    month: +(q.get("month") || 2) - 1,
    third: q.get("view") !== "first" && !q.get("fish"),
  };
  const clock = {
    last: 0,
    t: +(q.get("t") || 0),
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
  const panel = bindPanel(settings, q, site);
  bindControls({
    cam,
    K,
    tap,
    ob,
    settings,
    setView: panel.setView,
    cv,
    input,
    clock,
  });

  // Render targets and the post-processing bind group.
  const targets = createTargets(dev, cv, (hdr, dep) =>
    lg(sp.pP, B(gu), hdr, dep),
  );

  // The identifier reads the scene when it updates, so it takes a getter. That lets the object be typed as Scene.
  const scene: Scene = {
    site,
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
    identify: createIdentifier(() => scene, zoo.fish.length),
    flip: 0,
  };

  // Painting is long work for the graphics card: the loading message stays until it is done, not a still picture.
  await dev.queue.onSubmittedWorkDone();

  // Hooks for the tests and for debugging.
  window.__site = site;
  window.__zoo = zoo.fish;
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

  clock.last = performance.now();
  requestAnimationFrame(createFrame(scene));
}
