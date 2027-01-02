// Draws all growth: builds each species' meshes and textures, picks a detail level for every piece on screen,
// and holds the one shown alone by ?coral=.
import { hypot2, hypot3 } from "../maths/hypot";
import type { Vec, Vec3 } from "../maths/types";
import { wrecks, type Site } from "../config/parse";
import { hex } from "../maths/colour";
import { SEEN } from "../shaders/choose";
import { add } from "../maths/vec";
import { buf, VB } from "../render/gpu";
import { REEF_STRIDE } from "./builder";
import { STRIDE } from "./geometry";
import { paintLayers } from "./painter";
import type { Growth } from "./place";
import { softCoralTextures } from "./softcoral";
import { Strokes } from "./strokes";
import { isNatural } from "../materials/presets";
import { lighterSoft, lighterSolid } from "./lighter";
import { planted } from "./stands";
import { growthFade, growthKeep } from "../app/quality";
import {
  createChooser,
  room,
  unseen,
  type ChosenKind,
  type PictureEdges,
  type Sight,
} from "./choose";
import { drawnAt } from "./seated";
import {
  findCoral,
  hash,
  morphOf,
  variantOf,
  wreckShapes,
  openness,
  SOFT,
  SPECIES,
  speciesOf,
  type TimeSlot,
  grows,
} from "./zoo";

/**
 * Floats per instance: position and size; up and yaw; colour and sway; light, fade and trunk colour; how open,
 * its own stirring, corallite spacing and a look switch.
 */
const ROW = 20;
const LEVELS = [0, 1, 2] as const;
/** On a site with the natural look, two lighter levels past the species' own (growth/lighter.ts): the most triangles of each. */
const LIGHT: Record<number, number> = { 3: 220, 4: 44 };
const ALL = [...LEVELS, 3, 4];
/** The most triangles of a solid species' own far level there. */
const FAR = 1600;
/** Boulders whose lobes are modelled there, and must still show from across a deck. */
const LOBED: Record<string, readonly (readonly [number, number])[]> = {
  porites: [
    [4, 4.5],
    [14, 16],
  ],
  dipsastraea: [
    [4, 4.5],
    [14, 16],
  ],
};
/** Added to a vertex's part number on the shapes made for the magnified view; shaders/reef takes it off. */
const CLOSE = 16;

/** A piece's colour as its instance row holds it, three numbers. */
export function tintOf(p: Growth, sp: number, morph: number): number[] {
  if (p.own) return p.own[0];
  const tint = 0.85 + 0.3 * hash(p.p, 2),
    warm = 0.85 + 0.3 * hash(p.p, 3),
    to = TONES[Math.floor(hash(p.p, 5) * TONES.length)],
    mute = p.mute ?? 0,
    c = hex(SPECIES[sp].data.morphs[morph].polyp),
    [x, y, z] = c.map((v, i) => v + (to[i] - v) * mute);
  const [r, g, b] = p.tint ?? [1, 1, 1];
  return [x * tint * r, y * tint * warm * g, z * tint * b];
}

/**
 * One detail level of one piece drawn this frame. `fade` is 1 when whole. Otherwise it is dithered: a positive
 * value is the share of pixels drawn, a negative one the share left out.
 */
export interface Drawn {
  level: number;
  fade: number;
}

/** The piece shown alone, and the controls the tests use on it. */
export interface Specimen {
  o: Growth;
  /** Which shape and which colour form is shown. */
  variant: number;
  morph: number;
  /** A fixed turn angle. Null: it turns slowly. */
  angle: number | null;
  /** Picks the detail level as if it were this far away, without moving it. Null: its real distance. */
  lodDistance: number | null;
  /** Set to stop it swaying. */
  still: boolean;
  /** The detail levels drawn for it in the last frame. */
  drawn: Drawn[];
}

interface Mesh {
  vertices: GPUBuffer;
  indices: GPUBuffer | undefined;
  count: number;
  /** Triangles, for the tests. */
  triangles: number;
}

interface Bucket {
  soft: boolean;
  mesh: Mesh;
  d: Float32Array;
  b: GPUBuffer;
  n: number;
  /** Which shape of the chooser's this is, and at which level. */
  chosen?: [kind: number, level: number];
}

