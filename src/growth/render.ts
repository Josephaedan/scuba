// Draws the corals: builds each species' meshes and textures, picks a detail level for every coral on screen,
// and holds the one shown alone by ?coral=.
import type { Vec } from "../maths/types";
import type { Site } from "../config/parse";
import { hex } from "../maths/colour";
import { add } from "../maths/vec";
import { buf, VB } from "../render/gpu";
import { STRIDE } from "./geometry";
import { paintLayers } from "./painter";
import type { Growth } from "./place";
import { softCoralTextures } from "./softcoral";
import { Strokes } from "./strokes";
import { CORALS, findCoral } from "./zoo";

/** Floats per instance: position and size, up and yaw, colour and sway, light, fade and trunk colour. */
const ROW = 16;
const LEVELS = [0, 1, 2] as const;

/**
 * One detail level of one coral drawn this frame. \`fade\` is 1 when whole. Otherwise it is dithered: a positive
 * value is the share of pixels drawn, a negative one the share left out.
 */
export interface Drawn {
  level: number;
  fade: number;
}

/** The coral shown alone, and the controls the tests use on it. */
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

interface Bucket {
  mesh: { b: GPUBuffer; n: number };
  d: Float32Array;
  b: GPUBuffer;
  n: number;
}

export interface Corals {
  specimen: Specimen | undefined;
  /** Starts a frame. */
  begin(): void;
  /** Adds one placed coral, `distance` metres from the eye. */
  add(o: Growth, distance: number): void;
  /** Adds the ?coral= specimen in front of the eye, then uploads the frame's instances. */
  end(eye: Vec, F: Vec, t: number): void;
  draw(p: GPURenderPassEncoder): void;
  /** Gives it the soft coral pipeline, which may compile after the corals are made. Called before any draw. */
  use(
    pipeline: GPURenderPipeline,
    bind: (...r: GPUBindingResource[]) => GPUBindGroup,
  ): void;
}

/** A fixed number from a position, so each individual keeps its shape and tint. */
const hash = (p: number[], k: number): number => {
  const x =
    Math.sin(p[0] * 127.1 + p[1] * 311.7 + p[2] * 74.7 + k) * 43758.5453;
  return x - Math.floor(x);
};

/** An sRGB colour packed into one float, which holds 24-bit whole numbers exactly. */
const pack = (h: string): number => parseInt(h.slice(1), 16);

