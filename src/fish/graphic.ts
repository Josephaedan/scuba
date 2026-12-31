// What the graphic look asks of each family: who wears strips, and how fins end, a little rounder or a little sharper than life. Nothing else of an
// animal's shape changes; see docs/animal-style.md.
import type { FishFamily } from "../species/schema";
import type { Vec3 } from "../maths/types";
import { add, len, sub } from "../maths/vec";

/** How a fin ends. Without one it keeps its natural shape. */
export type Ends = "round" | "sharp";

/** Fast swimmers have sharper fins, gentle ones and reef fish rounder ones. The rest stay as they are. */
export const ENDS: Partial<Record<FishFamily, Ends>> = {
  shark: "sharp",
  "whale-shark": "sharp",
  hammerhead: "sharp",
  manta: "sharp",
  jack: "sharp",
  barracuda: "sharp",
  billfish: "sharp",
  dolphin: "round",
  angelfish: "round",
  butterflyfish: "round",
  damselfish: "round",
  clownfish: "round",
  snapper: "round",
  grouper: "round",
  surgeonfish: "round",
  wrasse: "round",
  "humphead-wrasse": "round",
  parrotfish: "round",
  goatfish: "round",
  cardinalfish: "round",
  goby: "round",
  pufferfish: "round",
  boxfish: "round",
  "zebra-shark": "round",
  fangblenny: "round",
  lizardfish: "round",
  remora: "sharp",
  // filefish: none, its broad tail is what you know it by
  // zebra shark: rounded fins as in life; no strips, it is known by its spots and ridges
  // frogfish: none, its few stubby fins and leg-like pectorals keep their natural shape
};

/** Plain, dark-backed swimmers. The others are known by their own pattern, and keep it. */
export const STRIPED: ReadonlySet<FishFamily> = new Set<FishFamily>([
  "shark",
  "hammerhead",
  "dolphin",
  "jack",
  "barracuda",
  "billfish",
]);

type Edge = (b: number) => Vec3;

/** The front and rear edges of a fleshy fin, root (0) to tip (1), with their new tip. */
export function tips(
  ends: Ends | undefined,
  lead: Edge,
  trail: Edge,
  /** A fin on the back stays broad for longer than a flipper. */
  broad = false,
): [Edge, Edge] {
  if (!ends) return [lead, trail];
  const root = len(sub(trail(0), lead(0))),
    reach = sub(lead(1), lead(0));
  if (ends === "sharp")
    // a slightly hollow rear edge, running out to a point a little further on
    return [
      (b) => add(lead(b), reach, 0.1 * b ** 3),
      (b) =>
        add(
          add(lead(b), reach, 0.1 * b ** 3),
          sub(trail(b), lead(b)),
          (1 - 0.2 * Math.sin(Math.PI * b)) * (1 - b ** 5),
        ),
    ];
  // fuller towards the end, then the rear edge curves in to meet the front one
  const at = (a: number, t: number): Vec3 => {
    // rows closer together near the tip, so that the arc is smooth
    const b = 1 - (1 - t) ** 1.8,
      across = sub(trail(b), lead(b)),
      wide = len(across) || 1e-6,
      full =
        1 +
        (root * (broad ? 0.3 : 0.15) * Math.sin(Math.PI * b * 0.6) * b) / wide,
      from = broad ? 0.6 : 0.2,
      middle = broad ? 0.45 : 0.25,
      arc = (1 - Math.max(0, (b - from) / (1 - from)) ** 2) ** 0.6;
    return add(lead(b), across, (middle + (a - middle) * arc) * full);
  };
  return [(b) => at(0, b), (b) => at(1, b)];
}

/** How much longer a ray is, at a (0 to 1) along a tail or along a fin on the back or belly. */
export function ray(ends: Ends | undefined, a: number, tail: boolean): number {
  if (!ends) return 1;
  const q = Math.abs(a * 2 - 1);
  if (tail)
    return ends === "round" ? 1.04 - 0.24 * q ** 5 : 0.95 + 0.22 * q ** 4;
  return ends === "round"
    ? 1.05 - 0.3 * q ** 6
    : 0.97 + 0.32 * Math.exp(-(((a - 0.86) / 0.1) ** 2));
}
