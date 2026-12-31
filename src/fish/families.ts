// Families and body types. Each is a class holding the shape its species share: anatomy, fins, the way of
// swimming. A species is a data entry in species/ that names a family and states what it looks like; the family
// says which traits it accepts (src/species/schema.ts). To add a body type, extend its nearest relative.
import { Fish, foil, med, pair, tailfin } from "./base";
import { clamp } from "../maths/util";
import type { Curve, Fin } from "./types";
import type { Traits } from "../species/schema";
import type { FishFamily } from "../species/schema";

/* ---- open-water predators ---- */
export class Jack extends Fish<"jack"> {
  readonly family = "jack";
  body = 0.79;
  blunt = 0.05;
  scales = 95;
  relief = 0.45;
  gill = 0.24;
  top: Curve = [
    [0, 0.034],
    [0.08, 0.088],
    [0.2, 0.13],
    [0.4, 0.155],
    [0.65, 0.105],
    [0.9, 0.022],
    [1, 0.015],
  ];
  bot: Curve = [
    [0, -0.048],
    [0.08, -0.09],
    [0.25, -0.13],
    [0.45, -0.145],
    [0.65, -0.095],
    [0.9, -0.022],
    [1, -0.015],
  ];
  wid: Curve = [
    [0, 0.026],
    [0.12, 0.046],
    [0.35, 0.062],
    [0.6, 0.045],
    [0.88, 0.014],
    [1, 0.01],
  ];
  eye = { s: 0.115, y: 0.18, r: 0.021, iris: "#c8c2a0", pupil: 0.55 };
  mouth = { len: 0.09, y: -0.35 };
  swim = {
    a0: 0.004,
    a1: 0.09,
    pow: 2.7,
    k: 4.6,
    flap: 0.06,
    rate: 1.2,
    stride: 0.72,
  };
  fins = [
    med(
      0,
      "top",
      [0.44, 0.93],
      [0.12, 0.075, 0.035, 0.022, 0.015, 0.012],
      0.9,
      26,
    ),
    med(5, "top", [0.27, 0.4], [0.045, 0.055, 0.02], 0.5, 7),
    med(
      1,
      "bot",
      [0.5, 0.93],
      [0.11, 0.065, 0.032, 0.02, 0.015, 0.012],
      0.9,
      24,
    ),
    tailfin([0.27, 0.17, 0.075, 0.05, 0.075, 0.17, 0.27], [-0.72, 0.72], 26),
    pair(3, 0.27, -0.18, [0.05, 0.17, 0.23, 0.06], [-0.32, 0.02], 0.22, 16),
    pair(4, 0.32, -0.9, [0.05, 0.07, 0.04], [-0.8, -0.3], 0.12, 6),
  ];
}
export class Barracuda extends Fish<"barracuda"> {
  readonly family = "barracuda";
  body = 0.84;
  blunt = 0.03;
  scales = 120;
  relief = 0.4;
  gill = 0.27;
  top: Curve = [
    [0, 0.006],
    [0.1, 0.028],
    [0.25, 0.048],
    [0.5, 0.064],
    [0.8, 0.045],
    [0.95, 0.027],
    [1, 0.027],
  ];
  bot: Curve = [
    [0, -0.01],
    [0.1, -0.034],
    [0.25, -0.05],
    [0.5, -0.062],
    [0.8, -0.042],
    [0.95, -0.027],
    [1, -0.027],
  ];
  wid: Curve = [
    [0, 0.008],
    [0.1, 0.02],
    [0.25, 0.035],
    [0.5, 0.046],
    [0.8, 0.03],
    [1, 0.012],
  ];
  eye = { s: 0.155, y: 0.3, r: 0.0145, iris: "#c9c6a8", pupil: 0.55 };
  mouth = { len: 0.13, y: -0.1 };
  swim = {
    a0: 0.005,
    a1: 0.085,
    pow: 2.1,
    k: 5.5,
    flap: 0.05,
    rate: 0.8,
    stride: 0.7,
  };
  fins = [
    med(5, "top", [0.42, 0.52], [0.055, 0.05, 0.015], 0.8, 6),
    med(0, "top", [0.7, 0.8], [0.075, 0.05, 0.02], 0.8, 10),
    med(1, "bot", [0.71, 0.8], [0.07, 0.045, 0.02], 0.8, 10),
    tailfin([0.19, 0.13, 0.07, 0.05, 0.07, 0.13, 0.19], [-0.62, 0.62], 22),
    pair(3, 0.29, -0.1, [0.05, 0.075, 0.04], [-0.4, 0.1], 0.3, 10),
    pair(4, 0.4, -0.9, [0.04, 0.05, 0.03], [-0.7, -0.3], 0.1, 6),
  ];
}
export class Billfish extends Fish<"billfish"> {
  readonly family = "billfish";
  body = 0.86;
  blunt = 0.004;
  e = 2.2;
  scales = 0;
  gill = 0.33;
  top: Curve = [
    [0, 0.003],
    [0.1, 0.006],
    [0.19, 0.013],
    [0.25, 0.045],
    [0.31, 0.088],
    [0.38, 0.1],
    [0.55, 0.08],
    [0.8, 0.024],
    [0.95, 0.014],
    [1, 0.013],
  ];
  bot: Curve = [
    [0, -0.003],
    [0.1, -0.005],
    [0.19, -0.012],
    [0.25, -0.04],
    [0.33, -0.066],
    [0.45, -0.076],
    [0.6, -0.066],
    [0.8, -0.032],
    [0.95, -0.014],
    [1, -0.013],
  ];
  wid: Curve = [
    [0, 0.003],
    [0.1, 0.006],
    [0.19, 0.012],
    [0.26, 0.03],
    [0.36, 0.048],
    [0.55, 0.045],
    [0.8, 0.022],
    [0.95, 0.013],
    [1, 0.01],
  ];
  eye = { s: 0.262, y: 0.02, r: 0.0125, iris: "#4a5a66", pupil: 0.62 };
  mouth = { len: 0.135, y: -0.35, from: 0.17 };
  swim = {
    a0: 0.004,
    a1: 0.08,
    pow: 2.8,
    k: 3.6,
    flap: 0.02,
    rate: 1.1,
    stride: 0.9,
  };
  fins = [
    med(
      0,
      "top",
      [0.32, 0.8],
      [0.105, 0.075, 0.04, 0.028, 0.022, 0.018, 0.012],
      1.0,
      38,
      { lead: 0.35 },
    ),
    foil(1, { on: "bot", s: [0.63, 0.71], tip: [-0.055, -0.062], chord: 0.01 }),
    foil(5, { on: "top", s: [0.86, 0.89], tip: [-0.03, 0.018], chord: 0.006 }),
    foil(2, {
      tail: 1,
      tip: [-0.125, 0.175],
      chord: 0.014,
      root: 0.075,
      curve: 0.022,
    }),
    foil(2, {
      tail: -1,
      tip: [-0.125, -0.175],
      chord: 0.014,
      root: 0.075,
      curve: 0.022,
    }),
    foil(3, {
      side: 1,
      s: [0.35, 0.4],
      y: -0.45,
      tip: [-0.085, -0.03, 0.135],
      chord: 0.01,
    }),
    pair(4, 0.37, -0.93, [0.09, 0.1], [-0.42, -0.3], 0.05, 3),
  ];
}
export class Shark extends Fish<"shark"> {
  readonly family = "shark";
  // a whitetip wears white on the first dorsal and the upper tail lobe only
  override apply(t: Traits<"shark">): void {
    super.apply(t);
    // a species may give its own first and second dorsal and pectoral fins
    const { dorsal, second, pectoral } = t.proportions ?? {};
    this.fins = this.fins.map((f) => {
      const o = f.foil;
      if (!o) return f;
      const back = f.k === 0 ? dorsal : f.k === 5 ? second : undefined;
      if (back) {
        const [from, to, x, y, chord] = back;
        return foil(f.k, { ...o, s: [from, to], tip: [x, y], chord });
      }
      if (f.k !== 3 || !pectoral) return f;
      const [x, y, z, chord] = pectoral;
      return foil(3, { ...o, tip: [x, y, z], chord });
    });
    if (t.fins.name === "white-tips")
      this.fins = this.fins.map((f) =>
        f.foil?.tail === -1 ? { ...f, foil: { ...f.foil, plain: true } } : f,
      );
  }
  body = 0.77;
  blunt = 0.055;
  e = 2.05;
  scales = 0;
  relief = 0.35;
  gill = 0;
  top: Curve = [
    [0, 0.016],
    [0.05, 0.036],
    [0.15, 0.057],
    [0.35, 0.072],
    [0.55, 0.062],
    [0.8, 0.03],
    [0.95, 0.02],
    [1, 0.022],
  ];
  bot: Curve = [
    [0, -0.014],
    [0.05, -0.026],
    [0.15, -0.044],
    [0.35, -0.062],
    [0.55, -0.054],
    [0.8, -0.026],
    [0.95, -0.017],
    [1, -0.016],
  ];
  wid: Curve = [
    [0, 0.04],
    [0.04, 0.052],
    [0.12, 0.062],
    [0.3, 0.068],
    [0.5, 0.056],
    [0.8, 0.022],
    [0.95, 0.012],
    [1, 0.009],
  ];
  eye = { s: 0.085, y: 0.12, r: 0.0068, iris: "#55513c", pupil: 0.42, slit: 1 };
  mouth = { len: 0.0, y: -1 };
  swim = {
    a0: 0.012,
    a1: 0.1,
    pow: 1.5,
    k: 6,
    flap: 0.03,
    rate: 0.62,
    stride: 0.85,
  };
  fins = [
    foil(0, {
      on: "top",
      s: [0.4, 0.55],
      tip: [-0.115, 0.108],
      chord: 0.024,
      curve: 0.01,
      th: 0.012,
    }),
    foil(5, {
      on: "top",
      s: [0.84, 0.89],
      tip: [-0.05, 0.03],
      chord: 0.012,
      curve: 0.012,
    }),
    foil(1, {
      on: "bot",
      s: [0.84, 0.89],
      tip: [-0.05, -0.032],
      chord: 0.012,
      curve: 0.012,
    }),
    foil(2, {
      tail: 1,
      tip: [-0.2, 0.135],
      chord: 0.042,
      dir: [-0.25, -0.97],
      root: 0.1,
      curve: 0.012,
      notch: 1,
    }),
    foil(2, {
      tail: -1,
      tip: [-0.085, -0.09],
      chord: 0.02,
      dir: [-0.9, 0.3],
      root: 0.1,
      curve: 0.006,
    }),
    foil(3, {
      side: 1,
      s: [0.25, 0.36],
      y: -0.62,
      tip: [-0.085, -0.045, 0.15],
      chord: 0.03,
      curve: 0.01,
      th: 0.011,
    }),
    foil(4, {
      side: 1,
      s: [0.64, 0.7],
      y: -0.75,
      tip: [-0.045, -0.028, 0.045],
      chord: 0.014,
      curve: 0.01,
    }),
  ];
}

