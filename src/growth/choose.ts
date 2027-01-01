// The growth that the graphics card goes through by itself: which pieces are in the picture, and at which levels of
// detail. The page only says where the eye is, and keeps the shade on each piece up to date as the sun moves.
import { edgeFade, growthFade, growthKeep } from "../app/quality";
import { hypot2, hypot3 } from "../maths/hypot";
import type { Vec } from "../maths/types";
import { buf, ST, VB } from "../render/gpu";
import type { Growth } from "./place";
import { drawnAt } from "./seated";

/** Floats to an instance row, and to a piece as the card holds it. */
const ROW = 20,
  PIECE = 32;
/** The numbers of an indexed draw. One without an index has four, and leaves the last alone. */
const DRAW = 5;
/** The levels of detail of every shape here. */
const LEVELS = 5;
/** As far as a piece is drawn that has no end of its own, m. */
const ENDLESS = 1e9;
/** How many pieces are shaded afresh in one frame after the sun has moved: of those in view, and of the rest. */
const IN_VIEW = 400,
  OUT_OF_VIEW = 100;

/** The picture's edges: a piece wholly past one of them is not sent to the card. */
export interface PictureEdges {
  eye: Vec;
  F: Vec;
  Rt: Vec;
  U: Vec;
  /** Half the picture's height one metre ahead, and its width to its height. */
  tn: number;
  asp: number;
}

/** Whether a ball lies wholly outside the picture. */
export function unseen(
  v: PictureEdges,
  p: ArrayLike<number>,
  r: number,
): boolean {
  const x = p[0] - v.eye[0],
    y = p[1] - v.eye[1],
    z = p[2] - v.eye[2],
    ahead = x * v.F[0] + y * v.F[1] + z * v.F[2];
  if (ahead < -r) return true;
  const outside = (side: Vec, half: number) =>
    Math.abs(x * side[0] + y * side[1] + z * side[2]) - ahead * half >
    r * hypot2(1, half);
  return outside(v.Rt, v.tn * v.asp) || outside(v.U, v.tn);
}

/** How far a piece's moving corners can be from its point: the shaders bend, lump and stir them. */
export const room = (size: number, ext: number, sway: number): number =>
  size * (1.3 * ext + 0.3 + 4 * sway * ext * ext) + 0.3;

/** What decides which pieces are drawn in a frame. */
export interface Sight extends PictureEdges {
  /** The eye and the way it looks without the magnifying lens: these settle which pieces are drawn. */
  from: Vec;
  look: Vec;
  /** The least cosine between the way it looks and a piece more than 3 m off. */
  cone: number;
  /** No piece is drawn farther off than this, m. */
  far: number;
  /** The quality settings: shares of the distance and of the pieces, and how much sooner a lighter level comes. */
  growthFar: number;
  density: number;
  lodBias: number;
  /** How many times larger things are drawn than without the lens, and whether it is up at all. */
  zoom: number;
  zoomed: boolean;
  /** What the magnified view looks at. The pieces by it are left to the page. */
  patch: Vec | null;
}

/** The sun as the growth's shade follows it. */
export interface SunNow {
  /** Goes up each time the sun has moved. */
  moved: number;
  /** Where the sun is. Undefined while the shade worked out at load holds. */
  dir: Vec | undefined;
  /** Shades all that is in view at once. */
  immediate: boolean;
  /** How much of a change of shade is made in one frame. */
  ease: number;
}

/** One shape of one species, at all its levels. */
export interface ChosenKind {
  sp: number;
  /** How many pieces have it. */
  pieces: number;
  /** How far its corners reach, in units of a piece's size. */
  ext: number;
  /** Where its own first and second level end, m. */
  lods: readonly (readonly [number, number])[];
  /** Corners to draw at each level. */
  counts: number[];
}

export interface ChooserOptions {
  pieces: Growth[];
  /** The shapes, and which each piece has. */
  kinds: ChosenKind[];
  kindOf: (i: number) => number;
  /** A piece's instance row. */
  row: (i: number) => ArrayLike<number>;
  shadow?: (p: Vec, dir: Vec) => number;
}

