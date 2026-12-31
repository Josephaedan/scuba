// The fish shapes that came with the full species list of Richelieu Rock: each class holds one shape of fin and
// body, and the way it swims. An entry gives only what differs from it (proportions, `deep`, `thick`).
import { Fish, foil, lyreTail, med, pair, tailfin } from "./base";
import { PufferBody } from "./families";
import type { Curve } from "./types";
import type { FishFamily, Traits } from "../species/schema";

/** Butterflyfish and bannerfish: a thin disc with a small pointed snout. */
export class Butterflyfish extends Fish<"butterflyfish"> {
  readonly family = "butterflyfish";
  body = 0.82;
  blunt = 0.012;
  scales = 46;
  relief = 0.5;
  gill = 0.33;
  top: Curve = [
    [0, 0.008],
    [0.09, 0.028],
    [0.18, 0.12],
    [0.33, 0.235],
    [0.52, 0.275],
    [0.73, 0.215],
    [0.9, 0.075],
    [1, 0.042],
  ];
  bot: Curve = [
    [0, -0.014],
    [0.09, -0.04],
    [0.2, -0.12],
    [0.35, -0.21],
    [0.52, -0.24],
    [0.73, -0.19],
    [0.9, -0.068],
    [1, -0.042],
  ];
  wid: Curve = [
    [0, 0.006],
    [0.1, 0.02],
    [0.3, 0.052],
    [0.55, 0.046],
    [0.85, 0.017],
    [1, 0.009],
  ];
  eye = { s: 0.215, y: 0.22, r: 0.024, iris: "#6a5a30", pupil: 0.6 };
  mouth = { len: 0.035, y: -0.2 };
  swim = { a0: 0.003, a1: 0.05, pow: 2.4, k: 4, flap: 0.65, rate: 0.9 };
  banner = 0;
  apply(t: Traits<"butterflyfish">): void {
    super.apply(t);
    this.fins = [
      med(
        0,
        "top",
        [0.3, 0.96],
        [0.035, 0.065, 0.085, 0.095, 0.085, 0.035],
        0.6,
        30,
      ),
      med(1, "bot", [0.55, 0.96], [0.05, 0.085, 0.09, 0.035], 0.6, 20),
      tailfin([0.15, 0.17, 0.18, 0.17, 0.15], [-0.6, 0.6], 16),
      pair(3, 0.36, -0.12, [0.08, 0.14, 0.14, 0.09], [-0.7, 0.45], 0.6, 14),
      pair(4, 0.38, -0.93, [0.06, 0.14, 0.07], [-1.0, -0.6], 0.14, 6),
    ];
    if (this.banner)
      this.fins.push(
        med(
          5,
          "top",
          [0.36, 0.5],
          [this.banner, this.banner * 0.4, 0.1],
          1.1,
          6,
          { web: 0.35 },
        ),
      );
  }
}

/** Surgeonfish and rabbitfish: an oval, flat side to side, with long low fins. */
export class Surgeonfish extends Fish<"surgeonfish"> {
  readonly family = "surgeonfish";
  body = 0.8;
  blunt = 0.055;
  scales = 0;
  relief = 0.3;
  gill = 0.27;
  top: Curve = [
    [0, 0.018],
    [0.08, 0.092],
    [0.22, 0.165],
    [0.44, 0.19],
    [0.68, 0.148],
    [0.9, 0.043],
    [1, 0.028],
  ];
  bot: Curve = [
    [0, -0.03],
    [0.09, -0.092],
    [0.24, -0.155],
    [0.46, -0.18],
    [0.68, -0.14],
    [0.9, -0.042],
    [1, -0.028],
  ];
  wid: Curve = [
    [0, 0.016],
    [0.1, 0.036],
    [0.32, 0.058],
    [0.6, 0.045],
    [0.88, 0.015],
    [1, 0.009],
  ];
  eye = { s: 0.14, y: 0.46, r: 0.022, iris: "#c8a040", pupil: 0.6 };
  mouth = { len: 0.04, y: -0.45 };
  swim = { a0: 0.003, a1: 0.055, pow: 2.4, k: 4.2, flap: 0.6, rate: 1 };
  fins = [
    med(
      0,
      "top",
      [0.2, 0.93],
      [0.04, 0.065, 0.065, 0.07, 0.07, 0.035],
      0.6,
      34,
    ),
    med(1, "bot", [0.45, 0.93], [0.045, 0.065, 0.068, 0.03], 0.6, 24),
    tailfin([0.25, 0.17, 0.11, 0.09, 0.11, 0.17, 0.25], [-0.68, 0.68], 20),
    pair(3, 0.3, -0.15, [0.09, 0.16, 0.16, 0.08], [-0.6, 0.4], 0.55, 14),
    pair(4, 0.33, -0.92, [0.05, 0.09, 0.05], [-0.9, -0.5], 0.14, 6),
  ];
  filament = 0;
  apply(t: Traits<"surgeonfish">): void {
    super.apply(t);
    if (!this.filament) return;
    // a unicornfish: lower fins, and a thread trailing from each tip of the tail
    const f = this.filament,
      lobe = [0.2, 0.165, 0.135, 0.115, 0.102, 0.095];
    this.fins = [
      med(
        0,
        "top",
        [0.25, 0.92],
        [0.028, 0.045, 0.048, 0.05, 0.05, 0.03],
        0.7,
        34,
      ),
      med(1, "bot", [0.5, 0.92], [0.032, 0.046, 0.048, 0.025], 0.7, 24),
      tailfin(
        [0.2 + f, ...lobe.slice(1), 0.092, ...lobe.slice(1).reverse(), 0.2 + f],
        [-0.66, 0.66],
        22,
      ),
      ...this.fins.slice(3),
    ];
  }
}