/**
 * Zebra shark: the shark's foil fins on a shape of its own. A broad, blunt head, ridges running along the back and
 * sides, and a long low tail nearly as long as the body. It lies on the bottom by day.
 */
export class ZebraShark extends Fish<"zebra-shark"> {
  readonly family = "zebra-shark";
  body = 0.74;
  blunt = 0.07;
  e = 2.2;
  scales = 0;
  relief = 0.35;
  gill = 0;
  sit = 0.055;
  top: Curve = [
    [0, 0.012],
    [0.035, 0.039],
    [0.104, 0.062],
    [0.216, 0.083],
    [0.346, 0.086],
    [0.519, 0.061],
    [0.692, 0.048],
    [0.865, 0.042],
    [1, 0.031],
  ];
  bot: Curve = [
    [0, -0.018],
    [0.035, -0.036],
    [0.13, -0.049],
    [0.303, -0.056],
    [0.476, -0.047],
    [0.649, -0.039],
    [0.865, -0.033],
    [1, -0.028],
  ];
  wid: Curve = [
    [0, 0.048],
    [0.035, 0.074],
    [0.104, 0.09],
    [0.19, 0.09],
    [0.346, 0.069],
    [0.519, 0.042],
    [0.692, 0.023],
    [0.865, 0.012],
    [1, 0.007],
  ];
  // one ridge along the back ahead of the first dorsal, and two down each side
  ridge = (s: number, a: number): number => {
    const x = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))),
      at = (a0: number) => Math.exp(-(((x - a0) / 0.14) ** 2)),
      along = clamp((s - 0.12) * 10, 0, 1) * clamp((1 - s) * 6, 0, 1);
    return (
      along * (0.2 * at(0) * (s < 0.4 ? 1 : 0) + 0.17 * (at(0.72) + at(1.35)))
    );
  };
  eye = { s: 0.082, y: 0.22, r: 0.0075, iris: "#8a8a72", pupil: 0.4, slit: 1 };
  mouth = { len: 0.048, y: -0.62 };
  swim = {
    a0: 0.006,
    a1: 0.085,
    pow: 1.7,
    k: 6.5,
    flap: 0.03,
    rate: 0.45,
    stride: 0.8,
  };
  fins = [
    // the first dorsal at mid back, running out of the ridge, and the smaller second close behind it
    foil(0, {
      on: "top",
      s: [0.35, 0.52],
      tip: [-0.086, 0.098],
      chord: 0.038,
      curve: 0.008,
      th: 0.01,
      full: true,
    }),
    foil(5, {
      on: "top",
      s: [0.571, 0.649],
      tip: [-0.045, 0.038],
      chord: 0.03,
      curve: 0.008,
    }),
    foil(1, {
      on: "bot",
      s: [0.692, 0.778],
      tip: [-0.055, -0.03],
      chord: 0.022,
      curve: 0.008,
    }),
    // the tail: a long low blade, hardly raised, with next to no lower lobe
    foil(2, {
      tail: 1,
      tip: [-0.27, 0.038],
      chord: 0.084,
      dir: [-0.05, -1],
      root: 0.12,
      curve: 0.006,
      notch: 1,
      full: true,
    }),
    foil(2, {
      tail: -1,
      tip: [-0.14, -0.02],
      chord: 0.04,
      dir: [-1, 0.1],
      root: 0.1,
      curve: 0.004,
      full: true,
    }),
    foil(3, {
      side: 1,
      s: [0.19, 0.35],
      y: -0.72,
      tip: [-0.085, -0.07, 0.19],
      chord: 0.105,
      curve: 0.008,
      th: 0.01,
      full: true,
    }),
    foil(4, {
      side: 1,
      s: [0.458, 0.545],
      y: -0.8,
      tip: [-0.06, -0.028, 0.05],
      chord: 0.032,
      curve: 0.008,
    }),
  ];
}

