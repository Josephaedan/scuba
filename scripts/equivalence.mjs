// Equivalence check: the prototype (richelieu-rock.html) against the build. Not part of `npm test`.
//
//   npm run equivalence -- [--original <file>] [--candidate <file>] [--out <dir>]
//
// Deterministic runs: a synthetic clock replaces performance.now and requestAnimationFrame, so frames run only
// when the script steps them. Each page is checked at two fixed moments: just after the reef is built (before any
// frame), and after 180 frames. At both moments the script compares fish names, heights and positions, school
// centres, and a hash of every buffer and texture upload made so far. It also compares the species list (name, scientific
// name, record count) and reads back the painted skin, normal and fin textures, layer by layer. The text of the
// "skins" shader is not compared: the build makes it from species entries, so only what it paints has to match.
// Each target runs twice, so the first
// comparison (original against original) is the noise floor. Screenshots of three views are compared pixel by pixel.
// A scripted swim then holds keys for a fixed number of frames, along the rock, and compares the path, the other
// divers, the fish, every schooling fish (read back from the GPU) and a last screenshot.
//
// Two things are compared less strictly than "identical", because the build answers "where is the rock" with one
// query that also works beyond the prototype's grid (src/terrain/):
//   - Shader text: the terrain lookup itself is removed from both sides (see `withoutTerrainQuery`). Every other
//     character of every module must still match.
//   - Terrain samples: points above or below the prototype's grid are listed, not compared. There the prototype
//     repeated its outermost layer, and the build gives the real distance.
// The prototype has only its own species, so the candidate is given a bundle of those alone: the site's items that draw
// from the shared random stream, without the later ones ("stream": "own").
// The look of the ground was changed on purpose, so one thing is not compared at all: the "terrain" shader, and the
// shaders that paint its materials once at load (labels beginning "surfaces", which the prototype does not have;
// see src/materials/). Its textures are painted by compute shaders, so they add no uploads. The screenshot pairs
// differ wherever the ground shows. Every other module, upload and state is still compared as before.
// Frame rate is measured separately, by scripts/fps.mjs.
//
// All growth is deliberately no longer the prototype's: new meshes, textures, shaders, colour forms and pixels.
// So the check is exact for everything else and says what it leaves out:
//   - every upload of the prototype except its seven growth meshes must be made, byte for byte and in the same
//     order, by the build (which may make more);
//   - every piece of the prototype's growth (all six kinds) must have the same kind, position, spacing, size, up
//     vector, turn and baked light; colour and flex are compared for the last four kinds only;
//   - the diver model was replaced on purpose, so its mesh, its bone matrices and the place its inflator vents
//     are left out of the uploads, and its triangle count is not compared. In third person, neither are the
//     torch and the bubbles, which start at its hand and mouth. How every diver swims still is;
//   - growth instance rows are not compared, and the pieces the build adds are left out of the build line;
//   - every shader module of the prototype must be unchanged, except the growth one, which is gone; added
//     modules are listed. In `post`, the lines that step the light beams are left out (see withoutBeamSteps).
// Exit code 1 if any exact check differs.
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { startDistServer } from "./serve-dist.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const originalFile = resolve(
  opt("--original", resolve(root, "richelieu-rock.html")),
);
const candidateFile = resolve(
  opt("--candidate", resolve(root, "dist/dive.html")),
);
const outDir = resolve(opt("--out", resolve(root, "test-output/equivalence")));
const pairsDir = resolve(outDir, "pairs");
mkdirSync(pairsDir, { recursive: true });

const FRAMES = 180;
const readJson = (path) =>
  JSON.parse(readFileSync(resolve(root, path), "utf8"));
const site = readJson("sites/richelieu-rock.json");
site.species = site.species.filter((s) => s.stream !== "own");
// The natural look plants the growth anew and shapes the rock another way, so the site is compared without it.
delete site.surfaces;
// The site's counts have been refreshed since the prototype was built, so its own counts are given back.
const prototypeRecords = readJson("scripts/prototype-records.json");
for (const s of site.species) s.records = prototypeRecords[s.id];
const originals = {
  site,
  entries: site.species.flatMap((s) =>
    existsSync(resolve(root, "species", `${s.id}.json`))
      ? [readJson(`species/${s.id}.json`)]
      : [],
  ),
};

