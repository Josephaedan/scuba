// The small animals of a dive: places them, moves those near the eye and draws them. Their meshes are built
// when the eye first comes near, so a dive spends nothing on them at load or from a distance.
import type { MacroSpecies } from "../fish/zoo";
import type { Fish } from "../fish/base";
import type { Growth } from "../growth/place";
import { namedStream } from "../maths/random";
import type { Vec3 } from "../maths/types";
import { add, cross, dot, len, norm, sub } from "../maths/vec";
import { buf, VB } from "../render/gpu";
import { buildNudibranch } from "./nudibranch";
import { buildShrimp } from "./shrimp";
import type { MacroMesh } from "./mesh";
import {
  onRim,
  placeMacro,
  type Ground,
  type MacroRockPlacement,
  type Perch,
} from "./place";
import { onPatch } from "./surface";

/** One small animal. The first fields are those of a fish's label. */
export interface MacroAnimal {
  n: string;
  s: string;
  o: number;
  F: { approximate: boolean };
  /** Where it is, and how long it is, m. */
  p: Vec3;
  z: number;
  /** It was chosen by ?fish= and is held before the camera. */
  show: boolean;
  species: MacroSpecies;
  /** Its number among all that ?fish= can show, after the fish. */
  id: number;
  up: Vec3;
  d: Vec3;
  home: Vec3;
  perch: Perch;
  patch?: Float32Array;
  rng: () => number;
  walk: number;
  stride: number;
  timer: number;
  turn: number;
  target?: Vec3;
  /** How visible: 1 near, 0 beyond its range. */
  fade: number;
}

interface Kind {
  species: MacroSpecies;
  animals: MacroAnimal[];
  /** Built when first wanted: the near mesh and the far one. */
  meshes: ({ v: GPUBuffer; i: GPUBuffer; n: number } | undefined)[];
  rows: Float32Array<ArrayBuffer>;
  buffer: GPUBuffer;
  counts: number[];
}

/** How far an animal of this length is drawn, and how far in full detail, m. */
export const drawRange = (size: number) => Math.min(7, size * 90);
export const nearRange = (size: number) => size * 28;
/** How far away one can be named: close enough that it is more than a speck. */
export const nameRange = (size: number) => Math.min(4, size * 45);

const build = (s: MacroSpecies, hi: boolean): MacroMesh =>
  s.entry.family === "nudibranch"
    ? buildNudibranch(s.entry.shape, hi)
    : buildShrimp(s.entry.shape, hi);

/** Letters only, as ?fish= is compared. */
const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

/**
 * Which small animal ?fish= asks for. A fish it could mean goes first, unless the words are a small animal's
 * whole ID.
 */
export function pickMacro(
  query: string,
  species: MacroSpecies[],
  fish: Fish[],
): MacroSpecies | undefined {
  const q = plain(query || "");
  if (!q || q === "all") return undefined;
  const has = (n: string) => plain(n).includes(q);
  const exact = species.find((s) => plain(s.key) === q);
  if (exact) return exact;
  const aFish = fish.some(
    (f) =>
      plain(f.key) === q ||
      has(f.name) ||
      has(f.key) ||
      has(f.constructor.name) ||
      has(Object.getPrototypeOf(f.constructor).name),
  );
  if (aFish) return undefined;
  return (
    species.find((s) => has(s.name) || has(s.key)) ??
    species.find((s) => has(s.entry.family))
  );
}

export interface MacroOptions {
  dev: GPUDevice;
  species: MacroSpecies[];
  ground: Ground & { growth: Growth[] };
  /** Optional second surface (the site's macro rock) and its selected species. */
  rock?: MacroRockPlacement;
  /** The one ?fish= shows alone, or all of them in turn. */
  shown?: MacroSpecies;
  all: boolean;
  /** The first number ?fish=all gives to a small animal: the number of fish. */
  firstId: number;
}

