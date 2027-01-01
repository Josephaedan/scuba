// Which materials a site's rock and wrecks are covered with. Part of the site configuration
// (src/config/schema.ts). It imports only zod, so Node can run it directly.
import { z } from "zod";

/** What can grow over bare rock or ship plating. */
export const GROWTHS = [
  "turf",
  "coralline",
  "sponge",
  "barnacles",
  "oysters",
] as const;

const Growth = z.strictObject({
  material: z.enum(GROWTHS),
  amount: z
    .number()
    .min(0)
    .max(2)
    .optional()
    .describe("How much of the surface it takes. Default 1."),
  colour: z
    .array(z.number().min(0).max(1))
    .length(3)
    .optional()
    .describe(
      "Linear red, green and blue. Tints the material. Default: its own colour.",
    ),
});

export const Surfaces = z.strictObject({
  look: z
    .literal("natural")
    .optional()
    .describe(
      "Rock and old steel from scans of real rock, and growth in natural stands. Without it, the painted materials below and growth scattered evenly.",
    ),
  rock: z
    .array(Growth)
    .max(12)
    .optional()
    .describe("Growth over the bare rock, laid on in this order."),
  wreck: z
    .array(Growth)
    .max(12)
    .optional()
    .describe("Growth over the plating and rust of wrecks, in this order."),
});