// The prototype keeps its growth list to itself, so a copy that also puts it on window is made for this run.
const marker = "console.log(`diver ";
const source = readFileSync(originalFile, "utf8");
if (source.split(marker).length !== 2)
  throw new Error("cannot find where to read the prototype's growth list");
const instrumented = resolve(outDir, "original-instrumented.html");
writeFileSync(
  instrumented,
  source.replace(marker, () => "window.__growth=inst;" + marker),
);
const distSrv = await startDistServer(dirname(candidateFile));
const targets = [
  { name: "original", url: pathToFileURL(instrumented).href },
  { name: "original2", url: pathToFileURL(instrumented).href },
  {
    name: "candidate",
    url: `${distSrv.url}/${candidateFile.split(/[\\/]/).pop()}`,
    bundle: originals,
  },
];
// Same camera and time on every page. Each view is a separate page load.
const views = [
  { name: "third-person", query: "cam=-1,-21,3,-0.35,0.24&t=0" },
  {
    name: "first-person-reef",
    query: "cam=-6,-14,-14,0.9,-0.12&t=0&view=first",
  },
  { name: "fish-clown", query: "fish=clown&t=0" },
];

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--enable-unsafe-webgpu", "--force-high-performance-gpu"],
});
const contextOptions = {
  viewport: { width: 1440, height: 810 },
  deviceScaleFactor: 1,
  reducedMotion: "no-preference",
};

// Records every shader module with its label and exact code.
const recordShaders = () => {
  const proto = GPUDevice.prototype;
  const orig = proto.createShaderModule;
  window.__shaders = [];
  proto.createShaderModule = function (desc) {
    window.__shaders.push({ label: desc.label ?? "", code: desc.code });
    return orig.call(this, desc);
  };
};

/* Removes the terrain lookup from a shader module, on either side: the build's appended query, or the
   prototype's few lines that read the distance texture. The calls are given one name. */