export interface Corals {
  specimen: Specimen | undefined;
  /** Settles once all coral texture layers are painted on the GPU. */
  painted: Promise<void>;
  /**
   * On a site with the natural look the graphics card goes through the placed pieces (growth/choose.ts). The page then
   * adds only what this leaves out: what the magnified view looks at, and the seabed's growth.
   */
  choose?(pass: GPUComputePassEncoder, sight: Sight): void;
  /** How many of each shape the card drew at each level in the last frame, and the page's own count. For the tests. */
  counted?(): Promise<{ card: number[][]; page: number[][] }>;
  /** Starts a frame, in a time slot, with the current sun direction for dynamic shadows. */
  begin(
    slot: TimeSlot,
    sunDir?: Vec,
    opts?: {
      immediate?: boolean;
      dt?: number;
      /** Fraction of growth pieces kept via stable hash. 1 = all. */
      density?: number;
      /** Multiplier on LOD distance (> 1 uses coarser meshes sooner). 1 = unchanged. */
      lodBias?: number;
      /** Where the picture's edges are. Without it every piece added is drawn. */
      view?: PictureEdges;
    },
  ): void;
  /** Diagnostic counts for tests: how many cached visible pieces have up-to-date shadows. */
  shadowStats(): { total: number; pending: number; settling: number };
  /** Counts of growth instances drawn in the last frame, by LOD level [0, 1, 2]. */
  drawnStats(): { total: number; byLevel: number[] };
  /** Lets go of what was kept for a piece that has been removed. */
  forget(o: Growth): void;
  /** Whether a piece was among those added in the frame last begun. For the tests. */
  drew(o: Growth): boolean;
  /** Adds one placed piece, `distance` metres from the eye. `share` below 1 thins it out. */
  /**
   * `seenAt` picks the detail level as if it were that far; `close` draws the shape made for the magnified view.
   */
  add(
    o: Growth,
    distance: number,
    share?: number,
    seenAt?: number,
    close?: boolean,
    /** The share of its full size it is drawn at. */
    grown?: number,
  ): void;
  /** Adds the ?coral= specimen in front of the eye, then uploads the frame's instances. */
  end(eye: Vec, F: Vec, t: number): void;
  draw(p: GPURenderPassEncoder): void;
  /**
   * Gives it its two pipelines, which may compile after the corals are made. Called before any draw. `rock` is
   * the distance field the torch's shadows are marched through, at bindings 8 and 9.
   */
  use(
    soft: GPURenderPipeline,
    reef: GPURenderPipeline,
    rock: GPUBindGroupEntry[],
    current?: GPUBuffer,
    choose?: GPUComputePipeline,
  ): void;
  /** How far from its own point a piece rests on the rock, m; below zero for one that lies flat on it. */
  footing(o: Growth): number;
  /** How high a species' tentacles stand and how far they reach, in units of a piece's size. */
  reach(sp: number): { top: number; radius: number };
}

/** The widest foot a piece is sunk for, m: the far ends of a broader one hang free of the rock anyway. */
const RIM = 0.35,
  /** Turf's tufts are short, so they are sunk less, lest the rock cover them. */
  TURF_RIM = 0.1,
  /** A species no taller than this, in units of its size, lies flat on the rock. */
  FLAT = 0.25;

/** What the colours of growth on a wreck are turned toward. */
const TONES = ["#a89660", "#8a8a50", "#c4b48a", "#767a48", "#98683c"].map(hex);

/** One shape of a species at one level of detail, as it goes to the graphics card. */
export interface Shape {
  v: Float32Array;
  /** Soft corals have none. */
  i?: Uint32Array;
}
const shapeKey = (sp: number, v: number, level: number) =>
  `${sp}/${v}/${level}`;

function shapeOf(
  sp: number,
  v: number,
  level: 0 | 1 | 2,
  close: boolean,
  natural: boolean,
): Shape {
  if (sp < SOFT.length)
    return { v: new Float32Array(SOFT[sp].mesh(v, level, close, natural).v) };
  const s = SPECIES[sp] as Exclude<
      (typeof SPECIES)[number],
      (typeof SOFT)[number]
    >,
    m = s.mesh(v, level, close, natural);
  return { v: new Float32Array(m.v), i: new Uint32Array(m.i) };
}

const lightKey = (sp: number, v: number, level: number) =>
  `light ${shapeKey(sp, v, level)}`;
/** The most triangles of a shape at a level of the natural look; 0 where the species' own is kept. */
const limit = (level: number, solid: boolean) =>
  level > 2 ? LIGHT[level] : level === 2 && solid ? FAR : 0;
