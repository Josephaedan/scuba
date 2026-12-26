// The big swimmers turn head first: the head's heading leads the tail's, and the curved spine keeps its length.
import { expect, test } from "@playwright/test";
import {
  SUPPLE,
  bendStep,
  bodyLag,
  packBend,
  turnLimit,
  type Bend,
} from "../src/wildlife/spine";
import { SPINE } from "../src/shaders/spine";
import { busy, guard, openDive, target } from "./helpers";

const DT = 1 / 60;

test("in a turn the head leads, the tail follows, and they straighten head first", () => {
  for (const [family, s] of Object.entries(SUPPLE)) {
    for (const [size, speed] of [
      [1.2, 0.6],
      [2.5, 1.2],
      [9, 1.15],
    ]) {
      const w = turnLimit(size, speed, s.radius),
        lag = bodyLag(size, speed),
        b: Bend = { head: 0, tail: 0 };
      // a moment into the turn: the head has turned, the tail has barely left its old heading
      let yaw = 0;
      for (let t = 0; t < 0.15 * lag; t += DT) {
        yaw += w * DT;
        bendStep(b, w * DT, DT, size, speed, s.flex);
      }
      const head = yaw + b.head,
        tail = yaw - b.tail;
      expect(head, `${family} head leads`).toBeGreaterThan(yaw);
      expect(Math.abs(tail), `${family} tail waits`).toBeLessThan(0.5 * yaw);
      for (let t = 0; t < 4 * lag; t += DT)
        bendStep(b, w * DT, DT, size, speed, s.flex);
      expect(b.head + b.tail, `${family} within its flex`).toBeLessThanOrEqual(
        s.flex + 1e-9,
      );
      expect(b.head + b.tail, `${family} bends`).toBeGreaterThan(s.flex * 0.5);
      // out of the turn
      const was = { ...b };
      for (let t = 0; t < 0.5 * lag; t += DT)
        bendStep(b, 0, DT, size, speed, s.flex);
      expect(b.head / was.head, `${family} head first`).toBeLessThan(
        b.tail / was.tail,
      );
      for (let t = 0; t < 8 * lag; t += DT)
        bendStep(b, 0, DT, size, speed, s.flex);
      expect(Math.abs(b.head) + Math.abs(b.tail), family).toBeLessThan(0.01);
    }
  }
});

test("no big swimmer can turn on the spot", () => {
  for (const [family, s] of Object.entries(SUPPLE)) {
    expect(s.radius, family).toBeGreaterThanOrEqual(0.7);
    // the circle it swims at its quickest turn
    const circle = 1.2 / turnLimit(2.5, 1.2, s.radius);
    expect(circle / 2.5, family).toBeCloseTo(s.radius, 5);
  }
});

test("both angles fit exactly in one number of an instance row", () => {
  for (const [a, b] of [
    [0, 0],
    [0.575, -0.575],
    [-0.3, 0.05],
  ]) {
    const w = Math.fround(packBend(a, b)),
      t = Math.round(w / 4096);
    expect((w - t * 4096) / 800).toBeCloseTo(a, 2);
    expect(t / 800).toBeCloseTo(b, 2);
  }
});

