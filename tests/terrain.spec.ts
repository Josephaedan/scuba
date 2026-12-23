// The one terrain query (src/terrain/): right at any position on the CPU, and the GPU agrees with it.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseSite } from "../src/config/parse";
import { createField, type Field } from "../src/terrain/field";
import { guard, openDive } from "./helpers";

declare global {
  interface Window {
    /** Test only: what the page gave the GPU, recorded by the init script below. */
    __gpu?: {
      device?: GPUDevice;
      distanceTexture?: GPUTexture;
      shaders: Record<string, string>;
    };
  }
}

let cache: Field | undefined;
const richelieu = (): Field =>
  (cache ??= createField(
    parseSite(
      JSON.parse(
        readFileSync(
          new URL("../sites/richelieu-rock.json", import.meta.url),
          "utf8",
        ),
      ),
    ),
  ));

/** Where the sampled block ends. Only the tests of the seam need it. */
function edges({ block }: Field) {
  const { origin, size, cell } = block;
  return {
    low: origin,
    // The top is the last layer the prototype interpolated to, a little under the last sample.
    high: origin.map((o, i) => o + (size[i] - (i === 1 ? 2.01 - 1 : 1)) * cell),
  };
}

test("there is no jump where the sampled block ends", () => {
  const field = richelieu(),
    { low, high } = edges(field);
  let worst = 0;
  for (const axis of [0, 1, 2])
    for (const face of [low[axis], high[axis]])
      for (let i = 0; i < 400; i++) {
        // Points spread over the face: around the rock, the sand and the open water.
        const p = [
          -50 + ((i * 7.31) % 100),
          -36 + ((i * 3.17) % 33),
          -50 + ((i * 11.93) % 100),
        ];
        p[axis] = face - 1e-7;
        const inside = field.distance(p);
        p[axis] = face + 1e-7;
        worst = Math.max(worst, Math.abs(field.distance(p) - inside));
      }
  expect(worst, "largest step across 0.2 micrometres").toBeLessThan(1e-5);
});

test("walking out of the block changes the distance no faster than walking does", () => {
  const field = richelieu();
  for (const z of [-30, -8, 0, 12, 41])
    for (const y of [-33, -20, -4]) {
      let before = field.distance([52, y, z]);
      for (let x = 52.05; x < 64; x += 0.05) {
        const now = field.distance([x, y, z]);
        expect(Math.abs(now - before), `at ${x}, ${y}, ${z}`).toBeLessThan(0.1);
        before = now;
      }
    }
});

test("far beyond the block the answer is still the real floor and rock", () => {
  const field = richelieu();
  let unlikeFlatSand = 0;
  for (let i = 0; i < 50; i++) {
    const x = 200 + i,
      z = -40 + 3 * i,
      above = field.distance([x, -10, z]);
    expect(above).toBeCloseTo(-10 - field.floorHeight(x, z), 9);
    unlikeFlatSand = Math.max(
      unlikeFlatSand,
      Math.abs(above - (-10 - field.sand)),
    );
    // Just under the floor is inside it, and the way out is up.
    const under = [x, field.floorHeight(x, z) - 0.2, z];
    expect(field.distance(under)).toBeCloseTo(-0.2, 9);
    // The side of an outcrop leans, but the way out is still upwards.
    expect(field.gradient(under)[1]).toBeGreaterThan(0.5);
  }
  expect(unlikeFlatSand, "the floor rolls, it is not flat").toBeGreaterThan(
    0.2,
  );
  // High above the reef the distance keeps growing. The block stops near the surface.
  const rise = field.distance([0, 200, 0]) - field.distance([0, 100, 0]);
  expect(rise).toBeGreaterThan(98);
  expect(rise).toBeLessThanOrEqual(100);
});

