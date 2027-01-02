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

  private key(x: number, y: number, z: number): number {
    // 29-bit V8 Smi key for coordinates within [-512..511, -256..255, -512..511] (avoids HeapNumber allocation).
    if (x >= -512 && x < 512 && y >= -256 && y < 256 && z >= -512 && z < 512)
      return (x + 512) | ((y + 256) << 10) | ((z + 512) << 19);
    return cubeKey(x, y, z);
  }

  add(p: number[], r: number): void {
    this.most = Math.max(this.most, r);
    const k = this.key(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])),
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
    const px = p[0],
      py = p[1],
      pz = p[2],
      far = Math.min(1, (this.most + r) * share + 1e-6),
      x0 = Math.floor(px - far),
      x1 = Math.floor(px + far),
      y0 = Math.floor(py - far),
      y1 = Math.floor(py + far),
      z0 = Math.floor(pz - far),
      z1 = Math.floor(pz + far),
      cubes = this.cubes,
      fast =
        x0 >= -512 &&
        x1 < 512 &&
        y0 >= -256 &&
        y1 < 256 &&
        z0 >= -512 &&
        z1 < 512;
    for (let z = z0; z <= z1; z++) {
      const zk = fast ? (z + 512) << 19 : 4096 * z + 2048;
      for (let y = y0; y <= y1; y++) {
        const yk = fast ? ((y + 256) << 10) | zk : 4096 * (y + zk) + 2048;
        for (let x = x0; x <= x1; x++) {
          const cube = cubes.get(fast ? (x + 512) | yk : x + yk);
          if (!cube) continue;
          for (let i = 0, n = cube.length; i < n; i += 4) {
            const dx = cube[i] - px,
              dy = cube[i + 1] - py,
              dz = cube[i + 2] - pz,
              room = (cube[i + 3] + r) * share;
            // Most are well clear, which their squares tell without a root.
            if (dx * dx + dy * dy + dz * dz > room * room * 1.000001) continue;
            if (length(dx, dy, dz) < room) return false;
          }
        }
      }
    }
    return true;
  }
}
