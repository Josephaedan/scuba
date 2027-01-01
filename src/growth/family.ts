// What the reef families share: the base class, and the lumpy crust several of them stand on.
import type { Vec3 } from "../maths/types";
import { REEF_STRIDE, ReefMesh, SKIN, type Skin } from "./builder";
import type { ReefData } from "./reefspecies";
import { rng, type Rng } from "./rng";

export type Level = 0 | 1 | 2;

/**
 * A family builds the meshes of its species. The shape of a variant comes from its own seeded generator and is
 * the same at every detail level, so the levels line up.
 */
export abstract class ReefFamily {
  constructor(readonly data: ReefData) {}

  get family(): string {
    return this.data.family;
  }

  /**
   * `close` asks for the shape the magnified view draws in place of level 0: the same layout, drawn finer. Only
   * families whose level 0 does not hold up that near build anything else for it.
   */
  mesh(
    variant: number,
    level: Level,
    close = false,
    natural = false,
  ): ReefMesh {
    const m = new ReefMesh();
    this.build(
      m,
      rng(`${this.data.seed}/${variant}`),
      level,
      variant,
      close,
      natural,
    );
    // A species drawn larger than its piece's size is built larger, so the size on each piece stays as placed.
    const { scale } = this.data;
    for (let i = 0; scale !== 1 && i < m.v.length; i += REEF_STRIDE)
      for (const k of [0, 1, 2, 10, 11, 12]) m.v[i + k] *= scale;
    if (scale !== 1)
      for (const p of m.marks) for (const k of [0, 1, 2]) p[k] *= scale;
    return m;
  }

  protected abstract build(
    m: ReefMesh,
    R: Rng,
    level: Level,
    variant: number,
    close: boolean,
    /** For a site with the natural look (surfaces.look). */
    natural: boolean,
  ): void;
}

/** A few broad waves round a circle, about 0: an irregular outline. */
export function ragged(R: Rng): (a: number) => number {
  const p = [R.range(0, 6.3), R.range(0, 6.3), R.range(0, 6.3)];
  return (a) =>
    0.5 * Math.sin(a * 2 + p[0]) +
    0.3 * Math.sin(a * 5 + p[1]) +
    0.2 * Math.sin(a * 9 + p[2]);
}

/** Smooth bumps over a plane, about 0. */
export function lumps(R: Rng, f: number): (x: number, z: number) => number {
  const p = [
    R.range(0, 6.3),
    R.range(0, 6.3),
    R.range(0, 6.3),
    R.range(0, 6.3),
  ];
  return (x, z) =>
    0.5 * Math.sin(x * f + p[0]) * Math.sin(z * f + p[1]) +
    0.5 *
      Math.sin((x + z) * f * 1.9 + p[2]) *
      Math.sin((x - z) * f * 1.7 + p[3]);
}

export interface Crust {
  /** Height of its surface over a point, and how far that point is in from the edge (0 to 1). */
  at(a: number, t: number): Vec3;
}

/**
 * A low, ragged crust whose edge dips below its base, so that it meets curved rock without a gap. `uv.y` is 0
 * at the edge and 1 in the middle.
 */
export function crust(
  m: ReefMesh,
  R: Rng,
  level: Level,
  part: Skin,
  radius: number,
  height: number,
  lumpiness: number,
): Crust {
  const edge = ragged(R),
    bump = lumps(R, 17),
    at = (a: number, t: number): Vec3 => {
      // t runs from the edge (0) to the middle (1)
      // a ragged outline, with smaller bites out of it
      const r =
          radius *
          (1 - t) *
          (1 + (0.32 * edge(a) + 0.09 * edge(a * 2.6)) * (1 - t)),
        x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      return [
        x,
        height * (1 - (1 - t) ** 2) +
          lumpiness * bump(x, z) * Math.min(1, t * 3) -
          0.07 * (1 - t) ** 3,
        z,
      ];
    };
  const [nu, nv] = [
    // fine enough that the lumps and the ragged edge do not show as flat faces
    [64, 14],
    [36, 7],
    [9, 2],
  ][level];
  m.surface(
    nu,
    nv,
    (u, v) => at(u * Math.PI * 2, v),
    (_, v, p) => ({
      part,
      shade: 0.75 + 0.3 * v + (part === SKIN.mat ? 0 : p[1]),
    }),
    {
      wrap: true,
      flip: true,
      // Sheets of coral and sponge thin out into the rock. The shader knows them by a uv.y below 0: -1 at the
      // edge to -2 in the middle.
      uv:
        part === SKIN.stony || part === SKIN.sponge
          ? (u, v) => [u, -1 - v]
          : undefined,
    },
  );
  return { at };
}
