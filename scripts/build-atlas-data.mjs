// Builds the compact data files the dive atlas pages need from sites/*.json and catalogue/.
// Usage: node scripts/build-atlas-data.mjs [--world]
//   --world  Also rebuild public/atlas-data/world.json from the raw GMRT world.asc and land.svg.
//            (Requires ATLAS_ASSETS pointing to the folder containing survey/world.asc and kit/land.svg.)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "public", "atlas-data");
const sitesOutDir = path.join(outDir, "sites");
const loopsDir = path.join(outDir, "loops");
fs.mkdirSync(sitesOutDir, { recursive: true });

// Test-only sites that should not appear as real atlas dive sites.
const FIXTURE_SITES = new Set(["minimal", "piece-garden"]);

const DEFAULT_ASSETS =
  "C:/Users/josep/AppData/Local/Temp/claude/a593ad03a98c1caa/69c10335-5e10-4ef5-b09f-519655f884c2/scratchpad";
const assetsDir = process.env.ATLAS_ASSETS || DEFAULT_ASSETS;

const rebuildWorld =
  process.argv.includes("--world") ||
  !fs.existsSync(path.join(outDir, "world.json"));

const { createServer } = await import(
  pathToFileURL(path.join(root, "node_modules/vite/dist/node/index.js")).href
);
const vite = await createServer({
  root,
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: "custom",
  cacheDir: path.join(root, "test-output", "atlas-vc"),
  logLevel: "error",
  optimizeDeps: { noDiscovery: true },
});

