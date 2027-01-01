// The colours of the growth, laid on the ground it stands on (surfaces.look "natural"). Each point of the mesh takes
// the colours of the corals round it, by how much of the rock they hide. From afar the small ones are lost in it, and
// nearer they grow out of it.
import type { Growth } from "../growth/place";

/** Side of the cubes the mesh's points are sorted into, m. */
const CELL = 0.6;
/** The least reach of a piece's colour: the mesh's points are about this far apart, m. */
const LEAST = 0.45;
/** How much of its own square a piece colours: more than it covers, for it stands up and is seen from the side. */
const COVERS = 0.8;
const SLOTS = 1 << 18;
/** A wreck's mesh has points far closer together than colours need: those of a cube this wide that face one way share one, m. */
const SHARED = 0.3;

const slot = (x: number, y: number, z: number): number =>
  (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) &
  (SLOTS - 1);

/** The points that share a colour: for each of the mesh's which it is, and the place and normal of each. */
function shared(V: Float32Array, all: number) {
  const size = 1 << Math.ceil(Math.log2(all * 2)),
    keys = new Float64Array(size),
    held = new Int32Array(size).fill(-1),
    of = new Int32Array(all),
    P = new Float32Array(all * 6);
  let n = 0;
  for (let i = 0; i < all; i++) {
    const o = i * 8,
      x = Math.floor(V[o] / SHARED) + 4096,
      y = Math.floor(V[o + 1] / SHARED) + 4096,
      z = Math.floor(V[o + 2] / SHARED) + 4096,
      // which way it faces: one of six
      a = V[o + 3],
      b = V[o + 4],
      c = V[o + 5],
      A = Math.abs(a),
      B = Math.abs(b),
      C = Math.abs(c),
      way =
        A >= B && A >= C
          ? a < 0
            ? 0
            : 1
          : B >= C
            ? b < 0
              ? 2
              : 3
            : c < 0
              ? 4
              : 5,
      key = ((x * 8192 + y) * 8192 + z) * 6 + way;
    let at =
      (Math.imul(x, 73856093) ^
        Math.imul(y, 19349663) ^
        Math.imul(z, 83492791) ^
        Math.imul(way, 50331653)) &
      (size - 1);
    while (held[at] >= 0 && keys[at] !== key) at = (at + 1) & (size - 1);
    if (held[at] < 0) {
      held[at] = n;
      keys[at] = key;
      P.set([V[o], V[o + 1], V[o + 2], a, b, c], n * 6);
      n++;
    }
    of[i] = held[at];
  }
  return { of, P, n };
}

/**
 * One number for each point of the mesh `V` (eight numbers a point, the normal from the fourth): red, green, blue
 * and cover, a byte each, the colours as square roots.
 */
export function coatOf(
  V: Float32Array,
  pieces: readonly Growth[],
): Uint32Array<ArrayBuffer> {
  const all = V.length / 8,
    { of, P, n } = shared(V, all),
    colours = new Uint32Array(n),
    sum = new Float32Array(n * 4),
    first = new Int32Array(SLOTS).fill(-1),
    after = new Int32Array(n),
    at = (x: number) => Math.floor(x / CELL);
  for (let i = 0; i < n; i++) {
    const s = slot(at(P[i * 6]), at(P[i * 6 + 1]), at(P[i * 6 + 2]));
    after[i] = first[s];
    first[s] = i;
  }
  for (const { p, s, u, own } of pieces) {
    if (!own) continue;
    const r = Math.max(LEAST, s * 0.5),
      near = 1 / (r * r),
      // what it hides, shared out over the disc its colour reaches
      amount = Math.min(3, (COVERS * s * s * 3) / (Math.PI * r * r)),
      // the top is seen most, the stem and the shade between less
      [red, green, blue] = [0, 1, 2].map(
        (k) => (own[0][k] * 0.65 + own[1][k] * 0.35) * 0.85,
      ),
      [x, y, z] = p;
    for (let a = at(x - r); a <= at(x + r); a++)
      for (let b = at(y - r); b <= at(y + r); b++)
        for (let c = at(z - r); c <= at(z + r); c++)
          for (let i = first[slot(a, b, c)]; i >= 0; i = after[i]) {
            const o = i * 6;
            const dx = P[o] - x,
              dy = P[o + 1] - y,
              dz = P[o + 2] - z,
              d = (dx * dx + dy * dy + dz * dz) * near;
            if (
              d >= 1 ||
              // not through a plate to its other side
              P[o + 3] * u[0] + P[o + 4] * u[1] + P[o + 5] * u[2] < 0 ||
              // another cube may share the slot
              at(P[o]) !== a ||
              at(P[o + 1]) !== b ||
              at(P[o + 2]) !== c
            )
              continue;
            const w = amount * (1 - d) * (1 - d),
              q = i * 4;
            sum[q] += red * w;
            sum[q + 1] += green * w;
            sum[q + 2] += blue * w;
            sum[q + 3] += w;
          }
  }
  const byte = (v: number) => Math.round(Math.min(1, v) * 255);
  for (let i = 0; i < n; i++) {
    const w = sum[i * 4 + 3];
    if (w <= 0) continue;
    colours[i] =
      (byte(Math.sqrt(sum[i * 4] / w)) |
        (byte(Math.sqrt(sum[i * 4 + 1] / w)) << 8) |
        (byte(Math.sqrt(sum[i * 4 + 2] / w)) << 16) |
        (byte(1 - Math.exp(-w)) << 24)) >>>
      0;
  }
  const out = new Uint32Array(all);
  for (let i = 0; i < all; i++) out[i] = colours[of[i]];
  return out;
}
