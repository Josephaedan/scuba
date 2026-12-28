// Population: places every solitary fish at load, handles ?fish=, and builds the per-species GPU buffers.
import { add, dot, norm } from "../maths/vec";
import { R, drawingFrom, namedStream } from "../maths/random";
import { findSpots, sandSpot, shelterSpot } from "./spots";
import { rr } from "../maths/util";
import { drawLength } from "./size";
import { buf, ST, VB } from "../render/gpu";
import type { Growth, SurfacePoint } from "../growth/place";
import type { Fish } from "../fish/base";
import type { Behaviour, Path } from "../fish/types";
import type { IndividualSchedule } from "./schedule";

/** One fish, or the one shown alone by ?fish=. Fields keep the prototype's names. */
export interface Individual {
  F: Fish;
  n: string;
  s: string;
  o: number;
  z: number;
  /** How it behaves. "show" is the fish shown alone by ?fish=. */
  b: Behaviour | "show";
  v: number;
  p: number[];
  h: number[];
  d: number[];
  t: number[];
  A?: Growth;
  an?: number;
  path?: Path;
  ph: number;
  to: number;
  tint: number;
  sd: number;
  bend: number;
  inf: number;
  q?: number[];
  sp?: number;
  /** The way up of an animal that stands on the rock. */
  up?: number[];
  /** Its own random stream. Without one it draws from the shared stream. */
  rng?: () => number;
  /** Month and time-slot schedule state, attached by initSchedule. */
  sched?: IndividualSchedule;
  act?: () => void;
}

/** The torch-shown species controls. Read by the swimming code and the window hook. */
export interface Show {
  ang: number | null;
  puff: number;
  d: number;
  /** How far a big ocean animal is tipped to show its back (radians), or its belly when negative. */
  tip?: number;
  /** A bend to hold, [head, tail] in radians, to see how it looks in a turn. */
  turn?: [number, number];
  id: number;
}

/** The species' individuals, the GPU buffers they are drawn from, and the ?fish= state. */
export interface Group {
  F: Fish;
  l: Individual[];
  d: Float32Array;
  b: GPUBuffer;
  hi: GPUBuffer;
  lo: GPUBuffer;
  nh: number;
  nl: number;
  /** Bind groups for the flock draw, set by run.ts once the buffers exist. */
  gh?: GPUBindGroup;
  gl?: GPUBindGroup;
}

export interface Population {
  indiv: Individual[];
  groups: Group[];
  FB: { b: GPUBuffer; n: number }[][];
  sq: string;
  show: Show;
}