/**
 * Sea snake: the moray's long body with no fins at all. A small blunt head on a slight neck, a thick even body and
 * a tail pressed flat into an upright paddle. It swims in long waves that grow towards the tail.
 */
export class SeaSnake extends Fish<"sea-snake"> {
  readonly family = "sea-snake";
  body = 0.995;
  blunt = 0.018;
  scales = 0;
  relief = 0.3;
  gill = 0;
  e = 2.1;
  top: Curve = [
    [0, 0.008],
    [0.015, 0.018],
    [0.035, 0.022],
    [0.075, 0.019],
    [0.2, 0.027],
    [0.45, 0.031],
    [0.68, 0.027],
    [0.82, 0.019],
    [0.88, 0.028],
    [0.94, 0.035],
    [0.98, 0.028],
    [1, 0.008],
  ];
  bot: Curve = [
    [0, -0.007],
    [0.015, -0.014],
    [0.035, -0.018],
    [0.075, -0.018],
    [0.2, -0.028],
    [0.45, -0.031],
    [0.68, -0.027],
    [0.82, -0.019],
    [0.88, -0.027],
    [0.94, -0.033],
    [0.98, -0.027],
    [1, -0.008],
  ];
  wid: Curve = [
    [0, 0.008],
    [0.015, 0.015],
    [0.035, 0.018],
    [0.075, 0.015],
    [0.2, 0.022],
    [0.45, 0.025],
    [0.68, 0.02],
    [0.82, 0.011],
    [0.9, 0.0045],
    [1, 0.0018],
  ];
  eye = { s: 0.027, y: 0.34, r: 0.0055, iris: "#3a2c18", pupil: 0.7 };
  mouth = { len: 0.04, y: -0.3 };
  swim = { a0: 0.006, a1: 0.075, pow: 0.8, k: 12, flap: 0, rate: 0.7 };
  fins: Fin[] = [];
}

