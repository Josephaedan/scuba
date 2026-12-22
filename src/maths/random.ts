// Seeded random streams. The reef and the first animals come from one stream, in order. An animal listed later
// has a stream of its own, so that adding it moves nothing else.

/** A stream of numbers from 0 to 1 that is the same for the same seed. */
export function stream(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stream seeded by a name. */
export function namedStream(name: string): () => number {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++)
    h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return stream(h);
}

const shared = stream(7);
let current = shared;
export const R = () => current();

/** Runs f with its draws taken from another stream. Without one, from the current stream. */
export function drawingFrom<T>(
  from: (() => number) | undefined,
  f: () => T,
): T {
  const was = current;
  current = from ?? was;
  try {
    return f();
  } finally {
    current = was;
  }
}
