// Vegetation placement, instancing, LOD crossfading, diver/fish pushing, and ?plant= specimen view.
// Completely isolated from the reef's random stream: sites without `vegetation` do zero work here.
import { hypot2, hypot3 } from "../maths/hypot";
import type { Site } from "../config/parse";
import { hex } from "../maths/colour";
import type { Vec, Vec3 } from "../maths/types";
import { add, dot, len, norm, sub } from "../maths/vec";
import { buf, VB } from "../render/gpu";
import type { Terrain } from "../terrain/mesh";
import { REEF_STRIDE } from "./builder";
import { findPlant, plantIndex, PLANTS, type PlantData } from "./plant-species";
import { PLANT_FAMILIES } from "./plants";
import { rng } from "./rng";

const LEVELS = [0, 1, 2] as const;
const ROW = 20; // 5 vec4s per instance

/** One placed plant instance. */
export interface PlantInstance {
  sp: number;
  variant: number;
  morph: number;
  /** World base position (seabed/rock anchor). */
  p: Vec3;
  /** Real world height (for canopy plants: distance from seabed to surface). */
  height: number;
  /** Horizontal spread scale (for canopy plants) or 1 (for understory). */
  spread: number;
  /** Rotation around vertical axis, radians. */
  yaw: number;
  /** Sun shade factor baked from terrain light. */
  shade: number;
}

export interface PlantSpecimen {
  inst: PlantInstance;
  angle: number | null;
  lodDistance: number | null;
  still: boolean;
  drawn: { level: number; fade: number }[];
}

interface Mesh {
  vertices: GPUBuffer;
  indices: GPUBuffer;
  count: number;
}

interface Bucket {
  mesh: Mesh;
  d: Float32Array;
  b: GPUBuffer;
  n: number;
}

export interface Vegetation {
  /** Number of placed plant instances (0 when the site lists no vegetation). */
  readonly count: number;
  /** True when this site lists a surface canopy kelp (giant or bull kelp). */
  readonly hasCanopy: boolean;
  readonly specimen: PlantSpecimen | undefined;
  readonly instances: readonly PlantInstance[];
  /** Called once the pipeline compiles. */
  use(pipe: GPURenderPipeline, current?: GPUBuffer): void;
  /** Updates pusher positions (diver, buddies, nearby fish) and gathers visible LOD instances. */
  update(
    eye: Vec,
    fwd: Vec,
    asp: number,
    visR: number,
    t: number,
    pushers: readonly [Vec, number][],
    lodBias?: number,
  ): void;
  draw(pass: GPURenderPassEncoder): void;
}

const packSrgb = (hexStr: string): number =>
  hex(hexStr)
    .map((x) => Math.round(x ** (1 / 2.2) * 255))
    .reduce((a, x) => a * 256 + x, 0);

/** Whether the site's vegetation list includes a canopy-forming kelp. */
export function siteHasCanopy(site: Site): boolean {
  if (!site.vegetation?.length) return false;
  return site.vegetation.some((v) => {
    const idx = plantIndex(v.id);
    if (idx >= 0) return !!PLANTS[idx].habitat.reachesSurface;
    return v.kind === "kelp";
  });
}

