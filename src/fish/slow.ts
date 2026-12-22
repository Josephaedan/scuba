// Slow and odd fish.
import { Fish, med, pair, tailfin } from "./base";
import type { Curve, Life } from "./types";

/* ---- slow and odd ---- */
export abstract class Pufferfish extends Fish {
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
export class BlackspottedPuffer extends Pufferfish {
  name = "Blackspotted Puffer";
  sci = "Arothron nigropunctatus";
  seen = 10;
  skin = `let n=vn(q.p*7.)*.6+vn(q.p*19.)*.4;c=shade3(q.y,vec3f(.30,.28,.22),vec3f(.50,.47,.37),vec3f(.70,.62,.38))*(.72+.5*n);gl=.38;let sk=vn(q.p*150.);c*=.86+.26*sk;h=1.6*sk+2.4*pow(1.-min(cell(vec2f(q.s*46.,q.a*30.)).x*1.7,1.),2.);let f=cell(vec2f(q.s*11.,q.a*7.5)+4.);let r=.10+.17*f.y;c=mix(c,vec3f(.012,.011,.010),(1.-ss_(r-.03,r+.05,f.x))*step(.30,f.y));
  let e=length(vec2f((q.s-.175)*3.2,(q.y-.60)*.62));c=mix(c,vec3f(.07,.062,.052),(1.-ss_(.13,.24,e))*.85);c=mix(c,vec3f(.06,.052,.045),ss_(.085,.055,q.s)*.85);`;
  fin = `c=mix(vec3f(.40,.37,.27),vec3f(.52,.49,.38),b);m=.55;c=mix(c,vec3f(.04),ss_(.15,.0,b)*.7);`;
  life: Life = { n: 5, size: 0.28, v: 0.2, b: "near" };
}
export class Boxfish extends Pufferfish {
  name = "Yellow Boxfish";
  sci = "Ostracion cubicum";
  seen = 11;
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
  skin = `c=mix(vec3f(.90,.66,.05),vec3f(.80,.50,.015),ss_(-.6,.8,q.y))*(.88+.2*vn(q.p*9.));gl=.42;let hx=cell(vec2f(q.s*15.,q.a*10.));h=1.2*ss_(.1,.5,hx.x);c*=.90+.12*ss_(.5,.2,hx.x);let f=cell(vec2f(q.s*9.,q.a*6.)+7.);c=mix(c,vec3f(.014,.012,.010),1.-ss_(.19,.25,f.x));`;
  fin = `c=vec3f(.85,.62,.10);m=.5;`;
  life: Life = { n: 4, size: 0.24, v: 0.2, b: "near" };
}
export class Moray extends Fish {
  name = "White-eyed Moray";
  sci = "Gymnothorax thyrsoideus";
  seen = 15;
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
  skin = `c=mix(vec3f(.56,.47,.32),vec3f(.36,.27,.16),ss_(-.5,.7,q.y));gl=.55;let n=vn(q.p*85.)*.55+vn(q.p*190.)*.45;c=mix(c,vec3f(.13,.075,.035),ss_(.50,.62,n)*.75);c=mix(c,vec3f(.40,.36,.34),ss_(.085,.045,q.s)*.75);h=.5*vn(q.p*90.);let g=1.-ss_(.004,.007,length(vec2f((q.s-.150),(q.y+.1)*.03)));c*=1.-.85*g;`;
  fin = `c=mix(vec3f(.36,.27,.16),vec3f(.60,.52,.38),b);m=.95;`;
  life: Life = { n: 7, size: 0.75, v: 0, b: "perch" };
}