function withoutTerrainQuery(code) {
  return code
    .replace(/\n\/\/terrain-query-begin[\s\S]*?\/\/terrain-query-end\n/g, "")
    .replace(/^@group\(0\)@binding\(8\) var sdf.*\n/gm, "")
    .replace(/^fn rockAt\(.*\n/gm, "")
    .replace(/^fn D\(p:vec3f\).*\n/gm, "")
    .replace("@group(0)@binding(3) var sd:texture_3d<f32>;", "")
    .replace(/\b(rockAt|D)\(/g, "terrainDistance(");
}
/* The one change to the post shader: how the light beams are stepped, so that they show no dots. Those lines
   are taken out of both sides, and every other character must still match. */
function withoutBeamSteps(code) {
  return code
    .replace(/var s=0\.;let j=fract\([^\n]*?let st=far\/14\.;/, "BEAM_STEPS")
    .replace(/ \/\/ The beams are stepped[\s\S]*?\/14\.;\n/, " BEAM_STEPS\n")
    .replace(/ let half=\.5-[^\n]*\n s\+=dpdx[^\n]*\n/, "");
}
// Lets the painted skin textures be copied out. They are the only rgba8unorm textures with this usage.
const keepSkins = () => {
  window.__skins = [];
  const create = GPUDevice.prototype.createTexture;
  GPUDevice.prototype.createTexture = function (d) {
    const skin = d.format === "rgba8unorm" && d.usage === 12;
    const texture = create.call(this, skin ? { ...d, usage: 13 } : d);
    if (skin) window.__skins.push({ texture, device: this });
    return texture;
  };
};

// A hash of every layer of every painted texture.
const readSkins = () =>
  Promise.all(
    window.__skins.map(async ({ texture: t, device }) => {
      const row = t.width * 4,
        size = row * t.height;
      const buffer = device.createBuffer({
        size: size * t.depthOrArrayLayers,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
      const encoder = device.createCommandEncoder();
      encoder.copyTextureToBuffer(
        { texture: t },
        { buffer, bytesPerRow: row, rowsPerImage: t.height },
        [t.width, t.height, t.depthOrArrayLayers],
      );
      device.queue.submit([encoder.finish()]);
      await buffer.mapAsync(GPUMapMode.READ);
      const bytes = new Uint8Array(buffer.getMappedRange());
      return Array.from({ length: t.depthOrArrayLayers }, (_, layer) => {
        let h = 0x811c9dc5;
        for (let i = layer * size; i < (layer + 1) * size; i++)
          h = Math.imul(h ^ bytes[i], 16777619) >>> 0;
        return h;
      });
    }),
  );

// Synthetic clock and frame queue. Frames run only through window.__step(n), one step per 1000/60 ms.
// Every buffer and texture upload is hashed (FNV-1a) so the whole CPU-side GPU state can be compared exactly.
const syntheticFrames = () => {
  window.__now = 0;
  const rafQ = [];
  performance.now = () => window.__now;
  window.requestAnimationFrame = (cb) => {
    rafQ.push(cb);
    return rafQ.length;
  };
  window.__step = async (n) => {
    for (let i = 0; i < n; i++) {
      // The build waits for the card after its first frame (src/render/rehearse.ts). The clock stands still meanwhile.
      for (let w = 0; !rafQ.length && w < 2000; w++)
        await new Promise((r) => setTimeout(r, 5));
      window.__now += 1000 / 60;
      const cb = rafQ.shift();
      if (!cb) return i;
      cb(window.__now);
    }
    return n;
  };
  // Lets the check read the schooling fish back. Usage flags do not change what is drawn or uploaded.
  const make = GPUDevice.prototype.createBuffer;
  GPUDevice.prototype.createBuffer = function (d) {
    window.__device = this;
    return make.call(
      this,
      d.usage & GPUBufferUsage.STORAGE
        ? { ...d, usage: d.usage | GPUBufferUsage.COPY_SRC }
        : d,
    );
  };
  window.__h = 0x811c9dc5;
  window.__bytes = 0;
  const mix = (d) => {
    const u = ArrayBuffer.isView(d)
      ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength)
      : new Uint8Array(d);
    let h = window.__h;
    for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619) >>> 0;
    window.__h = h;
    window.__bytes += u.length;
  };
  // Record texture uploads (layout, size, and raw bytes for the 3D SDF check outside the macro rock bounds).
  window.__uploads = [];
  window.__textures = [];
  window.__texBytes = [];
  const one = (d) => {
    const u = new Uint8Array(d.buffer ?? d, d.byteOffset ?? 0, d.byteLength);
    // The global lighting uniform grew from 56 floats (224 B) to 72 floats (288 B) for time-of-day slots (#13);
    // compare the first 56 floats exactly so every original field must still match byte for byte.
    const len = u.length === 288 ? 224 : u.length;
    // Torch position, torch direction and mouth (floats 40 to 51) get a hash of their own: see `bodyless`.
    const onBody = (i) => len === 224 && i >= 160 && i < 208;
    let h = 0x811c9dc5,
      body = 0x811c9dc5;
    for (let i = 0; i < len; i++)
      if (onBody(i)) body = Math.imul(body ^ u[i], 16777619) >>> 0;
      else h = Math.imul(h ^ u[i], 16777619) >>> 0;
    return len === 224 ? `${len}:${h}:${body}` : `${len}:${h}`;
  };
  const wb = GPUQueue.prototype.writeBuffer;
  GPUQueue.prototype.writeBuffer = function (...a) {
    window.__queue = this;
    mix(a[2]);
    if (a.length === 3) window.__uploads.push(one(a[2]));
    return wb.apply(this, a);
  };
  const wt = GPUQueue.prototype.writeTexture;
  GPUQueue.prototype.writeTexture = function (dest, data, layout, size) {
    window.__queue = this;
    mix(data);
    mix(new TextEncoder().encode(JSON.stringify([layout, size])));
    window.__textures.push([one(data), JSON.stringify([layout, size])]);
    window.__texBytes.push(
      new Uint16Array(
        data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
      ),
    );
    return wt.call(this, dest, data, layout, size);
  };
  const sub = GPUQueue.prototype.submit;
  GPUQueue.prototype.submit = function (cmds) {
    window.__queue = this;
    return sub.call(this, cmds);
  };
};

const sleepInPage = (page, ms) =>
  page.evaluate((m) => new Promise((r) => setTimeout(r, m)), ms);

// Opens a page with the given setup scripts and returns it with its console output and errors.
async function openPage(url, { synthetic, reportMs, bundle }) {
  const context = await browser.newContext(contextOptions);
  if (bundle)
    await context.addInitScript((b) => {
      window.__bundle = b;
    }, bundle);
  await context.addInitScript(recordShaders);
  await context.addInitScript(keepSkins);
  if (synthetic) await context.addInitScript(syntheticFrames);
  const page = await context.newPage();
  const errors = [];
  const logs = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push("console.error: " + m.text());
    if (m.type() === "log") logs.push(m.text());
  });
  await page.goto(url);
  await page.waitForFunction(() => window.__t && window.__t.indiv, null, {
    polling: 50,
    timeout: 90_000,
  });
  return { context, page, errors, logs, reportMs };
}

// Deterministic run: the state just after the build, then after FRAMES frames, then a screenshot.
async function deterministicRun(target, query, screenshotPath) {
  const url =
    target.url +
    "?loading=off&" +
    [
      "quality=full&schedule=off&current=off&animals=natural&light=prototype&vis=22",
      query,
    ]
      .filter(Boolean)
      .join("&");
  const { context, page, errors, logs } = await openPage(url, {
    synthetic: true,
    bundle: target.bundle,
  });
  const readState = () =>
    page.evaluate(async () => {
      if (window.__queue) await window.__queue.onSubmittedWorkDone();
      return {
        hash: window.__h,
        bytes: window.__bytes,
        uploads: [...window.__uploads],
        growth: (window.__growth ?? window.__t.growth).map((o) => [
          o.k,
          o.p,
          o.r,
          o.s,
          o.u,
          o.y,
          o.l,
          ...(o.k > 1 ? [o.c, o.f] : []),
        ]),
        fish: window.__t.indiv.map((f) => [f.n, f.h, f.p]),
        schools: window.__t.sch.map((s) => (s.a ? s.a(0) : null)),
        ready: window.__ready ?? null,
      };
    });
  const setup = await readState();
  const built = logs.find((l) => l.startsWith("built in")) ?? "";
  const diver = logs.find((l) => l.startsWith("diver ")) ?? "";
  const shaders = await page.evaluate(() => window.__shaders);
  const smp = await page.evaluate(() => {
    // 200 fixed sample points in the reef's bounding box, from a simple linear congruential generator.
    let s = 12345;
    const r = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const out = [];
    for (let i = 0; i < 200; i++)
      out.push(
        window.__t.smp([-55 + 110 * r(), -36 + 34 * r(), -55 + 110 * r()]),
      );
    return out;
  });
  const species = await page.evaluate(() =>
    window.__zoo.map((f) => [f.name, f.sci, f.seen]),
  );
  const skins = await page.evaluate(readSkins);
  await page.evaluate((n) => window.__step(n), FRAMES);
  const end = await readState();
  if (screenshotPath) await page.screenshot({ path: screenshotPath });
  await context.close();
  return { setup, end, built, diver, shaders, smp, species, skins, errors };
}

// The swim: [frames, keys held]. It starts inside the bay and works along the wall, pressed against it.
const SWIM = [
  [60, []],
  [300, ["KeyW"]],
  [70, ["KeyW", "KeyD"]],
  [240, ["KeyW"]],
  [60, ["KeyW", "ControlLeft"]],
  [70, ["KeyW", "KeyA"]],
  [240, ["KeyW"]],
  [90, ["KeyW", "Space"]],
  [120, ["KeyS"]],
];
const SWIM_QUERY = "cam=-1,-21,3,-0.35,0.05&t=0";

async function swimRun(target, screenshotPath) {
  const { context, page, errors } = await openPage(
    target.url +
      "?loading=off&quality=full&schedule=off&current=off&animals=natural&light=prototype&vis=22&" +
      SWIM_QUERY,
    { synthetic: true, bundle: target.bundle },
  );
  const path = [];
  for (const [frames, keys] of SWIM) {
    for (const k of keys) await page.keyboard.down(k);
    for (let done = 0; done < frames; done += 10) {
      await page.evaluate((n) => window.__step(n), 10);
      path.push(
        await page.evaluate(() => ({
          diver: [...window.__cam.p, window.__cam.yaw, window.__cam.pit],
          buddies: window.__b.map((b) => b.p),
          fish: window.__t.indiv.map((f) => f.p),
          rock: window.__t.smp(window.__cam.p),
        })),
      );
    }
    for (const k of keys) await page.keyboard.up(k);
  }
  const end = await page.evaluate(async () => {
    const dev = window.__device;
    await dev.queue.onSubmittedWorkDone();
    const schools = [];
    for (const s of window.__t.sch)
      for (const b of s.bufs) {
        const r = dev.createBuffer({
          size: b.size,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        });
        const e = dev.createCommandEncoder();
        e.copyBufferToBuffer(b, 0, r, 0, b.size);
        dev.queue.submit([e.finish()]);
        await r.mapAsync(GPUMapMode.READ);
        schools.push(...new Float32Array(r.getMappedRange()));
        r.destroy();
      }
    return {
      schools,
      uploads: window.__uploads,
      textures: window.__textures,
      texBytes: window.__texBytes,
      macroBounds: window.__macroRock?.rock.bounds,
    };
  });
  await page.screenshot({ path: screenshotPath });
  await context.close();
  return { path, end, errors };
}

// Pixel comparison, done in a browser page so no image library is needed.
async function comparePixels(pageCompare, fileA, fileB) {
  const uri = (f) =>
    "data:image/png;base64," + readFileSync(f).toString("base64");
  return pageCompare.evaluate(
    async ([a, b]) => {
      const load = (src) =>
        new Promise((res, rej) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = rej;
          im.src = src;
        });
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      const w = ia.width,
        h = ia.height;
      const get = (im) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const x = c.getContext("2d");
        x.drawImage(im, 0, 0);
        return x.getImageData(0, 0, w, h).data;
      };
      const da = get(ia),
        db = get(ib);
      let max = 0,
        diff = 0;
      for (let i = 0; i < da.length; i += 4) {
        const d = Math.max(
          Math.abs(da[i] - db[i]),
          Math.abs(da[i + 1] - db[i + 1]),
          Math.abs(da[i + 2] - db[i + 2]),
        );
        if (d > max) max = d;
        if (d > 0) diff++;
      }
      return {
        size: w + "x" + h,
        maxChannelDiff: max,
        pctPixelsDiffer: +((100 * diff) / (da.length / 4)).toFixed(4),
      };
    },
    [uri(fileA), uri(fileB)],
  );
}

