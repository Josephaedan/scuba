// Seeded random streams. The reef and the first animals come from one stream, in order. An animal listed later
// has a stream of its own, so that adding it moves nothing else.

/** The seed of the shared stream. */
export const seed = 7;

function seeded(start: number) {
  let at = start;
  const next = (): number => {
    at |= 0;
    at = (at + 0x6d2b79f5) | 0;
    let t = Math.imul(at ^ (at >>> 15), 1 | at);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Object.assign(next, {
    /** Remembers where the stream is now. The function returned puts it back there. */
    mark(): () => void {
      const was = at;
      return () => {
        at = was;
      };
    },
  });
}

/** A stream of numbers from 0 to 1 that is the same for the same seed. */
export const stream = (start: number): (() => number) => seeded(start);

/** A stream seeded by a name. */
export function namedStream(name: string): () => number {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++)
    h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return stream(h);
}

const shared = seeded(seed);
/** Puts the shared stream back to its start. */
export const restart = shared.mark();
let current: () => number = shared;
export const R = () => current();

/** Remembers where the shared stream is now. The function returned puts it back there. */
export const mark = (): (() => void) => shared.mark();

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
