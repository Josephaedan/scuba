// The materials a site has when it does not choose its own: Richelieu Rock's.
import type { z } from "zod";
import type { Surfaces } from "./schema";

type Given = z.infer<typeof Surfaces>;
export type SurfaceChoice = Required<Omit<Given, "look">> & Pick<Given, "look">;
/** Whether a site has the natural look: scanned rock, and growth in stands. */
export const isNatural = (site: { surfaces?: Given }): boolean =>
  site.surfaces?.look === "natural";
export type Growth = SurfaceChoice["rock"][number];

export const DEFAULT_SURFACES: SurfaceChoice = {
  rock: [
    { material: "turf", amount: 0.9 },
    // Pink-red coralline crust, with patches of ochre and grey-blue.
    { material: "coralline", amount: 1, colour: [0.46, 0.11, 0.25] },
    { material: "coralline", amount: 0.55, colour: [0.46, 0.34, 0.12] },
    { material: "coralline", amount: 0.4, colour: [0.22, 0.29, 0.37] },
    // The orange sponges and purple soft-coral carpet that Richelieu Rock is known for.
    { material: "sponge", amount: 1, colour: [0.66, 0.16, 0.022] },
    { material: "sponge", amount: 1, colour: [0.33, 0.085, 0.47] },
    { material: "oysters", amount: 0.8 },
    { material: "barnacles", amount: 1 },
  ],
  wreck: [
    { material: "turf", amount: 0.6 },
    { material: "coralline", amount: 0.45, colour: [0.3, 0.1, 0.12] },
    { material: "sponge", amount: 0.35, colour: [0.5, 0.2, 0.04] },
    { material: "oysters", amount: 0.3 },
    { material: "barnacles", amount: 0.45 },
  ],
};

export const chosen = (s?: z.infer<typeof Surfaces>): SurfaceChoice => ({
  ...DEFAULT_SURFACES,
  ...s,
});