const lighter = (s: Shape, most: number): Shape =>
  s.i
    ? lighterSolid(s.v, s.i, REEF_STRIDE, most)
    : lighterSoft(s.v, STRIDE, most);

/** Every shape that a site's growth can have, made before it is placed. */
export function shapesFor(site: Site): Record<string, Shape> {
  const shapes: Record<string, Shape> = {},
    natural = isNatural(site),
    plants = planted(wrecks(site).length > 0);
  SPECIES.forEach(({ data }, sp) => {
    // the natural look plants kinds of its own
    if (grows(site, sp) || (natural && plants.has(data.id)))
      for (let v = 0; v < data.variants + wreckShapes(sp); v++)
        for (const level of LEVELS)
          shapes[shapeKey(sp, v, level)] = shapeOf(
            sp,
            v,
            level,
            false,
            natural,
          );
  });
  if (natural)
    for (const [key, s] of Object.entries(shapes)) {
      if (!key.endsWith("/2")) continue;
      for (const level of [2, 3, 4]) {
        const most = limit(level, !!s.i);
        // a copy, for what is handed over by a worker can be handed over only once
        if (most) {
          const l = lighter(s, most);
          shapes[`light ${key.slice(0, -1)}${level}`] = {
            v: l.v.slice(),
            i: l.i?.slice(),
          };
        }
      }
    }
  return shapes;
}

export interface CoralOptions {
  /** What shapesFor() gave, where that has been done. */
  shapes?: Record<string, Shape>;
  globals: GPUBuffer;
  /** Every placed piece. */
  pieces: Growth[];
  site: Site;
  param: string;
  /** The way the rock faces, for pieces that lie along it. */
  normal: (p: number[]) => Vec3;
  /** Soft sun shadow along a direction, for dynamic shadows on growth. */
  shadow?: (p: Vec, dir: Vec) => number;
}

