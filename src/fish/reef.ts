// Reef fish.
import { Fish, med, pair, tailfin } from "./base";
import type { Curve, Life } from "./types";

/* ---- reef fish ---- */
export abstract class Snapper extends Fish {
  scales = 50;
  eye = { s: 0.13, y: 0.34, r: 0.022, iris: "#c9b48a", pupil: 0.55 };
  swim = { a0: 0.004, a1: 0.085, pow: 2.2, k: 5.2, flap: 0.15, rate: 1 };
}
export class BigeyeSnapper extends Snapper {
  name = "Bigeye Snapper";
  sci = "Lutjanus lutjanus";
  seen = 5;
  top: Curve = [
    [0, 0.022],
    [0.1, 0.068],
    [0.3, 0.105],
    [0.5, 0.1],
    [0.75, 0.06],
    [0.92, 0.029],
    [1, 0.031],
  ];
  bot: Curve = [
    [0, -0.032],
    [0.1, -0.062],
    [0.3, -0.09],
    [0.5, -0.09],
    [0.75, -0.055],
    [0.92, -0.028],
    [1, -0.031],
  ];
  eye = { s: 0.135, y: 0.26, r: 0.027, iris: "#d9c890", pupil: 0.58 };
  skin = `c=shade3(q.y,vec3f(.40,.30,.13),vec3f(.74,.70,.60),vec3f(.88,.86,.84));sil=.45*ss_(.6,-.2,q.y);gl=.65;let st=bar(q.y-.16+.18*(q.s-.4),.085,.03)*ss_(.13,.2,q.s);c=mix(c,vec3f(.80,.52,.03),st);c=mix(c,vec3f(.66,.47,.12),.55*ss_(.2,.7,sin(q.y*30.+q.s*5.))*ss_(.25,.32,q.s));`;
  fin = `c=vec3f(.78,.58,.10);m=.55;`;
  life: Life = {
    size: 0.2,
    school: {
      k: 1100,
      a: (t) => [
        -3 + 7 * Math.sin(t * 0.05),
        -19 + 2 * Math.sin(t * 0.07),
        1 + 5 * Math.cos(t * 0.04),
      ],
      h: 5,
      v: [0.25, 0.9],
      b: [0.38, 1.6, 0.5, 0.35],
    },
  };
}
export class TwospotSnapper extends Snapper {
  name = "Twospot Snapper";
  sci = "Lutjanus biguttatus";
  seen = 12;
  top: Curve = [
    [0, 0.016],
    [0.12, 0.057],
    [0.3, 0.09],
    [0.5, 0.088],
    [0.75, 0.055],
    [0.92, 0.029],
    [1, 0.031],
  ];
  bot: Curve = [
    [0, -0.028],
    [0.1, -0.055],
    [0.3, -0.08],
    [0.5, -0.08],
    [0.75, -0.05],
    [0.92, -0.028],
    [1, -0.031],
  ];
  skin = `c=shade3(q.y,vec3f(.17,.085,.045),vec3f(.40,.20,.11),vec3f(.75,.42,.28));gl=.5;sil=.15;let w=bar(q.y-.02+.12*(q.s-.5),.13,.03);c=mix(c,vec3f(.88,.86,.80),w);c=mix(c,vec3f(.80,.66,.56),bar(q.y+.52,.07,.04)*.8);let d=min(distance(q.p.xy,vec2f(.085,.072)),distance(q.p.xy,vec2f(-.075,.058)));c=mix(c,vec3f(.92),1.-ss_(.010,.014,d));`;
  fin = `c=vec3f(.66,.42,.16);m=.55;`;
  life: Life = {
    size: 0.15,
    school: {
      k: 1300,
      a: (t) => [
        17 + 3 * Math.sin(t * 0.06),
        -23 + 1.5 * Math.cos(t * 0.05),
        5 + 3 * Math.sin(t * 0.045),
      ],
      h: 3.6,
      v: [0.15, 0.7],
      b: [0.27, 1.2, 0.5, 0.25],
    },
  };
}
export class LongnoseEmperor extends Snapper {
  name = "Longnose Emperor";
  sci = "Lethrinus olivaceus";
  seen = 20;
  gill = 0.33;
  blunt = 0.03;
  top: Curve = [
    [0, 0.014],
    [0.12, 0.045],
    [0.24, 0.085],
    [0.4, 0.112],
    [0.6, 0.092],
    [0.9, 0.032],
    [1, 0.034],
  ];
  bot: Curve = [
    [0, -0.04],
    [0.12, -0.055],
    [0.3, -0.085],
    [0.5, -0.088],
    [0.7, -0.066],
    [0.9, -0.032],
    [1, -0.034],
  ];
  wid: Curve = [
    [0, 0.022],
    [0.12, 0.038],
    [0.33, 0.06],
    [0.5, 0.056],
    [0.75, 0.032],
    [1, 0.008],
  ];
  eye = { s: 0.225, y: 0.62, r: 0.017, iris: "#b8963c", pupil: 0.5 };
  mouth = { len: 0.085, y: -0.35 };
  skin = `c=shade3(q.y,vec3f(.20,.21,.17),vec3f(.42,.43,.38),vec3f(.66,.66,.62));sil=.22;gl=.5;let n=ss_(.52,.68,vn(q.p*vec3f(15.,13.,1.)+3.));c=mix(c,c*.52,n*ss_(-.5,0.,q.y)*ss_(.3,.4,q.s));let l=bar(q.y-.15-2.1*(q.s-.12),.045,.03)+bar(q.y+.12-1.5*(q.s-.12),.04,.03);c=mix(c,vec3f(.40,.47,.50),l*ss_(.24,.2,q.s)*.6);`;
  fin = `c=vec3f(.42,.38,.30);m=.55;`;
  life: Life = { n: 4, size: 0.75, v: 0.7, b: "roam" };
}
export class CoralGrouper extends Fish {
  name = "Coral Grouper";
  sci = "Cephalopholis miniata";
  seen = 18;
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
  swim = { a0: 0.003, a1: 0.06, pow: 2, k: 4.6, flap: 0.35, rate: 0.7 };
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
  skin = `c=shade3(q.y,vec3f(.42,.035,.012),vec3f(.70,.085,.020),vec3f(.80,.20,.09))*(.75+.4*vn(q.p*11.));gl=.4;let f=cell(q.p.xy*vec2f(40.,40.));let r=.17+.12*f.y;c=mix(c,vec3f(.10,.01,.03),1.-ss_(r+.03,r+.12,f.x));c=mix(c,vec3f(.12,.42,.85),1.-ss_(r-.05,r+.02,f.x));`;
  fin = `c=vec3f(.55,.055,.018);m=.92;let f=cell(vec2f(b*5.2,a*13.+f32(k)*3.));if(k!=3u){c=mix(c,vec3f(.12,.42,.85),1.-ss_(.20,.26,f.x));}c=mix(c,vec3f(.03,.05,.16),ss_(.86,.93,b)*step(f32(k),2.5));if(k==3u){c=vec3f(.72,.16,.03);m=.6;}`;
  life: Life = { n: 9, size: 0.38, v: 0.25, b: "near" };
}
export class Demoiselle extends Fish {
  name = "Regal Demoiselle";
  sci = "Neopomacentrus cyanomos";
  seen = 4;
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
  skin = `c=shade3(q.y,vec3f(.035,.045,.075),vec3f(.085,.105,.15),vec3f(.17,.20,.25));gl=.5;c=mix(c,vec3f(.10,.24,.50),.35*vn(q.p*40.));c=mix(c,vec3f(.01),1.-ss_(.013,.018,distance(q.p.xy,vec2f(.285,.040))));c=mix(c,vec3f(.70,.66,.42),ss_(.86,.98,q.s+.10*q.y));`;
  fin = `c=vec3f(.05,.065,.11);m=.7;if(k==2u){c=mix(vec3f(.62,.58,.34),vec3f(.75,.72,.5),b);m=.45;}if(k==0u){c=mix(c,vec3f(.70,.64,.35),ss_(.70,.85,a));}`;
  life: Life = {
    size: 0.08,
    school: {
      k: 1200,
      a: (t) => [
        2 + 3 * Math.sin(t * 0.03),
        -7.2,
        -13 + 2 * Math.cos(t * 0.04),
      ],
      h: 6.5,
      v: [0.1, 0.8],
      b: [0.4, 0.4, 0.25, 0.05],
    },
  };
}
export abstract class Clownfish extends Fish {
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
  bars = "";
  fin = `c=vec3f(.85,.20,.012);m=.86;c=mix(c,vec3f(.006),ss_(.80,.87,b+.02*sin(a*60.)));`;
  life: Life = { n: 10, size: 0.1, v: 0.35, b: "anem" };
}
export class Ocellaris extends Clownfish {
  name = "Ocellaris Anemonefish";
  sci = "Amphiprion ocellaris";
  seen = 14;
  skin = `c=mix(vec3f(.95,.30,.03),vec3f(.80,.115,.006),ss_(-.6,.6,q.y))*(.88+.2*vn(q.p*16.));gl=.45;let w=.0022*sin(q.y*8.+1.);
  let d1=abs(q.s-.262+.030*q.y*q.y+w)-.036;let d2=abs(q.s-.570+.060*exp(-q.y*q.y*7.)*step(q.s,.57)+w)-.046;let d3=abs(q.s-.930-w)-.030;let d=min(d1,min(d2,d3));c=mix(c,vec3f(.008),1.-ss_(.008,.013,d));c=mix(c,vec3f(.88,.89,.86),1.-ss_(-.004,.001,d));`;
  life: Life = { n: 14, size: 0.1, v: 0.35, b: "anem" };
}
export class SaddlebackAnemonefish extends Clownfish {
  name = "Red Saddleback Anemonefish";
  sci = "Amphiprion ephippium";
  seen = 10;
  skin = `c=mix(vec3f(.90,.20,.03),vec3f(.62,.05,.008),ss_(-.5,.7,q.y));gl=.45;let d=length((q.p.xy-vec2f(-.055,.040))*vec2f(1.,1.25))+.03*vn(q.p*18.);c=mix(vec3f(.010,.007,.007),c,ss_(.135,.160,d));`;
  fin = `c=vec3f(.80,.10,.012);m=.88;`;
  life: Life = { n: 8, size: 0.12, v: 0.35, b: "anem" };
}
export class SkunkAnemonefish extends Clownfish {
  name = "Skunk Anemonefish";
  sci = "Amphiprion akallopisos";
  seen = 10;
  skin = `c=mix(vec3f(.92,.50,.30),vec3f(.80,.27,.09),ss_(-.6,.7,q.y));gl=.45;c=mix(c,vec3f(.92,.91,.86),ss_(.80,.88,q.y+.05*ss_(.2,.05,q.s)));`;
  fin = `c=vec3f(.90,.55,.32);m=.75;if(k==0u){c=vec3f(.92,.90,.85);}`;
  life: Life = { n: 10, size: 0.1, v: 0.35, b: "anem" };
}
export class Lionfish extends Fish {
  name = "Indian Lionfish";
  sci = "Pterois miles";
  seen = 15;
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
  skin = `let w=q.s*46.+3.4*vn(q.p*vec3f(9.,5.,1.))+1.4*q.y;let s=sin(w)+.75*sin(w*.47+1.3)+.35*sin(w*2.1);let k_=ss_(-.75,-.45,s);c=mix(vec3f(.66,.52,.42),vec3f(.20,.040,.020)*(.6+.8*vn(q.p*30.)),k_);c=mix(c,vec3f(.10,.015,.010),bar(s+.42,.10,.07)*.7);gl=.3;h=.6*vn(q.p*60.);`;
  fin = `let w=ss_(-.80,-.45,sin(b*30.+a*4.+2.*vn(vec3f(a*14.,b*3.,f32(k)))));c=mix(vec3f(.62,.48,.40),mix(vec3f(.24,.045,.025),vec3f(.13,.030,.022),b),w);m=.78;if(k==0u||k==1u||k==2u){c=mix(vec3f(.70,.62,.55),vec3f(.20,.04,.03),1.-ss_(.16,.24,cell(vec2f(b*5.,a*10.)).x));m=.35;}`;
  life: Life = { n: 8, size: 0.32, v: 0, b: "hover" };
}
export class Batfish extends Fish {
  name = "Longfin Batfish";
  sci = "Platax teira";
  seen = 13;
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
  skin = `c=shade3(q.y,vec3f(.24,.22,.18),vec3f(.55,.53,.46),vec3f(.62,.60,.54))*(.85+.25*vn(q.p*10.));sil=.40;gl=.6;let b1=bar(q.s-.120,.030,.012);let b2=bar(q.s-.345-.03*q.y,.045,.018);c=mix(c,vec3f(.030,.027,.024),max(b1,b2)*.88);sil*=1.-max(b1,b2);c=mix(c,vec3f(.05,.045,.035),ss_(.80,.95,q.s)*.6);c=mix(c,vec3f(.015),1.-ss_(.020,.028,distance(q.p.xy,vec2f(.190,-.215))));`;
  fin = `c=mix(vec3f(.26,.24,.19),vec3f(.030,.027,.022),ss_(.25,.85,b));m=.92;if(k==3u){c=vec3f(.45,.40,.22);m=.45;}if(k==4u){c=vec3f(.10,.08,.03);}if(k==2u){c=mix(vec3f(.42,.38,.24),vec3f(.03),ss_(.82,.92,b));m=.7;}`;
  life: Life = { n: 7, size: 0.48, v: 0.6, b: "roam" };
}
export abstract class Angelfish extends Fish {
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
export class BlueringAngelfish extends Angelfish {
  name = "Bluering Angelfish";
  sci = "Pomacanthus annularis";
  seen = 9;
  skin = `c=mix(vec3f(.50,.27,.055),vec3f(.27,.13,.025),ss_(-.6,.7,q.y))*(.85+.25*vn(q.p*20.));gl=.5;let o=q.p.xy-vec2f(-.36,.42);let r=length(o);let ln=ss_(.52,.80,sin(r*68.+.6*vn(q.p*5.)));c=mix(c,vec3f(.03,.30,.95),ln*ss_(.24,.29,q.s)*ss_(.985,.95,q.s));
  let ri=abs(distance(q.p.xy,vec2f(.232,.150))-.026);c=mix(c,vec3f(.03,.30,.95),1.-ss_(.004,.007,ri));let e1=bar(q.y-.34+.6*(q.s-.15),.032,.02)+bar(q.y+.02+.5*(q.s-.15),.032,.02);c=mix(c,vec3f(.03,.30,.95),e1*ss_(.30,.27,q.s));`;
  fin = `c=mix(vec3f(.42,.21,.04),vec3f(.10,.05,.03),b);m=.96;c=mix(c,vec3f(.03,.30,.95),ss_(.90,.95,b));if(k==2u){c=mix(vec3f(.88,.86,.78),vec3f(.80,.62,.12),ss_(.8,.95,b));m=.85;}if(k==3u){c=vec3f(.55,.34,.10);m=.5;}`;
  life: Life = { n: 6, size: 0.36, v: 0.4, b: "near" };
}
export class EmperorAngelfish extends Angelfish {
  name = "Emperor Angelfish";
  sci = "Pomacanthus imperator";
  seen = 7;
  skin = `gl=.5;let y=q.p.y-.20*(q.p.x+.1)*(q.p.x+.1)-.22*(-q.p.x);let st=ss_(-.10,.18,sin(y*150.));c=mix(vec3f(.020,.045,.30),vec3f(.74,.44,.07),st);c=mix(vec3f(.62,.68,.72),c,ss_(.27,.42,q.s+.10*q.y));
  let fa=ss_(.31,.29,q.s-.03*q.y);c=mix(c,mix(vec3f(.42,.46,.40),vec3f(.62,.64,.62),ss_(.0,.10,q.s)),fa);let ey=q.s-.150-.02*q.y;c=mix(c,vec3f(.010,.013,.045),bar(ey,.030-.012*ss_(.2,-.6,q.y),.004)*ss_(-.72,-.45,q.y));c=mix(c,vec3f(.04,.34,.95),(bar(ey-.036,.005,.003)+bar(ey+.036,.005,.003))*ss_(-.40,-.15,q.y));
  let sh=bar(q.s-.335+.05*q.y*q.y,.036*ss_(.75,.0,q.y)+.004,.008)*ss_(.62,.30,q.y);c=mix(c,vec3f(.010,.013,.045),sh);c=mix(c,vec3f(.04,.34,.95),bar(q.s-.374+.02*q.y,.004,.003)*ss_(.45,.30,q.y));`;
  fin = `c=vec3f(.03,.08,.42);m=.96;if(k==0u){c=mix(vec3f(.70,.42,.07),vec3f(.66,.46,.18),b);}if(k==1u){c=mix(vec3f(.02,.04,.28),vec3f(.05,.35,.90),ss_(.4,.5,sin(b*30.)));}if(k==2u){c=vec3f(.74,.42,.05);m=.80;}if(k==3u){c=vec3f(.10,.12,.25);m=.45;}`;
  life: Life = { n: 5, size: 0.33, v: 0.4, b: "near" };
}
export class MoorishIdol extends Fish {
  name = "Moorish Idol";
  sci = "Zanclus cornutus";
  seen = 3;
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
  skin = `gl=.5;let x=q.s+.05*q.y;c=mix(vec3f(.88,.88,.82),vec3f(.90,.70,.06),ss_(.50,.72,x));let b1=ss_(.175,.185,x)*ss_(.415,.400,x);let b2=ss_(.735,.750,x)*ss_(.925,.910,x);c=mix(c,vec3f(.010),max(b1,b2));c=mix(c,vec3f(.75,.78,.72),(bar(x-.432,.006,.004)+bar(x-.715,.005,.004)));let sd=length((vec2f(q.s,q.y)-vec2f(.085,.75))*vec2f(9.,1.));c=mix(c,vec3f(.85,.30,.03),1.-ss_(.42,.52,sd));c=mix(c,vec3f(.02),ss_(.030,.015,q.s));`;
  fin = `c=vec3f(.90,.90,.82);m=.95;if(k==0u){c=mix(c,vec3f(.012),ss_(.60,.66,a));}if(k==1u){c=mix(vec3f(.02),vec3f(.80,.62,.1),ss_(.30,.36,a)*ss_(.72,.66,a));}if(k==2u){c=mix(vec3f(.012),vec3f(.85),ss_(.88,.93,b));}if(k==3u){c=vec3f(.5);m=.35;}if(k==4u){c=vec3f(.012);}`;
  life: Life = { n: 10, size: 0.2, v: 0.45, b: "near" };
}