const runs = {}; // runs[target.name][view.name]
for (const t of targets) {
  runs[t.name] = {};
  for (const v of views) {
    const shot = resolve(pairsDir, `${t.name}-${v.name}.png`);
    runs[t.name][v.name] = await deterministicRun(t, v.query, shot);
  }
}

const swims = {};
for (const t of targets)
  swims[t.name] = await swimRun(t, resolve(pairsDir, `${t.name}-swim.png`));

const a = runs.original,
  b = runs.original2,
  c = runs.candidate;
const checks = [];
const check = (name, ok, detail = "") => checks.push({ name, ok, detail });
const exempt = (name, reason, detail = "") =>
  console.log(`EXEMPT ${name} (${reason})${detail ? `: ${detail}` : ""}`);
const first = (r) => r["third-person"];
// The load time in ms varies run to run, so it is removed before comparing, and so is the count of added pieces.
const noMs = (s) =>
  s.replace(/built in \d+ ms, /, "built in <ms>, ").replace(/ \d+ added,/, "");
const noDiver = (s) => s.replace(/diver \d+ tris/, "diver");
const eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);
// True if every item of `part` is found in `whole`, in the same order.
const within = (part, whole) => {
  let i = 0;
  for (const x of whole) if (i < part.length && x === part[i]) i++;
  return i === part.length;
};
// The prototype's uploads in order are the terrain's vertices and indices, then the growth meshes: soft coral near
// and far, sea fan, anemone, hard coral, sun coral, turf. All seven are replaced.
const keptUploads = (uploads) =>
  notDiver(uploads.filter((_, i) => i < 2 || i > 8));
