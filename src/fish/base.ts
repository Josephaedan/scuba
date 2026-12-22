// Fish base class: anatomy, skin, swimming and life fields.
import type {
  Curve,
  Eye,
  Fin,
  Foil,
  Life,
  Mouth,
  Range,
  SwimParams,
  RayFin,
  TailFin,
  PairFin,
  FoilFin,
} from "./types";

/* ============================ the fish ============================
   Every species is a class. It declares anatomy (all lengths are fractions of total length), a skin, a way of
   swimming and a way of behaving; the mesh and the skin textures are generated from that at load.
     body            snout to tail base            top/bot/wid   outline: [position along body, height or half width]
     fins            ray fins and fleshy foils     eye, mouth, gill, scales
     swim            a0 stiff sway, a1 tail beat, pow how far back the wave starts, k waves along the body, flap pectorals
     skin, fin       WGSL that paints the hide and the fins. In scope for skin: q.s along, q.y belly -1 to back 1, q.p position
     life            how many, size in metres, speed, behaviour. seen = iNaturalist records within 3 km (0 = none)
   To add one: extend the nearest relative, change what differs, and put it in ZOO. */

/** Median ray fin. */
export const med = (
  k: RayFin["k"],
  on: RayFin["on"],
  s: Range,
  h: number[],
  lean: number,
  rays: number,
  x: Partial<RayFin> = {},
): RayFin => ({ k, on, s, h, lean, rays, ...x });
/** The tail fin. */
export const tailfin = (l: number[], ang: Range, rays = 22): TailFin => ({
  k: 2,
  l,
  ang,
  rays,
});
/** A paired fin. */
export const pair = (
  k: PairFin["k"],
  s: number,
  y: number,
  l: number[],
  ang: Range,
  out: number,
  rays = 14,
): PairFin => ({ k, s, y, l, ang, out, rays });
/** A foil fin. */
export const foil = (k: FoilFin["k"], o: Foil): FoilFin => ({ k, foil: o });

export abstract class Fish {
  // Every species must set these three. Families such as Jack stay abstract, so they cannot be put in ZOO.
  // `abstract` and `declare` fields emit nothing.
  abstract name: string;
  abstract sci: string;
  abstract seen: number;
  declare id: number;
  declare puff?: number;
  declare web3?: number;

  body = 0.8;
  blunt = 0.06;
  e = 2.1;
  gill = 0.25;
  scales = 54;
  relief = 1;
  top: Curve = [
    [0, 0.026],
    [0.1, 0.074],
    [0.3, 0.125],
    [0.5, 0.125],
    [0.75, 0.075],
    [0.92, 0.034],
    [1, 0.036],
  ];
  bot: Curve = [
    [0, -0.036],
    [0.1, -0.068],
    [0.3, -0.115],
    [0.5, -0.115],
    [0.75, -0.065],
    [0.92, -0.032],
    [1, -0.036],
  ];
  wid: Curve = [
    [0, 0.026],
    [0.12, 0.048],
    [0.3, 0.068],
    [0.5, 0.062],
    [0.75, 0.032],
    [0.92, 0.013],
    [1, 0.007],
  ];
  eye: Eye = { s: 0.13, y: 0.3, r: 0.019, iris: "#b9a25a", pupil: 0.52 };
  mouth: Mouth = { len: 0.075, y: -0.22 };
  swim: SwimParams = {
    a0: 0.006,
    a1: 0.085,
    pow: 2,
    k: 5.5,
    flap: 0.25,
    rate: 1,
  };
  fins: Fin[] = [
    med(
      0,
      "top",
      [0.28, 0.88],
      [0.045, 0.075, 0.07, 0.055, 0.05, 0.02],
      0.45,
      26,
    ),
    med(1, "bot", [0.62, 0.88], [0.05, 0.06, 0.045, 0.02], 0.5, 14),
    tailfin([0.21, 0.17, 0.145, 0.17, 0.21], [-0.52, 0.52]),
    pair(3, 0.28, -0.15, [0.1, 0.15, 0.15, 0.09], [-0.55, 0.25], 0.45),
    pair(4, 0.33, -0.86, [0.06, 0.11, 0.07], [-1.0, -0.45], 0.18, 8),
  ];
  skin: string = `c=shade3(q.y,vec3f(.20,.22,.18),vec3f(.45,.46,.40),vec3f(.75,.75,.70));`;
  fin: string = `c=vec3f(.45,.44,.36);m=.55;`;
  life: Life = { n: 4, size: 0.4, v: 0.5, b: "near" };
}