/** What wrasses share: a long body that rows along with its pectoral fins and barely beats its tail. */
export abstract class WrasseBody<F extends FishFamily> extends Fish<F> {
  body = 0.83;
  blunt = 0.03;
  scales = 40;
  relief = 0.45;
  gill = 0.29;
  top: Curve = [
    [0, 0.01],
    [0.09, 0.062],
    [0.24, 0.108],
    [0.48, 0.118],
    [0.72, 0.092],
    [0.9, 0.058],
    [1, 0.056],
  ];
  bot: Curve = [
    [0, -0.018],
    [0.09, -0.062],
    [0.25, -0.102],
    [0.48, -0.112],
    [0.72, -0.086],
    [0.9, -0.056],
    [1, -0.056],
  ];
  wid: Curve = [
    [0, 0.012],
    [0.1, 0.036],
    [0.3, 0.062],
    [0.55, 0.054],
    [0.85, 0.022],
    [1, 0.012],
  ];
  eye = { s: 0.14, y: 0.42, r: 0.017, iris: "#b0603a", pupil: 0.55 };
  mouth = { len: 0.07, y: -0.2 };
  swim = { a0: 0.002, a1: 0.05, pow: 3, k: 4.4, flap: 0.95, rate: 1.3 };
  fins = [
    med(
      0,
      "top",
      [0.28, 0.9],
      [0.028, 0.045, 0.048, 0.052, 0.062, 0.03],
      0.7,
      36,
    ),
    med(1, "bot", [0.52, 0.9], [0.03, 0.045, 0.052, 0.028], 0.7, 24),
    tailfin([0.14, 0.162, 0.17, 0.162, 0.14], [-0.62, 0.62], 16),
    pair(3, 0.3, -0.06, [0.09, 0.15, 0.15, 0.08], [-0.6, 0.5], 0.7, 14),
    pair(4, 0.33, -0.9, [0.04, 0.08, 0.05], [-0.9, -0.45], 0.16, 6),
  ];
}

/** Wrasse: a long body that rows along with its pectoral fins and barely beats its tail. */
export class Wrasse extends WrasseBody<"wrasse"> {
  readonly family = "wrasse";
  override apply(t: Traits<"wrasse">): void {
    super.apply(t);
    if (this.lyre) this.fins = lyreTail(this.fins, this.lyre);
  }
}

/**
 * Humphead (Napoleon) wrasse: a very big, deep-bodied wrasse with a steep face that rises to a hump over the eye,
 * thick lips, a small eye, big rounded fins and a slow, heavy stroke. Built on the wrasse body.
 */
export class HumpheadWrasse extends WrasseBody<"humphead-wrasse"> {
  readonly family = "humphead-wrasse";
  body = 0.81;
  blunt = 0.02;
  scales = 26;
  relief = 0.3;
  // no gill groove: the face pattern runs into the body's without a seam
  gill = 0;
  top: Curve = [
    [0, -0.04],
    [0.035, -0.014],
    [0.07, 0.008],
    [0.11, 0.043],
    [0.17, 0.097],
    [0.24, 0.147],
    [0.34, 0.184],
    [0.49, 0.196],
    [0.69, 0.172],
    [0.87, 0.118],
    [1, 0.072],
  ];
  bot: Curve = [
    [0, -0.062],
    [0.035, -0.088],
    [0.07, -0.102],
    [0.11, -0.122],
    [0.17, -0.14],
    [0.34, -0.168],
    [0.49, -0.166],
    [0.69, -0.142],
    [0.87, -0.103],
    [1, -0.064],
  ];
  wid: Curve = [
    [0, 0.022],
    [0.04, 0.038],
    [0.12, 0.05],
    [0.25, 0.074],
    [0.5, 0.07],
    [0.8, 0.03],
    [1, 0.012],
  ];
  eye = { s: 0.17, y: 0.48, r: 0.013, iris: "#b0603a", pupil: 0.55 };
  mouth = { len: 0.13, y: -0.4 };
  // thick fleshy lips that stand off the snout
  lips = 0.015;
  swim = { a0: 0.002, a1: 0.04, pow: 3, k: 4.2, flap: 0.8, rate: 1.0 };
  fins = [
    med(
      0,
      "top",
      [0.31, 0.92],
      [0.03, 0.042, 0.046, 0.055, 0.072, 0.056],
      0.5,
      40,
    ),
    med(1, "bot", [0.62, 0.92], [0.035, 0.052, 0.068, 0.045], 0.5, 26),
    tailfin([0.155, 0.18, 0.19, 0.18, 0.155], [-0.6, 0.6], 18),
    pair(3, 0.33, -0.2, [0.07, 0.115, 0.125, 0.062], [-0.6, 0.5], 0.7, 14),
    pair(4, 0.38, -0.92, [0.045, 0.092, 0.055], [-0.9, -0.45], 0.16, 6),
  ];
}
/**
 * Fangblenny: a very slim swimming blenny built on the wrasse body, with a pointed snout over a small underslung
 * mouth, one long dorsal fin from behind the head to the tail, and a rippling way of swimming.
 */
