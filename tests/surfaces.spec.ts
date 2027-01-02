// The painted surface materials of src/materials/: what is painted, what a site can choose, and how it looks
// under the torch.
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseSite } from "../src/config/parse";
import { DEFAULT_SURFACES, chosen } from "../src/materials/presets";
import { LAYERS } from "../src/shaders/materials";
import { terrainShader } from "../src/shaders/terrain";
import { root } from "./entries";
import { busy, capturesDir, guard, openDive, target } from "./helpers";

declare global {
  interface Window {
    /** Test only: the page's GPU device, kept by the init script below. */
    __device?: GPUDevice;
  }
}

mkdirSync(capturesDir, { recursive: true });
const base = target.split("?")[0];
const richelieu = () =>
  JSON.parse(
    readFileSync(join(root, "sites/richelieu-rock.json"), "utf8"),
  ) as Record<string, unknown>;

const keepDevice = (page: Page) =>
  page.addInitScript(() => {
    const request = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (d) {
      const device = await request.call(this, d);
      window.__device = device;
      return device;
    };
  });

/** The dive with no animals, its own surfaces and a fixed camera. */
async function openWith(page: Page, query: string, surfaces?: object) {
  const site = { ...richelieu(), species: [], ...(surfaces && { surfaces }) };
  await page.addInitScript((bundle) => (window.__bundle = bundle), {
    site: site as never,
    entries: [],
  });
  await openDive(page, `${base}?hud=0&view=first&t=20&${query}`);
  await busy(page, 1500);
}

/** Mean colour of a screenshot, and the share of pixels that are close to white. */
async function measure(page: Page, path: string) {
  const png = await page.screenshot({ path: join(capturesDir, path) });
  return page.evaluate(async (data) => {
    const im = new Image();
    im.src = "data:image/png;base64," + data;
    await im.decode();
    const c = document.createElement("canvas");
    c.width = im.width;
    c.height = im.height;
    const x = c.getContext("2d")!;
    x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data,
      mean = [0, 0, 0];
    let white = 0;
    for (let i = 0; i < d.length; i += 4) {
      for (let k = 0; k < 3; k++) mean[k] += d[i + k];
      if (Math.min(d[i], d[i + 1], d[i + 2]) > 215) white++;
    }
    const n = d.length / 4;
    return { mean: mean.map((m) => m / n), white: white / n };
  }, png.toString("base64"));
}

test("a site without a choice gets Richelieu Rock's materials, and unknown materials are refused", () => {
  const site = richelieu();
  expect(chosen(parseSite({ ...site, surfaces: undefined }).surfaces)).toEqual(
    DEFAULT_SURFACES,
  );
  expect(chosen(parseSite(site).surfaces)).toEqual({
    ...DEFAULT_SURFACES,
    look: "natural",
  });
  const own = chosen(
    parseSite({ ...site, surfaces: { wreck: [{ material: "turf" }] } })
      .surfaces,
  );
  expect(own.wreck).toEqual([{ material: "turf" }]);
  expect(own.rock).toEqual(DEFAULT_SURFACES.rock);
  expect(() =>
    parseSite({ ...site, surfaces: { rock: [{ material: "kelp" }] } }),
  ).toThrow(/surfaces\.rock\[0\]\.material/);
});

test("the wreck list reaches the plating function, and the rock list the rock", () => {
  const sponge = { material: "sponge" as const, colour: [0.9, 0.01, 0.02] };
  const part = (code: string, from: string) =>
    code.slice(code.indexOf(`fn ${from}(`)).split("return s;}")[0];
  const code = terrainShader({ rock: [], wreck: [sponge] });
  expect(part(code, "wreckGrowth")).toContain("vec3f(0.9,0.01,0.02)");
  expect(part(code, "rockGrowth")).not.toContain("sfTri");
});

