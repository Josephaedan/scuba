// Much lighter shapes for corals seen small, made from the shape the species has for far off.
// A solid is redrawn with its corners gathered into cells; a bush of cards keeps some of its cards, grown to cover for
// those left out. Either way the outline and the colours stay those of the coral.

const area = (
  d: ArrayLike<number>,
  s: number,
  a: number,
  b: number,
  c: number,
) => {
  const e = [0, 1, 2].map((k) => d[b * s + k] - d[a * s + k]),
    f = [0, 1, 2].map((k) => d[c * s + k] - d[a * s + k]);
  return (
    Math.hypot(
      e[1] * f[2] - e[2] * f[1],
      e[2] * f[0] - e[0] * f[2],
      e[0] * f[1] - e[1] * f[0],
    ) / 2
  );
};

/** Gathers corners into cells of a grid, the finest that leaves no more than `most` triangles. */
function gather(
  v: ArrayLike<number>,
  i: ArrayLike<number>,
  stride: number,
  most: number,
) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9],
    count = v.length / stride;
  for (let a = 0; a < count; a++)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], v[a * stride + k]);
      hi[k] = Math.max(hi[k], v[a * stride + k]);
    }
  const span = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  const at = (n: number) => {
    const ids = new Map<number, number>(),
      sum: number[][] = [],
      of = new Uint32Array(count);
    for (let a = 0; a < count; a++) {
      const o = a * stride;
      let key = v[o + 8];
      for (let k = 0; k < 3; k++)
        key =
          key * 64 +
          Math.min(63, Math.floor(((v[o + k] - lo[k]) / span) * n * 0.999));
      let id = ids.get(key);
      if (id === undefined)
        (ids.set(key, (id = sum.length)),
          sum.push(new Array(stride + 1).fill(0)));
      of[a] = id;
      const s = sum[id];
      for (let k = 0; k < stride; k++) s[k] += v[o + k];
      s[stride]++;
    }
    const tris: number[] = [],
      seen = new Set<string>();
    for (let t = 0; t < i.length; t += 3) {
      const [a, b, c] = [of[i[t]], of[i[t + 1]], of[i[t + 2]]];
      if (a === b || b === c || a === c) continue;
      const key = [a, b, c].sort((x, y) => x - y).join();
      if (!seen.has(key)) (seen.add(key), tris.push(a, b, c));
    }
    return { sum, tris };
  };
  let n = 3,
    best = at(n);
  for (const next of [
    4, 5, 6, 7, 8, 10, 12, 14, 17, 20, 24, 28, 33, 39, 46, 54, 63,
  ]) {
    const made = at(next);
    if (made.tris.length / 3 > most) break;
    ((n = next), (best = made));
  }
  const out = new Float32Array(best.sum.length * stride);
  best.sum.forEach((s, id) => {
    for (let k = 0; k < stride; k++) out[id * stride + k] = s[k] / s[stride];
    const o = id * stride,
      l = Math.hypot(out[o + 3], out[o + 4], out[o + 5]);
    // where a thin branch has shrunk to a line its two sides cancel: it is lit as if from above
    if (l < 0.15) ((out[o + 3] = 0), (out[o + 4] = 1), (out[o + 5] = 0));
    else for (let k = 3; k < 6; k++) out[o + k] /= l;
  });
  // a branch gathered onto its own middle has lost its width: give back what the whole has lost
  let was = 0,
    is = 0;
  for (let t = 0; t < i.length; t += 3)
    was += area(v, stride, i[t], i[t + 1], i[t + 2]);
  for (let t = 0; t < best.tris.length; t += 3)
    is += area(out, stride, best.tris[t], best.tris[t + 1], best.tris[t + 2]);
  const fat =
    Math.min(0.4, Math.max(0, was / (is || 1) - 1) * 0.35) * (span / n);
  for (let o = 0; o < out.length; o += stride)
    for (let k = 0; k < 3; k++) out[o + k] += out[o + 3 + k] * fat;
  return { v: out, i: new Uint32Array(best.tris) };
}