export class Fangblenny extends WrasseBody<"fangblenny"> {
  readonly family = "fangblenny";
  body = 0.86;
  blunt = 0.02;
  scales = 0;
  relief = 0.2;
  gill = 0.22;
  top: Curve = [
    [0, -0.004],
    [0.05, 0.034],
    [0.11, 0.054],
    [0.22, 0.062],
    [0.45, 0.064],
    [0.7, 0.055],
    [0.9, 0.037],
    [1, 0.035],
  ];
  bot: Curve = [
    [0, -0.02],
    [0.05, -0.036],
    [0.12, -0.052],
    [0.3, -0.063],
    [0.5, -0.062],
    [0.75, -0.048],
    [0.92, -0.033],
    [1, -0.034],
  ];
  wid: Curve = [
    [0, 0.008],
    [0.08, 0.028],
    [0.2, 0.035],
    [0.5, 0.029],
    [0.8, 0.016],
    [1, 0.007],
  ];
  eye = { s: 0.095, y: 0.36, r: 0.025, iris: "#e0b020", pupil: 0.55 };
  mouth = { len: 0.055, y: -0.55 };
  swim = { a0: 0.01, a1: 0.07, pow: 1.6, k: 7.5, flap: 0.5, rate: 1.1 };
  fins = [
    med(
      0,
      "top",
      [0.19, 0.96],
      [0.028, 0.043, 0.046, 0.047, 0.047, 0.038],
      0.7,
      40,
    ),
    med(1, "bot", [0.47, 0.96], [0.032, 0.042, 0.043, 0.033], 0.7, 26),
    tailfin([0.25, 0.16, 0.085, 0.16, 0.25], [-0.62, 0.62], 16),
    pair(3, 0.24, -0.35, [0.05, 0.075, 0.065, 0.04], [-0.7, 0.3], 0.5, 10),
    pair(4, 0.23, -0.95, [0.035, 0.065], [-0.7, -0.45], 0.1, 3),
  ];
}

/** Parrotfish: a heavy wrasse with a beak and large scales. */
export class Parrotfish extends Fish<"parrotfish"> {
  readonly family = "parrotfish";
  body = 0.81;
  blunt = 0.085;
  scales = 26;
  relief = 0.85;
  gill = 0.29;
  top: Curve = [
    [0, 0.05],
    [0.07, 0.108],
    [0.22, 0.155],
    [0.45, 0.165],
    [0.7, 0.122],
    [0.9, 0.064],
    [1, 0.064],
  ];
  bot: Curve = [
    [0, -0.045],
    [0.08, -0.09],
    [0.25, -0.132],
    [0.48, -0.145],
    [0.72, -0.105],
    [0.9, -0.062],
    [1, -0.064],
  ];
  wid: Curve = [
    [0, 0.036],
    [0.1, 0.06],
    [0.3, 0.088],
    [0.55, 0.072],
    [0.85, 0.028],
    [1, 0.014],
  ];
  eye = { s: 0.14, y: 0.45, r: 0.0165, iris: "#c87a40", pupil: 0.55 };
  mouth = { len: 0.055, y: -0.1, beak: 1 };
  swim = { a0: 0.002, a1: 0.05, pow: 3, k: 4.2, flap: 0.95, rate: 1 };
  fins = [
    med(
      0,
      "top",
      [0.27, 0.9],
      [0.035, 0.055, 0.058, 0.06, 0.065, 0.032],
      0.65,
      30,
    ),
    med(1, "bot", [0.57, 0.9], [0.035, 0.055, 0.06, 0.03], 0.65, 18),
    tailfin([0.21, 0.17, 0.15, 0.17, 0.21], [-0.66, 0.66], 16),
    pair(3, 0.31, -0.08, [0.1, 0.165, 0.16, 0.08], [-0.65, 0.45], 0.65, 14),
    pair(4, 0.34, -0.9, [0.05, 0.1, 0.06], [-0.9, -0.45], 0.16, 6),
  ];
  override apply(t: Traits<"parrotfish">): void {
    super.apply(t);
    if (this.lyre) this.fins = lyreTail(this.fins, this.lyre);
  }
}

/** Triggerfish: deep and angular, eyes set far back, swimming by waving its dorsal and anal fins. */
export class Triggerfish extends Fish<"triggerfish"> {
  readonly family = "triggerfish";
  motion = 1;
  body = 0.82;
  blunt = 0.03;
  scales = 36;
  relief = 0.4;
  gill = 0.36;
  top: Curve = [
    [0, 0.012],
    [0.1, 0.082],
    [0.24, 0.175],
    [0.4, 0.215],
    [0.6, 0.185],
    [0.84, 0.062],
    [1, 0.046],
  ];
  bot: Curve = [
    [0, -0.028],
    [0.1, -0.092],
    [0.28, -0.185],
    [0.45, -0.22],
    [0.64, -0.17],
    [0.84, -0.058],
    [1, -0.046],
  ];
  wid: Curve = [
    [0, 0.016],
    [0.1, 0.045],
    [0.3, 0.076],
    [0.55, 0.06],
    [0.85, 0.022],
    [1, 0.014],
  ];
  eye = { s: 0.29, y: 0.62, r: 0.022, iris: "#c89a30", pupil: 0.55 };
  mouth = { len: 0.05, y: -0.12, beak: 1 };
  swim = { a0: 0.001, a1: 0.025, pow: 3, k: 3, flap: 0.4, rate: 1.1 };
  fins = [
    med(5, "top", [0.36, 0.45], [0.075, 0.05, 0.012], 0.7, 4),
    med(0, "top", [0.55, 0.9], [0.14, 0.12, 0.085, 0.055, 0.03], 0.55, 22),
    med(1, "bot", [0.57, 0.9], [0.13, 0.11, 0.08, 0.05, 0.028], 0.55, 22),
    tailfin([0.17, 0.165, 0.17, 0.165, 0.17], [-0.62, 0.62], 16),
    pair(3, 0.385, 0.02, [0.05, 0.085, 0.085, 0.05], [-0.6, 0.5], 0.6, 12),
    pair(4, 0.42, -0.95, [0.02, 0.04, 0.02], [-1.0, -0.6], 0.1, 4),
  ];
}