test("paints every material: detailed, repeating without a seam, with mipmaps", async ({
  page,
}) => {
  await keepDevice(page);
  const g = guard(page);
  // a site that paints them all: the natural look lays scans in place of some
  await openDive(page, `${target.split("?")[0]}?site=uss-spiegel-grove`);
  const stats = await page.evaluate(async () => {
    const { colour, detail } = window.__surfaces,
      dev = window.__device!,
      size = colour.width;
    const read = async (texture: GPUTexture, layer: number) => {
      const buffer = dev.createBuffer({
        size: size * size * 4,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
      const e = dev.createCommandEncoder();
      e.copyTextureToBuffer(
        { texture, origin: [0, 0, layer] },
        { buffer, bytesPerRow: size * 4 },
        [size, size],
      );
      dev.queue.submit([e.finish()]);
      await buffer.mapAsync(GPUMapMode.READ);
      const bytes = new Uint8Array(buffer.getMappedRange().slice(0));
      buffer.destroy();
      return bytes;
    };
    const out = [];
    for (let layer = 0; layer < colour.depthOrArrayLayers; layer++) {
      const c = await read(colour, layer),
        d = await read(detail, layer);
      const lum = (x: number, y: number) => {
        const i = (y * size + x) * 4;
        return 0.3 * c[i] + 0.55 * c[i + 1] + 0.15 * c[i + 2];
      };
      let sum = 0,
        squares = 0,
        covered = 0,
        seam = 0,
        inside = 0;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const l = lum(x, y);
          sum += l;
          squares += l * l;
          if (d[(y * size + x) * 4 + 3] > 127) covered++;
        }
        // across the edge of the tile, against across ordinary neighbours
        seam +=
          Math.abs(lum(0, y) - lum(size - 1, y)) +
          Math.abs(lum(y, 0) - lum(y, size - 1));
        for (let x = 0; x < size - 1; x++)
          inside +=
            (Math.abs(lum(x, y) - lum(x + 1, y)) +
              Math.abs(lum(y, x) - lum(y, x + 1))) /
            (size - 1);
      }
      const n = size * size;
      out.push({
        spread: Math.sqrt(squares / n - (sum / n) ** 2),
        seam: seam / Math.max(inside, 1),
        covered: covered / n,
      });
    }
    return { out, mips: colour.mipLevelCount, bytes: window.__surfaces.bytes };
  });
  expect(stats.out.length).toBe(LAYERS.length);
  expect(stats.mips).toBeGreaterThan(8);
  expect(stats.bytes).toBeLessThan(60 * 2 ** 20);
  stats.out.forEach((s, i) => {
    expect(s.spread, `${LAYERS[i]} is not flat`).toBeGreaterThan(8);
    expect(s.seam, `${LAYERS[i]} repeats without a seam`).toBeLessThan(1.6);
  });
  // Barnacles and oysters are separate things with gaps between them; the rest cover everything.
  stats.out.forEach((s, i) => {
    if (LAYERS[i] === "barnacles" || LAYERS[i] === "oysters") {
      expect(s.covered, LAYERS[i]).toBeGreaterThan(0.2);
      expect(s.covered, LAYERS[i]).toBeLessThan(0.93);
    } else expect(s.covered, LAYERS[i]).toBe(1);
  });
  expect(g.problems).toEqual([]);
});

/** Looking straight at the rock from arm's length, and down at the sand. */
const WALL = "cam=1.32,-20.06,-9.01,0.62,-0.49";
const SAND = "cam=-1,-32.5,9,0,-0.6";

test("the torch lights the ground close up without bleaching it", async ({
  page,
}) => {
  const g = guard(page);
  await openWith(page, SAND + "&vis=22");
  const { white, mean } = await measure(page, "surfaces-torch-sand.png");
  expect(white, "share of pixels near white").toBeLessThan(0.02);
  await openWith(page, SAND + "&vis=22&torch=0");
  const dark = await measure(page, "surfaces-no-torch-sand.png");
  const light = (m: number[]) => m[0] + m[1] + m[2];
  expect(light(mean), "the torch lights the sand").toBeGreaterThan(
    light(dark.mean) + 15,
  );
  expect(g.problems).toEqual([]);
});

test("the torch does not bleach a wreck's plating at arm's length", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(
    page,
    `${base}?site=usat-liberty&hud=0&view=first&t=20&cam=3.44,-4.75,6.76,2.50,-1.12`,
  );
  await busy(page, 1500);
  const { white } = await measure(page, "surfaces-torch-plating.png");
  expect(white, "share of pixels near white").toBeLessThan(0.03);
  expect(g.problems).toEqual([]);
});

test("a site chooses what covers its rock", async ({ browser }) => {
  const shot = async (surfaces: object | undefined, name: string) => {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 810 },
    });
    const g = guard(page);
    await openWith(page, WALL, surfaces);
    const m = await measure(page, `surfaces-${name}.png`);
    expect(g.problems).toEqual([]);
    await page.close();
    return m.mean;
  };
  const red = await shot(
      {
        rock: [{ material: "coralline", amount: 2, colour: [0.9, 0.02, 0.02] }],
      },
      "red",
    ),
    bare = await shot({ rock: [] }, "bare"),
    usual = await shot(undefined, "usual");
  const redness = (m: number[]) => m[0] - (m[1] + m[2]) / 2;
  expect(redness(red)).toBeGreaterThan(redness(bare) + 8);
  expect(
    Math.hypot(...bare.map((x, k) => x - usual[k])),
    "bare rock differs from the usual growth",
  ).toBeGreaterThan(4);
});

test("the plating can be looked at on a site with no wreck", async ({
  page,
}) => {
  const g = guard(page);
  await openWith(page, SAND + "&surfaces=plating");
  await measure(page, "surfaces-plating.png");
  const code = await page.evaluate(() => window.__surfaces.shader);
  expect(code).toContain("shipSurface(i.p,N,hull,edge,1.)");
  expect(g.problems).toEqual([]);
});