try {
  const { parseSite } = await vite.ssrLoadModule("/src/config/parse.ts");
  const { buildTerrain } = await vite.ssrLoadModule("/src/terrain/mesh.ts");
  const { resolve: resolveCatalogue } = await vite.ssrLoadModule(
    "/catalogue/schema.ts",
  );
  const { floorAt, sampleFloor } = await vite.ssrLoadModule(
    "/src/atlas/reef-map.ts",
  );
  const { boxBlur, traceOutline, renderTopoSvg } =
    await vite.ssrLoadModule("/src/atlas/topo.ts");

  // 1. Optional world map bathymetry (heavily smoothed 3 bands from GMRT CC BY 4.0)
  if (rebuildWorld) {
    const worldAscPath = path.join(assetsDir, "survey", "world.asc");
    const landSvgPath = path.join(assetsDir, "kit", "land.svg");
    if (!fs.existsSync(worldAscPath) || !fs.existsSync(landSvgPath)) {
      throw new Error(
        `Missing raw world assets at ${worldAscPath} or ${landSvgPath}. Set ATLAS_ASSETS.`,
      );
    }
    const AW = 1440;
    const AH = 828;
    const pad = 16;
    const sc = (AW - pad * 2) / 720;
    const merc = (lat) =>
      114.592 * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    const Y0 = merc(77);

    const rawLand = fs.readFileSync(landSvgPath, "utf8");
    const landD = rawLand.match(/ d="([^"]+)"/)?.[1] ?? "";
    const landPath = landD.replace(
      /(-?[\d.]+)[ ,](-?[\d.]+)/g,
      (_, x, y) =>
        `${((+x - 20) * sc + pad).toFixed(1)} ${((Y0 - merc(Math.max(-80, 78 - +y / 2))) * sc + pad).toFixed(1)}`,
    );

    const lines = fs.readFileSync(worldAscPath, "utf8").split(/\r?\n/);
    const hd = Object.fromEntries(
      lines.slice(0, 6).map((l) => l.trim().split(/\s+/)),
    );
    const gw = +hd.ncols;
    const gh = +hd.nrows;
    const cs = +hd.cellsize;
    const sh = Math.round(10 / cs);
    const g = new Float32Array(gw * gh);
    for (let y = 0; y < gh; y++) {
      const r = lines[6 + y].trim().split(/\s+/);
      for (let x = 0; x < gw; x++) g[x + y * gw] = +r[(x + sh) % gw];
    }
    const q = 5;
    const cw = Math.floor(gw / q);
    const ch = Math.floor(gh / q);
    const wPad = 40;
    const Wd = cw + 2 * wPad;
    const c0 = new Float32Array(Wd * ch);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < Wd; x++) {
        let s = 0;
        const X = ((x - wPad + cw) % cw) * q;
        for (let a = 0; a < q; a++) {
          for (let e = 0; e < q; e++) {
            s += Math.max(-6000, Math.min(0, g[X + a + (y * q + e) * gw]));
          }
        }
        c0[x + y * Wd] = s / q / q;
      }
    }
    const b = boxBlur(c0, Wd, ch, 45);
    const topLat = +hd.yllcorner + (gh - 0.5) * cs;
    const px = (i, j) => [
      ((i - wPad + 0.5) / cw) * (AW - pad * 2) + pad,
      (Y0 - merc(Math.max(-80, topLat - (j * q + 2) * cs))) * sc + pad,
    ];
    const WD = [
      [3800, "#5AA595"],
      [1800, "#7DBCAB"],
      [0, "#A4D3C1"],
    ];
    const bands = WD.map(([depthM, color], i) => ({
      depthM,
      color,
      path: i === 0 ? "" : traceOutline(b, Wd, ch, -WD[i - 1][0], px),
    }));
    const world = {
      width: AW,
      height: AH,
      pad,
      landPath,
      bands,
      credit:
        "Ocean bathymetry heavily smoothed from the Global Multi-Resolution Topography (GMRT) synthesis (Ryan et al., 2009, doi:10.1029/2008GC002332, CC BY 4.0). Not for navigation.",
      landCredit: "Coastlines from Natural Earth (public domain).",
    };
    fs.writeFileSync(path.join(outDir, "world.json"), JSON.stringify(world));
    console.log(
      "world.json",
      (fs.statSync(path.join(outDir, "world.json")).size / 1024).toFixed(1),
      "KB",
    );
  }

  // Available pre-recorded transparent animated WebP loops (public/atlas-data/loops/<id>.webp)
  const loopSet = new Set();
  const stillSet = new Set();
  if (fs.existsSync(loopsDir)) {
    for (const f of fs.readdirSync(loopsDir)) {
      if (f.endsWith(".still.webp")) {
        stillSet.add(f.replace(/\.still\.webp$/, ""));
      } else if (f.endsWith(".webp")) {
        loopSet.add(f.replace(/\.webp$/, ""));
      }
    }
  }
  // Map scientificName (lowercased) -> species/*.json id so loops match even when catalogue uses Latin slugs (e.g. rhincodon-typus vs whale-shark)
  const sciToLoopId = new Map();
  const speciesDirPath = path.join(root, "species");
  if (fs.existsSync(speciesDirPath)) {
    for (const f of fs.readdirSync(speciesDirPath)) {
      if (!f.endsWith(".json")) continue;
      const sid = f.replace(/\.json$/, "");
      if (!loopSet.has(sid)) continue;
      try {
        const sp = JSON.parse(
          fs.readFileSync(path.join(speciesDirPath, f), "utf8"),
        );
        if (sp.scientificName) {
          sciToLoopId.set(sp.scientificName.trim().toLowerCase(), sid);
        }
      } catch {
        // ignore unreadable species file
      }
    }
  }
  const resolveLoopId = (id, sci) => {
    if (loopSet.has(id)) return id;
    if (sci) {
      const m = sciToLoopId.get(sci.trim().toLowerCase());
      if (m) return m;
    }
    return null;
  };

  // Helper: read catalogue files for one site
  const catBase = path.join(root, "catalogue");
  const catIds = fs
    .readdirSync(catBase, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== "regions")
    .map((d) => d.name)
    .sort();

  const catById = new Map();
  for (const id of catIds) {
    const dir = path.join(catBase, id);
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".json") && f !== "missing.json")
      .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
    if (files.length === 0) continue;
    const resolved = resolveCatalogue(files);
    catById.set(id, resolved);
  }

  // Helper: detect wreck sites from name or terrain pieces
  const WRECK_RE =
    /\b(wreck|ss |uss |sas |usat |donator|fujikawa|layne|scapa|thistlegorm|yongala|faroud|oriskany|spiegel|zenobia|coolidge)\b/i;

  // 2. Read runnable site files from sites/*.json
  const siteFiles = fs
    .readdirSync(path.join(root, "sites"))
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/, ""))
    .filter((id) => !FIXTURE_SITES.has(id))
    .sort();

  const rawSites = new Map();
  for (const id of siteFiles) {
    rawSites.set(
      id,
      JSON.parse(
        fs.readFileSync(path.join(root, "sites", `${id}.json`), "utf8"),
      ),
    );
  }

  // Compute terrain topo for each runnable site (0.4 m grid matching topo.mjs for crisp wreck detail)
  const SITE_TOPO_CONFIG = {
    "usat-liberty": {
      box: [-106, -72, 106, 50],
      step: 0.4,
      rot: 54,
      cutU: -20,
      preview: { w: 262, h: 112, s: 1.7, u0: -79, v0: -34 },
    },
    "ss-thistlegorm": {
      box: [-90, -45, 90, 45],
      step: 0.4,
      rot: 90,
      cutU: 0,
      preview: { w: 262, h: 112, s: 1.5, u0: -87, v0: -37 },
    },
    // A liner down a steep slope: north up, so that the depth profile runs from bow to stern.
    "ss-president-coolidge": {
      // The chart of a 200 m ship needs more sea floor round it than the mesh has, so it is filled in.
      box: [-402, -170, 308, 148],
      step: 1.5,
      fill: true,
      rot: 180,
      cutU: 0,
      maxDepth: 76,
      preview: { w: 262, h: 112, s: 0.5, u0: -262, v0: -112 },
    },
    "fujikawa-maru": {
      box: [-88, -42, 88, 42],
      step: 0.4,
      rot: 70,
      cutU: 0,
      preview: { w: 262, h: 112, s: 1.5, u0: -87, v0: -37 },
    },
    "ss-yongala": {
      box: [-72, -45, 72, 45],
      step: 0.4,
      rot: 77,
      cutU: 0,
      preview: { w: 262, h: 112, s: 1.65, u0: -79, v0: -34 },
    },
    "um-el-faroud": {
      box: [-75, -75, 75, 75],
      step: 0.4,
      rot: 135,
      cutU: 0,
      preview: { w: 262, h: 112, s: 1.5, u0: -87, v0: -37 },
    },
    "uss-spiegel-grove": {
      box: [-105, -75, 105, 75],
      step: 0.4,
      rot: 338,
      cutU: 0,
      preview: { w: 262, h: 112, s: 1.25, u0: -105, v0: -45 },
    },
    "james-eagan-layne": {
      box: [-92, -45, 92, 45],
      step: 0.4,
      rot: 132, // the bow heads 042°, to the right of the chart
      cutU: 0,
      preview: { w: 262, h: 112, s: 1.5, u0: -87, v0: -37 },
    },
    zenobia: {
      box: [-105, -55, 105, 55],
      step: 0.5,
      rot: 90,
      cutU: 0,
      preview: { w: 262, h: 112, s: 1.25, u0: -105, v0: -45 },
    },
    "richelieu-rock": {
      box: [-70, -60, 70, 60],
      step: 0.4,
      rot: 180,
      cutU: 0,
      preview: { w: 262, h: 112, s: 1.45, u0: -86, v0: -45 },
    },
    "darwin-arch": {
      box: [-60, -60, 60, 60],
      step: 0.4,
      rot: 180,
      cutU: 0,
      preview: { w: 262, h: 112, s: 2.1, u0: -62.4, v0: -29.7 },
    },
    "whalers-cove": {
      box: [-64, -38, 64, 32],
      step: 0.4,
      rot: 180,
      cutU: 0,
      preview: { w: 262, h: 112, s: 1.8, u0: -73, v0: -36.6 },
    },
  };

  /** Gathers the wreck's plates near one line across it into a solid side view, 0.2 m a cell. */
  function sliceGrid(v0, v1) {
    const cell = 0.2;
    const reach = 5;
    const w = Math.ceil((v1 - v0) / cell) + 1;
    const h = Math.ceil(60 / cell);
    const on = new Uint8Array(w * h);
    const mark = (v, y) => {
      const i = Math.round((v - v0) / cell);
      const j = Math.round(-y / cell);
      if (i >= 0 && j >= 0 && i < w && j < h) on[i + j * w] = 1;
    };
    return {
      add([a, b, c], u) {
        if (![a, b, c].some((q) => Math.abs(q[0] - u) < reach)) return;
        const far = (q, r) => Math.hypot(q[1] - r[1], q[2] - r[2]);
        const n = Math.ceil(
          Math.max(far(a, b), far(b, c), far(c, a)) / (cell * 0.7),
        );
        for (let i = 0; i <= n; i++)
          for (let j = 0; j <= n - i; j++) {
            const [k, l] = n ? [i / n, j / n] : [0, 0];
            mark(
              a[2] + (b[2] - a[2]) * k + (c[2] - a[2]) * l,
              a[1] + (b[1] - a[1]) * k + (c[1] - a[1]) * l,
            );
          }
      },
      /** Outline in metres (v, depth). The hull itself, the largest piece, is filled from plate to plate. */
      outline(trace, blur) {
        const piece = new Int32Array(w * h);
        let best = 0;
        let most = 0;
        for (let k = 0, id = 0; k < on.length; k++) {
          if (!on[k] || piece[k]) continue;
          const todo = [k];
          piece[k] = ++id;
          let size = 0;
          while (todo.length) {
            const q = todo.pop();
            size++;
            for (const d of [-1, 1, -w, w, -w - 1, w + 1, 1 - w, w - 1])
              if (on[q + d] && !piece[q + d]) {
                piece[q + d] = id;
                todo.push(q + d);
              }
          }
          if (size > most) [most, best] = [size, id];
        }
        for (let i = 0; i < w; i++) {
          let top = -1;
          let foot = -1;
          for (let j = 0; j < h; j++)
            if (piece[i + j * w] === best) {
              if (top < 0) top = j;
              foot = j;
            }
          for (let j = Math.max(top, 0); j < foot; j++) on[i + j * w] = 1;
        }
        return trace(
          blur(on, w, h, 2),
          w,
          h,
          0.4,
          (i, j) => [v0 + i * cell, j * cell],
          12,
        );
      },
    };
  }

  function computeTopo(siteJson) {
    const parsed = parseSite(siteJson);
    const terrain = buildTerrain(parsed);
    const { V, I } = terrain;
    const isWreck = parsed.terrain.pieces.some((p) => p.type === "wreck");
    const slope = parsed.terrain.pieces.find((p) => p.type === "slope");
    const cfg = SITE_TOPO_CONFIG[parsed.id] ?? {
      box: [-64, -64, 64, 64],
      step: 1.0,
      rot: slope ? slope.bearing : 180,
      cutU: 0,
      preview: { w: 262, h: 112, s: 1.9, u0: -69, v0: -29 },
    };
    const rad = (cfg.rot * Math.PI) / 180;
    const dx = Math.sin(rad);
    const dz = -Math.cos(rad);
    const R = (x, z) => [x * dz - z * dx, x * dx + z * dz];
    const [x0, z0, x1, z1] = cfg.box;
    const step = cfg.step;
    const w = Math.round((x1 - x0) / step) + 1;
    const h = Math.round((z1 - z0) / step) + 1;
    const all = new Float32Array(w * h).fill(-999);
    const ground = new Float32Array(w * h).fill(-999);
    const mat = new Uint8Array(w * h);
    // What of the wreck lies within a few metres of the depth profile's line, seen along the ship.
    const slice = isWreck ? sliceGrid(z0, z1) : undefined;
    const uc = cfg.cutU;

    for (let t = 0; t < I.length; t += 3) {
      const p = [0, 1, 2].map((k) => {
        const i = I[t + k] * 8;
        const [u, v] = R(V[i], V[i + 2]);
        return [
          u,
          V[i + 1],
          v,
          Math.round(Math.hypot(V[i + 3], V[i + 4], V[i + 5])),
        ];
      });
      const [a, b, c] = p;
      const m = Math.max(a[3], b[3], c[3]);
      if (slice && m >= 3) slice.add(p, uc);
      const denom =
        (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
      if (Math.abs(denom) < 1e-9) continue;
      const minX = Math.min(a[0], b[0], c[0]);
      const maxX = Math.max(a[0], b[0], c[0]);
      const minZ = Math.min(a[2], b[2], c[2]);
      const maxZ = Math.max(a[2], b[2], c[2]);
      const j0 = Math.max(0, Math.ceil((minZ - z0) / step));
      const j1 = Math.min(h - 1, Math.floor((maxZ - z0) / step));
      const i0 = Math.max(0, Math.ceil((minX - x0) / step));
      const i1 = Math.min(w - 1, Math.floor((maxX - x0) / step));
      for (let j = j0; j <= j1; j++) {
        const z = z0 + j * step;
        for (let i = i0; i <= i1; i++) {
          const x = x0 + i * step;
          const l =
            ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / denom;
          const n =
            ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / denom;
          const o = 1 - l - n;
          if (l < -1e-6 || n < -1e-6 || o < -1e-6) continue;
          const y = l * a[1] + n * b[1] + o * c[1];
          const k = i + j * w;
          if (y > all[k]) {
            all[k] = y;
            mat[k] = m;
          }
          if (m < 3 && y > ground[k]) ground[k] = y;
        }
      }
    }

    // Wide enough to fill the site page's whole map. Outside the reef mesh there is only this floor.
    const floor = sampleFloor(
      terrain.field.floorHeight,
      cfg.rot,
      cfg.fill ? cfg.box : [-130, -80, 130, 80],
    );
    if (!isWreck) {
      for (let k = 0; k < all.length; k++) {
        if (all[k] > -900) continue;
        const [u, v] = [x0 + (k % w) * step, z0 + Math.floor(k / w) * step];
        all[k] = floorAt(floor, u, v);
        mat[k] = 2;
      }
    } else if (!slope || cfg.fill) {
      // Carry the flat/gentle floor seamlessly past the mapped square on non-slope wrecks.
      for (let k = 0; k < ground.length; k++) {
        if (ground[k] > -900) continue;
        const [u, v] = [x0 + (k % w) * step, z0 + Math.floor(k / w) * step];
        ground[k] = floorAt(floor, u, v);
        if (all[k] < -900) {
          all[k] = ground[k];
          mat[k] = 2;
        }
      }
    }

    const q = (arr) => Array.from(arr, (n) => (n < -900 ? -40 : +n.toFixed(1)));
    const topo = {
      x0,
      z0,
      step,
      w,
      h,
      all: q(all),
      ground: q(ground),
      mat: Array.from(mat),
      ...((!isWreck || !slope) && { floor }),
      wreckless: !isWreck,
      hasSlope: Boolean(slope),
      uc,
      ...(cfg.maxDepth && { maxDepth: cfg.maxDepth }),
      ...(slice && { hull: slice.outline(traceOutline, boxBlur) }),
      north: R(0, -1).map((n) => +n.toFixed(4)),
      rotationDeg: cfg.rot,
      landmarks: (parsed.landmarks ?? []).map((l) => ({
        id: l.id,
        name: l.name,
        x: l.x,
        z: l.z,
        depth: l.depth ?? null,
        p: R(l.x, l.z).map((n) => +n.toFixed(2)),
        ...(l.labelOffset ? { labelOffset: l.labelOffset } : {}),
      })),
      start: {
        x: parsed.start.x,
        z: parsed.start.z,
        depth: parsed.start.depth,
        yaw: parsed.start.yaw,
        p: R(parsed.start.x, parsed.start.z).map((n) => +n.toFixed(2)),
      },
      bounds: cfg.box,
    };
    const pv = cfg.preview;
    const previewSvg = renderTopoSvg(topo, pv.w, pv.h, pv.s, pv.u0, pv.v0, {
      lines: false,
    });
    return { topo, previewSvg, isWreck, parsed };
  }

  // Build global species index and site summaries
  const animalMap = new Map();
  const siteSummaries = [];
  const allSiteIds = [...new Set([...catIds, ...siteFiles])].sort();

  const knownGroups = new Set([
    "fish",
    "shark-ray",
    "coral-anemone",
    "invertebrate",
    "turtle-mammal",
  ]);
  function normGroup(g) {
    return knownGroups.has(g) ? g : "invertebrate";
  }

  // Collect species index from catalogue
  for (const id of catIds) {
    const cat = catById.get(id);
    if (!cat) continue;
    for (const s of cat.species) {
      const key = s.id;
      let a = animalMap.get(key);
      if (!a) {
        a = {
          id: s.id,
          name: s.name || s.scientificName || s.id,
          scientificName: s.scientificName || "",
          group: normGroup(s.group),
          sightings: 0,
          hasSightings: false,
          recordedAt: new Set(),
          nearbyAt: new Set(),
        };
        animalMap.set(key, a);
      }
      if (s.nearbyOnly) {
        a.nearbyAt.add(id);
      } else {
        a.recordedAt.add(id);
        if (typeof s.records === "number") {
          a.sightings += s.records;
          a.hasSightings = true;
        }
      }
    }
  }

  // Build summaries & per-site details
  for (const id of allSiteIds) {
    const cat = catById.get(id);
    const raw = rawSites.get(id);
    const loc =
      raw?.location ?? cat?.location?.find((l) => !l.of) ?? cat?.location?.[0];
    if (!loc || loc.latitude == null || loc.longitude == null) continue;

    const hasDive = Boolean(raw);
    const name = raw?.name ?? cat?.name ?? id;
    const maxDepthFact = cat?.depth?.find((d) => d.kind === "max");
    // A published depth can be shallower than places marked in our own dive: never claim less than those.
    const marked = [
      raw?.start?.depth,
      ...(raw?.landmarks ?? []).map((l) => l.depth),
    ].filter((d) => typeof d === "number");
    const depthM = hasDive
      ? maxDepthFact
        ? Math.max(maxDepthFact.metres, ...marked)
        : (raw.terrain?.sand?.depth ?? null)
      : (maxDepthFact?.metres ?? null);

    const catSpecies = cat?.species ?? [];
    const directSpecies = catSpecies.filter((s) => !s.nearbyOnly);
    const speciesCount = directSpecies.length > 0 ? directSpecies.length : null;
    const speciesMore = Boolean(directSpecies.length >= 250);

    let previewSvg;
    let isWreck = WRECK_RE.test(name);

    if (hasDive) {
      const { topo, previewSvg: pv, isWreck: rw, parsed } = computeTopo(raw);
      previewSvg = pv;
      isWreck = rw;

      // Build traits lookup
      const traitsById = new Map();
      for (const tr of cat?.traits ?? []) {
        traitsById.set(tr.id, tr);
      }

      // Build species list for the site detail page
      const modelIds = new Set((parsed.species ?? []).map((s) => s.id));
      const siteSpecies = directSpecies.map((s) => {
        const tr = traitsById.get(s.id);
        const entry = {
          id: s.id,
          name: s.name || s.scientificName || s.id,
          scientificName: s.scientificName || "",
          group: normGroup(s.group),
          records: typeof s.records === "number" ? s.records : null,
          monthly:
            Array.isArray(s.monthly) && s.monthly.length === 12
              ? s.monthly
              : null,
          surveys: typeof s.surveys === "number" ? s.surveys : null,
          lengthCm: typeof tr?.lengthCm === "number" ? tr.lengthCm : null,
          depthShallowM:
            typeof tr?.depthShallowM === "number" ? tr.depthShallowM : null,
          depthDeepM: typeof tr?.depthDeepM === "number" ? tr.depthDeepM : null,
          hasModel: modelIds.has(s.id),
        };
        const lid = resolveLoopId(s.id, s.scientificName);
        if (lid) {
          entry.loopUrl = `./atlas-data/loops/${lid}.webp`;
          if (stillSet.has(lid))
            entry.stillUrl = `./atlas-data/loops/${lid}.still.webp`;
        }
        return entry;
      });
      // Sort most-seen first inside the site species table
      siteSpecies.sort(
        (a, b) =>
          (b.records ?? -1) - (a.records ?? -1) || a.name.localeCompare(b.name),
      );

      const condSources = [];
      // Prefer the resolved catalogue (CC0/CC BY/CC BY-NC filtered, marine taxa, Reef Life Survey merged with guesses)
      // so atlas figures match licence-clean catalogue records rather than unfiltered site-file totals.
      const tempRow =
        cat?.temperature?.find((t) => t.celsius.every((v) => v !== null))
          ?.celsius ??
        raw.conditions?.temperature?.celsius ??
        null;
      const visRow =
        cat?.visibility?.find(
          (v) =>
            v.licence !== "ESA-CCI-free-and-open" &&
            v.metres.every((x) => x !== null),
        )?.metres ??
        raw.conditions?.visibility?.metres ??
        null;
      const recRow =
        cat?.records?.[0]?.counts ?? raw.conditions?.records?.counts ?? null;
      const seasonRow =
        cat?.season?.[0]?.notes ?? raw.conditions?.season?.notes ?? null;

      if (cat?.temperature?.[0]?.source)
        condSources.push(cat.temperature[0].source);
      if (cat?.visibility?.[0]?.source)
        condSources.push(cat.visibility[0].source);
      if (cat?.records?.[0]?.source) condSources.push(cat.records[0].source);
      if (!condSources.length) {
        if (raw.conditions?.temperature?.source)
          condSources.push(raw.conditions.temperature.source);
        if (raw.conditions?.visibility?.source)
          condSources.push(raw.conditions.visibility.source);
        if (raw.conditions?.records?.source)
          condSources.push(raw.conditions.records.source);
      }

      // Extract total Reef Life Survey count (e.g. "surveys that saw it, of 24 within 2 km") from cc-by.json
      let totalSurveys = null;
      const ccByPath = path.join(catBase, id, "cc-by.json");
      if (fs.existsSync(ccByPath)) {
        const ccBy = JSON.parse(fs.readFileSync(ccByPath, "utf8"));
        for (const sp of ccBy.species ?? []) {
          const m =
            typeof sp.note === "string"
              ? sp.note.match(/\bof\s+(\d+)\s+within\b/i)
              : null;
          if (m) {
            totalSurveys = Number(m[1]);
            break;
          }
        }
      }

      const detail = {
        id,
        name,
        country: loc.country,
        region: loc.region,
        latitude: loc.latitude,
        longitude: loc.longitude,
        disclaimer: parsed.disclaimer,
        depthM,
        speciesCount,
        speciesMore,
        isWreck,
        surveyed: false, // Galapagos Research 68 has no open reuse licence; all sites are stamped "Reconstruction, not a survey"
        waterColour: parsed.waterColour ?? "green",
        conditions: {
          temperatureC: tempRow,
          visibilityM: visRow,
          sightings: recRow,
          seasonNotes: seasonRow,
          sources: [...new Set(condSources)],
        },
        topo,
        species: siteSpecies,
        totalSurveys,
      };
      fs.writeFileSync(
        path.join(sitesOutDir, `${id}.json`),
        JSON.stringify(detail),
      );
      console.log(
        `sites/${id}.json`,
        (fs.statSync(path.join(sitesOutDir, `${id}.json`)).size / 1024).toFixed(
          1,
        ),
        "KB",
        `(${siteSpecies.length} species)`,
      );
    }

    const summary = {
      id,
      name,
      country: loc.country,
      region: loc.region,
      latitude: +loc.latitude.toFixed(5),
      longitude: +loc.longitude.toFixed(5),
      hasDive,
      isWreck,
      depthM: depthM != null ? +Number(depthM).toFixed(1) : null,
      speciesCount,
      speciesMore,
      surveyed: false,
      waterColour: raw?.waterColour ?? "green",
    };
    if (previewSvg) summary.previewSvg = previewSvg;
    siteSummaries.push(summary);
  }

  // Sites ordered alphabetically by name (never ranked by species count!)
  siteSummaries.sort((a, b) => a.name.localeCompare(b.name));
  fs.writeFileSync(
    path.join(outDir, "sites.json"),
    JSON.stringify(siteSummaries),
  );
  console.log(
    "sites.json",
    (fs.statSync(path.join(outDir, "sites.json")).size / 1024).toFixed(1),
    "KB",
    `(${siteSummaries.length} sites)`,
  );

  const animalsList = [...animalMap.values()]
    .map((a) => {
      const item = {
        id: a.id,
        name: a.name,
        scientificName: a.scientificName,
        group: a.group,
        sightings: a.hasSightings ? a.sightings : null,
        recordedAt: [...a.recordedAt].sort(),
        nearbyAt: [...a.nearbyAt].sort(),
      };
      const lid = resolveLoopId(a.id, a.scientificName);
      if (lid) {
        item.loopUrl = `./atlas-data/loops/${lid}.webp`;
        if (stillSet.has(lid))
          item.stillUrl = `./atlas-data/loops/${lid}.still.webp`;
      }
      return item;
    })
    .sort(
      (a, b) =>
        (b.sightings ?? -1) - (a.sightings ?? -1) ||
        a.name.localeCompare(b.name),
    );
  fs.writeFileSync(
    path.join(outDir, "animals.json"),
    JSON.stringify(animalsList),
  );
  console.log(
    "animals.json",
    (fs.statSync(path.join(outDir, "animals.json")).size / 1024).toFixed(1),
    "KB",
    `(${animalsList.length} species)`,
  );
} finally {
  await vite.close();
}