/**
 * Filefish: the triggerfish's way of swimming on a long thin body, with a drawn-out snout and a small upturned
 * mouth, one spine standing over the eye, low dorsal and anal fins set far back and a long broad tail.
 */
export class Filefish extends Fish<"filefish"> {
  readonly family = "filefish";
  motion = 1;
  body = 0.69;
  blunt = 0.01;
  scales = 0;
  relief = 0.3;
  gill = 0;
  top: Curve = [
    [0, 0.008],
    [0.08, 0.014],
    [0.17, 0.034],
    [0.27, 0.078],
    [0.4, 0.096],
    [0.56, 0.095],
    [0.75, 0.064],
    [0.92, 0.024],
    [1, 0.024],
  ];
  bot: Curve = [
    [0, -0.008],
    [0.08, -0.022],
    [0.19, -0.05],
    [0.33, -0.092],
    [0.5, -0.112],
    [0.68, -0.088],
    [0.9, -0.028],
    [1, -0.026],
  ];
  wid: Curve = [
    [0, 0.01],
    [0.08, 0.017],
    [0.22, 0.032],
    [0.45, 0.042],
    [0.75, 0.024],
    [1, 0.008],
  ];
  eye = { s: 0.27, y: 0.45, r: 0.019, iris: "#c89a30", pupil: 0.55 };
  mouth = { len: 0.035, y: 0.05, beak: 1 };
  // the puckered lips at the end of the snout
  lips = 0.0065;
  swim = { a0: 0.002, a1: 0.035, pow: 2.6, k: 3, flap: 0.4, rate: 0.8 };
  fins = [
    // the spine over the eye
    med(5, "top", [0.262, 0.292], [0.085, 0.03, 0.004], 0.25, 3),
    med(0, "top", [0.52, 0.89], [0.035, 0.056, 0.05, 0.04, 0.02], 0.5, 28),
    med(1, "bot", [0.55, 0.89], [0.035, 0.058, 0.05, 0.04, 0.02], 0.5, 28),
    tailfin([0.29, 0.315, 0.33, 0.315, 0.29], [-0.33, 0.33], 14),
    pair(3, 0.38, 0.0, [0.03, 0.055, 0.055, 0.03], [-0.5, 0.45], 0.55, 10),
  ];
}

/** Goatfish: a slim bottom feeder with two barbels under its chin. */
export class Goatfish extends Fish<"goatfish"> {
  readonly family = "goatfish";
  body = 0.8;
  blunt = 0.04;
  scales = 34;
  relief = 0.45;
  gill = 0.28;
  top: Curve = [
    [0, 0.014],
    [0.08, 0.064],
    [0.22, 0.108],
    [0.45, 0.108],
    [0.7, 0.068],
    [0.9, 0.035],
    [1, 0.034],
  ];
  bot: Curve = [
    [0, -0.028],
    [0.1, -0.058],
    [0.28, -0.074],
    [0.5, -0.074],
    [0.75, -0.052],
    [0.92, -0.032],
    [1, -0.034],
  ];
  wid: Curve = [
    [0, 0.016],
    [0.1, 0.038],
    [0.3, 0.06],
    [0.55, 0.048],
    [0.85, 0.018],
    [1, 0.01],
  ];
  eye = { s: 0.15, y: 0.55, r: 0.02, iris: "#d0c090", pupil: 0.55 };
  mouth = { len: 0.06, y: -0.5 };
  swim = { a0: 0.004, a1: 0.075, pow: 2.2, k: 5, flap: 0.3, rate: 1.1 };
  fins = [
    med(5, "top", [0.3, 0.45], [0.1, 0.08, 0.02], 0.6, 8),
    med(0, "top", [0.62, 0.78], [0.065, 0.05, 0.02], 0.7, 9),
    med(1, "bot", [0.64, 0.78], [0.06, 0.045, 0.02], 0.7, 8),
    tailfin([0.24, 0.16, 0.085, 0.07, 0.085, 0.16, 0.24], [-0.6, 0.6], 20),
    pair(3, 0.3, -0.25, [0.06, 0.11, 0.1, 0.05], [-0.5, 0.25], 0.45, 12),
    pair(4, 0.33, -0.9, [0.05, 0.09, 0.05], [-0.8, -0.35], 0.18, 6),
    // the barbels
    foil(4, {
      side: 1,
      s: [0.055, 0.066],
      y: -0.96,
      tip: [-0.11, -0.095, 0.016],
      chord: 0.007,
      curve: 0.025,
      th: 0.008,
    }),
  ];
}