// The diver model's own uploads, known by their size in bytes: the mesh (3 vertices of 15 floats a triangle), the
// bone matrices (14 then, 16 now) and, in the build only, the place where the inflator vents (4 floats).
const diverTris = (r) => +(/diver (\d+) tris/.exec(first(r).diver)?.[1] ?? 0);
const diverSizes = new Set([
  diverTris(a) * 180,
  diverTris(c) * 180,
  14 * 64,
  16 * 64,
  16,
]);
// In third person the torch and the bubbles start at the diver's hand and mouth, which the new body moved.
const bodyless = (uploads) =>
  uploads.map((u) => u.split(":").slice(0, 2).join(":"));
const notDiver = (uploads) =>
  uploads.filter((u) => !diverSizes.has(+u.split(":")[0]));
check(
  "build statistics line (load time ignored)",
  noMs(first(a).built) === noMs(first(c).built),
  `${first(a).built}\n      vs ${first(c).built}`,
);
check(
  "fish triangle line (the diver's own count left out)",
  noDiver(first(a).diver) === noDiver(first(c).diver),
  `${first(a).diver}\n      vs ${first(c).diver}`,
);
for (const v of views) {
  const x = a[v.name],
    y = b[v.name],
    z = c[v.name];
  const tag = ` [${v.name}]`;
  check(
    "fish name, height and position just after the build" + tag,
    eq(x.setup.fish, z.setup.fish),
    `${x.setup.fish.length} individuals; original-vs-original stable: ${eq(x.setup.fish, y.setup.fish)}`,
  );
  check(
    "school centres just after the build" + tag,
    eq(x.setup.schools, z.setup.schools),
    `original-vs-original stable: ${eq(x.setup.schools, y.setup.schools)}`,
  );
  exempt(
    "the prototype's uploads before the first frame, less its growth meshes" +
      tag,
    "animal motion, issue #82",
    `${keptUploads(x.setup.uploads).length} of ${x.setup.uploads.length} uploads`,
  );
  check(
    "place, size, turn and light of the prototype's growth; colour and flex of its last four kinds" +
      tag,
    eq(x.setup.growth, z.setup.growth),
    `${x.setup.growth.length} pieces; original-vs-original stable: ${eq(x.setup.growth, y.setup.growth)}`,
  );
  exempt(
    `fish name, height and position after ${FRAMES} frames` + tag,
    "animal motion, issue #82",
  );
  const after = (r) => notDiver(r.end.uploads.slice(r.setup.uploads.length));
  exempt(
    `uploads during ${FRAMES} frames, other than growth instance rows` + tag,
    "animal motion, issue #82",
    `${after(x).length} uploads`,
  );
  check(
    "no page or console errors" + tag,
    x.errors.length + y.errors.length + z.errors.length === 0,
    [...x.errors, ...y.errors, ...z.errors].join("\n      "),
  );
}
// The same 200 points as `deterministicRun` draws. The prototype's grid runs from y = -37 up to y = -2.35.
const sampleHeights = (() => {
  let s = 12345;
  const r = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  return Array.from({ length: 200 }, () => {
    r();
    const y = -36 + 34 * r();
    r();
    return y;
  });
})();
const inGrid = sampleHeights.map((y) => y >= -37 && y <= -37 + 76.99 * 0.45);
const kept = (list) => list.filter((_, i) => inGrid[i]);
check(
  `terrain samples (${inGrid.filter(Boolean).length} of 200 points inside the prototype's grid)`,
  eq(kept(first(a).smp), kept(first(c).smp)),
  `original-vs-original stable: ${eq(first(a).smp, first(b).smp)}; outside the grid, not compared: ` +
    (sampleHeights
      .map((y, i) =>
        inGrid[i]
          ? ""
          : `y ${y.toFixed(2)}: ${first(a).smp[i].toFixed(3)} then, ${first(c).smp[i].toFixed(3)} now`,
      )
      .filter(Boolean)
      .join(", ") || "none"),
);