/** A lighter form of a solid, indexed shape. */
export function lighterSolid(
  v: Float32Array,
  i: Uint32Array,
  stride: number,
  most: number,
) {
  if (i.length / 3 <= most) return { v, i };
  let twigs = 0;
  for (const a of i) if (v[a * stride + 8] === 10) twigs++;
  return twigs > i.length / 2
    ? thinned(v, i, stride, most * 1.6)
    : gather(v, i, stride, most);
}

/** A bush of flat twigs, each square of two triangles: some are left out, and the rest grow longer and wider. */
function thinned(
  v: Float32Array,
  i: Uint32Array,
  stride: number,
  most: number,
) {
  const out: number[] = [],
    index: number[] = [],
    all = Math.floor(i.length / 6),
    step = Math.max(1, (2 * all) / most),
    grow = Math.min(3, step ** 0.5);
  for (let c = step / 2; c < all; c += step) {
    const t = Array.from(i.subarray(Math.floor(c) * 6, Math.floor(c) * 6 + 6)),
      own = [...new Set(t)],
      first = out.length / stride,
      mid = [0, 1, 2].map(
        (k) => own.reduce((a, q) => a + v[q * stride + k], 0) / own.length,
      );
    for (const q of own)
      for (let k = 0; k < stride; k++)
        out.push(
          k < 3
            ? mid[k] + (v[q * stride + k] - mid[k]) * grow
            : v[q * stride + k],
        );
    for (const q of t) index.push(first + own.indexOf(q));
  }
  return { v: new Float32Array(out), i: new Uint32Array(index) };
}

/** A lighter form of a soft coral: part 1 and 2 are cards, 4 a fan's net, the rest solid flesh. */
export function lighterSoft(
  v: Float32Array,
  stride: number,
  most: number,
): { v: Float32Array } {
  const n = v.length / stride,
    flesh: number[] = [],
    cards: number[][] = [];
  for (let a = 0; a < n;) {
    const o = a * stride,
      part = v[o + 8];
    if (part === 4) return { v };
    if (part !== 1 && part !== 2) {
      for (let k = 0; k < 3 * stride; k++) flesh.push(v[o + k]);
      a += 3;
      continue;
    }
    // a dished card starts at its middle and has four triangles; a flat one has two
    const cup = v[o + 6] === 0.5 && v[o + 7] === 0.5,
      corners = cup ? [1, 2, 5, 8] : [0, 1, 2, 5];
    cards.push(
      corners.flatMap((c) =>
        Array.from(v.subarray((a + c) * stride, (a + c + 1) * stride)),
      ),
    );
    a += cup ? 12 : 6;
  }
  const solid = gather(
      flesh,
      Array.from({ length: flesh.length / stride }, (_, k) => k),
      stride,
      Math.max(8, Math.floor(most * 0.3)),
    ),
    out: number[] = [];
  for (const id of solid.i)
    for (let k = 0; k < stride; k++) out.push(solid.v[id * stride + k]);
  const room = Math.max(6, Math.floor((most - solid.i.length / 3) / 2)),
    step = Math.max(1, cards.length / room),
    grow = Math.min(3.2, step ** 0.46);
  for (let c = step / 2; c < cards.length; c += step) {
    const q = cards[Math.floor(c)],
      mid = [0, 1, 2].map(
        (k) =>
          (q[k] + q[stride + k] + q[2 * stride + k] + q[3 * stride + k]) / 4,
      );
    for (const corner of [0, 1, 2, 0, 2, 3])
      for (let k = 0; k < stride; k++) {
        const x = q[corner * stride + k];
        out.push(k < 3 ? mid[k] + (x - mid[k]) * grow : x);
      }
  }
  return { v: new Float32Array(out) };
}
