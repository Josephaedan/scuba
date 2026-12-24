// The values patterns are made of, and how they are written into WGSL. Entries are data, so only numbers ever
// reach the shader text: each one is checked here first.
import { z } from "zod";

/** Bounded, because a number too big for the graphics card's 32-bit floats would break every species' shader. */
export const num = z.number().min(-10000).max(10000);
/** A colour, linear red, green and blue. */
export const rgb = z.tuple([num, num, num]);
/** A spot or blotch centre on the body: [metres of body length from the middle, height]. */
export const at = z.tuple([num, num]);
/** Where a soft edge starts and ends. */
export const span = z.tuple([num, num]);

/** A number as a WGSL float literal. Negative numbers are bracketed, so `x-n` stays valid. */
export function f(n: number): string {
  if (!Number.isFinite(n)) throw new Error(`not a number: ${n}`);
  const s = String(n);
  const lit = /[.e]/.test(s) ? s : s + ".";
  return n < 0 ? `(${lit})` : lit;
}
export const v2 = (a: readonly [number, number]): string =>
  `vec2f(${a.map(f).join(",")})`;
export const v3 = (c: readonly [number, number, number]): string =>
  `vec3f(${c.map(f).join(",")})`;

/** When a species is active, with provenance. Without a source, mark as a guess. */
export const activity = z.strictObject({
  pattern: z.enum(["diurnal", "nocturnal", "crepuscular", "cathemeral"]),
  slots: z
    .strictObject({
      earlyMorning: z.number().min(0).max(1).optional(),
      afternoon: z.number().min(0).max(1).optional(),
      night: z.number().min(0).max(1).optional(),
    })
    .optional(),
  source: z.string().min(1).optional(),
  guess: z.literal(true).optional(),
});