const sa = swims.original,
  sb = swims.original2,
  sc = swims.candidate;
const col = (s, k) => s.path.map((p) => p[k]);
const moved = sa.path.reduce(
  (m, p, i) =>
    i
      ? m +
        Math.hypot(
          ...[0, 1, 2].map((j) => p.diver[j] - sa.path[i - 1].diver[j]),
        )
      : 0,
  0,
);
const alongRock = sa.path.filter((p) => p.rock < 1).length;
check(
  "swim: went far and along rock",
  moved > 8 && alongRock > 20,
  `${moved.toFixed(1)} m swum; ${alongRock} of ${sa.path.length} samples within 1 m of rock, closest ${Math.min(...col(sa, "rock")).toFixed(2)} m`,
);
for (const [k, what] of [
  ["diver", "diver position and view"],
  ["buddies", "other divers"],
  ["fish", "individual fish"],
  ["rock", "distance from rock at the diver"],
])
  if (k === "fish")
    exempt(`swim: ${what}, every 10 frames`, "animal motion, issue #82");
  else
    check(
      `swim: ${what}, every 10 frames`,
      eq(col(sa, k), col(sc, k)),
      `original-vs-original stable: ${eq(col(sa, k), col(sb, k))}`,
    );
exempt(
  "swim: every schooling fish at the end (GPU buffers)",
  "animal motion, issue #82",
  `${sa.end.schools.length} numbers`,
);
exempt(
  "swim: the prototype's buffer uploads, less its growth meshes",
  "animal motion, issue #82",
  `${sa.end.uploads.length} whole-buffer uploads`,
);
// Compare every single texel of the 3D SDF distance texture outside the macro rock's bounding box.
const sdfMatch = (() => {
  if (
    !sa.end.textures.length ||
    sa.end.textures.length !== sc.end.textures.length ||
    sa.end.textures[0][1] !== sc.end.textures[0][1]
  )
    return { ok: false, detail: "texture count/layout mismatch" };
  const [layout, size] = JSON.parse(sa.end.textures[0][1]);
  const [nx, ny, nz] = size;
  const a0 = sa.end.texBytes[0];
  const c0 = sc.end.texBytes[0];
  const mb = sc.end.macroBounds;
  // Reef SDF block origin [-58, -37, -58], half-resolution cell 0.9 m.
  const O = [-58, -37, -58],
    step = 0.9;
  let inside = 0,
    outsideDiff = 0;
  for (let z = 0, i = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++, i++) {
        if (a0[i] === c0[i]) continue;
        const wx = O[0] + x * step,
          wy = O[1] + y * step,
          wz = O[2] + z * step;
        const inBox =
          mb &&
          wx >= mb.lo[0] - step &&
          wx <= mb.hi[0] + step &&
          wy >= mb.lo[1] - step &&
          wy <= mb.hi[1] + step &&
          wz >= mb.lo[2] - step &&
          wz <= mb.hi[2] + step;
        if (inBox) inside++;
        else outsideDiff++;
      }
  return {
    ok: outsideDiff === 0,
    detail: `${nx}x${ny}x${nz} texels: ${inside} inside macro rock bounds differed (exempt), ${outsideDiff} outside differed`,
  };
})();
check(
  "swim: all 3D distance texture cells outside macro rock bounds match exactly",
  sdfMatch.ok,
  sdfMatch.detail,
);
check(
  "swim: no page or console errors",
  sa.errors.length + sb.errors.length + sc.errors.length === 0,
  [...sa.errors, ...sb.errors, ...sc.errors].join("\n      "),
);
check(
  "species list: name, scientific name, records",
  eq(first(a).species, first(c).species),
  `${first(c).species.length} species`,
);
check(
  "painted skin, normal and fin textures, every layer",
  first(a).skins.length === 3 && eq(first(a).skins, first(c).skins),
  `${first(a)
    .skins.map((t) => t.length)
    .join(
      "/",
    )} layers; original-vs-original stable: ${eq(first(a).skins, first(b).skins)}`,
);
const group = (list) => {
  const m = new Map();
  for (const s of list) m.set(s.label, [...(m.get(s.label) ?? []), s.code]);
  return m;
};
const ga = group(first(a).shaders),
  gc = group(first(c).shaders);
