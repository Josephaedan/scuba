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
// The prototype has only its own species, so the candidate is given a bundle of those alone: the site's items that draw
// from the shared random stream, without the later ones ("stream": "own").
// Frame rate is measured separately, by scripts/fps.mjs.
// Exit code 1 if any exact check differs.
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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
  opt("--candidate", resolve(root, "dist/index.html")),
);
const outDir = resolve(opt("--out", resolve(root, "test-output/equivalence")));
const pairsDir = resolve(outDir, "pairs");
mkdirSync(pairsDir, { recursive: true });

const FRAMES = 180;
const readJson = (path) =>
  JSON.parse(readFileSync(resolve(root, path), "utf8"));
const site = readJson("sites/richelieu-rock.json");
site.species = site.species.filter((s) => s.stream !== "own");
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

const targets = [
  { name: "original", url: pathToFileURL(originalFile).href },
  { name: "original2", url: pathToFileURL(originalFile).href },
  {
    name: "candidate",
    url: pathToFileURL(candidateFile).href,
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
  window.__step = (n) => {
    for (let i = 0; i < n; i++) {
      window.__now += 1000 / 60;
      const cb = rafQ.shift();
      if (!cb) return i;
      cb(window.__now);
    }
    return n;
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
  const wb = GPUQueue.prototype.writeBuffer;
  GPUQueue.prototype.writeBuffer = function (...a) {
    window.__queue = this;
    mix(a[2]);
    return wb.apply(this, a);
  };
  const wt = GPUQueue.prototype.writeTexture;
  GPUQueue.prototype.writeTexture = function (dest, data, layout, size) {
    window.__queue = this;
    mix(data);
    mix(new TextEncoder().encode(JSON.stringify([layout, size])));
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
  const url = target.url + (query ? "?" + query : "");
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

const a = runs.original,
  b = runs.original2,
  c = runs.candidate;
const checks = [];
const check = (name, ok, detail = "") => checks.push({ name, ok, detail });
const first = (r) => r["third-person"];
// The load time in ms varies run to run, so it is removed before comparing.
const noMs = (s) => s.replace(/built in \d+ ms, /, "built in <ms>, ");
const eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);

check(
  "build statistics line (load time ignored)",
  noMs(first(a).built) === noMs(first(c).built),
  `${first(a).built}\n      vs ${first(c).built}`,
);
check(
  "diver triangle line",
  first(a).diver === first(c).diver,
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
  check(
    "all buffer and texture uploads before the first frame" + tag,
    x.setup.hash === z.setup.hash && x.setup.bytes === z.setup.bytes,
    `${x.setup.bytes} bytes; original-vs-original stable: ${x.setup.hash === y.setup.hash}`,
  );
  check(
    `fish name, height and position after ${FRAMES} frames` + tag,
    eq(x.end.fish, z.end.fish),
    `original-vs-original stable: ${eq(x.end.fish, y.end.fish)}`,
  );
  check(
    `all buffer and texture uploads through ${FRAMES} frames` + tag,
    x.end.hash === z.end.hash && x.end.bytes === z.end.bytes,
    `${x.end.bytes} bytes; original-vs-original stable: ${x.end.hash === y.end.hash}`,
  );
  check(
    "no page or console errors" + tag,
    x.errors.length + y.errors.length + z.errors.length === 0,
    [...x.errors, ...y.errors, ...z.errors].join("\n      "),
  );
}
check(
  "terrain samples (200 points)",
  eq(first(a).smp, first(c).smp),
  `original-vs-original stable: ${eq(first(a).smp, first(b).smp)}`,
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
  const x = ga.get(l) ?? [],
    y = gc.get(l) ?? [];
  const same = x.length === y.length && x.every((s, i) => s === y[i]);
  check(
    `shader module "${l}" (${x.length} vs ${y.length})`,
    same,
    same ? `${x[0]?.length ?? 0} characters` : "",
  );
}

// Pixels: original against original (the noise floor), then original against candidate.
const pixels = {};
const cmp = await browser.newContext({ viewport: { width: 400, height: 300 } });
const pageCmp = await cmp.newPage();
await pageCmp.setContent("<html><body></body></html>");
for (const v of views) {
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