/** Fusiliers: a slim, fast plankton feeder of open water with a deeply forked tail. */
export class Fusilier extends Fish<"fusilier"> {
  readonly family = "fusilier";
  body = 0.79;
  blunt = 0.03;
  scales = 70;
  relief = 0.35;
  gill = 0.27;
  top: Curve = [
    [0, 0.008],
    [0.09, 0.056],
    [0.24, 0.102],
    [0.46, 0.116],
    [0.7, 0.078],
    [0.9, 0.028],
    [1, 0.024],
  ];
  bot: Curve = [
    [0, -0.02],
    [0.09, -0.058],
    [0.25, -0.1],
    [0.47, -0.11],
    [0.7, -0.075],
    [0.9, -0.027],
    [1, -0.024],
  ];
  wid: Curve = [
    [0, 0.012],
    [0.12, 0.038],
    [0.35, 0.058],
    [0.62, 0.042],
    [0.88, 0.013],
    [1, 0.008],
  ];
  eye = { s: 0.125, y: 0.2, r: 0.024, iris: "#cfd2c8", pupil: 0.58 };
  mouth = { len: 0.055, y: -0.1 };
  swim = { a0: 0.002, a1: 0.095, pow: 3, k: 4.8, flap: 0.1, rate: 1.3 };
  fins = [
    med(
      0,
      "top",
      [0.3, 0.86],
      [0.06, 0.07, 0.04, 0.028, 0.022, 0.018],
      0.8,
      26,
    ),
    med(1, "bot", [0.62, 0.86], [0.05, 0.03, 0.022, 0.016], 0.8, 14),
    tailfin([0.27, 0.17, 0.08, 0.055, 0.08, 0.17, 0.27], [-0.66, 0.66], 22),
    pair(3, 0.29, -0.2, [0.05, 0.11, 0.12, 0.05], [-0.4, 0.1], 0.3, 12),
    pair(4, 0.34, -0.9, [0.04, 0.07, 0.04], [-0.8, -0.3], 0.14, 6),
  ];
}

/** Squirrelfish and soldierfish: large eyes, large hard scales and a spiny first dorsal fin. */
export class Squirrelfish extends Fish<"squirrelfish"> {
  readonly family = "squirrelfish";
  body = 0.78;
  blunt = 0.05;
  scales = 30;
  relief = 1.1;
  gill = 0.33;
  top: Curve = [
    [0, 0.022],
    [0.09, 0.092],
    [0.25, 0.142],
    [0.46, 0.14],
    [0.7, 0.088],
    [0.9, 0.035],
    [1, 0.034],
  ];
  bot: Curve = [
    [0, -0.042],
    [0.09, -0.086],
    [0.25, -0.122],
    [0.46, -0.122],
    [0.7, -0.078],
    [0.9, -0.033],
    [1, -0.034],
  ];
  wid: Curve = [
    [0, 0.024],
    [0.1, 0.05],
    [0.3, 0.07],
    [0.55, 0.052],
    [0.85, 0.019],
    [1, 0.01],
  ];
  eye = { s: 0.15, y: 0.3, r: 0.04, iris: "#b8503a", pupil: 0.66 };
  mouth = { len: 0.08, y: -0.25 };
  swim = { a0: 0.004, a1: 0.07, pow: 2.2, k: 5, flap: 0.35, rate: 0.9 };
  fins = [
    med(
      5,
      "top",
      [0.3, 0.64],
      [0.07, 0.085, 0.08, 0.065, 0.045, 0.02],
      0.45,
      11,
      {
        web: 0.55,
      },
    ),
    med(0, "top", [0.66, 0.86], [0.11, 0.08, 0.03], 0.7, 14),
    med(1, "bot", [0.66, 0.86], [0.11, 0.07, 0.025], 0.7, 12),
    tailfin([0.23, 0.16, 0.11, 0.1, 0.11, 0.16, 0.23], [-0.6, 0.6], 20),
    pair(3, 0.32, -0.25, [0.08, 0.13, 0.12, 0.07], [-0.6, 0.3], 0.45, 13),
    pair(4, 0.35, -0.9, [0.08, 0.13, 0.07], [-0.95, -0.4], 0.2, 7),
  ];
}

/** Cardinalfish: a small night feeder with a big head and eye and two separate dorsal fins. */
export class Cardinalfish extends Fish<"cardinalfish"> {
  readonly family = "cardinalfish";
  body = 0.77;
  blunt = 0.05;
  scales = 26;
  relief = 0.35;
  gill = 0.34;
  top: Curve = [
    [0, 0.02],
    [0.09, 0.09],
    [0.26, 0.145],
    [0.45, 0.14],
    [0.68, 0.085],
    [0.9, 0.052],
    [1, 0.052],
  ];
  bot: Curve = [
    [0, -0.045],
    [0.09, -0.09],
    [0.26, -0.13],
    [0.45, -0.128],
    [0.68, -0.076],
    [0.9, -0.05],
    [1, -0.052],
  ];
  wid: Curve = [
    [0, 0.028],
    [0.1, 0.052],
    [0.3, 0.07],
    [0.55, 0.052],
    [0.85, 0.021],
    [1, 0.012],
  ];
  eye = { s: 0.145, y: 0.34, r: 0.042, iris: "#b8a880", pupil: 0.66 };
  mouth = { len: 0.1, y: -0.2 };
  swim = { a0: 0.004, a1: 0.05, pow: 2, k: 4.2, flap: 0.6, rate: 0.8 };
  forked = false;
  apply(t: Traits<"cardinalfish">): void {
    super.apply(t);
    if (!this.forked) return;
    this.fins = this.fins.map((f) =>
      f.k === 2
        ? tailfin([0.34, 0.24, 0.11, 0.08, 0.11, 0.24, 0.34], [-0.62, 0.62], 18)
        : f,
    );
  }
  fins = [
    med(5, "top", [0.34, 0.47], [0.11, 0.085, 0.03], 0.4, 7),
    med(0, "top", [0.56, 0.72], [0.12, 0.09, 0.035], 0.6, 10),
    med(1, "bot", [0.6, 0.76], [0.11, 0.08, 0.03], 0.6, 10),
    tailfin([0.23, 0.2, 0.17, 0.2, 0.23], [-0.55, 0.55], 18),
    pair(3, 0.32, -0.18, [0.09, 0.14, 0.13, 0.08], [-0.65, 0.4], 0.55, 12),
    pair(4, 0.35, -0.9, [0.07, 0.12, 0.06], [-0.95, -0.45], 0.2, 6),
  ];
}