/* The GPU query is run in a compute pass, from the very text the page compiled. Its two forms are the one the
   schools use (nearest texel) and the one the torch shadows use (linear filtering).

   Tolerances, in metres, between the GPU and the CPU:
   - Beyond the block, more than 2 m out: 0.005. Both work out the same shapes; the difference is f32 rounding.
   - The same working-out, checked near the rock: 0.005.
   - Inside the block, and within 2 m of it: the GPU reads a half-resolution texture, as the prototype did, so
     it answers for a point up to 0.9 m (schools) or 0.45 m (torch) away on each axis. The test checks that
     exactly, and then how far the values are apart.
   - Across the block's faces: no step, so 2 mm apart in position is under 0.02 apart in the answer. */
test("the GPU query agrees with the CPU one", async ({ page }) => {
  await page.addInitScript(() => {
    const seen: NonNullable<Window["__gpu"]> = { shaders: {} };
    window.__gpu = seen;
    const request = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (
      ...a: Parameters<GPUAdapter["requestDevice"]>
    ) {
      return (seen.device = await request.apply(this, a));
    };
    const texture = GPUDevice.prototype.createTexture;
    GPUDevice.prototype.createTexture = function (d) {
      const t = texture.call(this, d);
      if (d.dimension === "3d") seen.distanceTexture = t;
      return t;
    };
    const shader = GPUDevice.prototype.createShaderModule;
    GPUDevice.prototype.createShaderModule = function (d) {
      seen.shaders[d.label ?? ""] = d.code;
      return shader.call(this, d);
    };
  });
  const g = guard(page);
  await openDive(page);

  const result = await page.evaluate(async () => {
    const { device, distanceTexture, shaders } = window.__gpu!;
    const dev = device!,
      cpu = window.__t.smp;
    const query = (label: string) =>
      shaders[label]
        .split("//terrain-query-begin")[1]
        .split("//terrain-query-end")[0];

    // The block and its texture, as README "Terrain query" describes them.
    const O = [-58, -37, -58],
      TEXEL = 0.9,
      DIMS = [129, 39, 129],
      HIGH = [57.65, -2.3545, 57.65];

    let seed = 1;
    const r = (a: number, b: number) =>
      a + (b - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const gather = (n: number, make: () => number[] | null) => {
      const out: number[][] = [];
      while (out.length < n) {
        const p = make();
        if (p) out.push(p.map(Math.fround));
      }
      return out;
    };
    const anywhere = () => [r(-40, 40), r(-35, -3), r(-40, 40)];
    const groups: Record<string, number[][]> = {
      nearRock: gather(2000, () => {
        const p = anywhere();
        return Math.abs(cpu(p)) < 1 ? p : null;
      }),
      openWater: gather(1000, () => {
        const p = anywhere();
        return cpu(p) > 3 ? p : null;
      }),
      edge: gather(1000, () => {
        const p = [r(-57, 57), r(-36.5, -3), r(-57, 57)],
          axis = Math.floor(r(0, 3));
        const face =
          axis === 1 ? HIGH[1] : r(0, 1) < 0.5 ? O[axis] : HIGH[axis];
        p[axis] = face + r(-1.9, 1.9);
        return p;
      }),
      beyond: gather(1000, () => {
        const p = [r(-250, 250), r(-36, -1), r(-250, 250)];
        return Math.max(Math.abs(p[0]), Math.abs(p[2])) > 61 ? p : null;
      }),
      // On and just above the outcrops beyond the boundary, which are part of the floor.
      outcrops: gather(1000, () => {
        const x = r(-250, 250),
          z = r(-250, 250),
          floor = window.__stream.floorHeight(x, z);
        return Math.hypot(x, z) > 100 && floor > -33.5
          ? [x, floor + r(-0.3, 1), z]
          : null;
      }),
      // Above the block, over the rock, where its roughness still counts.
      above: gather(500, () => [r(-12, 12), r(0, 3), r(-12, 12)]),
      // Samples of the block near the rock, where the CPU's answer is the worked-out value itself.
      samples: gather(2000, () => {
        const p = anywhere().map(
          (v, i) => O[i] + Math.round((v - O[i]) / 0.45) * 0.45,
        );
        return Math.abs(cpu(p)) < 1 ? p : null;
      }),
    };

    async function run(form: "boids" | "terrain", fn: string, pts: number[][]) {
      const code = `struct S{o:vec4f};@group(0)@binding(0) var<uniform> s:S;
@group(0)@binding(1) var<storage,read> pts:array<vec4f>;@group(0)@binding(2) var<storage,read_write> res:array<f32>;
${query(form)}
@compute @workgroup_size(64) fn probe(@builtin(global_invocation_id)id:vec3u){if(id.x<arrayLength(&pts)){res[id.x]=${fn}(pts[id.x].xyz);}}`;
      const module = dev.createShaderModule({ code, label: "probe" });
      const pipeline = await dev.createComputePipelineAsync({
        layout: "auto",
        compute: { module, entryPoint: "probe" },
      });
      const make = (size: number, usage: number) =>
        dev.createBuffer({ size, usage });
      const input = make(
          pts.length * 16,
          GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        ),
        output = make(
          pts.length * 4,
          GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
        ),
        read = make(
          pts.length * 4,
          GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
        ),
        frame = make(16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
      dev.queue.writeBuffer(
        input,
        0,
        new Float32Array(pts.flatMap((p) => [...p, 0])),
      );
      dev.queue.writeBuffer(frame, 0, new Float32Array([...O, TEXEL]));
      const view = distanceTexture!.createView();
      // An automatic layout holds only the bindings that the entry point reaches.
      const uses: [number, GPUBindingResource][] =
        fn === "terrainExact"
          ? []
          : form === "boids"
            ? [
                [0, { buffer: frame }],
                [3, view],
              ]
            : [
                [8, view],
                [
                  9,
                  dev.createSampler({
                    magFilter: "linear",
                    minFilter: "linear",
                  }),
                ],
              ];
      const bind = dev.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          [1, { buffer: input }] as const,
          [2, { buffer: output }] as const,
          ...uses,
        ].map(([binding, resource]) => ({ binding, resource })),
      });
      const encoder = dev.createCommandEncoder(),
        pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind);
      pass.dispatchWorkgroups(Math.ceil(pts.length / 64));
      pass.end();
      encoder.copyBufferToBuffer(output, 0, read, 0, pts.length * 4);
      dev.queue.submit([encoder.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      return [...new Float32Array(read.getMappedRange())];
    }

    // What the texture should answer: the CPU's value at the texels the GPU reads.
    const texel = (q: number[]) =>
      cpu(
        q.map(
          (i, axis) =>
            O[axis] + Math.max(0, Math.min(DIMS[axis] - 1, i)) * TEXEL,
        ),
      );
    const sampled = {
      boids: (p: number[]) =>
        texel(p.map((v, i) => Math.trunc((v - O[i]) / TEXEL))),
      terrain: (p: number[]) => {
        const at = p.map((v, i) => (v - O[i]) / TEXEL - 0.5),
          base = at.map(Math.floor);
        let sum = 0;
        for (let corner = 0; corner < 8; corner++) {
          const step = [corner & 1, (corner >> 1) & 1, corner >> 2];
          const weight = step.reduce(
            (w, s, i) => w * (s ? at[i] - base[i] : 1 - (at[i] - base[i])),
            1,
          );
          sum += weight * texel(base.map((b, i) => b + step[i]));
        }
        return sum;
      },
    };

    const stats = (errors: number[]) => {
      const sorted = [...errors].sort((a, b) => a - b);
      return {
        median: sorted[sorted.length >> 1],
        p99: sorted[Math.floor(sorted.length * 0.99)],
        max: sorted[sorted.length - 1],
      };
    };
    const out: Record<string, ReturnType<typeof stats>> = {};
    for (const form of ["boids", "terrain"] as const) {
      const name = form === "boids" ? "schools" : "torch";
      for (const [group, pts] of Object.entries(groups)) {
        if (group === "samples") continue;
        const gpu = await run(form, "terrainDistance", pts);
        out[`${name} ${group}`] = stats(
          pts.map((p, i) => Math.abs(gpu[i] - cpu(p))),
        );
        if (group === "nearRock" || group === "openWater")
          // Allowing for the texture's 16-bit floats, and the sampler's 8-bit weights.
          out[`${name} ${group} sampled`] = stats(
            pts.map((p, i) => {
              const want = sampled[form](p);
              return Math.max(
                0,
                Math.abs(gpu[i] - want) - Math.abs(want) * 5e-4,
              );
            }),
          );
      }
    }
    // Pairs of points 1 mm to each side of a face of the block.
    const pairs = gather(1000, () => {
      const p = [r(-55, 55), r(-36, -4), r(-55, 55)],
        axis = Math.floor(r(0, 3));
      p[axis] = axis !== 1 && r(0, 1) < 0.5 ? O[axis] : HIGH[axis];
      return [...p, axis];
    });
    const beside = (by: number) =>
      pairs.map((p) => p.slice(0, 3).map((v, i) => (i === p[3] ? v + by : v)));
    for (const form of ["boids", "terrain"] as const) {
      const low = await run(form, "terrainDistance", beside(-0.001)),
        high = await run(form, "terrainDistance", beside(0.001));
      out[`${form === "boids" ? "schools" : "torch"} seam`] = stats(
        low.map((v, i) => Math.abs(v - high[i])),
      );
    }
    // terrainExact computes the reef and floor shapes without the macro rock stored in the SDF block.
    const mr = window.__macroRock?.rock;
    const baseSamples = mr
      ? groups.samples.filter(
          (p) =>
            Math.hypot(
              p[0] - mr.centre[0],
              p[1] - mr.centre[1],
              p[2] - mr.centre[2],
            ) >
            mr.radius + 1,
        )
      : groups.samples;
    const worked = await run("boids", "terrainExact", baseSamples);
    out["worked out near rock"] = stats(
      baseSamples.map((p, i) => Math.abs(worked[i] - cpu(p))),
    );
    return out;
  });

  console.log(
    "GPU minus CPU, metres\n" +
      Object.entries(result)
        .map(
          ([k, s]) =>
            `  ${k.padEnd(28)} median ${s.median.toFixed(5)}  p99 ${s.p99.toFixed(5)}  max ${s.max.toFixed(5)}`,
        )
        .join("\n"),
  );

  for (const name of ["schools", "torch"]) {
    for (const group of ["beyond", "outcrops", "above"])
      expect(result[`${name} ${group}`].max, `${name} ${group}`).toBeLessThan(
        0.005,
      );
    expect(result[`${name} seam`].max, `${name}: step at a face`).toBeLessThan(
      0.02,
    );
    for (const group of ["nearRock", "openWater"])
      expect(
        result[`${name} ${group} sampled`].max,
        `${name} ${group}: the texel values`,
      ).toBeLessThan(name === "schools" ? 0.002 : 0.02);
  }
  expect(result["worked out near rock"].max).toBeLessThan(0.005);
  // How far the half-resolution texture puts the GPU from the CPU. These are the stated tolerances.
  const limits = {
    "schools nearRock": { p99: 2.5, max: 4 },
    "schools openWater": { p99: 2.5, max: 4 },
    "schools edge": { p99: 2.5, max: 4 },
    "torch nearRock": { p99: 2, max: 3 },
    "torch openWater": { p99: 2, max: 3 },
    "torch edge": { p99: 2, max: 3 },
  };
  for (const [k, limit] of Object.entries(limits)) {
    expect(result[k].p99, `${k}, 99 in 100`).toBeLessThan(limit.p99);
    expect(result[k].max, `${k}, worst`).toBeLessThan(limit.max);
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});