/* ---- reef fish ---- */
export class Snapper extends Fish<"snapper"> {
  readonly family = "snapper";
  scales = 50;
  eye = { s: 0.13, y: 0.34, r: 0.022, iris: "#c9b48a", pupil: 0.55 };
  swim = { a0: 0.004, a1: 0.085, pow: 2.2, k: 5.2, flap: 0.15, rate: 1 };
}
export class Grouper extends Fish<"grouper"> {
  readonly family = "grouper";
  body = 0.81;
  scales = 84;
  relief = 0.4;
  gill = 0.33;
  blunt = 0.05;
  top: Curve = [
    [0, 0.022],
    [0.12, 0.065],
    [0.3, 0.12],
    [0.5, 0.122],
    [0.75, 0.086],
    [0.92, 0.056],
    [1, 0.056],
  ];
  bot: Curve = [
    [0, -0.058],
    [0.1, -0.07],
    [0.3, -0.115],
    [0.5, -0.115],
    [0.75, -0.078],
    [0.92, -0.054],
    [1, -0.056],
  ];
  wid: Curve = [
    [0, 0.04],
    [0.12, 0.056],
    [0.3, 0.08],
    [0.5, 0.072],
    [0.8, 0.034],
    [1, 0.013],
  ];
  eye = { s: 0.16, y: 0.52, r: 0.0175, iris: "#d8742a", pupil: 0.5 };
  mouth = { len: 0.13, y: -0.22 };
  swim = {
    a0: 0.003,
    a1: 0.052,
    pow: 2,
    k: 4.6,
    flap: 0.35,
    rate: 0.7,
    stride: 0.6,
  };
  fins = [
    med(
      0,
      "top",
      [0.3, 0.93],
      [0.045, 0.06, 0.058, 0.062, 0.085, 0.07, 0.03],
      0.35,
      26,
    ),
    med(1, "bot", [0.66, 0.92], [0.05, 0.08, 0.075, 0.03], 0.4, 12),
    tailfin([0.15, 0.185, 0.195, 0.185, 0.15], [-0.72, 0.72]),
    pair(3, 0.34, -0.18, [0.12, 0.17, 0.17, 0.12], [-0.75, 0.45], 0.55, 16),
    pair(4, 0.36, -0.86, [0.07, 0.12, 0.08], [-0.9, -0.4], 0.2, 7),
  ];
  spiny = false;
  forked = false;
  override apply(t: Traits<"grouper">): void {
    super.apply(t);
    // coralgroupers: a tail cut slightly inwards instead of rounded
    if (this.forked)
      this.fins = this.fins.map((f) =>
        f.k === 2
          ? tailfin([0.215, 0.185, 0.155, 0.185, 0.215], [-0.64, 0.64])
          : f,
      );
    if (!this.spiny) return;
    // Pacific rockfish (Sebastes): heavy head, thick webbed notched spiny dorsal, soft rear dorsal, tucked pectorals.
    this.fins = [
      med(
        5,
        "top",
        [0.24, 0.63],
        [0.08, 0.135, 0.155, 0.145, 0.13, 0.1, 0.065],
        0.44,
        13,
        { web: 0.68, wide: 0.022 },
      ),
      med(0, "top", [0.64, 0.9], [0.09, 0.145, 0.125, 0.045], 0.52, 13),
      med(1, "bot", [0.65, 0.89], [0.09, 0.13, 0.105, 0.035], 0.5, 10),
      tailfin([0.2, 0.215, 0.195, 0.215, 0.2], [-0.64, 0.64], 16),
      pair(3, 0.32, -0.34, [0.11, 0.165, 0.165, 0.11], [-0.95, 0.15], 0.42, 14),
      pair(4, 0.35, -0.88, [0.085, 0.14, 0.095], [-0.95, -0.45], 0.26, 7),
    ];
  }
}
export class Damselfish extends Fish<"damselfish"> {
  readonly family = "damselfish";
  scales = 30;
  top: Curve = [
    [0, 0.036],
    [0.1, 0.092],
    [0.3, 0.13],
    [0.5, 0.13],
    [0.75, 0.08],
    [0.92, 0.038],
    [1, 0.038],
  ];
  bot: Curve = [
    [0, -0.042],
    [0.1, -0.085],
    [0.3, -0.12],
    [0.5, -0.12],
    [0.75, -0.075],
    [0.92, -0.036],
    [1, -0.038],
  ];
  eye = { s: 0.13, y: 0.22, r: 0.028, iris: "#8f97a0", pupil: 0.58 };
  fins = [
    med(0, "top", [0.26, 0.88], [0.05, 0.065, 0.07, 0.09, 0.13, 0.04], 0.8, 22),
    med(1, "bot", [0.58, 0.88], [0.05, 0.08, 0.11, 0.03], 0.8, 12),
    tailfin([0.26, 0.17, 0.1, 0.17, 0.26], [-0.55, 0.55]),
    ...(this as Fish).fins.slice(3),
  ];
  forked = false;
  apply(t: Traits<"damselfish">): void {
    super.apply(t);
    // surfperches: a long soft dorsal that peaks early and a forked tail
    if (this.forked) {
      this.fins = [
        med(
          0,
          "top",
          [0.3, 0.88],
          [0.04, 0.065, 0.11, 0.1, 0.075, 0.035],
          0.7,
          24,
        ),
        med(1, "bot", [0.55, 0.88], [0.05, 0.075, 0.06, 0.03], 0.6, 14),
        tailfin([0.29, 0.2, 0.1, 0.2, 0.29], [-0.58, 0.58]),
        ...this.fins.slice(3),
      ];
      return;
    }
    // damselfish with painted patterns (not the regal demoiselle) have rounded fins
    if (t.pattern.name !== "marks") return;
    this.fins = [
      med(
        0,
        "top",
        [0.26, 0.86],
        [0.05, 0.08, 0.09, 0.095, 0.085, 0.04],
        0.6,
        22,
      ),
      med(1, "bot", [0.56, 0.86], [0.06, 0.095, 0.09, 0.04], 0.6, 12),
      tailfin([0.15, 0.17, 0.155, 0.17, 0.15], [-0.6, 0.6]),
      ...this.fins.slice(3),
    ];
  }
}
export class Clownfish extends Fish<"clownfish"> {
  readonly family = "clownfish";
  body = 0.8;
  blunt = 0.085;
  scales = 58;
  relief = 0.42;
  gill = 0.27;
  top: Curve = [
    [0, 0.055],
    [0.08, 0.112],
    [0.25, 0.16],
    [0.45, 0.172],
    [0.7, 0.118],
    [0.9, 0.062],
    [1, 0.06],
  ];
  bot: Curve = [
    [0, -0.066],
    [0.08, -0.108],
    [0.25, -0.15],
    [0.45, -0.158],
    [0.7, -0.11],
    [0.9, -0.06],
    [1, -0.06],
  ];
  wid: Curve = [
    [0, 0.045],
    [0.1, 0.068],
    [0.3, 0.084],
    [0.5, 0.074],
    [0.8, 0.034],
    [1, 0.014],
  ];
  eye = { s: 0.135, y: 0.25, r: 0.026, iris: "#e07a18", pupil: 0.62 };
  mouth = { len: 0.055, y: -0.24 };
  swim = { a0: 0.022, a1: 0.085, pow: 1.2, k: 4.2, flap: 0.7, rate: 1.5 };
  fins = [
    med(
      0,
      "top",
      [0.27, 0.88],
      [0.055, 0.08, 0.072, 0.07, 0.105, 0.095, 0.03],
      0.45,
      24,
    ),
    med(1, "bot", [0.62, 0.88], [0.06, 0.1, 0.095, 0.03], 0.45, 13),
    tailfin([0.15, 0.185, 0.2, 0.185, 0.15], [-0.7, 0.7], 16),
    pair(3, 0.31, -0.12, [0.13, 0.185, 0.19, 0.13], [-0.85, 0.6], 0.75, 15),
    pair(4, 0.34, -0.86, [0.07, 0.14, 0.09], [-1.0, -0.45], 0.25, 7),
  ];
}
export class Lionfish extends Fish<"lionfish"> {
  readonly family = "lionfish";
  body = 0.78;
  scales = 88;
  relief = 0.5;
  gill = 0.31;
  blunt = 0.05;
  top: Curve = [
    [0, 0.026],
    [0.1, 0.062],
    [0.22, 0.105],
    [0.4, 0.115],
    [0.65, 0.085],
    [0.9, 0.042],
    [1, 0.042],
  ];
  bot: Curve = [
    [0, -0.058],
    [0.1, -0.075],
    [0.28, -0.11],
    [0.45, -0.108],
    [0.65, -0.08],
    [0.9, -0.04],
    [1, -0.042],
  ];
  wid: Curve = [
    [0, 0.036],
    [0.12, 0.06],
    [0.3, 0.08],
    [0.5, 0.062],
    [0.8, 0.028],
    [1, 0.011],
  ];
  eye = { s: 0.155, y: 0.62, r: 0.019, iris: "#a8552e", pupil: 0.45 };
  mouth = { len: 0.11, y: -0.18 };
  swim = { a0: 0.006, a1: 0.035, pow: 1.6, k: 3.5, flap: 0.22, rate: 0.5 };
  fins = [
    med(
      5,
      "top",
      [0.22, 0.68],
      [0.2, 0.27, 0.29, 0.28, 0.25, 0.19, 0.13],
      0.42,
      13,
      { web: 0.26, wide: 0.012 },
    ),
    med(0, "top", [0.7, 0.92], [0.1, 0.14, 0.13, 0.05], 0.5, 11),
    med(1, "bot", [0.68, 0.92], [0.09, 0.14, 0.12, 0.05], 0.5, 9),
    tailfin([0.18, 0.215, 0.22, 0.215, 0.18], [-0.5, 0.5], 14),
    pair(
      3,
      0.33,
      -0.05,
      [0.26, 0.36, 0.42, 0.42, 0.38, 0.3, 0.22],
      [-1.35, 1.05],
      0.85,
      14,
    ),
    pair(4, 0.36, -0.88, [0.12, 0.21, 0.15], [-1.1, -0.55], 0.35, 6),
  ];
  web3 = 0.38;
}
export class Batfish extends Fish<"batfish"> {
  readonly family = "batfish";
  body = 0.8;
  blunt = 0.12;
  scales = 82;
  relief = 0.3;
  gill = 0.27;
  top: Curve = [
    [0, 0.07],
    [0.07, 0.165],
    [0.2, 0.255],
    [0.4, 0.31],
    [0.65, 0.235],
    [0.88, 0.085],
    [1, 0.06],
  ];
  bot: Curve = [
    [0, -0.09],
    [0.08, -0.155],
    [0.22, -0.235],
    [0.42, -0.285],
    [0.65, -0.215],
    [0.88, -0.08],
    [1, -0.06],
  ];
  wid: Curve = [
    [0, 0.032],
    [0.12, 0.052],
    [0.35, 0.07],
    [0.6, 0.046],
    [0.88, 0.018],
    [1, 0.01],
  ];
  eye = { s: 0.115, y: 0.22, r: 0.026, iris: "#b89a3a", pupil: 0.55 };
  mouth = { len: 0.045, y: -0.28 };
  swim = { a0: 0.004, a1: 0.055, pow: 2.2, k: 4, flap: 0.35, rate: 0.7 };
  fins = [
    med(0, "top", [0.34, 0.95], [0.06, 0.11, 0.17, 0.19, 0.13, 0.04], 0.75, 34),
    med(1, "bot", [0.42, 0.95], [0.07, 0.14, 0.19, 0.17, 0.1, 0.04], 0.75, 28),
    tailfin([0.18, 0.185, 0.185, 0.185, 0.18], [-0.62, 0.62]),
    pair(3, 0.33, -0.05, [0.08, 0.12, 0.12, 0.07], [-0.5, 0.35], 0.5, 14),
    pair(4, 0.36, -0.94, [0.1, 0.26, 0.13], [-1.0, -0.75], 0.08, 6),
  ];
}
export class Angelfish extends Fish<"angelfish"> {
  readonly family = "angelfish";
  body = 0.82;
  blunt = 0.05;
  scales = 74;
  relief = 0.4;
  gill = 0.29;
  top: Curve = [
    [0, 0.026],
    [0.09, 0.112],
    [0.22, 0.21],
    [0.42, 0.265],
    [0.65, 0.23],
    [0.86, 0.11],
    [1, 0.055],
  ];
  bot: Curve = [
    [0, -0.054],
    [0.09, -0.122],
    [0.22, -0.2],
    [0.42, -0.25],
    [0.65, -0.215],
    [0.86, -0.1],
    [1, -0.055],
  ];
  wid: Curve = [
    [0, 0.026],
    [0.12, 0.055],
    [0.32, 0.078],
    [0.6, 0.05],
    [0.88, 0.018],
    [1, 0.01],
  ];
  eye = { s: 0.155, y: 0.3, r: 0.0195, iris: "#a86c20", pupil: 0.55 };
  mouth = { len: 0.04, y: -0.2 };
  lobes = false;
  override apply(t: Traits<"angelfish">): void {
    super.apply(t);
    if (!this.lobes) return;
    // rounded lobes at the back of the dorsal and anal fins, a large pectoral and long pelvic fins
    this.fins = [
      med(
        0,
        "top",
        [0.26, 0.97],
        [0.028, 0.04, 0.052, 0.072, 0.11, 0.15, 0.1],
        0.95,
        34,
      ),
      med(1, "bot", [0.5, 0.97], [0.042, 0.064, 0.095, 0.125, 0.075], 0.95, 24),
      this.fins[2],
      pair(3, 0.34, -0.14, [0.14, 0.2, 0.205, 0.15], [-0.85, 0.45], 0.45, 18),
      pair(4, 0.35, -0.93, [0.08, 0.27, 0.07], [-0.75, -0.45], 0.12, 6),
    ];
  }
  swim = { a0: 0.003, a1: 0.045, pow: 2.2, k: 4, flap: 0.6, rate: 0.8 };
  fins = [
    med(
      0,
      "top",
      [0.26, 0.97],
      [0.03, 0.045, 0.06, 0.085, 0.11, 0.075, 0.03],
      0.75,
      34,
    ),
    med(1, "bot", [0.5, 0.97], [0.045, 0.075, 0.1, 0.07, 0.03], 0.75, 24),
    tailfin([0.155, 0.175, 0.18, 0.175, 0.155], [-0.6, 0.6]),
    pair(3, 0.34, -0.12, [0.1, 0.145, 0.14, 0.09], [-0.7, 0.45], 0.6, 16),
    pair(4, 0.36, -0.93, [0.07, 0.17, 0.08], [-1.0, -0.6], 0.12, 6),
  ];
}
export class MoorishIdol extends Fish<"moorish-idol"> {
  readonly family = "moorish-idol";
  body = 0.84;
  blunt = 0.02;
  scales = 0;
  relief = 0.3;
  gill = 0.33;
  top: Curve = [
    [0, 0.004],
    [0.08, 0.02],
    [0.16, 0.09],
    [0.28, 0.225],
    [0.45, 0.295],
    [0.65, 0.225],
    [0.88, 0.07],
    [1, 0.045],
  ];
  bot: Curve = [
    [0, -0.016],
    [0.08, -0.036],
    [0.16, -0.095],
    [0.3, -0.215],
    [0.45, -0.265],
    [0.65, -0.2],
    [0.88, -0.065],
    [1, -0.045],
  ];
  wid: Curve = [
    [0, 0.01],
    [0.1, 0.026],
    [0.3, 0.058],
    [0.55, 0.044],
    [0.85, 0.017],
    [1, 0.009],
  ];
  eye = { s: 0.225, y: 0.3, r: 0.0185, iris: "#5a2a14", pupil: 0.6 };
  mouth = { len: 0.028, y: -0.15 };
  swim = { a0: 0.003, a1: 0.05, pow: 2.2, k: 4, flap: 0.55, rate: 0.9 };
  fins = [
    med(
      0,
      "top",
      [0.36, 0.97],
      [0.62, 0.3, 0.17, 0.12, 0.09, 0.05, 0.02],
      1.15,
      34,
      { pw: 1.6 },
    ),
    med(1, "bot", [0.46, 0.97], [0.17, 0.13, 0.09, 0.05, 0.02], 0.9, 26),
    tailfin([0.165, 0.145, 0.13, 0.145, 0.165], [-0.62, 0.62]),
    pair(3, 0.37, -0.08, [0.07, 0.1, 0.1, 0.06], [-0.5, 0.35], 0.5, 14),
    pair(4, 0.38, -0.93, [0.07, 0.14, 0.08], [-0.9, -0.55], 0.1, 6),
  ];
}