export interface Chooser {
  /** Chooses this frame's pieces, in a pass that comes before the one that draws them. */
  choose(
    pass: GPUComputePassEncoder,
    sight: Sight,
    open: number[],
    sun: SunNow,
  ): void;
  /** Gives it its pipeline. Called once the pieces have been seated. */
  use(pipeline: GPUComputePipeline): void;
  /** Sets the rows that were chosen of a shape at a level, as the second vertex buffer, and draws them. */
  draw(
    p: GPURenderPassEncoder,
    kind: number,
    level: number,
    indexed: boolean,
  ): void;
  /** Whether a piece is within the distance and the cone that the last frame drew. */
  reached(i: number): boolean;
  /**
   * How many of each shape the last frame drew at each level, by the page's own reckoning: for the quality readings.
   * `levelsOf` says which levels a piece of a size is drawn at from so far.
   */
  tally(
    levelsOf: (kind: number, size: number, distance: number) => number[],
  ): number[][];
  /** The same, as the card counted them. For the tests. */
  counted(): Promise<number[][]>;
  /** Pieces in the last frame's view that are still shaded for where the sun was, and those still changing. */
  shade(): { total: number; pending: number; settling: number };
}

export function createChooser(dev: GPUDevice, o: ChooserOptions): Chooser {
  const { pieces, kinds } = o,
    n = pieces.length;
  // where each stands, how far off it is last drawn and its size, side by side: the page goes through them by these
  const spots = new Float32Array(n * 5),
    baked = new Float32Array(n),
    sway = new Float32Array(n),
    sizes = new Float32Array(n);
  // let go of once the card has it
  let given = new Float32Array(n * PIECE);
  const numbers = new Uint32Array(given.buffer, 0, n ? undefined : 0);
  pieces.forEach((p, i) => {
    const at = i * PIECE,
      row = o.row(i),
      within = p.within ?? (p.k === 5 ? 17 : ENDLESS);
    given.set(row, at);
    given[at + 23] = within;
    given[at + 27] = growthKeep(p.p);
    numbers[at + 28] = o.kindOf(i);
    given[at + 29] = p.s;
    spots.set(p.p, i * 5);
    spots[i * 5 + 3] = within;
    spots[i * 5 + 4] = p.s;
    baked[i] = row[13];
    sway[i] = row[11];
    sizes[i] = row[3];
  });
  const shade = baked.slice(),
    wanted = baked.slice(),
    /** Which of the sun's moves each was last shaded for. */
    shadedAt = new Int32Array(n).fill(-1),
    pieceBuf = dev.createBuffer({
      size: given.byteLength,
      usage: ST | GPUBufferUsage.COPY_DST,
    }),
    shadeBuf = buf(dev, shade, ST),
    sightData = new Float32Array(32),
    sightBuf = buf(dev, sightData, GPUBufferUsage.UNIFORM),
    openBuf = dev.createBuffer({
      size: 4 * Math.max(4, ...kinds.map((k) => k.sp + 1)),
      usage: ST | GPUBufferUsage.COPY_DST,
    });

  // every shape has room for all its pieces at each level
  const table = new Uint32Array(kinds.length * 12),
    tableF = new Float32Array(table.buffer),
    draws = new Uint32Array(kinds.length * LEVELS * DRAW),
    firsts: number[] = [];
  let rowCount = 0;
  kinds.forEach((k, j) => {
    table.set([j * LEVELS, k.pieces, rowCount, k.sp], j * 12);
    tableF.set([...k.lods[0], ...k.lods[1], k.ext], j * 12 + 4);
    k.counts.forEach((c, l) => (draws[(j * LEVELS + l) * DRAW] = c));
    firsts.push(rowCount);
    rowCount += k.pieces * LEVELS;
  });
  const tableBuf = buf(dev, table, ST),
    drawBuf = buf(
      dev,
      draws,
      ST | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_SRC,
    ),
    rowBuf = dev.createBuffer({ size: rowCount * ROW * 4, usage: ST | VB });

  let pipeline: GPUComputePipeline, group: GPUBindGroup;
  let last: Sight | undefined;
  let sunNow: SunNow | undefined;
  /** All are shaded for the sun's last move up to this one, or for the shade worked out at load. */
  let doneFor = -1,
    plain = true;
  let settling: number[] = [];
  const changing = new Uint8Array(n);
  const settle = (i: number) => {
    if (!changing[i]) settling.push(i);
    changing[i] = 1;
  };

  const reached = (i: number, v: Sight): boolean => {
    const a = i * 5,
      x = spots[a] - v.from[0],
      y = spots[a + 1] - v.from[1],
      z = spots[a + 2] - v.from[2],
      end = Math.min(v.far, spots[a + 3] * v.growthFar),
      d2 = x * x + y * y + z * z;
    if (d2 > end * end) return false;
    const L = Math.sqrt(d2);
    return (
      (L <= 3 ||
        (x * v.look[0] + y * v.look[1] + z * v.look[2]) / L >= v.cone) &&
      L >= 0.2 + spots[a + 4] * 0.15
    );
  };

  const shadeOf = (i: number, dir: Vec): number => {
    const { p, u } = pieces[i];
    return o.shadow!(
      [p[0] + u[0] * 0.35, p[1] + u[1] * 0.35, p[2] + u[2] * 0.35],
      dir,
    );
  };

  /** Brings the shade up to date: the nearest in view first, then the rest, a few in each frame. */
  const follow = (v: Sight, sun: SunNow) => {
    if (!o.shadow) return;
    let changed = false;
    if (!sun.dir) {
      if (!plain) {
        for (let i = 0; i < n; i++) {
          wanted[i] = baked[i];
          shadedAt[i] = -1;
          settle(i);
        }
      }
      plain = true;
      doneFor = -1;
    } else if (doneFor !== sun.moved) {
      plain = false;
      // how many wait at each half metre from the eye, in view and out of it
      const bins = new Uint32Array(128),
        waiting: number[] = [],
        bin: number[] = [];
      for (let i = 0; i < n; i++) {
        if (shadedAt[i] === sun.moved) continue;
        const a = i * 5,
          b =
            Math.min(
              63,
              Math.floor(
                2 *
                  hypot3(
                    spots[a] - v.from[0],
                    spots[a + 1] - v.from[1],
                    spots[a + 2] - v.from[2],
                  ),
              ),
            ) + (reached(i, v) ? 0 : 64);
        bins[b]++;
        waiting.push(i);
        bin.push(b);
      }
      const upTo = (from: number, most: number): number => {
        let b = from,
          sum = 0;
        while (b < from + 64 && sum < most) sum += bins[b++];
        return b;
      };
      const near = sun.immediate ? 64 : upTo(0, IN_VIEW),
        rest = upTo(64, OUT_OF_VIEW);
      let left = sun.immediate ? n : IN_VIEW,
        others = OUT_OF_VIEW;
      waiting.forEach((i, j) => {
        const seen = bin[j] < 64;
        if (
          seen ? bin[j] >= near || left-- <= 0 : bin[j] >= rest || others-- <= 0
        )
          return;
        wanted[i] = shadeOf(i, sun.dir!);
        shadedAt[i] = sun.moved;
        // what nobody sees needs no easing
        if (sun.immediate || !seen) {
          shade[i] = wanted[i];
          changed = true;
        } else settle(i);
        bins[bin[j]]--;
      });
      if (bins.every((b) => !b)) doneFor = sun.moved;
    }
    if (settling.length) {
      changed = true;
      settling = settling.filter((i) => {
        const d = wanted[i] - shade[i];
        if (Math.abs(d) > 0.005) {
          shade[i] += d * sun.ease;
          return true;
        }
        shade[i] = wanted[i];
        changing[i] = 0;
        return false;
      });
    }
    if (changed) dev.queue.writeBuffer(shadeBuf, 0, shade);
  };

  return {
    use(p) {
      // the fine shape of the rock moves each piece on it
      pieces.forEach(({ seat }, i) => {
        if (!seat) return;
        const at = i * PIECE + 20;
        for (let k = 0; k < 3; k++) {
          given[at + k] = seat[k];
          given[at + 4 + k] = seat[k + 4];
        }
      });
      dev.queue.writeBuffer(pieceBuf, 0, given);
      given = new Float32Array(0);
      pipeline = p;
      group = dev.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: [
          sightBuf,
          pieceBuf,
          tableBuf,
          openBuf,
          shadeBuf,
          drawBuf,
          rowBuf,
        ].map((buffer, binding) => ({ binding, resource: { buffer } })),
      });
    },
    choose(pass, v, open, sun) {
      follow(v, sun);
      last = v;
      sunNow = sun;
      sightData.set([
        ...v.from,
        v.asp,
        ...v.look,
        v.cone,
        ...v.eye,
        v.tn,
        ...v.F,
        v.far,
        ...v.Rt,
        v.growthFar,
        ...v.U,
        v.density,
        ...(v.patch ? [...v.patch, 1] : [0, 0, 0, 0]),
        v.lodBias,
        v.zoom,
        v.zoomed ? 1 : 0,
        n,
      ]);
      dev.queue.writeBuffer(sightBuf, 0, sightData);
      dev.queue.writeBuffer(
        openBuf,
        0,
        new Float32Array(open.slice(0, openBuf.size / 4)),
      );
      // the counts start again from nothing
      dev.queue.writeBuffer(drawBuf, 0, draws);
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(Math.ceil(n / 64));
    },
    draw(p, kind, level, indexed) {
      const { pieces: most } = kinds[kind],
        at = (kind * LEVELS + level) * DRAW * 4;
      p.setVertexBuffer(
        1,
        rowBuf,
        (firsts[kind] + level * most) * ROW * 4,
        most * ROW * 4,
      );
      if (indexed) p.drawIndexedIndirect(drawBuf, at);
      else p.drawIndirect(drawBuf, at);
    },
    reached: (i) => !!last && reached(i, last),
    tally(levelsOf) {
      const counts = kinds.map(() => new Array<number>(LEVELS).fill(0)),
        v = last;
      if (!v) return counts;
      for (let i = 0; i < n; i++) {
        if (!reached(i, v)) continue;
        const p = pieces[i].p,
          within = spots[i * 5 + 3],
          own = within * v.growthFar,
          end = Math.min(v.far, own),
          L = hypot3(p[0] - v.from[0], p[1] - v.from[1], p[2] - v.from[2]);
        if (
          v.patch &&
          hypot3(p[0] - v.patch[0], p[1] - v.patch[1], p[2] - v.patch[2]) <
            0.25 + pieces[i].s
        )
          continue;
        const share =
          edgeFade(L, end, v.growthFar) *
          (v.density >= 1 ? 1 : growthFade(growthKeep(p), v.density));
        if (share <= 0) continue;
        const near = v.zoomed
            ? hypot3(p[0] - v.eye[0], p[1] - v.eye[1], p[2] - v.eye[2])
            : L,
          size =
            sizes[i] *
            (within < ENDLESS ? Math.min(1, (1 - L / own) / 0.45) : 1),
          kind = o.kindOf(i);
        if (
          unseen(
            v,
            drawnAt(pieces[i], near, [0, 0, 0]),
            room(size, kinds[kind].ext, sway[i]),
          )
        )
          continue;
        for (const level of levelsOf(kind, size, (near / v.zoom) * v.lodBias))
          counts[kind][level]++;
      }
      return counts;
    },
    async counted() {
      const size = draws.byteLength,
        read = dev.createBuffer({
          size,
          usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
        });
      try {
        const en = dev.createCommandEncoder();
        en.copyBufferToBuffer(drawBuf, 0, read, 0, size);
        dev.queue.submit([en.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        const all = new Uint32Array(read.getMappedRange());
        return kinds.map((_, j) =>
          Array.from(
            { length: LEVELS },
            (_, l) => all[(j * LEVELS + l) * DRAW + 1],
          ),
        );
      } finally {
        read.destroy();
      }
    },
    shade() {
      let pending = 0;
      if (last && sunNow?.dir)
        for (let i = 0; i < n; i++)
          if (shadedAt[i] !== sunNow.moved && reached(i, last)) pending++;
      return { total: n, pending, settling: settling.length };
    },
  };
}
