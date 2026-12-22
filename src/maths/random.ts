// The single seeded random stream. All reef randomness comes from here, in order.

export let seed = 7;
export const R = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Remembers where the stream is now. The function returned puts it back there. */
export function mark(): () => void {
  const at = seed;
  return () => {
    seed = at;
  };
}