/**
 * Sharksucker (remora): a long slim body with a broad flat head, a jutting lower jaw, the sucker disc on top of the
 * head (its first dorsal fin, reshaped) and long low dorsal and anal fins set far back.
 */
export class Remora extends Fish<"remora"> {
  readonly family = "remora";
  body = 0.87;
  blunt = 0.025;
  scales = 0;
  relief = 0.3;
  gill = 0.3;
  sucker: [number, number] = [0.02, 0.29];
  top: Curve = [
    [0, -0.002],
    [0.03, 0.012],
    [0.09, 0.024],
    [0.2, 0.031],
    [0.32, 0.038],
    [0.44, 0.047],
    [0.6, 0.042],
    [0.8, 0.026],
    [0.93, 0.014],
    [1, 0.015],
  ];
  bot: Curve = [
    [0, -0.018],
    [0.04, -0.034],
    [0.12, -0.049],
    [0.26, -0.058],
    [0.42, -0.058],
    [0.62, -0.045],
    [0.82, -0.025],
    [0.93, -0.014],
    [1, -0.015],
  ];
  wid: Curve = [
    [0, 0.018],
    [0.05, 0.045],
    [0.15, 0.056],
    [0.3, 0.05],
    [0.5, 0.038],
    [0.75, 0.021],
    [1, 0.007],
  ];
  eye = { s: 0.1, y: 0.06, r: 0.012, iris: "#8a5a30", pupil: 0.55 };
  mouth = { len: 0.075, y: 0.18 };
  swim = { a0: 0.004, a1: 0.085, pow: 1.8, k: 6, flap: 0.15, rate: 1 };
  fins = [
    med(
      0,
      "top",
      [0.52, 0.94],
      [0.075, 0.06, 0.035, 0.027, 0.023, 0.014],
      0.9,
      30,
    ),
    med(
      1,
      "bot",
      [0.52, 0.94],
      [0.072, 0.058, 0.034, 0.026, 0.022, 0.014],
      0.9,
      30,
    ),
    tailfin([0.135, 0.12, 0.105, 0.12, 0.135], [-0.42, 0.42], 18),
    pair(3, 0.3, 0.0, [0.03, 0.09, 0.12, 0.05], [-0.25, 0.25], 0.3, 12),
    pair(4, 0.32, -0.9, [0.045, 0.09, 0.035], [-0.6, -0.3], 0.14, 6),
  ];
}

