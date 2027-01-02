// Terrain that generates as you swim: finer near, coarser far, past the old limit, the same every time, and
// given back when left behind (src/terrain/reef-chunks.ts, seabed.ts, mounds.ts, src/shaders/detail.ts).
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  capturesDir,
  guard,
  openDive,
  needsSpeed,
  openFast,
  target,
} from "./helpers";
import { entryJson, root } from "./entries";
import { held, installProbes, NOTHING } from "./probes";

declare global {
  interface Window {
    /** Test only: the device and the ground's shader, recorded by the init script below. */
    __ground?: { device?: GPUDevice; code?: string };
    /** Test only: runs the reef's vertex shader, on [triangle, index of the split pattern] points. */
    __probeGround?: () => Promise<{
      V: Float32Array;
      I: Uint32Array;
      vs: (
        eye: number[],
        points: number[][],
      ) => Promise<{ p: number[]; crack: number }[]>;
      /** The heights the seabed's vertex shader gives a tile's points, seen from `eye`. */
      sea: (eye: number[], points: number[]) => Promise<number[]>;
    }>;
  }
}

/**
 * Keeps the device and the ground's shader, so that a test can run the reef's and the seabed's vertex shaders
 * itself, in a compute pass over the page's own meshes.
 */
async function watchGround(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: NonNullable<Window["__ground"]> = {};
    window.__ground = seen;
    const request = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (
      ...a: Parameters<GPUAdapter["requestDevice"]>
    ) {
      return (seen.device = await request.apply(this, a));
    };
    const shader = GPUDevice.prototype.createShaderModule;
    GPUDevice.prototype.createShaderModule = function (d) {
      if (d.label === "terrain") seen.code = d.code;
      return shader.call(this, d);
    };
    window.__probeGround = async () => {
      const dev = seen.device!,
        { mesh, reef } = window.__stream,
        { V, I } = mesh;
      const code =
        seen
          .code!.replace(
            "@vertex fn vsReef(@builtin(vertex_index)v:u32,@location(0)t:u32)->O{",
            "fn vsReef(v:u32,t:u32)->O{",
          )
          // This probe only checks vertex positions and cracks, without binding the 3D distance texture.
          .replace(
            /fn sunShadow\([\s\S]*?return clamp\(sh,0\.,1\.\);\}/,
            "fn sunShadow(p:vec3f,dir:vec3f)->f32{return 1.;}",
          )
          // nor the corals' colours on it
          .replace(/reefCoat\[reefI\[[^\]]*\]\]/g, "0u") +
        `
@group(1)@binding(0) var<storage,read> pts:array<vec2u>;@group(1)@binding(1) var<storage,read_write> res:array<vec4f>;
@compute @workgroup_size(64) fn probe(@builtin(global_invocation_id)id:vec3u){if(id.x<arrayLength(&pts)){
 let o=vsReef(pts[id.x].y,pts[id.x].x);res[id.x]=vec4f(o.p,crackAt(o.b.xyz)*o.b.w);}}
@group(1)@binding(2) var<storage,read_write> ys:array<f32>;
@compute @workgroup_size(64) fn probeSea(@builtin(global_invocation_id)id:vec3u){if(id.x*8u<arrayLength(&reefV)){
 ys[id.x]=vsReef(id.x,0xffffffffu).p.y;}}`;
      const module = dev.createShaderModule({ code, label: "probe" });
      const [pipeline, seaPipeline] = await Promise.all(
        ["probe", "probeSea"].map((entryPoint) =>
          dev.createComputePipelineAsync({
            layout: "auto",
            compute: { module, entryPoint },
          }),
        ),
      );
      const make = (data: ArrayBufferView, usage: number) => {
        const b = dev.createBuffer({
          size: data.byteLength,
          usage: usage | GPUBufferUsage.COPY_DST,
        });
        dev.queue.writeBuffer(b, 0, data as ArrayBufferView<ArrayBuffer>);
        return b;
      };
      const v = make(V, GPUBufferUsage.STORAGE),
        i = make(I, GPUBufferUsage.STORAGE);
      return {
        V,
        I,
        sea: async (eye: number[], points: number[]) => {
          const g = new Float32Array(72);
          g.set(eye, 24);
          const size = points.length / 2;
          const out = dev.createBuffer({
              size,
              usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
            }),
            read = dev.createBuffer({
              size,
              usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
            });
          const group = (n: number, entries: [number, GPUBuffer][]) =>
            dev.createBindGroup({
              layout: seaPipeline.getBindGroupLayout(n),
              entries: entries.map(([binding, buffer]) => ({
                binding,
                resource: { buffer },
              })),
            });
          const encoder = dev.createCommandEncoder(),
            pass = encoder.beginComputePass();
          pass.setPipeline(seaPipeline);
          // The tile's points stand where the reef mesh's are bound.
          pass.setBindGroup(
            0,
            group(0, [
              [0, make(g, GPUBufferUsage.UNIFORM)],
              [4, make(new Float32Array(points), GPUBufferUsage.STORAGE)],
              [5, reef.pin],
              [6, i],
            ]),
          );
          pass.setBindGroup(1, group(1, [[2, out]]));
          pass.dispatchWorkgroups(Math.ceil(points.length / 8 / 64));
          pass.end();
          encoder.copyBufferToBuffer(out, 0, read, 0, size);
          dev.queue.submit([encoder.finish()]);
          await read.mapAsync(GPUMapMode.READ);
          return Array.from(new Float32Array(read.getMappedRange()));
        },
        vs: async (eye: number[], points: number[][]) => {
          const g = new Float32Array(72);
          g.set(eye, 24);
          const size = points.length * 16;
          const out = dev.createBuffer({
              size,
              usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
            }),
            read = dev.createBuffer({
              size,
              usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
            });
          const group = (n: number, entries: [number, GPUBuffer][]) =>
            dev.createBindGroup({
              layout: pipeline.getBindGroupLayout(n),
              entries: entries.map(([binding, buffer]) => ({
                binding,
                resource: { buffer },
              })),
            });
          const encoder = dev.createCommandEncoder(),
            pass = encoder.beginComputePass();
          pass.setPipeline(pipeline);
          pass.setBindGroup(
            0,
            group(0, [
              [0, make(g, GPUBufferUsage.UNIFORM)],
              [4, v],
              [5, reef.pin],
              [6, i],
            ]),
          );
          pass.setBindGroup(
            1,
            group(1, [
              [0, make(new Uint32Array(points.flat()), GPUBufferUsage.STORAGE)],
              [1, out],
            ]),
          );
          pass.dispatchWorkgroups(Math.ceil(points.length / 64));
          pass.end();
          encoder.copyBufferToBuffer(out, 0, read, 0, size);
          dev.queue.submit([encoder.finish()]);
          await read.mapAsync(GPUMapMode.READ);
          const f = new Float32Array(read.getMappedRange());
          return points.map((_, n) => ({
            p: [f[n * 4], f[n * 4 + 1], f[n * 4 + 2]],
            crack: f[n * 4 + 3],
          }));
        },
      };
    };
  });
}