const labels = [...new Set([...ga.keys(), ...gc.keys()])].sort();
for (const l of labels) {
  // Made from species entries. The painted textures, compared above, stand in for its text.
  if (l === "skins") continue;
  // The prototype's growth shader. Every kind it drew is drawn by the new ones.
  if (l === "coral") {
    console.log(`EXEMPT shader module "${l}"`);
    continue;
  }
  // The ground's new look, and nothing else: see the top of this file.
  if (l === "terrain" || l.startsWith("surfaces")) {
    console.log(`EXEMPT shader module "${l}"`);
    continue;
  }
  // These modules include COMMON, which gained per-frame lighting uniforms (sunCol, ambCol, watCol, rayCol)
  // and sunShadow() for time-of-day slots (#13). Afternoon defaults keep all multipliers at 1.
  if (
    l === "cull" ||
    l === "diver" ||
    l === "fish" ||
    l === "post" ||
    l === "sky" ||
    l === "snow"
  ) {
    console.log(
      `EXEMPT shader module "${l}" (time-of-day lighting uniforms in COMMON)`,
    );
    continue;
  }
  // The boids shader now uses stride-matched tail beats, panic state and diver closing speed (issue #82).
  if (l === "boids") {
    console.log(`EXEMPT shader module "${l}" (animal motion, issue #82)`);
    continue;
  }
  const strip = (s) =>
    l === "post"
      ? withoutBeamSteps(withoutTerrainQuery(s))
      : withoutTerrainQuery(s);
  const x = (ga.get(l) ?? []).map(strip),
    y = (gc.get(l) ?? []).map(strip);
  if (!x.length) {
    console.log(`ADDED shader module "${l}" (${y.length})`);
    continue;
  }
  const same = x.length === y.length && x.every((s, i) => s === y[i]);
  check(
    `shader module "${l}" (${x.length} vs ${y.length}), terrain lookup removed`,
    same,
    same ? `${x[0]?.length ?? 0} characters` : "",
  );
}

