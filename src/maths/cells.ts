// Things by where they are: a grid of cubes a metre wide.

/** One number for the cube of (x, y, z). Millions of these are asked for, too many to build text for. */
export const cubeKey = (x: number, y: number, z: number): number =>
  Math.floor(x) + 2048 + 4096 * (Math.floor(y) + 2048 + 4096 * Math.floor(z));

/** Round things already placed, to ask whether another has room. */
export class Crowd {
  /** Four numbers for each thing, by cube: x, y, z and radius. */
  private readonly cubes = new Map<number, number[]>();

  /** The largest radius there is. */
  private most = 0;

  add(p: number[], r: number): void {
    this.most = Math.max(this.most, r);
    const k = cubeKey(p[0], p[1], p[2]),
      cube = this.cubes.get(k);
    if (cube) cube.push(p[0], p[1], p[2], r);
    else this.cubes.set(k, [p[0], p[1], p[2], r]);
  }

  /**
   * True where nothing in the cubes round p is nearer to it than `share` of the two radii together. `length`
   * measures how far apart two things are: which one is used decides the last bit, and so the reef.
   */
  clear(
    p: number[],
    r: number,
    share: number,
    length: (x: number, y: number, z: number) => number,
  ): boolean {
    // Only the cubes that anything near enough can be in: the next ones on each side at most.
    const far = Math.min(1, (this.most + r) * share + 1e-6),
      x1 = p[0] + far,
      y1 = p[1] + far,
      z1 = p[2] + far;
    for (let x = Math.floor(p[0] - far); x <= x1; x++)
      for (let y = Math.floor(p[1] - far); y <= y1; y++)
        for (let z = Math.floor(p[2] - far); z <= z1; z++) {
          const cube = this.cubes.get(cubeKey(x, y, z));
          if (!cube) continue;
          for (let i = 0; i < cube.length; i += 4) {
            const dx = cube[i] - p[0],
              dy = cube[i + 1] - p[1],
              dz = cube[i + 2] - p[2],
              room = (cube[i + 3] + r) * share;
            // Most are well clear, which their squares tell without a root.
            if (dx * dx + dy * dy + dz * dz > room * room * 1.000001) continue;
            if (length(dx, dy, dz) < room) return false;
          }
        }
    return true;
  }
}