/**
 * Puts the diver at `from` heading for `to` and carries them there at `speed` m/s, with W held, watching every
 * frame: how close to rock or floor they came, the frame times, and whether there was ground under them.
 */
async function fly(
  page: Page,
  from: number[],
  to: number[],
  speed: number,
): Promise<{
  closest: number;
  frames: number[];
  stalls: number[];
  uncovered: number;
  furthest: number;
  end: number[];
  turn: { inside: boolean[]; outside: boolean[] };
}> {
  await page.keyboard.down("KeyW");
  const result = await page.evaluate(
    ([from, to, speed]) =>
      new Promise<Awaited<ReturnType<typeof fly>>>((done) => {
        const [a, b] = [from as number[], to as number[]];
        const dx = b[0] - a[0],
          dz = b[2] - a[2],
          long = Math.hypot(dx, dz),
          u = [dx / long, 0, dz / long],
          yaw = Math.atan2(u[0], -u[2]);
        const c = window.__cam,
          root = document.querySelector("scuba-dive")!.shadowRoot!;
        c.p = [...a];
        c.v = [0, 0, 0];
        c.yaw = window.__s.yaw = yaw;
        c.pit = 0;
        const out = {
          closest: 1e3,
          frames: [] as number[],
          stalls: [] as number[],
          uncovered: 0,
          furthest: 0,
          end: [] as number[],
          turn: { inside: [] as boolean[], outside: [] as boolean[] },
        };
        let last = performance.now(),
          was = performance.now(),
          n = 0;
        const step = (now: number) => {
          // The frame's own stamp, and the time really passed: a stall must not be hidden by either.
          const dt = now - last,
            real = performance.now() - was;
          last = now;
          was += real;
          if (n++ > 2) {
            out.frames.push(dt);
            out.stalls.push(real);
          }
          // the swim is far faster than the diver can kick, straight along the line at their own depth
          c.yaw = window.__s.yaw = yaw;
          c.v = [u[0] * (speed as number), c.v[1], u[2] * (speed as number)];
          const t = window.__stream,
            p = c.p;
          out.closest = Math.min(out.closest, t.distance(p));
          const r = Math.hypot(p[0], p[2]);
          out.furthest = Math.max(out.furthest, r);
          // every tile within sight has its ground, but for those wholly under the reef mesh
          const see = 22, // the default visibility, m
            x0 = Math.floor(p[0] / 8),
            z0 = Math.floor(p[2] / 8),
            span = Math.ceil(see / 8);
          let bare = false;
          for (let ix = x0 - span; ix <= x0 + span; ix++)
            for (let iz = z0 - span; iz <= z0 + span; iz++) {
              const near = Math.hypot(
                  Math.max(ix * 8 - p[0], p[0] - ix * 8 - 8, 0),
                  Math.max(iz * 8 - p[2], p[2] - iz * 8 - 8, 0),
                ),
                out8 = Math.max(
                  Math.abs(ix * 8),
                  Math.abs(ix * 8 + 8),
                  Math.abs(iz * 8),
                  Math.abs(iz * 8 + 8),
                );
              if (near < see && out8 > 56 && !t.seabed.has(ix, iz)) bare = true;
            }
          if (bare && n > 2) out.uncovered++;
          const shown = !root.querySelector("#turn")!.classList.contains("off");
          // the prompt follows the diver with a short lag, so the boundary itself is left out
          if (n > 30 && r > 71) out.turn.outside.push(shown);
          if (n > 30 && r < 60) out.turn.inside.push(shown);
          const along = (p[0] - a[0]) * u[0] + (p[2] - a[2]) * u[2];
          if (along < long && out.frames.length < 4000)
            requestAnimationFrame(step);
          else {
            out.end = [...p];
            done(out);
          }
        };
        requestAnimationFrame(step);
      }),
    [from, to, speed] as const,
  );
  await page.keyboard.up("KeyW");
  return result;
}

const percentile = (v: number[], q: number) =>
  [...v].sort((a, b) => a - b)[Math.min(v.length - 1, (v.length * q) | 0)];

