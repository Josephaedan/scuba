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
import type { FishFamily, Traits } from "../species/schema";
import type { ResolvedActivity } from "../wildlife/activity";
import { skinCode } from "../species/patterns";
import type { Ends } from "./graphic";
import type { Supple } from "../wildlife/spine";
import { finCode } from "../species/fins";

/* ============================ the fish ============================
   Families are classes (families.ts). A class declares anatomy (all lengths are fractions of total length) and a
   way of swimming; a species entry says what differs, how it is painted and how it lives. The mesh and the skin
   textures are generated from the two at load.
     body            snout to tail base            top/bot/wid   outline: [position along body, height or half width]
     fins            ray fins and fleshy foils     eye, mouth, gill, scales
     swim            a0 stiff sway, a1 tail beat, pow how far back the wave starts, k waves along the body, flap pectorals
     skin, fin       WGSL that paints the hide and the fins, made from the entry's patterns
     life            how many, size in metres, speed, behaviour
     seen            iNaturalist records at this site (0 = none) */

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
/** The fins with the tail drawn out into two pointed lobes, their outer rays `l` long. */
export const lyreTail = <T extends Fin>(
  fins: T[],
  l: number,
): (T | TailFin)[] =>
  fins.map((f) =>
    f.k === 2
      ? tailfin([l, l * 0.6, 0.11, 0.095, 0.11, l * 0.6, l], [-0.6, 0.6], 22)
      : f,
  );
/** A foil fin. */
export const foil = (k: FoilFin["k"], o: Foil): FoilFin => ({ k, foil: o });

export abstract class Fish<F extends FishFamily = FishFamily> {
  /** Which family's traits this class accepts. */
  abstract readonly family: F;
  /** The species ID, its names, its records here, and whether the look is only the family's. Set by the zoo. */
  key = "";
  name = "";
  sci = "";
  seen = 0;
  /** Recorded near the site, never at it. */
  nearbyOnly = false;
  approximate = false;
  /** The depths it is found between here, m, and whether it is placed from a random stream of its own. */
  depths?: { shallow: number; deep: number };
  /** Effective diel activity pattern and provenance (from entry or family default). */
  activity?: ResolvedActivity;
  /** How readily this species panics away from a diver (0 bold/never panics, 1 very shy). */
  shyness?: number;
  own = false;
  declare id: number;
  /** Which size of skin texture it has (see TIERS in painter.ts), and its layer among those of that size. */
  declare tier: number;
  declare layer: number;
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
  skin = "";
  fin = "";
  /** Wears strips from a dark back to a pale belly, in the graphic look. */
  strips = false;
  /** How its fins end, in the graphic look. */
  ends?: Ends;
  /** How the shape moves (see shaders/animal.ts): 0 as a fish, 1 rippling fins, 2 arms, 3 sitting on rock, 4 a
   * cuttlefish's skirt, 5 dolphin, 6 manta, 7 turtle, 8 marine iguana, 9 a moray's breathing jaw, 10 a seal, 11 a ray's
   * rippling wing edges, 12 a jelly's pulsing bell. Fish that move as
   * fish use the fish shader. */
  motion = 0;
  /** How far above the rock its middle is when it rests there, in fractions of its length. */
  sit = 0;
  /** Lives on open sand, not on the rock (rays). */
  onSand = false;
  /** Tucks itself against the rock, where an arm or a tail can hide (wildlife/spots.ts). */
  shelter = false;
  /** Hangs well clear of the rock (jellies). */
  openWater = false;
  /** Short spines standing on the hide: how many, and how long. */
  spikes?: [count: number, length: number];
  /** How far the lower jaw hangs open, in radians. */
  gape = 0;
  /** A head built as two jaws, with teeth, nostrils and a lined mouth. */
  jaws = false;
  /** Thick lips standing off the snout above and below the mouth line: their radius, in fractions of the length. */
  lips = 0;
  /** How far into the rock an animal in a crevice sits, in fractions of its length. */
  sink = 0;
  /** Stands on paired fins grown into jointed limbs, as a frogfish does. */
  legs = false;
  /** A sucker disc on top of the head, from and to where along the body (a sharksucker's). */
  sucker?: [from: number, to: number];
  /** A forked tail with pointed lobes, how long they are (see lyreTail). */
  lyre = 0;
  /** A horn standing forward off the forehead, over the eye: its length, in fractions of the length. */
  horn = 0;
  /** How far a hovering animal hangs head down, 0 level to nearly 1 upright. */
  headDown = 0;
  /** Ragged flaps of skin standing off the body: how many. */
  frills = 0;
  /** A fishing lure on the snout: how long its rod is, in fractions of the length. */
  lure = 0;
  /** A shape that is not a body with fins builds its own mesh. */
  declare build?: (hi: boolean) => Float32Array;
  /** Raised lines along the hide: how much further out the body stands at (along, around), as a fraction. */
  declare ridge?: (s: number, a: number) => number;
  /** One of the big ocean animals (giants.ts): painted at full size, and moved by wildlife/giants.ts. */
  giant = false;
  /** Turns head first, the body curving after it (wildlife/spine.ts). */
  supple?: Supple;
  declare life: Life;

  /** Takes on the look in a species entry, or a family's generic look. */
  apply(t: Traits<F>): void {
    const { eye, deep, thick, pectoral, ...shape } = t.proportions ?? {};
    Object.assign(this, shape);
    const scale = (c: Curve, k: number): Curve => c.map(([s, v]) => [s, v * k]);
    if (deep) {
      this.top = scale(this.top, deep);
      this.bot = scale(this.bot, deep);
    }
    if (thick) this.wid = scale(this.wid, thick);
    if (pectoral)
      this.fins = this.fins.map((f) =>
        f.k === 3 && "l" in f ? { ...f, l: f.l.map((v) => v * pectoral) } : f,
      );
    this.eye = { ...this.eye, ...eye, iris: t.colours.iris };
    // The big ocean animals (giants.ts) have hides and no ray fins, and take on their looks themselves.
    const painted = t as unknown as Traits<"shark">;
    this.skin = skinCode(painted.pattern);
    this.fin = finCode(painted.fins);
  }
}
