// A separately seeded random generator for coral shapes. The reef's ordered stream (maths/random) is not touched.

export interface Rng {
  /** A number in [0, 1). */
  next(): number;
  /** A number in [a, b). */
  range(a: number, b: number): number;
  /** A whole number from a to b, both included. */
  int(a: number, b: number): number;
}

/** A generator seeded from a text, so each species and variant is the same on every visit. */
export function rng(key: string): Rng {
  let s = 2166136261;
  for (let i = 0; i < key.length; i++)
    s = Math.imul(s ^ key.charCodeAt(i), 16777619);
  const next = (): number => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const range = (a: number, b: number) => a + (b - a) * next();
  return { next, range, int: (a, b) => a + Math.floor(next() * (b - a + 1)) };
}