test("a fast swim passes the old limit on unbroken ground, without hitches, and is asked to turn back", async ({
  page,
}, info) => {
  needsSpeed();
  const g = guard(page);
  await openDive(page);
  // Past 66 m going south, low over the sand, then on through the outcrops to 260 m.
  const out = await fly(page, [0, -31, 30], [0, -31, 260], 9);
  const times = `${out.frames.length} frames: median ${percentile(out.frames, 0.5).toFixed(1)} ms, 99th ${percentile(out.frames, 0.99).toFixed(1)} ms, worst ${percentile(out.frames, 1).toFixed(1)} ms, longest really between two ${percentile(out.stalls, 1).toFixed(1)} ms`;
  info.annotations.push({ type: "frame times", description: times });
  console.log(times);
  expect(out.furthest, "metres from the centre").toBeGreaterThan(250);
  expect(out.closest, "closest to rock or floor, m").toBeGreaterThan(0.6);
  expect(out.uncovered, "frames with bare seabed in sight").toBe(0);
  // Other tests run beside this one, so the limit is loose: an idle machine does far better.
  expect(percentile(out.frames, 0.99)).toBeLessThan(50);
  // Another program on the same graphics card can stall a frame or two, so the very worst are left out.
  expect(percentile(out.frames, 0.995)).toBeLessThan(100);
  expect(percentile(out.stalls, 0.995)).toBeLessThan(100);
  expect(percentile(out.stalls, 1), "longest stall, ms").toBeLessThan(500);
  expect(out.turn.outside.length).toBeGreaterThan(50);
  expect(out.turn.outside.every(Boolean), "prompt beyond boundary").toBe(true);
  expect(out.turn.inside.length).toBeGreaterThan(20);
  expect(out.turn.inside.some(Boolean), "no prompt inside").toBe(false);
  await page.screenshot({ path: resolve(capturesDir, "beyond-limit.png") });
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("the turn-back prompt is not shown with the display off", async ({
  page,
}) => {
  const g = guard(page);
  await openFast(page);
  const bundle = {
    site: JSON.parse(
      readFileSync(resolve(root, "sites/minimal.json"), "utf8"),
    ) as unknown,
    entries: [],
  };
  const found = await page.evaluate(async (bundle) => {
    const demo = window.__demo!;
    demo.dive!.close();
    const dive = demo.createDive(document.getElementById("dive")!, {
      display: "off",
      camera: { x: 0, y: -20, z: 90, yaw: 3.14, pitch: 0 },
    });
    await dive.load(bundle);
    dive.start();
    await new Promise((r) => setTimeout(r, 1000));
    return !!document
      .querySelector("scuba-dive")!
      .shadowRoot!.querySelector("#turn");
  }, bundle);
  expect(found).toBe(false);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("the drawn rock carves ledges, cracks and overhangs, and never stands out far from the queried rock", async ({
  page,
}) => {
  await watchGround(page);
  const g = guard(page);
  await openDive(page);
  const r = await page.evaluate(probeShape);
  console.log(JSON.stringify(r));
  expect(r.vertices).toBeGreaterThan(5000);
  expect(r.outwards, "furthest the drawn rock stands out, m").toBeLessThan(
    0.07,
  );
  expect(r.deepest, "deepest carving, m").toBeGreaterThan(0.25);
  expect(r.carved, "share of near wall carved 0.1 m or more").toBeGreaterThan(
    0.08,
  );
  expect(r.cracked, "share of near rock on a crack").toBeGreaterThan(0.02);
  expect(
    r.overhangs,
    "triangles facing down on rock that did not",
  ).toBeGreaterThan(50);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("levels of detail meet without gaps, and change without popping", async ({
  page,
}) => {
  await watchGround(page);
  const g = guard(page);
  await openDive(page);
  const reef = await page.evaluate(probeSeams);
  console.log("reef", JSON.stringify(reef));
  expect(reef.edges).toBeGreaterThan(200);
  expect(reef.worst, "widest gap between levels, m").toBeLessThan(0.002);

  // The seabed: a tile moved by its own vertex shader, against its neighbour, at the distances they meet.
  const sea = await page.evaluate(async () => {
    const run = await window.__probeGround!();
    const s = window.__stream.seabed;
    /** Height along the shared edge x = 8(ix+1) of a tile at z, from the heights of its points. */
    const edge = (ys: number[], level: number, side: number, z: number) => {
      const M = [16, 8, 4][level];
      const at = (k: number) => ys[side + k * (M + 1)];
      const f = (((z % 8) + 8) % 8) / (8 / M),
        k = Math.min(M - 1, Math.floor(f));
      return at(k) + (at(k + 1) - at(k)) * (f - k);
    };
    let worst = 0,
      compared = 0;
    for (const [ix, iz] of [
      [0, 15],
      [-3, 20],
      [12, 14],
      [20, 1],
    ])
      for (const [fine, coarse, meets] of [
        [0, 1, 18],
        [1, 2, 36],
      ]) {
        const a = s.mesh(ix, iz, fine)!,
          b = s.mesh(ix + 1, iz, coarse)!;
        const x = 8 * (ix + 1),
          y = window.__stream.floorHeight(x, 8 * iz);
        // The coarser tile is at least `meets` away, so the eye is that far west of the edge, or more.
        for (const [back, up] of [
          [0, 4],
          [1.5, 4],
          [4.5, 4],
          [12, 4],
          [30, 4],
          [0, 25],
          [0, 45],
        ]) {
          const eye = [x - meets - back, y + up, 8 * iz + 4];
          const [ya, yb] = [await run.sea(eye, a), await run.sea(eye, b)];
          for (let k = 0; k <= 32; k++) {
            const z = 8 * iz + Math.min(7.999, k / 4);
            worst = Math.max(
              worst,
              Math.abs(
                edge(ya, fine, [16, 8, 4][fine], z) - edge(yb, coarse, 0, z),
              ),
            );
            compared++;
          }
        }
      }
    return { worst, compared };
  });
  console.log("seabed", JSON.stringify(sea));
  expect(sea.worst, "widest step between seabed levels, m").toBeLessThan(0.002);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("a diver going back and forth over a tile edge rebuilds nothing", async ({
  page,
}) => {
  const g = guard(page);
  await openFast(page);
  const built = await page.evaluate(() => {
    const s = window.__stream.seabed;
    const at = (x: number, z: number) => {
      s.update([x, -28, z], 30, Infinity);
      return s.stats().built;
    };
    const counts: number[][] = [];
    // across an edge, then round a corner, far enough out that nothing else is in the way
    for (const spots of [
      [
        [159.995, 20],
        [160.005, 20],
      ],
      [
        [20, 159.995],
        [20, 160.005],
      ],
      [
        [159.995, 159.995],
        [160.005, 159.995],
        [160.005, 160.005],
        [159.995, 160.005],
      ],
    ]) {
      for (const [x, z] of spots) at(x, z);
      const first = at(spots[0][0], spots[0][1]);
      let last = first;
      for (let n = 0; n < 10; n++) for (const [x, z] of spots) last = at(x, z);
      counts.push([first, last]);
    }
    return counts;
  });
  console.log("tiles built before and after ten rounds", JSON.stringify(built));
  for (const [first, last] of built) {
    expect(first).toBeGreaterThan(0);
    expect(last).toBe(first);
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("the ground reaches as far as can be seen, whatever the visibility", async ({
  page,
}) => {
  const g = guard(page);
  await openFast(page, `${target.split("?")[0]}?vis=200`);
  const far = await page.evaluate(async () => {
    window.__cam.p = [0, -20, 200];
    window.__cam.v = [0, 0, 0];
    await new Promise((r) => setTimeout(r, 2500));
    const s = window.__stream.seabed;
    let missing = 0;
    for (let ix = -12; ix <= 12; ix++)
      for (let iz = 13; iz <= 37; iz++)
        if (Math.hypot(ix * 8 + 4, iz * 8 + 4 - 200) < 92 && !s.has(ix, iz))
          missing++;
    return missing;
  });
  expect(far, "tiles missing within 92 m").toBe(0);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

const lies = async (page: Page) => {
  await watchGround(page);
  const g = guard(page);
  await openDive(page);
  const r = await page.evaluate(probeGaps);
  console.log(JSON.stringify(r));
  expect(r.growth.count).toBeGreaterThan(50);
  expect(r.turf.count).toBeGreaterThan(25);
  expect(
    r.turf.floating,
    "share of turf over 12 cm from the rock",
  ).toBeLessThan(0.25);
  expect(
    r.growth.floating,
    "share of wide growth with a rim over 12 cm from the rock",
  ).toBeLessThan(0.18);
  expect(r.growth.worst, "widest gap under growth, m").toBeLessThan(0.32);
  expect(r.growth.sunk, "share of wide growth sunk in the rock").toBeLessThan(
    0.25,
  );
  expect(r.animals.count).toBeGreaterThan(20);
  expect(r.animals.worst, "rock carved from under an animal, m").toBeLessThan(
    0.12,
  );
  expect(r.small.count).toBeGreaterThan(20);
  expect(
    r.small.worst,
    "drawn rock off the mesh under a nudibranch or shrimp, m",
  ).toBeLessThan(0.01);
  expect(r.fish.count).toBeGreaterThan(0);
  expect(r.fish.moved, "an anemone with fish in it moved, m").toBeLessThan(
    1e-6,
  );
  expect(r.small.anemones).toBeGreaterThan(0);
  expect(r.small.moved, "an anemone with shrimps on it moved, m").toBeLessThan(
    0.01,
  );
  expect(g.problems, "page or GPU errors").toEqual([]);
  return r;
};

test("wide growth and resting animals lie on the rock as drawn", async ({
  page,
}) => {
  await lies(page);
});

test("so do they with the painted look, and its encrusting growth is not covered", async ({
  page,
}) => {
  const site = JSON.parse(
    readFileSync(resolve(root, "sites/richelieu-rock.json"), "utf8"),
  ) as { surfaces: { look?: string }; species: { id: string }[] };
  delete site.surfaces.look;
  await page.addInitScript(
    (b) => {
      window.__bundle = b as never;
    },
    { site, entries: site.species.map(({ id }) => entryJson(id)) },
  );
  const r = await lies(page);
  expect(r.flat.count).toBeGreaterThan(10);
  expect(r.flat.sunk, "share of encrusting growth under the rock").toBeLessThan(
    0.1,
  );
});

test("on a wreck site the streamed seabed meets the sloping sand, without a step or a change of light", async ({
  page,
}) => {
  const g = guard(page);
  await openFast(page, `${target.split("?")[0]}?site=usat-liberty&vis=22`);
  const join = await page.evaluate(() => {
    const { mesh, seabed, floorHeight } = window.__stream,
      { V } = mesh;
    // the block's own vertices come first: its far sheet starts at (-130, -130)
    let sheet = 0;
    while (Math.abs(V[sheet * 8] + 130) > 0.01 || V[sheet * 8 + 2] > -129.9)
      sheet++;
    const sand = (i: number) =>
      Math.abs(Math.hypot(V[i * 8 + 3], V[i * 8 + 4], V[i * 8 + 5]) - 2) < 0.1;
    let west = Infinity;
    for (let i = 0; i < sheet; i++)
      if (sand(i)) west = Math.min(west, V[i * 8]);
    const edge: number[] = [];
    for (let i = 0; i < sheet; i++)
      if (sand(i) && V[i * 8] < west + 0.6) edge.push(i);
    let step = 0,
      light = 0,
      compared = 0;
    const tiles = new Map<string, number[] | null>();
    for (const i of edge) {
      const [x, y, z] = [V[i * 8], V[i * 8 + 1], V[i * 8 + 2]],
        ix = Math.floor(x / 8),
        iz = Math.floor(z / 8),
        key = `${ix},${iz}`;
      if (!tiles.has(key)) tiles.set(key, seabed.mesh(ix, iz, 0));
      const t = tiles.get(key);
      if (!t) continue;
      // the tile's nearest point, ten numbers to each
      const at =
        (Math.round((x - ix * 8) * 2) + Math.round((z - iz * 8) * 2) * 17) * 10;
      // how far that lies under the floor there, and so under the mesh's edge
      const under = floorHeight(t[at], t[at + 2]) - t[at + 1];
      step = Math.max(step, Math.abs(y - floorHeight(x, z) + under));
      light += Math.abs(t[at + 9] * t[at + 8] - V[i * 8 + 7] * V[i * 8 + 6]);
      compared++;
    }
    return { compared, step, light: light / compared };
  });
  console.log("join", JSON.stringify(join));
  expect(join.compared).toBeGreaterThan(100);
  expect(join.step, "highest step at the block's edge, m").toBeLessThan(0.1);
  expect(join.light, "mean change of light across the edge").toBeLessThan(0.06);
  await page.waitForFunction(() => window.__stream.seabed.stats().held > 20);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("the seabed and its growth are the same on two loads and after leaving and returning", async ({
  page,
}) => {
  const g = guard(page);
  const look = () =>
    page.evaluate(async () => {
      window.__cam.p = [0, -28, 150];
      window.__cam.v = [0, 0, 0];
      await new Promise((r) => setTimeout(r, 2500));
      const { seabed } = window.__stream,
        s = seabed.stats();
      return {
        tiles: s.tiles
          .map((t) => `${t.ix},${t.iz}:${t.level}:${t.growth}`)
          .sort(),
        growth: seabed
          .growth()
          .map((o) => JSON.stringify([o.k, o.p, o.s, o.u, o.y, o.c]))
          .sort(),
        mesh: seabed.mesh(1, 18, 0),
        reef: window.__t.growth.length,
      };
    });
  await openFast(page);
  const first = await look();
  expect(first.tiles.length).toBeGreaterThan(30);
  expect(first.growth.length, "growth on the far tiles").toBeGreaterThan(40);

  // Far away, where none of those tiles is held, then back.
  const away = await page.evaluate(async () => {
    window.__cam.p = [0, -28, 420];
    await new Promise((r) => setTimeout(r, 2500));
    return window.__stream.seabed.stats();
  });
  expect(
    away.tiles.every((t) => t.iz > 40),
    "old tiles freed",
  ).toBe(true);
  expect(away.freed).toBeGreaterThan(30);
  expect(await look()).toEqual(first);

  await openDive(page);
  expect(await look()).toEqual(first);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("the other divers keep out of the outcrops beyond the boundary", async ({
  page,
}) => {
  await openFast(page);
  const found = await page.evaluate(async () => {
    const t = window.__stream,
      c = window.__cam;
    const frames = async (n: number) => {
      for (let i = 0; i < n; i++)
        await new Promise((r) => requestAnimationFrame(r));
    };
    const out: { inside: number; clear: number }[] = [];
    // Hover beside an outcrop, facing north, so that a buddy's place in formation is inside its rock.
    for (let x = -160; x <= 160 && out.length < 6; x += 1)
      for (let z = 100; z <= 240 && out.length < 6; z += 1) {
        const i = out.length % window.__b.length,
          b = window.__b[i],
          [right, up, ahead] = b.o,
          top = t.floorHeight(x, z),
          place = [x, top - 0.4, z],
          me = [x - right, top - 0.4 - up, z + ahead];
        // only well up an outcrop, with the diver clear of the rock
        if (top - t.floorHeight(x + 5, z) < 1.2 || t.distance(me) < 1.2)
          continue;
        c.p = me;
        c.v = [0, 0, 0];
        c.yaw = window.__s.yaw = 0;
        c.pit = 0;
        b.p = undefined;
        await frames(90);
        out.push({ inside: t.distance(place), clear: t.distance(b.p!) });
        x += 6;
        break;
      }
    return out;
  });
  console.log(JSON.stringify(found));
  expect(found.length).toBeGreaterThan(3);
  for (const f of found) {
    expect(f.inside, "the place in formation is in rock").toBeLessThan(0);
    expect(f.clear, "a buddy's distance from rock").toBeGreaterThan(0.5);
  }
});

test("memory stays steady on a long swim, and a close while tiles are being made leaves nothing", async ({
  page,
}) => {
  test.setTimeout(400_000);
  await installProbes(page);
  await openFast(page);
  // What is held is read at the same place with the same history each time. Where a swim ends depends on the frame
  // rate (the diver coasts on), and tiles behind are kept for a while, so the count of tiles there, one buffer
  // each, differed by up to 13 from lap to lap with nothing leaking. Going far off first frees every tile, and
  // the point is chosen so that the eye stays over one tile while it settles.
  const rest = async () => {
    for (const at of [
      [4, -28, -300],
      [4, -28, 81],
    ])
      await page.evaluate(
        (p) =>
          new Promise<void>((done) => {
            const c = window.__cam;
            c.p = [...p];
            c.v = window.__s.v = [0, 0, 0];
            c.yaw = window.__s.yaw = 0;
            c.pit = window.__s.pit = 0;
            let frames = 0;
            const tick = () => {
              // long enough for the eye to come to rest behind the diver, and every tile it then wants is made
              if (++frames > 90 && !window.__stream.seabed.stats().waiting)
                done();
              else requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          }),
        at,
      );
    const tiles = await page.evaluate(
      () => window.__stream.seabed.stats().held,
    );
    return { tiles, ...(await held(page)) };
  };
  const lap = async () => {
    await fly(page, [0, -28, 80], [300, -28, 300], 25);
    await fly(page, [300, -28, 300], [0, -28, 80], 25);
    return rest();
  };
  const first = await lap(),
    second = await lap(),
    third = await lap();
  console.log(JSON.stringify([first, second, third]));
  for (const later of [second, third]) expect(later).toEqual(first);

  // Close in the middle of a move to new ground, when tiles are waiting to be made.
  await page.evaluate(async () => {
    window.__cam.p = [-200, -28, -200];
    await new Promise((r) => requestAnimationFrame(r));
    await new Promise((r) => requestAnimationFrame(r));
    window.__demo!.dive!.close();
  });
  await page.waitForTimeout(500);
  expect(await held(page)).toEqual(NOTHING);
});

/** Runs the vertex shader of the ground on given points of given triangles, in a compute pass. */
async function probeShape() {
  const run = await window.__probeGround!();
  const { V, I } = run;
  const eye = [-14, -16, -4];
  // Rock triangles well above the floor, near the eye.
  const tris: number[] = [];
  for (let t = 0; t < I.length / 3 && tris.length < 4000; t++) {
    const p = [0, 1, 2].map((c) =>
      [0, 1, 2].map((k) => V[I[t * 3 + c] * 8 + k]),
    );
    if (
      Math.hypot(...[0, 1, 2].map((k) => p[0][k] - eye[k])) < 6 &&
      p[0][1] - window.__stream.floorHeight(p[0][0], p[0][2]) > 1.5
    )
      tris.push(t);
  }
  const points: number[][] = [];
  for (const t of tris)
    for (let i = 0; i <= 4; i++)
      for (let j = 0; i + j <= 4; j++)
        points.push([t, (4 << 16) | (i << 8) | j]);
  const at = await run.vs(eye, points);
  let outwards = 0,
    deepest = 0,
    carved = 0,
    walls = 0,
    cracked = 0,
    overhangs = 0;
  for (let n = 0; n < points.length; n++) {
    const [t, v] = points[n],
      i = (v >> 8) & 255,
      j = v & 255;
    const w = [(4 - i - j) / 4, i / 4, j / 4];
    const base = [0, 1, 2].map((k) =>
      w.reduce((s, x, c) => s + x * V[I[t * 3 + c] * 8 + k], 0),
    );
    const normal = [3, 4, 5].map((k) =>
      w.reduce((s, x, c) => s + x * V[I[t * 3 + c] * 8 + k], 0),
    );
    const L = Math.hypot(...normal),
      off = [0, 1, 2].map((k) => at[n].p[k] - base[k]),
      out = off.reduce((s, x, k) => s + (x * normal[k]) / L, 0);
    outwards = Math.max(outwards, out);
    deepest = Math.max(deepest, -out, Math.hypot(...off));
    if (Math.abs(normal[1] / L) < 0.6) {
      walls++;
      if (Math.hypot(...off) > 0.1) carved++;
    }
    if (at[n].crack > 0.5) cracked++;
  }
  // Overhangs: small triangles of the drawn surface that face down where the base rock did not.
  for (let s = 0; s < tris.length; s++) {
    const first = s * 15,
      index = (i: number, j: number) => first + (i * (11 - i)) / 2 + j;
    const t = tris[s],
      ny = [0, 1, 2].reduce((a, c) => a + V[I[t * 3 + c] * 8 + 4], 0) / 3;
    if (ny < -0.1) continue;
    for (let i = 0; i < 4; i++)
      for (let j = 0; i + j < 4; j++) {
        const [a, b, c] = [index(i, j), index(i + 1, j), index(i, j + 1)].map(
          (x) => at[x].p,
        );
        const u = [0, 1, 2].map((k) => b[k] - a[k]),
          q = [0, 1, 2].map((k) => c[k] - a[k]);
        let n = [
          u[1] * q[2] - u[2] * q[1],
          u[2] * q[0] - u[0] * q[2],
          u[0] * q[1] - u[1] * q[0],
        ];
        const L = Math.hypot(...n);
        if (L < 1e-6) continue;
        // turned to the side the base normal is on
        const side = [0, 1, 2].reduce(
          (a, k) => a + n[k] * V[I[t * 3] * 8 + 3 + k],
          0,
        );
        n = n.map((x) => (x * Math.sign(side)) / L);
        if (n[1] < -0.35) overhangs++;
      }
  }
  return {
    vertices: points.length,
    outwards,
    deepest,
    carved: carved / Math.max(1, walls),
    cracked: cracked / points.length,
    overhangs,
  };
}

/**
 * Takes edges shared by two triangles. For each split that a chunk may have at the distance the edge is at,
 * against each split its neighbour may have, checks that both sides draw the same line.
 */
async function probeSeams() {
  const run = await window.__probeGround!();
  const { V, I } = run;
  const eye = [-14, -16, -4];
  const owners = new Map<string, number[]>();
  for (let t = 0; t < I.length / 3; t++)
    for (let e = 0; e < 3; e++) {
      const a = I[t * 3 + e],
        b = I[t * 3 + ((e + 1) % 3)],
        key = a < b ? `${a},${b}` : `${b},${a}`;
      (owners.get(key) ?? owners.set(key, []).get(key)!).push(t);
    }
  const far = (v: number) =>
    Math.hypot(...[0, 1, 2].map((k) => V[v * 8 + k] - eye[k]));
  /**
   * The splits a chunk can have when its points at the edge are this far away. A chunk is never further than
   * any of its points, and no further off than about 10 m from the nearest, being 6 m across.
   */
  const splits = (d: number) => [
    ...(d < 20 ? [4] : []),
    ...(d >= 10 && d < 30 ? [2] : []),
    ...(d >= 20 ? [1] : []),
  ];
  const picked: [number, number, number[]][] = [];
  let seed = 1;
  const all = [...owners].filter(([, t]) => t.length === 2);
  for (let n = 0; n < 60000 && picked.length < 600; n++) {
    seed = (seed * 16807) % 2147483647;
    const [key, t] = all[seed % all.length];
    const [a, b] = key.split(",").map(Number);
    const d = Math.min(far(a), far(b));
    if (
      d > 4 &&
      d < 24 &&
      V[a * 8 + 1] - window.__stream.floorHeight(V[a * 8], V[a * 8 + 2]) > 1
    )
      picked.push([a, b, t]);
  }
  /** The points of split n along the edge from a to b of triangle t, as pattern indices. */
  const along = (t: number, a: number, b: number, n: number) => {
    const c = [0, 1, 2].map((k) => I[t * 3 + k]),
      A = c.indexOf(a),
      B = c.indexOf(b);
    return Array.from({ length: n + 1 }, (_, s) => {
      const w = [0, 0, 0];
      w[A] += n - s;
      w[B] += s;
      return [t, (n << 16) | (w[1] << 8) | w[2]];
    });
  };
  const points: number[][] = [];
  const cases: [number, number, number, number][] = [];
  for (const [a, b, [s, t]] of picked) {
    const d = Math.min(far(a), far(b));
    // Each chunk is as near as its nearest point, so both sides' splits are at least as fine as the edge's.
    for (const m of splits(d))
      for (const n of splits(d)) {
        if (m < n) continue;
        cases.push([points.length, m, points.length + m + 1, n]);
        points.push(...along(s, a, b, m), ...along(t, a, b, n));
      }
  }
  const at = await run.vs(eye, points);
  let worst = 0;
  for (const [first, m, second, n] of cases)
    for (let i = 0; i <= m; i++) {
      const p = at[first + i].p;
      let near = Infinity;
      for (let j = 0; j < n; j++) {
        const a = at[second + j].p,
          b = at[second + j + 1].p,
          ab = [0, 1, 2].map((k) => b[k] - a[k]),
          t = Math.min(
            1,
            Math.max(
              0,
              ab.reduce((s, x, k) => s + x * (p[k] - a[k]), 0) /
                ab.reduce((s, x) => s + x * x, 1e-12),
            ),
          );
        near = Math.min(
          near,
          Math.hypot(...[0, 1, 2].map((k) => a[k] + ab[k] * t - p[k])),
        );
      }
      worst = Math.max(worst, near);
    }
  return { edges: picked.length, cases: cases.length, worst };
}

/**
 * How far the drawn rock falls away from under wide growth and under resting animals. Both are measured along the
 * rock's normal, against the drawn surface over each footprint.
 */
async function probeGaps() {
  const run = await window.__probeGround!();
  const { V, I } = run;
  const around = new Map<number, number[]>();
  for (let t = 0; t < I.length / 3; t++)
    for (let c = 0; c < 3; c++) {
      const list = around.get(I[t * 3 + c]);
      if (list) list.push(t);
      else around.set(I[t * 3 + c], [t]);
    }
  const at = (i: number, from = 0) => [0, 1, 2].map((k) => V[i * 8 + from + k]);
  const dot = (a: number[], b: number[]) =>
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /**
   * How far the drawn rock lies below the base mesh, at most, over the points of some triangles within `radius` of
   * p, measured along n. `lift` is how far the thing that lies there has itself moved along n.
   */
  const gap = async (
    eye: number[],
    tris: number[],
    p: number[],
    n: number[],
    radius: number,
    lift: number,
  ) => {
    const points: number[][] = [],
      bases: number[][] = [];
    for (const t of tris)
      for (let i = 0; i <= 8; i++)
        for (let j = 0; i + j <= 8; j++) {
          const w = [(8 - i - j) / 8, i / 8, j / 8],
            base = [0, 1, 2].map((k) =>
              w.reduce((s, x, c) => s + x * V[I[t * 3 + c] * 8 + k], 0),
            );
          if (Math.hypot(...base.map((x, k) => x - p[k])) > radius) continue;
          points.push([t, (8 << 16) | (i << 8) | j]);
          bases.push(base);
        }
    if (!points.length) return null;
    const drawn = await run.vs(eye, points);
    const below = drawn.map(
      (d, m) =>
        -dot(
          d.p.map((x, k) => x - bases[m][k]),
          n,
        ),
    );
    // how far the rock falls away under it, and how far it stands above its foot, taken over the whole footprint
    const mean = below.reduce((a, x) => a + x, 0) / below.length;
    return {
      gap: lift + Math.max(...below),
      buried: -(lift + mean),
      off: Math.max(...below.map(Math.abs)),
    };
  };
  const eye = [-14, -16, -4];
  const unit = (v: number[]) => v.map((x) => x / Math.hypot(...v));
  // Corals, anemones and sponges of some width, and the larger tufts of turf, near the eye.
  const near = [...window.__t.growth, ...window.__reef.added].filter(
    (o) =>
      o.at !== undefined &&
      !/annella|melithaea|gorgia|euplexaura|ctenocella/.test(
        window.__reef.species(o),
      ) &&
      o.s >= 0.35 &&
      Math.hypot(...o.p.map((x, k) => x - eye[k])) < 9,
  );
  const gaps = async (pieces: typeof near) => {
    const out: { gap: number; buried: number }[] = [];
    for (const o of pieces.slice(0, 250)) {
      // it may stand beside its own vertex: the rock is looked at round the one nearest to where it is
      const ring = (i: number) => [
          ...new Set(
            around.get(i)!.flatMap((t) => [0, 1, 2].map((c) => I[t * 3 + c])),
          ),
        ],
        far = (i: number) => Math.hypot(...at(i).map((x, k) => x - o.p[k]));
      let under = o.at!;
      for (;;) {
        const next = ring(under).reduce((a, b) => (far(b) < far(a) ? b : a));
        if (next === under) break;
        under = next;
      }
      const n = unit(at(under, 3)),
        s = o.seat,
        tris = [...new Set(ring(under).flatMap((i) => around.get(i)!))],
        // the piece moves as the shape has it at the distance it is seen from, as render.ts does
        lift = s ? dot([s[0] + s[4], s[1] + s[5], s[2] + s[6]], n) : 0;
      const g = await gap(
        eye,
        tris,
        [...o.p],
        n,
        Math.min(0.3, Math.max(0.1, 0.25 * o.s)),
        lift,
      );
      if (g !== null) out.push(g);
    }
    return out;
  };
  // the encrusting coral and sponge lie flat, and are judged by whether the rock covers them
  const lies = (o: (typeof near)[number]) =>
    /encrusting/.test(window.__reef.species(o));
  const flat = await gaps(
      [...window.__t.growth, ...window.__reef.added].filter(
        (o) =>
          o.at !== undefined &&
          lies(o) &&
          Math.hypot(...o.p.map((x, k) => x - eye[k])) < 6,
      ),
    ),
    isTurf = (o: (typeof near)[number]) => window.__reef.species(o) === "turf",
    growth = await gaps(near.filter((o) => !isTurf(o) && !lies(o))),
    turf = await gaps(near.filter(isTurf));
  const animals: { gap: number; buried: number }[] = [];
  for (const f of window.__t.indiv) {
    if (f.b !== "rest" && f.b !== "perch") continue;
    const h = f.h,
      radius = Math.max(0.25, f.z * 0.4),
      tris: number[] = [];
    for (let t = 0; t < I.length / 3; t++) {
      const i = I[t * 3] * 8;
      if (
        Math.abs(V[i] - h[0]) < radius + 0.8 &&
        Math.abs(V[i + 1] - h[1]) < radius + 0.8 &&
        Math.abs(V[i + 2] - h[2]) < radius + 0.8 &&
        Math.hypot(V[i] - h[0], V[i + 1] - h[1], V[i + 2] - h[2]) < radius + 0.8
      )
        tris.push(t);
    }
    // the rock's normal where it lies; its home may stand a little off the rock
    let near = 0,
      least = Infinity;
    for (const t of tris) {
      const i = I[t * 3],
        d = Math.hypot(...at(i).map((x, k) => x - h[k]));
      if (d < least) [near, least] = [i, d];
    }
    const g = await gap(h, tris, h, unit(at(near, 3)), radius + 0.1, 0);
    if (g !== null) animals.push(g);
  }
  // Nudibranchs and shrimps are a few centimetres long and stand on the mesh itself, over which they creep or hop
  // a little way from home: all the rock there must be drawn where the mesh has it.
  const small = { count: 0, worst: 0, anemones: 0, moved: 0 };
  for (const a of window.__macro.animals) {
    // one that rides on growth is not on the rock at all
    if (a.show || a.perch.mount) continue;
    const rim = a.perch.rim;
    if (rim) {
      // one on an anemone goes where its anemone goes, which must be nowhere
      const host = window.__t.growth.find(
        (o) => Math.hypot(...o.p.map((x, k) => x - rim.centre[k])) < 1e-6,
      )!;
      small.anemones++;
      small.moved = Math.max(small.moved, ...(host.seat ?? []).map(Math.abs));
      continue;
    }
    const h = a.home,
      radius = 0.15 + a.z,
      tris: number[] = [];
    for (let t = 0; t < I.length / 3; t++) {
      const i = I[t * 3] * 8;
      if (Math.hypot(V[i] - h[0], V[i + 1] - h[1], V[i + 2] - h[2]) < 1.2)
        tris.push(t);
    }
    const g = await gap(h, tris, h, a.up, radius, 0);
    if (g === null) continue;
    small.count++;
    small.worst = Math.max(small.worst, g.off);
  }
  // the fish of an anemone, too, keep to where it was placed
  const fish = { count: 0, moved: 0 };
  for (const { b, A } of window.__t.indiv) {
    if (b !== "anem" || !A) continue;
    const host = window.__t.growth.find(
      (o) => Math.hypot(...o.p.map((x, k) => x - A.p[k])) < 1e-6,
    )!;
    fish.count++;
    fish.moved = Math.max(fish.moved, ...(host.seat ?? []).map(Math.abs));
  }
  const share = (v: { gap: number; buried: number }[]) => ({
    count: v.length,
    floating: v.filter((g) => g.gap > 0.12).length / v.length,
    sunk: v.filter((g) => g.buried > 0.08).length / v.length,
    worst: Math.max(0, ...v.map((g) => g.gap)),
  });
  return {
    growth: share(growth),
    turf: share(turf),
    flat: share(flat),
    animals: share(animals),
    small,
    fish,
  };
}