export function createCorals(
  dev: GPUDevice,
  globals: GPUBuffer,
  inst: Growth[],
  site: Site,
  param: string,
): Corals {
  const shownKind = findCoral(site, param),
    // A kind the site does not grow takes no meshes and no large textures.
    used = (k: number) => k === shownKind || inst.some((o) => o.k === k);
  const small = paintLayers(dev, softCoralTextures(), 512, [0.8, 0, 0, 0]),
    fan = CORALS[1],
    nets = paintLayers(
      dev,
      used(1)
        ? Array.from({ length: fan.data.variants }, (_, v) => fan.texture(v))
        : [new Strokes()],
      used(1) ? 2048 : 4,
      [0.8, 0, 0, 0],
    ),
    sampler = dev.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
      addressModeU: "repeat",
      addressModeV: "repeat",
      maxAnisotropy: 2,
    });
  let pipeline: GPURenderPipeline, group: GPUBindGroup;

  // buckets[kind][variant][level]
  const buckets: Bucket[][][] = CORALS.map((c, k) => {
    if (!used(k)) return [];
    const cap = inst.filter((o) => o.k === k).length + 1;
    return Array.from({ length: c.data.variants }, (_, v) =>
      LEVELS.map((level) => {
        const data = new Float32Array(c.mesh(v, level).v);
        return {
          mesh: { b: buf(dev, data, VB), n: data.length / STRIDE },
          d: new Float32Array(cap * ROW),
          b: dev.createBuffer({
            size: cap * ROW * 4,
            usage: VB | GPUBufferUsage.COPY_DST,
          }),
          n: 0,
        };
      }),
    );
  });
  // Nearest detail level first, so what is behind it fails the depth test early.
  const byLevel = LEVELS.flatMap((l) =>
    buckets.flatMap((k) => k.map((v) => v[l])),
  );

  // Morphs are found by the colour placement gave the coral.
  const morphs = CORALS.map(
    (c) => new Map(c.data.morphs.map((m, i) => [hex(m.polyp).join(), i])),
  );

  const rows = new Map<Growth, { row: Float32Array; variant: number }>();
  const makeRow = (o: Growth, variant: number, morph: number) => {
    const { data } = CORALS[o.k],
      m = data.morphs[morph],
      [sun, shade] = data.habitat.sunShade,
      size = o.s * (shade + (sun - shade) * o.l[1]),
      tint = 0.85 + 0.3 * hash(o.p, 2),
      warm = 0.85 + 0.3 * hash(o.p, 3),
      c = hex(m.polyp);
    const row = new Float32Array([
      ...o.p,
      size,
      ...o.u,
      o.y,
      c[0] * tint,
      c[1] * tint * warm,
      c[2] * tint,
      o.f,
      o.l[0],
      o.l[1],
      1,
      pack(m.trunk),
    ]);
    return { row, variant };
  };

  const push = (
    k: number,
    variant: number,
    level: number,
    row: Float32Array,
    fade: number,
  ) => {
    const b = buckets[k][variant][level];
    b.d.set(row, b.n * ROW);
    b.d[b.n * ROW + 14] = fade;
    b.n++;
  };
  /**
   * Chooses the level or, inside a crossfade band, two levels. The new one dithers in over the first half of
   * the band and only then does the old one dither out. One of them is always whole, so there is no
   * see-through speckle where their shapes differ.
   */
  const select = (
    k: number,
    variant: number,
    row: Float32Array,
    distance: number,
    drawn?: Drawn[],
  ) => {
    const put = (level: number, fade: number) => {
      push(k, variant, level, row, fade);
      drawn?.push({ level, fade });
    };
    let level = 0;
    for (const [a, b] of CORALS[k].data.lods) {
      if (distance >= b) level++;
      else {
        const f = (distance - a) / (b - a);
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

  let specimen: Specimen | undefined;
  if (shownKind >= 0) {
    const d = CORALS[shownKind].data;
    specimen = {
      o: {
        k: shownKind,
        p: [0, -12, 24],
        r: 0,
        s: shownKind ? 1.25 : 0.85,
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
    use(p, bind) {
      pipeline = p;
      group = bind(
        { buffer: globals },
        small.createView({ dimension: "2d-array" }),
        nets.createView({ dimension: "2d-array" }),
        sampler,
      );
    },
    begin() {
      for (const b of byLevel) b.n = 0;
    },
    add(o, distance) {
      let r = rows.get(o);
      if (!r) {
        const c = CORALS[o.k];
        rows.set(
          o,
          (r = makeRow(
            o,
            Math.floor(hash(o.p, 1) * c.data.variants),
            morphs[o.k].get(o.c.join()) ?? 0,
          )),
        );
      }
      select(o.k, r.variant, r.row, distance);
    },
    end(eye, F, t) {
      if (specimen) {
        const { o } = specimen,
          distance = o.s * (o.k ? 1.1 : 0.9) + 0.05;
        o.p = add(add(eye, F, distance), [0, -o.s * 0.36, 0]);
        // At angle 0 its front faces the eye: a fan is shown broadside.
        o.y = Math.atan2(F[2], -F[0]) + (specimen.angle ?? t * 0.3);
        o.f = specimen.still ? 0 : CORALS[o.k].data.sway;
        o.c = hex(CORALS[o.k].data.morphs[specimen.morph].polyp);
        const { row } = makeRow(o, specimen.variant, specimen.morph);
        // It is drawn at its set size and colour, not the ones its moving position would give.
        row[3] = o.s;
        row.set(o.c, 8);
        specimen.drawn = [];
        select(
          o.k,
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
      p.setPipeline(pipeline);
      p.setBindGroup(0, group);
      for (const b of byLevel)
        if (b.n) {
          p.setVertexBuffer(0, b.mesh.b);
          p.setVertexBuffer(1, b.b);
          p.draw(b.mesh.n, b.n);
        }
    },
  };
}