/** Places plants listed in `site.vegetation` using an isolated seeded RNG stream. */
export function placeVegetation(T: Terrain, site: Site): PlantInstance[] {
  const listed = site.vegetation;
  if (!listed?.length) return [];

  const R = rng(`vegetation/${site.id}`);
  const out: PlantInstance[] = [];
  const { floorHeight, layered } = T.field;
  // Spatial occupancy hash per species so plants keep realistic spacing.
  const cells = new Map<string, Vec3[]>();
  const key = (sp: number, x: number, z: number, cell: number) =>
    `${sp}:${Math.floor(x / cell)},${Math.floor(z / cell)}`;
  const canPlace = (sp: number, p: Vec3, spacing: number): boolean => {
    const cell = Math.max(0.5, spacing);
    const gx = Math.floor(p[0] / cell);
    const gz = Math.floor(p[2] / cell);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const list = cells.get(`${sp}:${gx + dx},${gz + dz}`);
        if (!list) continue;
        for (const o of list) {
          const d = hypot2(o[0] - p[0], o[2] - p[2]);
          if (d < spacing) return false;
        }
      }
    return true;
  };
  const record = (sp: number, p: Vec3, spacing: number) => {
    const k = key(sp, p[0], p[2], Math.max(0.5, spacing));
    const list = cells.get(k);
    if (list) list.push(p);
    else cells.set(k, [p]);
  };

  for (const entry of listed) {
    const sp = plantIndex(entry.id);
    if (sp < 0) continue;
    const data: PlantData = PLANTS[sp];
    const h = data.habitat;
    const mult = entry.abundance ?? 1;
    const want = Math.round(data.count * mult);
    if (want <= 0) continue;

    let placed = 0;
    const maxTries = want * 45;
    for (let t = 0; t < maxTries && placed < want; t++) {
      const i = Math.floor(R.next() * T.reefN) * 8;
      const p: Vec3 = [T.V[i], T.V[i + 1], T.V[i + 2]];
      const raw: Vec3 = [T.V[i + 3], T.V[i + 4], T.V[i + 5]];
      const n = layered ? norm(raw) : raw;
      const depth = -p[1];
      if (
        depth < h.minDepth ||
        depth > h.maxDepth ||
        n[1] < h.normalY[0] ||
        n[1] > h.normalY[1]
      )
        continue;
      // Dense multi-column kelp forest with natural 2-4 m swimming lanes between clumps.
      if (h.reachesSurface && data.family === "giantKelp") {
        const lane = Math.sin(p[0] * 0.32 + p[2] * 0.14);
        const grove = Math.cos(p[2] * 0.24 - p[0] * 0.16);
        if (lane * grove < -0.42) continue;
      }
      // Keep plants slightly clear of the exact start spot so the diver never spawns inside a stipe.
      if (
        hypot2(p[0] - site.start.x, p[2] - site.start.z) < 2.2 &&
        h.reachesSurface
      )
        continue;
      // Understory and seagrass also look great along rocky benches slightly above sand floor.
      if (!h.reachesSurface && p[1] - floorHeight(p[0], p[2]) < -0.1) continue;
      if (!canPlace(sp, p, data.spacing)) continue;

      const s = R.range(data.size[0], data.size[1]);
      out.push({
        sp,
        variant: R.int(0, data.variants - 1),
        morph: R.int(0, data.morphs.length - 1),
        p,
        height: h.reachesSurface ? Math.max(1.5, -p[1]) : s,
        spread: h.reachesSurface ? s : 1,
        yaw: R.range(0, Math.PI * 2),
        shade: 0.72 + 0.28 * T.V[i + 7],
      });
      record(sp, p, data.spacing);
      placed++;
    }
  }

  return out;
}