/** Places every fish, then the species chosen by ?fish=. Draws from the random stream in this order. */
export function populate(
  dev: GPUDevice,
  vtx: () => SurfacePoint,
  inst: Growth[],
  field: {
    floorHeight: (x: number, z: number) => number;
    distance: (p: number[]) => number;
  },
  fishParam: string,
  zoo: Fish[],
  /** The near and the far mesh of each species. */
  meshes: [Float32Array, Float32Array][],
): Population {
  const floorY = field.floorHeight,
    anem = inst.filter((o) => o.k === 2),
    indiv: Individual[] = [];
  let spots: ReturnType<typeof findSpots> | undefined;
  // The first animals come from the shared stream. Each later species draws from a stream of its own.
  for (const Fi of zoo)
    if (Fi.life.school === undefined) {
      const life = Fi.life;
      const rng = Fi.own ? namedStream(Fi.key) : undefined;
      drawingFrom(rng, () => {
        const { n: q, size: z, v, b } = life;
        // Only spots in the species' depth range. A site whose rock has none takes any.
        const inRange = (y: number) =>
          !Fi.depths || (-y >= Fi.depths.shallow && -y <= Fi.depths.deep);
        // A site with no anemones has no anemonefish.
        for (let i = 0; i < q && (b !== "anem" || anem.length); i++) {
          let a: number[],
            h: number[],
            d = norm([rr(-1, 1), 0, rr(-1, 1)]),
            A: Growth | undefined,
            up: number[] | undefined,
            size: number | undefined,
            an = 0;
          if (b === "anem") {
            // a later species picks from its own stream, so that its place in the list does not move it
            A =
              anem[
                (Fi.own ? Math.floor(R() * anem.length) : i * 3 + Fi.id * 5) %
                  anem.length
              ];
            a = add(A.p, A.u, 0.45 * A.s);
            h = a;
          } else if (life.b === "cruise") {
            an = 3.9 + (i / q) * 6.283;
            a = add(life.path.c, [
              Math.cos(an) * life.path.r[0],
              0,
              Math.sin(an) * life.path.r[1],
            ]);
            h = a;
            d = [-Math.sin(an), 0, Math.cos(an)];
          } else if ((b === "rest" || b === "crawl") && Fi.onSand) {
            size = drawLength(z);
            const w = sandSpot(vtx, field, size, inRange);
            a = w.p;
            up = w.n;
            d = norm(add(d, up, -dot(d, up)));
            h = a;
          } else if ((b === "rest" || b === "crawl") && Fi.shelter) {
            size = drawLength(z);
            const w = shelterSpot(vtx, field, size, inRange);
            a = w.p;
            up = w.n;
            // looking out of its hole
            d = norm(add(w.face, up, -dot(w.face, up)));
            h = a;
          } else if (b === "rest" || b === "crawl") {
            spots ??= findSpots(vtx, inst, floorY);
            // the spot depends on the size, so this animal's is drawn first
            size = drawLength(z);
            const w = spots(size, Fi.sit === 0, inRange);
            a = add(w.p, w.n, Fi.sit * size);
            up = w.n;
            // facing any way along the slope
            d = norm(add(d, up, -dot(d, up)));
            h = a;
          } else {
            let w: SurfacePoint,
              t = 0;
            do {
              w = vtx();
              t++;
            } while (
              t < 4000 &&
              (w.p[1] - floorY(w.p[0], w.p[2]) < 1.5 ||
                w.p[1] > -7 ||
                (t < 2000 && !inRange(w.p[1])) ||
                (b === "perch" && Math.abs(w.n[1]) > 0.6) ||
                (b === "hover" && w.n[1] > 0.5) ||
                // a jelly hangs in open water
                (Fi.openWater && field.distance(add(w.p, w.n, 1.4)) < 0.6))
            );
            a = add(
              w.p,
              w.n,
              b === "perch" ? -0.02 - Fi.sink * z : b === "hover" ? 0.8 : 1.4,
            );
            if (b === "perch") d = norm(add(w.n, [0, 0.35, 0]));
            h = a;
          }
          indiv.push({
            F: Fi,
            n: Fi.name,
            s: Fi.sci,
            o: Fi.seen,
            z: size ?? drawLength(z),
            b,
            v,
            p: a,
            h,
            d,
            t: a,
            A,
            an,
            up,
            rng,
            path: life.b === "cruise" ? life.path : undefined,
            ph: R() * 9,
            // a ray lies a while before it first moves, each its own time
            to: Fi.onSand ? 8 + ((i * 7.3 + Fi.id * 3.1) % 20) : 0,
            tint: rr(0.88, 1.1),
            sd: R() * 6,
            bend: 0,
            inf: 0,
          });
        }
      });
    }

  // ?fish=clown shows one species side on, slowly turning. ?fish=all shows every species.
  const sq = (fishParam || "").toLowerCase().replace(/[^a-z]/g, "");
  const has = (n: string) =>
    n
      .toLowerCase()
      .replace(/[^a-z]/g, "")
      .includes(sq);
  // By exact ID, then part of a name or ID, then by family class.
  const one =
    sq &&
    (zoo.find((f) => f.key.replace(/[^a-z]/g, "") === sq) ||
      zoo.find((f) => has(f.name) || has(f.key)) ||
      zoo.find((f) => has(f.constructor.name)) ||
      zoo.find((f) => has(Object.getPrototypeOf(f.constructor).name)));
  const show: Show = { ang: null, puff: 0, d: 1.15, id: 0 };
  for (const sf of sq === "all" ? zoo : sq ? zoo.filter((f) => f === one) : [])
    indiv.push({
      F: sf,
      n: sf.name,
      s: sf.sci,
      o: sf.seen,
      z: sf.life.size,
      b: "show",
      v: 0,
      p: [0, -12, 24],
      h: [0, 0, 0],
      d: [1, 0, 0],
      t: [0, 0, 0],
      ph: 0,
      to: 0,
      tint: 1,
      sd: 0,
      bend: 0,
      inf: 0,
    });

  // One group per species: its individuals, and the GPU buffers they are drawn from.
  const byF = new Map<Fish, Individual[]>();
  for (const f of indiv) {
    if (!byF.has(f.F)) byF.set(f.F, []);
    byF.get(f.F)!.push(f);
  }
  const groups = [...byF].map(([F, l]) => {
    const mk = (n: number) =>
      dev.createBuffer({ size: n, usage: ST | GPUBufferUsage.COPY_DST });
    return {
      F,
      l,
      d: new Float32Array(l.length * 16),
      b: mk(l.length * 64),
      hi: mk(l.length * 4),
      lo: mk(l.length * 4),
      nh: 0,
      nl: 0,
    };
  });
  const FB = meshes.map((near) =>
    near.map((v) => ({ b: buf(dev, v, VB), n: v.length / 10 })),
  );
  return { indiv, groups, FB, sq, show };
}
