// The shape traits of each family of small animals, as the schema gives them.
import type { z } from "zod";
import type { nudibranchBody, shrimpBody } from "../species/macro";

interface Bodies {
  nudibranch: z.infer<typeof nudibranchBody>;
  shrimp: z.infer<typeof shrimpBody>;
}

export type Shape<F extends keyof Bodies> = Bodies[F];
