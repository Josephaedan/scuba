// The shape traits of each family of small animals, as the schema gives them.
import type { z } from "zod";
import type {
  crabBody,
  mantisBody,
  nudibranchBody,
  seahorseBody,
  shrimpBody,
  snailBody,
} from "../species/macro";

interface Bodies {
  nudibranch: z.infer<typeof nudibranchBody>;
  shrimp: z.infer<typeof shrimpBody>;
  "mantis-shrimp": z.infer<typeof mantisBody>;
  crab: z.infer<typeof crabBody>;
  snail: z.infer<typeof snailBody>;
  seahorse: z.infer<typeof seahorseBody>;
}

export type Shape<F extends keyof Bodies> = Bodies[F];
