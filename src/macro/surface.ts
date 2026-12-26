// The surface a small animal stands on, as triangles. The reef's mesh is one; the macro rock will be another:
// anything that can give points and the triangles round them can hold animals.
import { hypot3 } from "../maths/hypot";
import type { Vec3 } from "../maths/types";
import { add, cross, dot, len, norm, sub } from "../maths/vec";

export interface Point {
  p: Vec3;
  n: Vec3;
  /** How much sunlight reaches it, 0 to 1. */
  light: number;
}

export interface Surface {
  /** A point of it, chosen by `r`, a number from 0 to 1. */
  point(r: number): Point;
  /** For each place, the triangles within about `reach` of it: nine numbers to a triangle. */
  patches(places: Vec3[], reach: number): Float32Array[];
}

/** A mesh of vertices of eight floats (position, normal, two of light), its first `count` the ones to stand on. */
export function meshSurface(
  V: ArrayLike<number>,
  I: ArrayLike<number>,
  count: number,
): Surface {
  const point = (r: number): Point => {
    const i = Math.min(count - 1, Math.floor(r * count)) * 8;
    return {
      p: [V[i], V[i + 1], V[i + 2]],
      n: [V[i + 3], V[i + 4], V[i + 5]],
      light: V[i + 6],
    };
  };
  // one pass over the mesh for all the places together
  const patches = (places: Vec3[], reach: number): Float32Array[] => {
    const size = reach * 2,
      cells = new Map<string, number[]>(),
      key = (x: number, y: number, z: number) => `${x},${y},${z}`,
      at = (x: number) => Math.floor(x / size);
    places.forEach((p, k) => {
      for (let x = at(p[0] - reach); x <= at(p[0] + reach); x++)
        for (let y = at(p[1] - reach); y <= at(p[1] + reach); y++)
          for (let z = at(p[2] - reach); z <= at(p[2] + reach); z++) {
            const c = key(x, y, z);
            cells.get(c)?.push(k) ?? cells.set(c, [k]);
          }
    });
    const found: number[][] = places.map(() => []);
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t] * 8,
        b = I[t + 1] * 8,
        c = I[t + 2] * 8,
        x = (V[a] + V[b] + V[c]) / 3,
        y = (V[a + 1] + V[b + 1] + V[c + 1]) / 3,
        z = (V[a + 2] + V[b + 2] + V[c + 2]) / 3,
        here = cells.get(key(at(x), at(y), at(z)));
      if (!here) continue;
      for (const k of here) {
        const p = places[k];
        if (hypot3(x - p[0], y - p[1], z - p[2]) > reach) continue;
        for (const v of [a, b, c]) found[k].push(V[v], V[v + 1], V[v + 2]);
      }
    }
    return found.map((t) => new Float32Array(t));
  };
  return { point, patches };
}

/** The closest point of the triangle abc to p. */
export function onTriangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ab = sub(b, a),
    ac = sub(c, a),
    ap = sub(p, a),
    d1 = dot(ab, ap),
    d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b),
    d3 = dot(ab, bp),
    d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, ab, d1 / (d1 - d3));
  const cp = sub(p, c),
    d5 = dot(ab, cp),
    d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, ac, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0)
    return add(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)));
  const k = 1 / (va + vb + vc);
  return add(add(a, ab, vb * k), ac, vc * k);
}

/** The point of a patch closest to p, and the way out of the face there. `like` says which side is out. */
export function onPatch(
  patch: Float32Array,
  p: Vec3,
  like: Vec3,
): { p: Vec3; n: Vec3 } | undefined {
  let best: { p: Vec3; n: Vec3 } | undefined,
    near = Infinity;
  for (let t = 0; t < patch.length; t += 9) {
    const v = (k: number): Vec3 => [patch[k], patch[k + 1], patch[k + 2]],
      a = v(t),
      b = v(t + 3),
      c = v(t + 6),
      q = onTriangle(p, a, b, c),
      d = len(sub(q, p));
    if (d < near) {
      near = d;
      let n = norm(cross(sub(b, a), sub(c, a)));
      if (dot(n, like) < 0) n = [-n[0], -n[1], -n[2]];
      best = { p: q, n };
    }
  }
  return best;
}