/** What gobies and lizardfish share: a long body that rests on its belly and paired fins, and hardly swims. */
export abstract class GobyBody<F extends FishFamily> extends Fish<F> {
  motion = 3;
  sit = 0.085;
  body = 0.81;
  blunt = 0.07;
  scales = 0;
  relief = 0.3;
  gill = 0.28;
  top: Curve = [
    [0, 0.044],
    [0.07, 0.085],
    [0.2, 0.098],
    [0.45, 0.085],
    [0.72, 0.064],
    [0.92, 0.046],
    [1, 0.046],
  ];
  bot: Curve = [
    [0, -0.036],
    [0.09, -0.065],
    [0.25, -0.076],
    [0.48, -0.07],
    [0.74, -0.054],
    [0.92, -0.042],
    [1, -0.046],
  ];
  wid: Curve = [
    [0, 0.036],
    [0.1, 0.062],
    [0.25, 0.064],
    [0.55, 0.042],
    [0.85, 0.019],
    [1, 0.012],
  ];
  eye = { s: 0.11, y: 0.66, r: 0.03, iris: "#a89058", pupil: 0.55 };
  mouth = { len: 0.075, y: -0.35 };
  swim = { a0: 0, a1: 0, pow: 2, k: 5, flap: 0.12, rate: 0.6 };
  fins = [
    med(5, "top", [0.27, 0.46], [0.075, 0.07, 0.03], 0.55, 8),
    med(0, "top", [0.48, 0.84], [0.062, 0.07, 0.065, 0.04], 0.7, 16),
    med(1, "bot", [0.52, 0.84], [0.04, 0.045, 0.028], 0.8, 12),
    tailfin([0.15, 0.175, 0.18, 0.175, 0.15], [-0.6, 0.6], 15),
    pair(3, 0.27, -0.45, [0.11, 0.17, 0.17, 0.11], [-0.85, 0.25], 0.65, 14),
    pair(4, 0.27, -0.88, [0.08, 0.12, 0.08], [-0.75, -0.3], 0.45, 6),
  ];
}

/** Gobies, blennies and hawkfish: small fish that rest on the rock on their fins. */
export class Goby extends GobyBody<"goby"> {
  readonly family = "goby";
  /** A tall first dorsal fin of separate spines, as hawkfish have. */
  spiny = false;
  apply(t: Traits<"goby">): void {
    super.apply(t);
    if (!this.spiny) return;
    this.fins = [
      med(5, "top", [0.26, 0.6], [0.09, 0.13, 0.12, 0.09], 0.5, 10, {
        web: 0.45,
      }),
      med(0, "top", [0.61, 0.86], [0.075, 0.07, 0.04], 0.7, 12),
      ...this.fins.slice(2),
    ];
  }
}

/**
 * Lizardfish: a long round body built on the goby's, a pointed flat head with the eyes high and forward, a mouth
 * reaching far behind them that shows its teeth, big pelvic fins it props itself on, and a small forked tail.
 */
export class Lizardfish extends GobyBody<"lizardfish"> {
  readonly family = "lizardfish";
  sit = 0.07;
  body = 0.86;
  blunt = 0.012;
  scales = 60;
  relief = 0.3;
  gill = 0.25;
  top: Curve = [
    [0, -0.002],
    [0.04, 0.024],
    [0.09, 0.047],
    [0.18, 0.062],
    [0.3, 0.068],
    [0.5, 0.061],
    [0.75, 0.04],
    [0.92, 0.024],
    [1, 0.025],
  ];
  bot: Curve = [
    [0, -0.014],
    [0.05, -0.038],
    [0.12, -0.054],
    [0.25, -0.062],
    [0.45, -0.058],
    [0.75, -0.038],
    [0.92, -0.022],
    [1, -0.024],
  ];
  wid: Curve = [
    [0, 0.012],
    [0.05, 0.038],
    [0.13, 0.058],
    [0.25, 0.058],
    [0.5, 0.043],
    [0.8, 0.022],
    [1, 0.01],
  ];
  eye = { s: 0.09, y: 0.74, r: 0.024, iris: "#c8a050", pupil: 0.55 };
  mouth = { len: 0.17, y: -0.12 };
  jaws = true;
  gape = 0.17;
  fins = [
    med(0, "top", [0.34, 0.49], [0.095, 0.08, 0.05, 0.025], 0.7, 12),
    med(5, "top", [0.79, 0.83], [0.022, 0.012], 0.7, 3),
    med(1, "bot", [0.68, 0.82], [0.045, 0.032, 0.012], 0.7, 9),
    tailfin([0.17, 0.125, 0.085, 0.125, 0.17], [-0.55, 0.55], 16),
    pair(3, 0.25, -0.2, [0.055, 0.09, 0.05], [-0.6, 0.2], 0.55, 12),
    pair(4, 0.3, -0.82, [0.08, 0.14, 0.11], [-0.75, -0.25], 0.5, 8),
  ];
}

