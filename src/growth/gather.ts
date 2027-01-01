// PROTOTYPE (#144), direction E: small growth gathered into clumps, with bare runs between, in place of an even
// scatter. Pieces in the bare runs are left out; those in the clumps are larger. Large corals stay as they are.
import { look } from "../shaders/looks";

const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const ease = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z),
    u = ease(x - i), v = ease(y - j), w = ease(z - k),
    row = (b: number, c: number) => mix(hash(i, j + b, k + c), hash(i + 1, j + b, k + c), u);
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w);
}

export function gathered<T extends { p: number[]; s: number }>(pieces: T[], overgrown = 0): T[] {
  if (look !== "gathered") return pieces;
  const out: T[] = [],
    // a wreck long grown over keeps most of its cover
    bare = 0.54 - 0.14 * Math.max(0, (overgrown - 0.82) / 0.1);
  for (const o of pieces) {
    const [x, y, z] = o.p,
      n = noise(x * 0.42 + 3, y * 0.6, z * 0.42) * 0.7 + noise(x * 1.1, y * 1.1 + 9, z * 1.1) * 0.3;
    if (o.s > 0.9) out.push(o);
    else if (n > bare) out.push({ ...o, s: o.s * 1.3 });
  }
  console.log(`gathered ${out.length} of ${pieces.length} pieces`);
  return out;
}