test("the shaders' spine keeps its length within 2% at the sharpest bends", async ({
  page,
}) => {
  const { problems } = guard(page);
  await openDive(page, target);
  const bends = Object.values(SUPPLE).flatMap((s) => [
    [s.flex / 2, s.flex / 2],
    [-s.flex / 2, -s.flex / 2],
    [s.flex / 2, 0],
    [0, -s.flex / 2],
  ]);
  const N = 400;
  const lengths = await page.evaluate(
    async ({ spine, bends, N }) => {
      const dev =
        (await (await navigator.gpu.requestAdapter())!.requestDevice())!;
      const module = dev.createShaderModule({
        code: `${spine}
@group(0)@binding(0) var<storage,read> b:array<vec4f>;@group(0)@binding(1) var<storage,read_write> o:array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id)id:vec3u){let k=b[id.x];var last=spine(-.5,k.x,k.y).xy;var sum=0.;
 for(var i=1u;i<=${N}u;i++){let p=spine(-.5+f32(i)/${N}.,k.x,k.y).xy;sum+=distance(p,last);last=p;}o[id.x]=sum;}`,
      });
      const pipe = dev.createComputePipeline({
        layout: "auto",
        compute: { module, entryPoint: "main" },
      });
      const make = (size: number, usage: number) =>
        dev.createBuffer({ size, usage });
      const given = make(
          bends.length * 16,
          GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        ),
        out = make(
          bends.length * 4,
          GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
        ),
        read = make(
          bends.length * 4,
          GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
        );
      dev.queue.writeBuffer(
        given,
        0,
        new Float32Array(bends.flatMap(([a, b]) => [a, b, 0, 0])),
      );
      const code = dev.createCommandEncoder(),
        pass = code.beginComputePass();
      pass.setPipeline(pipe);
      pass.setBindGroup(
        0,
        dev.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: given } },
            { binding: 1, resource: { buffer: out } },
          ],
        }),
      );
      pass.dispatchWorkgroups(bends.length);
      pass.end();
      code.copyBufferToBuffer(out, 0, read, 0, bends.length * 4);
      dev.queue.submit([code.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      return [...new Float32Array(read.getMappedRange())];
    },
    { spine: SPINE, bends, N },
  );
  for (const [i, length] of lengths.entries()) {
    expect(length, `bend ${bends[i]}`).toBeGreaterThan(0.98);
    expect(length, `bend ${bends[i]}`).toBeLessThan(1.02);
  }
  expect(problems).toEqual([]);
});

test("the hammerheads of the school curve into their turns", async ({
  page,
}) => {
  const { problems } = guard(page);
  // lets the school's rows be read back
  await page.addInitScript(() => {
    const create = GPUDevice.prototype.createBuffer;
    GPUDevice.prototype.createBuffer = function (d) {
      (window as unknown as { __dev: GPUDevice }).__dev = this;
      return create.call(
        this,
        d.usage & GPUBufferUsage.STORAGE
          ? { ...d, usage: d.usage | GPUBufferUsage.COPY_SRC }
          : d,
      );
    };
  });
  await openDive(
    page,
    `${target.split("?")[0]}?site=darwin-arch&month=6&slot=afternoon`,
  );
  await busy(page, 4000);
  const rows = () =>
    page.evaluate(async () => {
      const dev = (window as unknown as { __dev: GPUDevice }).__dev,
        school = window.__t.sch[0];
      const to = dev.createBuffer({
          size: school.bufs[0].size,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        }),
        code = dev.createCommandEncoder();
      code.copyBufferToBuffer(school.bufs[0], 0, to, 0, to.size);
      dev.queue.submit([code.finish()]);
      await to.mapAsync(GPUMapMode.READ);
      const d = [...new Float32Array(to.getMappedRange())];
      to.destroy();
      return d;
    });
  const flex = SUPPLE.hammerhead!.flex;
  let most = 0;
  for (let look = 0; look < 8; look++) {
    await busy(page, 1000);
    const d = await rows();
    for (let i = 0; i < d.length; i += 16) {
      const head = d[i + 10],
        tail = d[i + 12];
      expect(Math.abs(head)).toBeLessThanOrEqual(flex / 2 + 1e-6);
      expect(Math.abs(tail)).toBeLessThanOrEqual(flex / 2 + 1e-6);
      most = Math.max(most, Math.abs(head + tail));
    }
  }
  console.log(`hammerheads bend up to ${((most * 180) / Math.PI).toFixed(0)}°`);
  expect(most, "some of them are turning").toBeGreaterThan(0.1);
  expect(problems).toEqual([]);
});