/** Scorpionfish and stonefish: a heavy head, ragged spines, and patience. */
export class Scorpionfish extends Fish<"scorpionfish"> {
  readonly family = "scorpionfish";
  motion = 3;
  sit = 0.13;
  spikes: [number, number] = [90, 0.032];
  body = 0.79;
  blunt = 0.06;
  scales = 0;
  relief = 1;
  gill = 0.36;
  top: Curve = [
    [0, 0.038],
    [0.08, 0.098],
    [0.17, 0.13],
    [0.24, 0.12],
    [0.34, 0.15],
    [0.55, 0.12],
    [0.8, 0.06],
    [1, 0.046],
  ];
  bot: Curve = [
    [0, -0.052],
    [0.09, -0.105],
    [0.25, -0.138],
    [0.45, -0.128],
    [0.68, -0.08],
    [0.9, -0.042],
    [1, -0.046],
  ];
  wid: Curve = [
    [0, 0.052],
    [0.1, 0.085],
    [0.25, 0.098],
    [0.5, 0.072],
    [0.8, 0.03],
    [1, 0.014],
  ];
  eye = { s: 0.14, y: 0.78, r: 0.026, iris: "#a8502c", pupil: 0.45 };
  mouth = { len: 0.14, y: 0.0 };
  swim = { a0: 0, a1: 0, pow: 2, k: 4, flap: 0.08, rate: 0.4 };
  fins = [
    med(5, "top", [0.27, 0.66], [0.09, 0.13, 0.12, 0.11, 0.09, 0.06], 0.4, 12, {
      web: 0.35,
    }),
    med(0, "top", [0.68, 0.9], [0.09, 0.1, 0.05], 0.6, 11),
    med(1, "bot", [0.66, 0.88], [0.08, 0.1, 0.04], 0.6, 8),
    tailfin([0.17, 0.2, 0.21, 0.2, 0.17], [-0.6, 0.6], 14),
    pair(3, 0.33, -0.3, [0.14, 0.22, 0.23, 0.19, 0.11], [-1.1, 0.55], 0.75, 16),
    pair(4, 0.34, -0.88, [0.09, 0.15, 0.09], [-1.0, -0.45], 0.45, 6),
  ];
  spiny = false;
  override apply(t: Traits<"scorpionfish">): void {
    super.apply(t);
    if (!this.spiny) return;
    // Leaf scorpionfish (Taenianotus): thin body with a continuous sail-high dorsal from eye to tail.
    this.spikes = [0, 0];
    this.fins = [
      med(
        5,
        "top",
        [0.16, 0.92],
        [0.14, 0.24, 0.27, 0.26, 0.24, 0.2, 0.12],
        0.32,
        16,
        { web: 0.86, wide: 0.01 },
      ),
      med(1, "bot", [0.6, 0.9], [0.1, 0.14, 0.12, 0.05], 0.55, 8),
      tailfin([0.22, 0.25, 0.26, 0.25, 0.22], [-0.62, 0.62], 14),
      pair(3, 0.34, -0.38, [0.1, 0.15, 0.15, 0.1], [-1.05, 0.25], 0.45, 12),
      pair(4, 0.36, -0.9, [0.09, 0.14, 0.09], [-1.0, -0.5], 0.22, 6),
    ];
  }
}

/** What anglerfish and frogfish share: a deep bag of a body, an upturned mouth, a lure and a perch on the rock. */
export abstract class AnglerBody<F extends FishFamily> extends Fish<F> {
  motion = 3;
  // the belly reaches 0.25 below the middle: it rests on it, not in the rock
  sit = 0.26;
  spikes: [number, number] = [220, 0.022];
  lure = 0.13;
  body = 0.8;
  blunt = 0.09;
  scales = 0;
  relief = 1.4;
  gill = 0;
  top: Curve = [
    [0, 0.06],
    [0.08, 0.17],
    [0.2, 0.25],
    [0.38, 0.29],
    [0.6, 0.23],
    [0.82, 0.11],
    [1, 0.08],
  ];
  bot: Curve = [
    [0, -0.08],
    [0.1, -0.18],
    [0.3, -0.25],
    [0.55, -0.22],
    [0.82, -0.1],
    [1, -0.08],
  ];
  wid: Curve = [
    [0, 0.05],
    [0.1, 0.11],
    [0.3, 0.14],
    [0.55, 0.11],
    [0.8, 0.045],
    [1, 0.03],
  ];
  eye = { s: 0.13, y: 0.55, r: 0.022, iris: "#a8502c", pupil: 0.5 };
  mouth = { len: 0.11, y: 0.35 };
  swim = { a0: 0, a1: 0, pow: 2, k: 4, flap: 0.05, rate: 0.3 };
  fins = [
    med(0, "top", [0.34, 0.9], [0.05, 0.1, 0.13, 0.14, 0.11, 0.05], 0.55, 14, {
      web: 0.7,
    }),
    med(5, "top", [0.2, 0.3], [0.07, 0.05, 0.02], 0.2, 4, { web: 0.6 }),
    med(1, "bot", [0.62, 0.88], [0.09, 0.12, 0.07], 0.6, 8),
    tailfin([0.2, 0.25, 0.27, 0.25, 0.2], [-0.72, 0.72], 11),
    pair(3, 0.5, -0.35, [0.13, 0.2, 0.22, 0.19, 0.12], [-1.0, 0.35], 0.95, 10),
    pair(4, 0.24, -0.93, [0.1, 0.15, 0.13], [-1.6, -0.9], 0.55, 6),
  ];
}

/** Anglerfish: a ragged bag of a body covered in short spines, and paired fins it stands on. */
export class Anglerfish extends AnglerBody<"anglerfish"> {
  readonly family = "anglerfish";
}

/**
 * Frogfish: the anglerfish's body, fatter and rounder and covered in soft lumps in place of spines, with thick
 * lips, a long lure, a big round tail and pectoral fins grown into jointed arms that it walks and sits on.
 */