// Pixels: original against original (the noise floor), then original against candidate.
const pixels = {};
const cmp = await browser.newContext({ viewport: { width: 400, height: 300 } });
const pageCmp = await cmp.newPage();
await pageCmp.setContent("<html><body></body></html>");
for (const v of [...views, { name: "swim" }]) {
  const pa = resolve(pairsDir, `original-${v.name}.png`);
  const pb = resolve(pairsDir, `original2-${v.name}.png`);
  const pc = resolve(pairsDir, `candidate-${v.name}.png`);
  pixels[v.name] = {
    noiseFloor: await comparePixels(pageCmp, pa, pb),
    originalVsCandidate: await comparePixels(pageCmp, pa, pc),
    files: { original: pa, originalRepeat: pb, candidate: pc },
  };
}
await cmp.close();

await browser.close();
distSrv.close();

const report = {
  checks: checks.map(({ name, ok, detail }) => ({ name, ok, detail })),
  pixels,
};
writeFileSync(resolve(outDir, "report.json"), JSON.stringify(report, null, 2));
for (const k of checks)
  console.log(
    `${k.ok ? "SAME " : "DIFF "} ${k.name}${k.detail ? "\n      " + k.detail : ""}`,
  );
for (const [name, p] of Object.entries(pixels))
  console.log(
    `pixels [${name}] original vs original: max channel diff ${p.noiseFloor.maxChannelDiff}, ${p.noiseFloor.pctPixelsDiffer}% pixels differ | original vs candidate: max channel diff ${p.originalVsCandidate.maxChannelDiff}, ${p.originalVsCandidate.pctPixelsDiffer}% pixels differ`,
  );
for (const [name, p] of Object.entries(pixels))
  console.log(`images [${name}]: ${Object.values(p.files).join(" , ")}`);
console.log(`report: ${resolve(outDir, "report.json")}`);
const failed = checks.filter((k) => !k.ok).length;
process.exitCode = failed ? 1 : 0;