export function createVegetation(
  dev: GPUDevice,
  globals: GPUBuffer,
  T: Terrain,
  site: Site,
  plantParam: string,
): Vegetation {
  const listedIds = new Set(site.vegetation?.map((v) => v.id) ?? []);
  const shown = plantParam ? findPlant(listedIds, plantParam) : -1;
  const instances = placeVegetation(T, site);
  const hasCanopy = siteHasCanopy(site);

  // Build nothing at all for sites with no vegetation and no ?plant= preview.
  if (instances.length === 0 && shown < 0) {
    return {
      count: 0,
      hasCanopy: false,
      specimen: undefined,
      instances: [],
      use() {},
      update() {},
      draw() {},
    };
  }

  // Uniform buffer holding up to 8 pusher spheres (diver, buddies, nearby fish/dolphins) + count.
  const pushData = new Float32Array(8 * 4 + 4);
  const pushBuf = dev.createBuffer({
    size: pushData.byteLength,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  // Track which species/variants are actually used so unused plants allocate no GPU memory.
  const counts = new Map<string, number>();
  for (const inst of instances) {
    const k = `${inst.sp}/${inst.variant}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const used = (sp: number) =>
    sp === shown || instances.some((inst) => inst.sp === sp);

  const buckets: Bucket[][][] = PLANTS.map((data, sp) => {
    if (!used(sp)) return [];
    const fam = new PLANT_FAMILIES[data.family](data);
    return Array.from({ length: data.variants }, (_, v) => {
      const cap = (counts.get(`${sp}/${v}`) ?? 0) + (sp === shown ? 1 : 0);
      if (!cap) return [];
      return LEVELS.map((level) => {
        const m = fam.mesh(v, level);
        const vData = new Float32Array(m.v);
        if (vData.length % REEF_STRIDE !== 0)
          throw new Error(`vegetation mesh stride mismatch for ${data.id}`);
        return {
          mesh: {
            vertices: buf(dev, vData, VB),
            indices: buf(dev, new Uint32Array(m.i), GPUBufferUsage.INDEX),
            count: m.i.length,
          },
          d: new Float32Array(cap * ROW),
          b: dev.createBuffer({
            size: cap * ROW * 4,
            usage: VB | GPUBufferUsage.COPY_DST,
          }),
          n: 0,
        };
      });
    });
  });

  const flatBuckets = buckets.flatMap((sp) =>
    sp.flatMap((v) => v.filter(Boolean)),
  );

  let pipe: GPURenderPipeline | undefined;
  let group: GPUBindGroup | undefined;

  let specimen: PlantSpecimen | undefined;
  if (shown >= 0) {
    const data = PLANTS[shown];
    specimen = {
      inst: {
        sp: shown,
        variant: 0,
        morph: 0,
        p: [0, -12, 0],
        height: data.specimenHeight,
        spread: data.habitat.reachesSurface ? 1.0 : 1.0,
        yaw: 0,
        shade: 1.0,
      },
      angle: null,
      lodDistance: null,
      still: false,
      drawn: [],
    };
  }

  const pushRow = (
    inst: PlantInstance,
    level: number,
    fade: number,
    still = false,
  ) => {
    const b = buckets[inst.sp]?.[inst.variant]?.[level];
    if (!b) return;
    const data = PLANTS[inst.sp];
    const morph = data.morphs[inst.morph] ?? data.morphs[0];
    const blade = hex(morph.blade);
    const stem = packSrgb(morph.stem);
    const bladder = packSrgb(morph.bladder ?? morph.blade);
    const off = b.n * ROW;
    b.d[off + 0] = inst.p[0];
    b.d[off + 1] = inst.p[1];
    b.d[off + 2] = inst.p[2];
    b.d[off + 3] = inst.height;
    b.d[off + 4] = 0;
    b.d[off + 5] = 1;
    b.d[off + 6] = 0;
    b.d[off + 7] = inst.yaw;
    b.d[off + 8] = blade[0];
    b.d[off + 9] = blade[1];
    b.d[off + 10] = blade[2];
    b.d[off + 11] = still ? 0 : data.sway;
    b.d[off + 12] = data.habitat.reachesSurface ? 1 : 0;
    b.d[off + 13] = inst.spread;
    b.d[off + 14] = fade;
    b.d[off + 15] = stem;
    b.d[off + 16] = still ? 0 : data.flutter;
    b.d[off + 17] = still ? 0 : data.give;
    b.d[off + 18] = bladder;
    b.d[off + 19] = inst.shade;
    b.n++;
  };

  const selectLod = (
    inst: PlantInstance,
    dist: number,
    lodBias: number,
    fadeMul = 1,
    still = false,
    drawn?: { level: number; fade: number }[],
  ) => {
    const d = dist * lodBias;
    const put = (level: number, fade: number) => {
      const f = fadeMul >= 1 ? fade : fade >= 0 ? fade * fadeMul : fade;
      pushRow(inst, level, f, still);
      drawn?.push({ level, fade: f });
    };
    let level = 0;
    for (const [a, b] of PLANTS[inst.sp].lods) {
      if (d >= b) level++;
      else {
        const f = (d - a) / (b - a);
        if (f > 0) {
          put(level, f > 0.5 ? 1 - 2 * f : 1);
          put(level + 1, Math.min(1, 2 * f));
          return;
        }
        break;
      }
    }
    put(level, 1);
  };

  return {
    count: instances.length,
    hasCanopy,
    specimen,
    instances,
    use(p, current) {
      pipe = p;
      const entries: GPUBindGroupEntry[] = [
        { binding: 0, resource: { buffer: globals } },
        { binding: 1, resource: { buffer: pushBuf } },
      ];
      if (current) entries.push({ binding: 2, resource: { buffer: current } });
      group = dev.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries,
      });
    },
    update(eye, fwd, asp, visR, t, pushers, lodBias = 1) {
      for (const b of flatBuckets) b.n = 0;

      // Upload up to 8 pusher spheres (diver, buddies, nearby fish).
      const nPush = Math.min(8, pushers.length);
      for (let i = 0; i < nPush; i++) {
        const [p, r] = pushers[i];
        pushData[i * 4 + 0] = p[0];
        pushData[i * 4 + 1] = p[1];
        pushData[i * 4 + 2] = p[2];
        pushData[i * 4 + 3] = r;
      }
      pushData[32] = nPush;
      dev.queue.writeBuffer(pushBuf, 0, pushData);

      const far = Math.max(visR * 1.45, 28);
      const minCos = asp > 2 ? 0.15 : 0.28;

      if (specimen) {
        const s = specimen.inst;
        const data = PLANTS[s.sp];
        const dist = Math.max(1.8, data.specimenHeight * 1.15);
        const mid = add(eye, fwd, dist);
        s.p = [mid[0], mid[1] - data.specimenHeight * 0.48, mid[2]];
        s.yaw = specimen.angle ?? t * 0.35;
        specimen.drawn = [];
        selectLod(
          s,
          specimen.lodDistance ?? 2.0,
          1,
          1,
          specimen.still,
          specimen.drawn,
        );
      } else {
        for (const inst of instances) {
          // Measure distance to the plant's column (closest point between holdfast and top) for tall kelps.
          const topY = inst.p[1] + inst.height;
          const clampedY = Math.max(inst.p[1], Math.min(topY, eye[1]));
          const dx = inst.p[0] - eye[0];
          const dy = clampedY - eye[1];
          const dz = inst.p[2] - eye[2];
          const dist = hypot3(dx, dy, dz);
          if (dist > far) continue;
          if (dist > 4.5) {
            const q = sub([inst.p[0], clampedY, inst.p[2]], eye);
            if (dot(q, fwd) / Math.max(len(q), 0.001) < minCos) continue;
          }
          const fade = dist > far * 0.8 ? (far - dist) / (far * 0.2) : 1;
          selectLod(inst, dist, lodBias, Math.max(0, Math.min(1, fade)));
        }
      }

      for (const b of flatBuckets)
        if (b.n > 0) dev.queue.writeBuffer(b.b, 0, b.d, 0, b.n * ROW);
    },
    draw(pass) {
      if (!pipe || !group) return;
      let bound = false;
      for (const b of flatBuckets) {
        if (!b.n) continue;
        if (!bound) {
          pass.setPipeline(pipe);
          pass.setBindGroup(0, group);
          bound = true;
        }
        pass.setVertexBuffer(0, b.mesh.vertices);
        pass.setVertexBuffer(1, b.b);
        pass.setIndexBuffer(b.mesh.indices, "uint32");
        pass.drawIndexed(b.mesh.count, b.n);
      }
    },
  };
}