export class Frogfish extends AnglerBody<"frogfish"> {
  readonly family = "frogfish";
  sit = 0.27;
  spikes: [number, number] = [0, 0];
  legs = true;
  lure = 0.17;
  body = 0.76;
  blunt = 0.1;
  relief = 1;
  top: Curve = [
    [0, 0.085],
    [0.07, 0.17],
    [0.18, 0.232],
    [0.33, 0.25],
    [0.52, 0.215],
    [0.72, 0.135],
    [0.87, 0.072],
    [1, 0.06],
  ];
  bot: Curve = [
    [0, -0.045],
    [0.08, -0.13],
    [0.22, -0.19],
    [0.42, -0.21],
    [0.62, -0.165],
    [0.8, -0.085],
    [0.9, -0.058],
    [1, -0.055],
  ];
  wid: Curve = [
    [0, 0.07],
    [0.1, 0.125],
    [0.3, 0.155],
    [0.55, 0.12],
    [0.8, 0.048],
    [1, 0.028],
  ];
  eye = { s: 0.13, y: 0.6, r: 0.022, iris: "#c8a030", pupil: 0.5 };
  // the lips are built (mesh.ts), so no mouth is painted
  mouth = { len: 0, y: -1 };
  // soft warts and hollows all over
  ridge = (s: number, a: number) =>
    (0.11 *
      Math.max(0, Math.sin(s * 23 + 2 * Math.sin(a * 2))) *
      Math.max(0, Math.sin(a * 5 + s * 9)) +
      0.035 * Math.sin(s * 47 + a * 3) * Math.sin(a * 9 - s * 13)) *
    Math.min(1, s * 8);
  fins = [
    med(
      0,
      "top",
      [0.4, 0.93],
      [0.045, 0.085, 0.1, 0.1, 0.085, 0.045],
      0.6,
      13,
      { web: 0.9 },
    ),
    med(1, "bot", [0.66, 0.9], [0.06, 0.095, 0.065], 0.7, 8),
    tailfin([0.19, 0.245, 0.265, 0.245, 0.19], [-0.75, 0.75], 10),
  ];
}

/** Pipefish, ghost pipefish and cornetfish: a stick with a long snout. */
export class Pipefish extends Fish<"pipefish"> {
  readonly family = "pipefish";
  body = 0.88;
  blunt = 0.006;
  scales = 0;
  relief = 0.4;
  gill = 0.27;
  top: Curve = [
    [0, 0.009],
    [0.14, 0.01],
    [0.2, 0.024],
    [0.35, 0.028],
    [0.7, 0.022],
    [0.92, 0.01],
    [1, 0.008],
  ];
  bot: Curve = [
    [0, -0.009],
    [0.14, -0.01],
    [0.2, -0.022],
    [0.35, -0.028],
    [0.7, -0.022],
    [0.92, -0.01],
    [1, -0.008],
  ];
  wid: Curve = [
    [0, 0.006],
    [0.14, 0.008],
    [0.22, 0.02],
    [0.45, 0.022],
    [0.75, 0.015],
    [1, 0.005],
  ];
  eye = { s: 0.19, y: 0.45, r: 0.012, iris: "#c0a060", pupil: 0.55 };
  mouth = { len: 0.012, y: 0.1 };
  swim = { a0: 0.001, a1: 0.035, pow: 2, k: 7, flap: 0.5, rate: 0.7 };
  filament = 0;
  apply(t: Traits<"pipefish">): void {
    super.apply(t);
    // A ghost pipefish: tall forked fans where a pipefish has small fins.
    if (this.frills) {
      this.fins = [
        med(
          5,
          "top",
          [0.34, 0.46],
          [0.07, 0.11, 0.09, 0.15, 0.1, 0.12, 0.06],
          0.55,
          7,
        ),
        med(
          0,
          "top",
          [0.62, 0.76],
          [0.06, 0.1, 0.065, 0.1, 0.05, 0.05],
          0.6,
          8,
        ),
        med(
          1,
          "bot",
          [0.64, 0.78],
          [0.06, 0.09, 0.06, 0.095, 0.045, 0.045],
          0.6,
          8,
        ),
        tailfin(
          [0.23, 0.13, 0.2, 0.14, 0.24, 0.14, 0.2, 0.13, 0.23],
          [-0.66, 0.66],
          9,
        ),
        pair(3, 0.33, -0.1, [0.05, 0.07, 0.07, 0.05], [-0.6, 0.6], 0.7, 9),
        pair(4, 0.42, -0.85, [0.1, 0.19, 0.17, 0.09], [-1.35, -0.35], 0.3, 7),
      ];
      return;
    }
    this.fins = [
      med(0, "top", [0.66, 0.78], [0.035, 0.03, 0.012], 0.6, 9),
      med(1, "bot", [0.68, 0.8], [0.03, 0.026, 0.01], 0.6, 8),
      tailfin([0.11, 0.13, 0.135, 0.13, 0.11], [-0.45, 0.45], 9),
      pair(3, 0.26, -0.2, [0.02, 0.035, 0.035, 0.02], [-0.6, 0.5], 0.7, 7),
    ];
    if (this.filament)
      this.fins.push(
        foil(2, {
          tail: 1,
          tip: [-this.filament, 0.004],
          chord: 0.003,
          root: 0.012,
          curve: 0.004,
          th: 0.003,
        }),
      );
  }
}

/** Porcupinefish: a puffer covered in spines. */
export class Porcupinefish extends PufferBody<"porcupinefish"> {
  readonly family = "porcupinefish";
  spikes: [number, number] = [230, 0.05];
  eye = { s: 0.15, y: 0.55, r: 0.04, iris: "#5a8a6a", pupil: 0.6 };
  mouth = { len: 0.045, y: -0.1, beak: 1 };
}