/* ---- slow and odd ---- */
/** The puffer's body, shared by the puffers and the boxfish. */
export abstract class PufferBody<F extends FishFamily> extends Fish<F> {
  puff = 1; // swells when a diver comes too close
  body = 0.81;
  blunt = 0.075;
  e = 2.15;
  scales = 0;
  gill = 0;
  top: Curve = [
    [0, 0.05],
    [0.07, 0.092],
    [0.2, 0.128],
    [0.4, 0.152],
    [0.62, 0.125],
    [0.85, 0.06],
    [1, 0.044],
  ];
  bot: Curve = [
    [0, -0.056],
    [0.07, -0.098],
    [0.2, -0.14],
    [0.42, -0.178],
    [0.62, -0.14],
    [0.85, -0.056],
    [1, -0.044],
  ];
  wid: Curve = [
    [0, 0.056],
    [0.08, 0.096],
    [0.22, 0.128],
    [0.42, 0.14],
    [0.62, 0.106],
    [0.85, 0.04],
    [1, 0.018],
  ];
  eye = { s: 0.175, y: 0.62, r: 0.024, iris: "#c58a2a", pupil: 0.42 };
  mouth = { len: 0.028, y: -0.05, beak: 1 };
  swim = { a0: 0.002, a1: 0.075, pow: 4.5, k: 2.5, flap: 0.85, rate: 1.4 };
  fins = [
    med(0, "top", [0.72, 0.83], [0.075, 0.12, 0.115, 0.06], 0.65, 11),
    med(1, "bot", [0.74, 0.84], [0.065, 0.105, 0.1, 0.05], 0.65, 10),
    tailfin([0.15, 0.18, 0.19, 0.18, 0.15], [-0.5, 0.5], 11),
    pair(3, 0.345, 0.02, [0.1, 0.13, 0.13, 0.1], [-0.9, 0.75], 0.75, 17),
  ];
}
export class Pufferfish extends PufferBody<"pufferfish"> {
  readonly family = "pufferfish";
}
export class Boxfish extends PufferBody<"boxfish"> {
  readonly family = "boxfish";
  puff = 0;
  e = 4.2;
  top: Curve = [
    [0, 0.04],
    [0.06, 0.088],
    [0.16, 0.13],
    [0.4, 0.155],
    [0.66, 0.14],
    [0.8, 0.06],
    [1, 0.036],
  ];
  bot: Curve = [
    [0, -0.066],
    [0.06, -0.106],
    [0.16, -0.13],
    [0.4, -0.14],
    [0.66, -0.128],
    [0.8, -0.052],
    [1, -0.036],
  ];
  wid: Curve = [
    [0, 0.046],
    [0.08, 0.075],
    [0.22, 0.12],
    [0.45, 0.135],
    [0.66, 0.118],
    [0.8, 0.036],
    [1, 0.016],
  ];
  eye = { s: 0.19, y: 0.55, r: 0.026, iris: "#c9a22a", pupil: 0.55 };
}
export class Moray extends Fish<"moray"> {
  readonly family = "moray";
  body = 0.985;
  blunt = 0.018;
  scales = 0;
  gill = 0;
  e = 2.1;
  top: Curve = [
    [0, 0.004],
    [0.03, 0.018],
    [0.08, 0.036],
    [0.13, 0.043],
    [0.3, 0.04],
    [0.6, 0.034],
    [0.9, 0.018],
    [1, 0.004],
  ];
  bot: Curve = [
    [0, -0.012],
    [0.03, -0.022],
    [0.08, -0.032],
    [0.13, -0.04],
    [0.3, -0.04],
    [0.6, -0.032],
    [0.9, -0.016],
    [1, -0.004],
  ];
  wid: Curve = [
    [0, 0.006],
    [0.03, 0.013],
    [0.08, 0.022],
    [0.14, 0.027],
    [0.3, 0.026],
    [0.6, 0.021],
    [0.9, 0.009],
    [1, 0.002],
  ];
  eye = { s: 0.04, y: 0.42, r: 0.0062, iris: "#f2f0e6", pupil: 0.3 };
  mouth = { len: 0.075, y: -0.1 };
  swim = { a0: 0.004, a1: 0.1, pow: 1.1, k: 11, flap: 0, rate: 0.5 };
  apply(t: Traits<"moray">): void {
    super.apply(t);
    // the original white-eyed moray keeps the body and mouth it was drawn with
    if (t.pattern.name !== "marks") return;
    this.gape = 0.42;
    this.jaws = true;
    // drawn by the animal shader, which swings the lower jaw and darkens the mouth
    this.motion = 9;
    // only the head and neck stand out of the hole
    this.sink = 0.24;
    // one high fin from behind the head to the tail, and another below
    this.fins = [
      med(
        0,
        "top",
        [0.1, 0.995],
        [0.018, 0.034, 0.042, 0.042, 0.038, 0.03, 0.012],
        0.45,
        90,
      ),
      med(
        1,
        "bot",
        [0.45, 0.995],
        [0.012, 0.026, 0.028, 0.022, 0.01],
        0.45,
        56,
      ),
    ];
  }
  fins = [
    med(
      0,
      "top",
      [0.11, 0.995],
      [0.01, 0.022, 0.024, 0.024, 0.022, 0.018, 0.008],
      0.3,
      80,
    ),
    med(1, "bot", [0.45, 0.995], [0.006, 0.014, 0.016, 0.014, 0.006], 0.3, 50),
  ];
}