export function createCorals(dev: GPUDevice, o: CoralOptions): Corals {
  const shown = findCoral(o.site, o.param),
    natural = isNatural(o.site),
    levels = natural ? ALL : LEVELS;
  const kinds = o.pieces.map(speciesOf);
  // A species nobody grows or shows takes no meshes and no large textures.
  const used = (sp: number) => sp === shown || kinds.includes(sp);
  const { tex: small, painted: smallPainted } = paintLayers(
      dev,
      softCoralTextures(),
      512,
      [0.8, 0, 0, 0],
    ),
    fan = SOFT[1],
    // the small fan is painted with the giant fan's nets
    anyFan = SOFT.some((s, i) => s.family === "seaFan" && used(i)),
    { tex: nets, painted: netsPainted } = paintLayers(
      dev,
      anyFan
        ? Array.from({ length: fan.data.variants }, (_, v) => fan.texture(v))
        : [new Strokes()],
      anyFan ? 2048 : 4,
      [0.8, 0, 0, 0],
    ),
    painted = Promise.all([smallPainted, netsPainted]).then(() => {});
  painted.catch(() => {});
  const sampler = dev.createSampler({
    magFilter: "linear",
    minFilter: "linear",
    mipmapFilter: "linear",
    addressModeU: "repeat",
    addressModeV: "repeat",
    maxAnisotropy: 2,
  });
  let soft: GPURenderPipeline, reef: GPURenderPipeline;
  let softGroup: GPUBindGroup, reefGroup: GPUBindGroup;

  const reaches: { top: number; radius: number }[] = [];
  // how far each species spreads where it meets the rock, in units of a piece's size
  const bases: number[] = [];
  // how far any corner of a species' shapes is from where it stands, in units of a piece's size
  const extents: number[] = [];
  const measure = (sp: number, data: Float32Array, stride: number) => {
    let most = extents[sp] ?? 0;
    for (let i = 0; i < data.length; i += stride)
      most = Math.max(most, hypot3(data[i], data[i + 1], data[i + 2]));
    extents[sp] = most;
  };
  const spread = (sp: number, data: Float32Array, stride: number) => {
    let most = bases[sp] ?? 0;
    for (let i = 0; i < data.length; i += stride)
      if (data[i + 1] < 0.06)
        most = Math.max(most, hypot2(data[i], data[i + 2]));
    bases[sp] = most;
  };
  const made: Record<string, Shape> = {};
  const build = (sp: number, v: number, level: number, close = false): Mesh => {
    const own = Math.min(level, 2) as 0 | 1 | 2,
      key = shapeKey(sp, v, own),
      full = close
        ? shapeOf(sp, v, own, true, natural)
        : (made[key] ??=
            o.shapes?.[key] || shapeOf(sp, v, own, false, natural)),
      most = close || !natural ? 0 : limit(level, !!full.i),
      { v: data, i }: Shape = !most
        ? full
        : o.shapes?.[lightKey(sp, v, level)] || lighter(full, most);
    measure(sp, data, i ? REEF_STRIDE : STRIDE);
    if (!i) {
      if (level === 0) spread(sp, data, STRIDE);
      return {
        vertices: buf(dev, data, VB),
        indices: undefined,
        count: data.length / STRIDE,
        triangles: data.length / STRIDE / 3,
      };
    }
    // the shader knows the shapes of the magnified view by their part numbers
    if (close)
      for (let i = 8; i < data.length; i += REEF_STRIDE) data[i] += CLOSE;
    if (level === 0 && !close) {
      spread(sp, data, REEF_STRIDE);
      const r = (reaches[sp] ||= { top: 0, radius: 0 });
      for (let i = 0; i < data.length; i += REEF_STRIDE) {
        r.top = Math.max(r.top, data[i + 1]);
        r.radius = Math.max(r.radius, hypot2(data[i], data[i + 2]));
      }
    }
    return {
      vertices: buf(dev, data, VB),
      indices: buf(dev, i, GPUBufferUsage.INDEX),
      count: i.length,
      triangles: i.length / 3,
    };
  };

  // How many pieces each shape of each species has: the room its instance buffers need.
  const count = new Map<string, number>();
  o.pieces.forEach((p, i) => {
    const k = `${kinds[i]}/${variantOf(p, kinds[i])}`;
    count.set(k, (count.get(k) ?? 0) + 1);
  });

  const ownLods = (sp: number) => {
    const { id, lods } = SPECIES[sp].data;
    return (natural && LOBED[id]) || lods;
  };
  // The pieces the card goes through by itself, and their shapes.
  const chosen: ChosenKind[] = [],
    chosenAt = new Map<string, number>(),
    byCard = natural && o.pieces.length > 0;
  // buckets[species][variant][level]
  const buckets: Bucket[][][] = SPECIES.map((s, sp) => {
    if (!used(sp)) return [];
    return Array.from({ length: s.data.variants + wreckShapes(sp) }, (_, v) => {
      // one more for the specimen
      const placed = count.get(`${sp}/${v}`) ?? 0,
        cap = placed + (sp === shown ? 1 : 0);
      // a shape no piece has is not built
      if (!cap) return [];
      const kind = byCard && placed ? chosen.length : undefined,
        // what the page adds to those is the seabed's, and grows as it is needed
        room = byCard ? Math.min(cap, 8) : cap;
      const made = levels.map((level): Bucket => ({
        soft: sp < SOFT.length,
        mesh: build(sp, v, level),
        d: new Float32Array(room * ROW),
        b: dev.createBuffer({
          size: room * ROW * 4,
          usage: VB | GPUBufferUsage.COPY_DST,
        }),
        n: 0,
        chosen: kind === undefined ? undefined : [kind, level],
      }));
      if (kind !== undefined) {
        chosenAt.set(`${sp}/${v}`, kind);
        chosen.push({
          sp,
          pieces: placed,
          ext: 0,
          lods: ownLods(sp),
          counts: made.map((b) => b.mesh.count),
        });
      }
      return made;
    });
  });
  // a species' reach is that of all its shapes, known once they are made
  for (const k of chosen) k.ext = extents[k.sp];
  // Nearest detail level first, so what is behind it fails the depth test early. The reef's pieces go first,
  // as they are opaque and nearest the rock.
  const byLevel = levels
    .flatMap((l) =>
      buckets.flatMap((k) => k.flatMap((v) => (v.length ? [v[l]] : []))),
    )
    .sort((a, b) => Number(a.soft) - Number(b.soft));

  /**
   * The shapes the magnified view draws, by species and variant. Each is built when the view first looks at a
   * piece of it, so that a dive that never looks closely pays nothing for them.
   */
  const closeUps = new Map<string, Bucket>();
  const closeUp = (sp: number, v: number): Bucket => {
    const k = `${sp}/${v}`;
    let b = closeUps.get(k);
    if (!b) {
      closeUps.set(
        k,
        (b = {
          soft: false,
          mesh: build(sp, v, 0, true),
          d: new Float32Array(4 * ROW),
          b: dev.createBuffer({
            size: 4 * ROW * 4,
            usage: VB | GPUBufferUsage.COPY_DST,
          }),
          n: 0,
        }),
      );
      // before the soft corals, with the rest of the reef's pieces
      byLevel.unshift(b);
    }
    return b;
  };

  /** Counts the frames, so that each piece's row can say when it was last added. */
  let frame = 0;
  const rows = new Map<
    Growth,
    {
      row: Float32Array;
      /** Its full size, as the row first held it. */
      size: number;
      sp: number;
      variant: number;
      bakedSh: number;
      sh: number;
      targetSh: number;
      sun: number;
      frame: number;
    }
  >();
  const makeRow = (p: Growth, sp: number, morph: number) => {
    const { data } = SPECIES[sp],
      m = data.morphs[morph],
      reef = "family" in data ? data : undefined,
      size = sized(p, sp),
      to = TONES[Math.floor(hash(p.p, 5) * TONES.length)],
      mute = p.mute ?? 0,
      // on a wreck, turned toward the olive and tan of the crust it sits in
      dull = (x: number[]) =>
        x.map((v, i) => (v + (to[i] - v) * mute) * (p.tint?.[i] ?? 1)),
      trunk = (p.own ? p.own[1] : dull(hex(m.trunk)))
        // the shader takes this one as sRGB
        .map((x) => Math.round(x ** (1 / 2.2) * 255))
        .reduce((a, x) => a * 256 + x, 0);
    return new Float32Array([
      ...p.p,
      size,
      ...(reef?.hug && !p.seated ? o.normal(p.p) : p.u),
      p.y,
      ...tintOf(p, sp, morph),
      data.sway,
      // 2 more marks growth on a wreck, which keeps its own colour as the plating does
      p.l[0] + (p.mute !== undefined ? 2 : 0),
      p.l[1],
      1,
      trunk,
      1,
      reef?.wave ?? 0,
      reef?.cell ?? (SPONGE_CELL[reef?.family ?? ""] || 0.01),
      LOOK[reef?.family ?? ""] ?? (reef?.form.beads || 0),
    ]);
  };

  let open = SPECIES.map(() => 1);
  let sunDir: Vec | undefined;
  let lastSun: Vec | undefined;
  let sunVer = 0;
  let immediateSun = false;
  let easeRate = 1;
  let useBaked = true;
  let curDensity = 1;
  let curLodBias = 1;
  let view: PictureEdges | undefined;
  let pending: {
    p: Growth;
    r: NonNullable<ReturnType<typeof rows.get>>;
    dist: number;
  }[] = [];
  let remainingPending = 0;
  let settlingCount = 0;
  const isBaselineSun = (d: Vec) =>
    Math.abs(d[0] - 0.35 / hypot3(0.35, 0.88, 0.32)) < 0.01 &&
    Math.abs(d[1] - 0.88 / hypot3(0.35, 0.88, 0.32)) < 0.01 &&
    Math.abs(d[2] - 0.32 / hypot3(0.35, 0.88, 0.32)) < 0.01;
  const push = (
    sp: number,
    variant: number,
    level: number,
    row: Float32Array,
    fade: number,
    b = buckets[sp][variant][level],
  ) => {
    // The seabed's growth comes on top of the reef's, which the buffers were sized for: they grow as needed.
    if (b.n * ROW >= b.d.length) {
      const room = 2 * b.n + 32,
        d = new Float32Array(room * ROW);
      d.set(b.d);
      b.d = d;
      b.b.destroy();
      b.b = dev.createBuffer({
        size: room * ROW * 4,
        usage: VB | GPUBufferUsage.COPY_DST,
      });
    }
    b.d.set(row, b.n * ROW);
    b.d[b.n * ROW + 14] = fade;
    b.d[b.n * ROW + 16] = open[sp];
    b.n++;
  };
  /**
   * The level or, inside a crossfade band, two levels, each with its fade. The new one dithers in over the first half
   * of the band and only then does the old one dither out. One of them is always whole, so there is no
   * see-through speckle where their shapes differ. shaders/choose.ts has the same rule for the natural look.
   */
  const levelsAt = (
    sp: number,
    size: number,
    distance: number,
  ): [level: number, fade: number][] => {
    const own = ownLods(sp),
      // small corals take their lighter shapes sooner, for they look as large as a great one much further off
      sooner = natural ? Math.min(1, Math.max(0.35, size / 0.6)) : 1,
      steps = natural ? own.length + 2 : own.length;
    let level = 0,
      last = 0;
    for (; level < steps; level++) {
      let from: number, to: number;
      if (level < own.length) {
        from = own[level][0] * sooner;
        to = own[level][1] * sooner;
      } else {
        const [near, far] = level === own.length ? SEEN[3] : SEEN[4];
        to = Math.max(size / far, last * 1.15);
        from = Math.min(size / near, to * 0.87);
      }
      last = to;
      if (distance >= to) continue;
      const f = (distance - from) / (to - from);
      if (f > 0)
        return [
          [level, f > 0.5 ? 1 - 2 * f : 1],
          [level + 1, Math.min(1, 2 * f)],
        ];
      break;
    }
    return [[level, 1]];
  };
  const select = (
    sp: number,
    variant: number,
    row: Float32Array,
    distance: number,
    drawn?: Drawn[],
    fadeMul = 1,
  ) => {
    for (const [level, fade] of levelsAt(sp, row[3], distance)) {
      const f = fadeMul >= 1 ? fade : fade >= 0 ? fade * fadeMul : fade;
      push(sp, variant, level, row, f);
      drawn?.push({ level, fade: f });
    }
  };

  const sized = (p: Growth, sp: number): number => {
    const [sun, shade] = SPECIES[sp].data.habitat.sunShade;
    return p.s * (shade + (sun - shade) * p.l[1]);
  };

  const chooser = byCard
    ? createChooser(dev, {
        pieces: o.pieces,
        kinds: chosen,
        kindOf: (i) =>
          chosenAt.get(`${kinds[i]}/${variantOf(o.pieces[i], kinds[i])}`)!,
        row: (i) =>
          makeRow(o.pieces[i], kinds[i], morphOf(o.pieces[i], kinds[i])),
        shadow: o.shadow,
      })
    : undefined;
  const tally = () =>
    chooser!.tally((kind, size, distance) =>
      levelsAt(chosen[kind].sp, size, distance).map(([level]) => level),
    );
  /** Where each piece the card goes through is in its list. Only the tests ask. */
  let places: Map<Growth, number> | undefined;

  let specimen: Specimen | undefined;
  if (shown >= 0) {
    const d = SPECIES[shown].data;
    specimen = {
      o: {
        k: 6,
        sp: shown,
        p: [0, -12, 24],
        r: 0,
        s: SPECIMEN_SIZE[d.id] ?? 0.75,
        u: [0, 1, 0],
        y: 0,
        c: hex(d.morphs[0].polyp),
        l: [1, 1],
        f: d.sway,
      },
      variant: 0,
      morph: 0,
      angle: null,
      lodDistance: null,
      still: false,
      drawn: [],
    };
  }

  return {
    specimen,
    painted,
    choose:
      chooser &&
      ((pass, sight) =>
        chooser.choose(pass, sight, open, {
          moved: sunVer,
          dir: useBaked ? undefined : sunDir,
          immediate: immediateSun,
          ease: easeRate,
        })),
    counted:
      chooser &&
      (async () => ({ page: tally(), card: await chooser.counted() })),
    use(s, r, rock, current, choose) {
      if (choose) chooser?.use(choose);
      const group = (
        pipeline: GPURenderPipeline,
        entries: GPUBindingResource[],
      ) =>
        dev.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            ...entries.map((resource, binding) => ({ binding, resource })),
            ...rock,
          ],
        });
      soft = s;
      reef = r;
      const softEntries: GPUBindingResource[] = [
        { buffer: o.globals },
        small.createView({ dimension: "2d-array" }),
        nets.createView({ dimension: "2d-array" }),
        sampler,
      ];
      if (current) softEntries.push({ buffer: current });
      softGroup = group(s, softEntries);
      reefGroup = group(r, [{ buffer: o.globals }]);
    },
    reach: (sp) => reaches[sp] ?? { top: 0, radius: 0 },
    footing(p) {
      const sp = speciesOf(p),
        r = (bases[sp] ?? 0) * sized(p, sp),
        top = reaches[sp]?.top ?? 0;
      if (SPECIES[sp].data.kind === "turf") return Math.min(r, TURF_RIM);
      // a boulder of the natural look rests on the highest rock under it, which would otherwise show through its top
      if (natural && LOBED[SPECIES[sp].data.id]) return -Math.min(r, RIM);
      return top > 0 && top < FLAT ? -Math.min(r, RIM) : Math.min(r, RIM);
    },
    begin(slot, dir, opts) {
      for (const b of byLevel) b.n = 0;
      frame++;
      open = SPECIES.map((s) => openness(s.data, slot));
      pending.length = 0;
      settlingCount = 0;
      immediateSun = !!opts?.immediate;
      curDensity = opts?.density ?? 1;
      curLodBias = opts?.lodBias ?? 1;
      view = opts?.view;
      const dt = opts?.dt ?? 1 / 60;
      easeRate = immediateSun ? 1 : Math.min(1, dt * 8);
      if (dir && o.shadow) {
        useBaked = isBaselineSun(dir);
        if (
          !lastSun ||
          Math.abs(dir[0] - lastSun[0]) +
            Math.abs(dir[1] - lastSun[1]) +
            Math.abs(dir[2] - lastSun[2]) >
            0.025
        ) {
          lastSun = [dir[0], dir[1], dir[2]];
          sunVer++;
        }
        sunDir = dir;
      } else {
        sunDir = undefined;
        useBaked = true;
      }
    },
    shadowStats() {
      const card = chooser?.shade();
      return {
        total: rows.size + (card?.total ?? 0),
        pending: remainingPending + (card?.pending ?? 0),
        settling: settlingCount + (card?.settling ?? 0),
      };
    },
    drawnStats() {
      const byLevel = levels.map(() => 0);
      let total = 0;
      for (const k of buckets)
        for (const v of k)
          for (let l = 0; l < v.length; l++) {
            byLevel[l] += v[l].n;
            total += v[l].n;
          }
      if (chooser)
        for (const k of tally())
          k.forEach((n, l) => {
            byLevel[l] += n;
            total += n;
          });
      return { total, byLevel };
    },
    forget(o) {
      rows.delete(o);
    },
    drew(p) {
      if (rows.get(p)?.frame === frame) return true;
      if (!chooser) return false;
      places ??= new Map(o.pieces.map((g, i) => [g, i]));
      const i = places.get(p);
      return i !== undefined && chooser.reached(i);
    },
    add(p, distance, share = 1, seenAt = distance, close = false, grown = 1) {
      const fadeMul =
        share * (curDensity >= 1 ? 1 : growthFade(growthKeep(p.p), curDensity));
      if (fadeMul <= 0) return;
      let r = rows.get(p);
      if (!r) {
        const sp = speciesOf(p);
        // Only the shapes the reef has are built, so seabed growth takes one of those.
        const built = buckets[sp].flatMap((b, v) => (b.length ? [v] : []));
        if (!built.length) return;
        const row = makeRow(p, sp, morphOf(p, sp));
        rows.set(
          p,
          (r = {
            row,
            size: row[3],
            sp,
            variant: buckets[sp][variantOf(p, sp)].length
              ? variantOf(p, sp)
              : built[variantOf(p, sp) % built.length],
            bakedSh: row[13],
            sh: row[13],
            targetSh: row[13],
            sun: -1,
            frame: 0,
          }),
        );
      }
      if (sunDir && o.shadow) {
        if (useBaked) {
          r.targetSh = r.bakedSh;
          r.sun = sunVer;
        } else if (r.sun !== sunVer) {
          if (immediateSun) {
            const s = o.shadow(
              [
                p.p[0] + p.u[0] * 0.35,
                p.p[1] + p.u[1] * 0.35,
                p.p[2] + p.u[2] * 0.35,
              ],
              sunDir,
            );
            r.sh = r.targetSh = s;
            r.sun = sunVer;
          } else {
            pending.push({ p, r, dist: distance });
          }
        }
        const diff = r.targetSh - r.sh;
        if (Math.abs(diff) > 0.005) {
          r.sh += diff * easeRate;
          settlingCount++;
        } else r.sh = r.targetSh;
        r.row[13] = r.sh;
      }
      r.row[3] = r.size * grown;
      if (p.seat) drawnAt(p, distance, r.row);
      r.frame = frame;
      // The shaders move corners: a surge and a current that bend the top, lumps, stirring tentacles.
      const ext = extents[r.sp],
        size = r.row[3];
      if (view && unseen(view, r.row, room(size, ext, r.row[11]))) return;
      if (close && r.sp >= SOFT.length)
        push(r.sp, r.variant, 0, r.row, fadeMul, closeUp(r.sp, r.variant));
      else
        select(r.sp, r.variant, r.row, seenAt * curLodBias, undefined, fadeMul);
    },
    end(eye, F, t) {
      // Update nearest visible pieces first on a mid-dive switch so close corals never lag.
      remainingPending = 0;
      if (pending.length && sunDir && o.shadow) {
        pending.sort((a, b) => a.dist - b.dist);
        const count = Math.min(pending.length, 400);
        for (let i = 0; i < count; i++) {
          const { p, r } = pending[i];
          r.targetSh = o.shadow(
            [
              p.p[0] + p.u[0] * 0.35,
              p.p[1] + p.u[1] * 0.35,
              p.p[2] + p.u[2] * 0.35,
            ],
            sunDir,
          );
          r.sun = sunVer;
        }
        remainingPending = pending.length - count;
      }
      if (specimen) {
        const s = specimen.o,
          sp = s.sp!,
          { data } = SPECIES[sp],
          // far enough to see the whole of a wide or tall one
          { top, radius } = reaches[sp] ?? { top: 0, radius: 0 },
          distance =
            s.s * Math.max(sp ? 1.1 : 0.9, (top + radius) * 1.15) + 0.05;
        s.p = add(add(eye, F, distance), [0, -s.s * (top ? top / 2 : 0.36), 0]);
        // At angle 0 its front faces the eye: a fan is shown broadside.
        s.y = Math.atan2(F[2], -F[0]) + (specimen.angle ?? t * 0.3);
        s.c = hex(data.morphs[specimen.morph].polyp);
        const row = makeRow(s, sp, specimen.morph);
        // It is drawn at its set size and colour, standing up, not as its moving position would have it.
        row[3] = s.s;
        row.set(s.u, 4);
        row.set(s.c, 8);
        if (specimen.still) row[11] = row[17] = 0;
        specimen.drawn = [];
        select(
          sp,
          specimen.variant,
          row,
          specimen.lodDistance ?? distance,
          specimen.drawn,
        );
      }
      for (const b of byLevel)
        if (b.n) dev.queue.writeBuffer(b.b, 0, b.d, 0, b.n * ROW);
    },
    draw(p) {
      let last: boolean | undefined;
      for (const b of byLevel) {
        if (!b.n && !b.chosen) continue;
        if (b.soft !== last) {
          last = b.soft;
          p.setPipeline(last ? soft : reef);
          p.setBindGroup(0, last ? softGroup : reefGroup);
        }
        const { mesh } = b;
        p.setVertexBuffer(0, mesh.vertices);
        if (mesh.indices) p.setIndexBuffer(mesh.indices, "uint32");
        if (b.chosen) chooser!.draw(p, ...b.chosen, !!mesh.indices);
        if (!b.n) continue;
        p.setVertexBuffer(1, b.b);
        if (mesh.indices) {
          p.drawIndexed(mesh.count, b.n);
        } else p.draw(mesh.count, b.n);
      }
    },
  };
}

/** Spacing of the pores or holes of a sponge, m. */
const SPONGE_CELL: Record<string, number> = {
  // far under a pixel, so the shader draws no net of openings: a barrel sponge shows its ridges, not a mesh
  barrel: 1e-6,
  tube: 0.017,
  lumpySponge: 0.04,
  sponge: 0.012,
};
/** How holed a sponge is, or a switch a family's shader part reads. */
const LOOK: Record<string, number> = {
  barrel: 0.55,
  tube: 0.3,
  lumpySponge: 1,
  sponge: 0.4,
  massive: 1,
};
/** The sizes the specimens are shown at, where the usual one does not suit. */
const SPECIMEN_SIZE: Record<string, number> = {
  dendronephthya: 0.85,
  "annella-mollis": 1.25,
  "xestospongia-testudinaria": 0.6,
  "acanthella-cavernosa": 0.5,
  "tubastraea-micranthus": 0.9,
  junceella: 0.85,
  "monanchora-clathrata": 0.5,
  turf: 0.45,
  hydroid: 0.45,
};
