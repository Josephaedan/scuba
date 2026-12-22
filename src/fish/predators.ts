// Open-water predators.
import { Fish, foil, med, pair, tailfin } from "./base";
import type { Curve, Life } from "./types";

/* ---- open-water predators ---- */
export abstract class Jack extends Fish {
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
  swim = { a0: 0.002, a1: 0.1, pow: 3.2, k: 4.6, flap: 0.06, rate: 1.2 };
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
  skin = `c=shade3(q.y,vec3f(.10,.15,.17),vec3f(.52,.57,.58),vec3f(.80,.82,.80));sil=.80*ss_(.75,.05,q.y);gl=.8;
  let sc=bar(q.y-.02,.055,.02)*ss_(.55,.62,q.s);c=mix(c,vec3f(.30,.33,.33),sc*.7);h+=sc*.6*abs(sin(q.s*260.));`;
  fin = `c=vec3f(.30,.32,.30);m=.60;`;
}
export class GiantTrevally extends Jack {
  name = "Giant Trevally";
  sci = "Caranx ignobilis";
  seen = 29;
  top: Curve = [
    [0, 0.04],
    [0.05, 0.092],
    [0.14, 0.142],
    [0.35, 0.165],
    [0.65, 0.11],
    [0.9, 0.023],
    [1, 0.015],
  ];
  skin =
    (this as Jack).skin +
    `let f=cell(q.p.xy*85.);c=mix(c,vec3f(.03),(1.-ss_(.10,.17,f.x))*step(.62,f.y)*ss_(-.5,.2,q.y));c*=.82+.25*vn(q.p*14.);`;
  life: Life = { n: 4, size: 1.05, v: 1.5, b: "roam" };
}
export class BigeyeTrevally extends Jack {
  name = "Bigeye Trevally";
  sci = "Caranx sexfasciatus";
  seen = 3;
  eye = { s: 0.12, y: 0.16, r: 0.027, iris: "#b8b494", pupil: 0.6 };
  skin =
    (this as Jack).skin +
    `c=mix(c,vec3f(.02),1.-ss_(.010,.015,distance(q.p.xy,vec2f(.300,.052))));`;
  fin = `c=vec3f(.24,.26,.26);m=.6;if(k==0u&&a<.25){c=mix(c,vec3f(.9),ss_(.80,.90,b));}`;
  life: Life = {
    size: 0.55,
    school: {
      k: 190,
      a: (t) => [
        36 + 7 * Math.sin(t * 0.035),
        -21 + 2 * Math.sin(t * 0.06),
        2 + 6 * Math.cos(t * 0.035),
      ],
      h: 6,
      v: [0.7, 1.7],
      b: [0.9, 1.6, 0.4, 1.2],
    },
  };
}
export class RainbowRunner extends Jack {
  name = "Rainbow Runner";
  sci = "Elagatis bipinnulata";
  seen = 8;
  body = 0.8;
  top: Curve = [
    [0, 0.012],
    [0.12, 0.045],
    [0.35, 0.085],
    [0.6, 0.07],
    [0.9, 0.018],
    [1, 0.013],
  ];
  bot: Curve = [
    [0, -0.018],
    [0.12, -0.05],
    [0.35, -0.088],
    [0.6, -0.068],
    [0.9, -0.018],
    [1, -0.013],
  ];
  wid: Curve = [
    [0, 0.014],
    [0.12, 0.032],
    [0.35, 0.056],
    [0.6, 0.044],
    [0.9, 0.014],
    [1, 0.009],
  ];
  eye = { s: 0.13, y: 0.02, r: 0.014, iris: "#c0b890", pupil: 0.55 };
  mouth = { len: 0.07, y: -0.15 };
  skin = `c=shade3(q.y,vec3f(.03,.12,.22),vec3f(.55,.62,.60),vec3f(.85));sil=.6*ss_(.6,-.1,q.y);gl=.8;let y=q.y;c=mix(c,vec3f(.60,.52,.10),bar(y-.20,.13,.04)*ss_(.1,.25,q.s));c=mix(c,vec3f(.12,.48,.72),bar(y-.40,.055,.03)+bar(y+.02,.05,.03));`;
  fin = `c=vec3f(.42,.42,.16);m=.6;`;
  life: Life = { n: 6, size: 0.8, v: 1.8, b: "roam" };
}
export class Barracuda extends Fish {
  name = "Pickhandle Barracuda";
  sci = "Sphyraena jello";
  seen = 6;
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
  swim = { a0: 0.003, a1: 0.075, pow: 2.8, k: 5.5, flap: 0.05, rate: 0.8 };
  fins = [
    med(5, "top", [0.42, 0.52], [0.055, 0.05, 0.015], 0.8, 6),
    med(0, "top", [0.7, 0.8], [0.075, 0.05, 0.02], 0.8, 10),
    med(1, "bot", [0.71, 0.8], [0.07, 0.045, 0.02], 0.8, 10),
    tailfin([0.19, 0.13, 0.07, 0.05, 0.07, 0.13, 0.19], [-0.62, 0.62], 22),
    pair(3, 0.29, -0.1, [0.05, 0.075, 0.04], [-0.4, 0.1], 0.3, 10),
    pair(4, 0.4, -0.9, [0.04, 0.05, 0.03], [-0.7, -0.3], 0.1, 6),
  ];
  skin = `c=shade3(q.y,vec3f(.07,.11,.12),vec3f(.60,.65,.64),vec3f(.88));sil=.85*ss_(.7,0.,q.y);gl=.85;let w=q.s*21.+abs(q.y-.1)*1.1;c=mix(c,vec3f(.08,.11,.11),ss_(.35,.62,sin(w*3.14159))*ss_(-.35,.1,q.y)*ss_(.22,.30,q.s)*.75);`;
  fin = `c=mix(vec3f(.10,.11,.11),vec3f(.40,.38,.20),b*.4);m=.65;`;
  life: Life = {
    size: 0.95,
    school: {
      k: 130,
      a: (t) => [
        -13 + 8 * Math.cos(t * 0.03),
        -9 + 1.5 * Math.sin(t * 0.05),
        6 + 7 * Math.sin(t * 0.03),
      ],
      h: 7,
      v: [0.5, 1.2],
      b: [1.1, 2, 0.35, 0.9],
    },
  };
}
export abstract class Billfish extends Fish {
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
    [0.8, 0.036],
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
  swim = { a0: 0.001, a1: 0.085, pow: 4, k: 3.6, flap: 0.02, rate: 1.1 };
}
export class BlackMarlin extends Billfish {
  name = "Black Marlin";
  sci = "Istiompax indica";
  seen = 0;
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
  skin = `let e=ss_(-.12,.16,q.y+.05*vn(q.p*30.)-.1*ss_(.7,1.,q.s));c=mix(vec3f(.70,.74,.76),vec3f(.012,.030,.075),e);c=mix(c,vec3f(.02,.10,.22),bar(q.y-.12,.10,.10)*.8);sil=.75*(1.-e);gl=.9;c=mix(c,vec3f(.10,.24,.34),e*.35*ss_(.45,.9,sin(q.s*62.+vn(q.p*20.)))*bar(q.y-.35,.35,.2)*ss_(.32,.4,q.s));h+=.5*vn(q.p*vec3f(60.,240.,240.));`;
  fin = `c=vec3f(.012,.035,.085);m=.94;if(k==0u){c=mix(c,vec3f(.02,.08,.20),b);}`;
  life: Life = {
    n: 1,
    size: 3.1,
    v: 2.6,
    b: "cruise",
    path: { c: [2, -9, 30], r: [27, 15], rise: 4 },
  };
}
export abstract class Shark extends Fish {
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
  swim = { a0: 0.008, a1: 0.115, pow: 1.6, k: 6.2, flap: 0.03, rate: 0.62 };
}
export class BlacktipReefShark extends Shark {
  name = "Blacktip Reef Shark";
  sci = "Carcharhinus melanopterus";
  seen = 0;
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
  skin = `let w=q.y+.06*vn(q.p*24.)+.05*sin(q.s*9.);let e=ss_(-.42,-.20,w);let n=vn(q.p*9.)*.5+vn(q.p*30.)*.3+vn(q.p*110.)*.2;c=mix(vec3f(.62,.61,.57),vec3f(.100,.086,.066)*(.62+.76*n),e);
  c=mix(c,vec3f(.52,.51,.47),.62*bar(q.y+.12+.35*(q.s-.62),.05,.05)*ss_(.42,.52,q.s)*ss_(.95,.8,q.s));gl=.34;h=.5*vn(q.p*420.);
  for(var i=0;i<5;i++){let x=q.s-.222-.0155*f32(i)-.010*(q.y+.1)*(q.y+.1);let g=bar(x,.0017,.0012)*bar(q.y+.12,.27-.02*f32(i),.08);c*=1.-.80*g;h-=6.*g;}
  let mx=(q.s-.070)-.055*(1.-pow(abs(q.a-1.)*3.0,2.));let mo=bar(q.s-.105+.55*pow(1.-q.a,2.),.0035,.002)*ss_(.66,.70,q.a);c*=1.-.8*mo;h-=5.*mo;let no=1.-ss_(.006,.010,length(vec2f(q.s-.040,(q.a-.80)*.25)));c*=1.-.8*no;`;
  fin = `c=vec3f(.105,.090,.070)*(.8+.4*vn(vec3f(a*12.,b*12.,f32(k))));let t=select(select(.70,.82,k==3u),.60,k==0u);let bl=ss_(t,t+.07,b+.05*vn(vec3f(a*9.,b*9.,f32(k))));if(k==0u||k==5u||k==2u){c=mix(c,vec3f(.46,.45,.41),ss_(t-.16,t-.02,b)*.5);}c=mix(c,vec3f(.012),bl);m=1.;`;
  life: Life = {
    n: 3,
    size: 1.65,
    v: 0.95,
    b: "cruise",
    path: { c: [1, -17.6, 4.5], r: [12, 8], rise: 1.0 },
  };
}