export function createMacro(o: MacroOptions) {
  const { dev } = o,
    perches = placeMacro(o.ground, o.species, o.rock);
  const allPerches = perches.flat();
  const reefIdx: number[] = [],
    rockIdx: number[] = [];
  allPerches.forEach((p, i) => (p.onRock ? rockIdx : reefIdx).push(i));
  const patches: (Float32Array | undefined)[] = new Array(allPerches.length);
  if (reefIdx.length) {
    const got = o.ground.surface.patches(
      reefIdx.map((i) => allPerches[i].p),
      0.8,
    );
    reefIdx.forEach((i, k) => (patches[i] = got[k]));
  }
  if (rockIdx.length && o.rock) {
    const got = o.rock.ground.surface.patches(
      rockIdx.map((i) => allPerches[i].p),
      0.6,
    );
    rockIdx.forEach((i, k) => (patches[i] = got[k]));
  }
  let nextPatch = 0;
  const animals: MacroAnimal[] = [];
  const make = (
    species: MacroSpecies,
    id: number,
    perch: Perch,
    k: number,
    show: boolean,
    patch?: Float32Array,
  ): MacroAnimal => {
    const rng = namedStream(`macro:${species.key}:${k}`),
      up = norm(perch.up),
      any: Vec3 = [rng() - 0.5, rng() - 0.5, rng() - 0.5],
      d = norm(add(any, up, -dot(any, up))),
      on = patch && !perch.rim ? onPatch(patch, perch.p, up) : undefined,
      p = on?.p ?? perch.p;
    return {
      n: species.name,
      s: species.sci,
      o: species.seen,
      F: { approximate: species.approximate },
      species,
      id,
      p,
      home: p,
      z: species.size * (show ? 1 : 0.85 + 0.3 * rng()),
      up: on?.n ?? up,
      d,
      perch,
      patch,
      rng,
      walk: rng() * 9,
      stride: 0,
      timer: rng() * 6,
      turn: 0,
      fade: show ? 1 : 0,
      show,
    };
  };
  const kinds: Kind[] = o.species.map((species, index) => {
    const own = perches[index].map((perch, k) =>
      make(species, o.firstId + index, perch, k, false, patches[nextPatch++]),
    );
    if (o.shown === species || o.all)
      own.push(
        make(
          species,
          o.firstId + index,
          { p: [0, 0, 0], up: [0, 1, 0] },
          99,
          true,
        ),
      );
    animals.push(...own);
    const rows = new Float32Array(own.length * 16);
    return {
      species,
      animals: own,
      meshes: [undefined, undefined],
      rows,
      buffer: dev.createBuffer({
        size: Math.max(64, rows.byteLength),
        usage: VB | GPUBufferUsage.COPY_DST,
      }),
      counts: [0, 0],
    };
  });

  /** One animal's next step. */
  function step(a: MacroAnimal, dt: number, eye: Vec3): void {
    const { movement, speed } = a.species.entry.behaviour,
      rim = a.perch.rim;
    a.timer -= dt;
    const project = (p: Vec3) =>
      (a.patch && onPatch(a.patch, p, a.up)) ?? { p, n: a.up };
    if (movement === "creep") {
      // wanders slowly, and comes back when it has strayed
      a.turn += (a.rng() - 0.5) * dt * 1.2 - a.turn * dt * 0.4;
      const home = sub(a.home, a.p),
        side = norm(cross(a.d, a.up));
      let d = add(a.d, side, a.turn * dt);
      if (len(home) > 0.12) d = add(d, norm(home), dt * 0.5);
      const next = project(add(a.p, norm(d), speed * dt));
      a.p = next.p;
      a.up = norm(add(a.up, sub(next.n, a.up), Math.min(1, dt * 2)));
      a.d = norm(add(d, a.up, -dot(d, a.up)));
      a.walk += (speed * dt) / a.z;
      a.stride = 1;
      return;
    }
    // stands and picks; now and then turns or takes a few quick steps
    const startled = len(sub(a.p, eye)) < 0.22 && !a.target;
    if (a.timer < 0 || (startled && a.timer < 4)) {
      a.timer = 2 + a.rng() * 7;
      const angle = a.rng() * 6.283,
        far = a.z * (0.3 + a.rng() * (startled ? 2.5 : 1.3));
      if (rim) rim.angle += (a.rng() - 0.5) * 0.9;
      const X = norm(
          cross(a.up, Math.abs(a.up[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]),
        ),
        Z = cross(X, a.up);
      a.target = rim
        ? onRim(rim).p
        : add(add(a.home, X, Math.cos(angle) * far), Z, Math.sin(angle) * far);
      a.turn = (a.rng() - 0.5) * 2.4;
    }
    if (a.target) {
      const to = sub(a.target, a.p),
        flat = add(to, a.up, -dot(to, a.up)),
        far = len(flat);
      if (far < 0.004) a.target = undefined;
      else {
        const move = Math.min(far, Math.max(speed, 0.03) * dt),
          next = rim
            ? { p: add(a.p, norm(to), move), n: onRim(rim).up }
            : project(add(a.p, norm(flat), move));
        // where the patch ends it can get no further
        if (!rim && len(sub(next.p, a.p)) < move * 0.2) a.target = undefined;
        a.p = next.p;
        a.up = norm(add(a.up, sub(next.n, a.up), Math.min(1, dt * 4)));
        a.walk += (move / a.z) * 1.2;
      }
    }
    a.stride += ((a.target ? 1 : 0) - a.stride) * Math.min(1, dt * 8);
    // it turns a little at a time, more often than it walks
    const side = norm(cross(a.d, a.up)),
      turn = a.turn * Math.min(1, dt * 1.5);
    a.turn -= turn;
    const d = add(a.d, side, turn);
    a.d = norm(add(d, a.up, -dot(d, a.up)));
  }

  /**
   * Moves those near the eye and writes what is to be drawn. `show` says which ?fish=all has in turn, and
   * `yaw` which way the camera looks.
   */
  function update(
    dt: number,
    t: number,
    eye: Vec3,
    F: number[],
    yaw: number,
    show: { id: number; ang: number | null },
    quality?: { far: number; hi: number },
  ): void {
    const farScale = quality?.far ?? 1;
    const hiScale = quality?.hi ?? 1;
    // one mesh to a frame, so that building them is never felt
    let budget = 1;
    for (const kind of kinds) {
      const size = kind.species.size,
        range = drawRange(size) * farScale,
        lists: MacroAnimal[][] = [[], []];
      for (const a of kind.animals) {
        if (a.show) {
          if (o.all && show.id !== a.id) {
            a.p = [0, 60, 0];
            continue;
          }
          const D: Vec3 = [Math.sin(yaw), 0, -Math.cos(yaw)],
            turn = show.ang ?? t * 0.35;
          // where the eye looks, so that it is in the crosshair and gets its label
          a.p = add(add(eye, F as Vec3, a.z * 1.9 + 0.1), [0, -a.z * 0.22, 0]);
          a.up = norm([-D[0] * 0.85, 1, -D[2] * 0.85]);
          const d: Vec3 = [Math.cos(yaw + turn), 0, Math.sin(yaw + turn)];
          a.d = norm(add(d, a.up, -dot(d, a.up)));
          a.fade = 1;
          lists[0].push(a);
          continue;
        }
        const v = sub(a.p, eye),
          L = len(v);
        a.fade = L < range ? Math.min(1, (range - L) / (range * 0.15)) : 0;
        if (!a.fade) continue;
        step(a, dt, eye);
        if (L > a.z * 3 && dot(v, F as Vec3) / L < 0.3) continue;
        lists[L < nearRange(a.z) * hiScale ? 0 : 1].push(a);
      }
      for (const level of [0, 1]) {
        let list = lists[level];
        if (list.length && !kind.meshes[level] && budget) {
          budget--;
          const m = build(kind.species, level === 0);
          kind.meshes[level] = {
            v: buf(dev, new Float32Array(m.vertices), VB),
            i: buf(dev, m.indices, GPUBufferUsage.INDEX),
            n: m.indices.length,
          };
        }
        // until its own is built, one borrows the other mesh
        if (list.length && !kind.meshes[level]) {
          lists[1 - level].push(...list);
          list = [];
        }
        lists[level] = list;
      }
      let at = 0;
      for (const level of [0, 1]) {
        const list = kind.meshes[level] ? lists[level] : [];
        for (const a of list) {
          kind.rows.set(
            [
              ...a.p,
              a.z,
              ...a.d,
              a.walk,
              ...a.up,
              a.stride,
              (a.id * 0.37 + a.home[0] * 3.1) % 1,
              a.fade,
              kind.species.entry.family === "shrimp" ? bob(kind.species) : 0,
              // one shown in open water has no rock below it to shade
              a.show ? 0 : 1,
            ],
            at * 16,
          );
          at++;
        }
        kind.counts[level] = list.length;
      }
      if (at) dev.queue.writeBuffer(kind.buffer, 0, kind.rows, 0, at * 16);
    }
  }

  /** Small shrimps of anemones never stop rocking. */
  const bob = (s: MacroSpecies) => (s.entry.habitat === "anemone" ? 1 : 0.2);

  let pipes: { body: GPURenderPipeline; shade: GPURenderPipeline } | undefined,
    groups: [GPUBindGroup, GPUBindGroup] | undefined;

  return {
    animals,
    kinds,
    update,
    /** `bind` makes the bind group of a pipeline that reads the globals and the terrain. */
    use(
      p: { body: GPURenderPipeline; shade: GPURenderPipeline },
      bodyGroup: GPUBindGroup,
      globals: GPUBuffer,
    ): void {
      pipes = p;
      groups = [
        bodyGroup,
        dev.createBindGroup({
          layout: p.shade.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: { buffer: globals } }],
        }),
      ];
    },
    /** The animals, drawn before the rock. */
    draw(pass: GPURenderPassEncoder): void {
      for (const kind of kinds) {
        let at = 0;
        for (const level of [0, 1]) {
          const n = kind.counts[level],
            m = kind.meshes[level];
          if (n && m && pipes && groups) {
            pass.setPipeline(pipes.body);
            pass.setBindGroup(0, groups[0]);
            pass.setVertexBuffer(0, m.v);
            pass.setVertexBuffer(1, kind.buffer);
            pass.setIndexBuffer(m.i, "uint32");
            pass.drawIndexed(m.n, n, 0, 0, at);
          }
          at += n;
        }
      }
    },
    /** The shade under them, drawn after the rock. */
    drawShade(pass: GPURenderPassEncoder): void {
      for (const kind of kinds) {
        const n = kind.counts[0] + kind.counts[1];
        if (!n || !pipes || !groups) continue;
        pass.setPipeline(pipes.shade);
        pass.setBindGroup(0, groups[1]);
        pass.setVertexBuffer(0, kind.buffer);
        pass.draw(6, n);
      }
    },
  };
}

export type Macro = ReturnType<typeof createMacro>;
