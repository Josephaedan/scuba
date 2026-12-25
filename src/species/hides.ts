// The hides of the big ocean animals. Each animal's mesh (fish/giants.ts) lays its parts out on one skin, so
// its pattern paints by the two skin coordinates: q.s along and q.a around (0 back, 1 belly).
import { z } from "zod";
import { rgb, v3 } from "./values";

const hide = <N extends string, C extends z.ZodRawShape>(name: N, colours: C) =>
  z.strictObject({ name: z.literal(name), colours: z.strictObject(colours) });

const counter = { back: rgb, belly: rgb };

export const whaleShark = hide("whale-shark", { ...counter, spots: rgb });
export const hammerhead = hide("hammerhead", counter);
export const dolphin = hide("dolphin", { ...counter, flank: rgb });
export const reefManta = hide("reef-manta", { ...counter, shoulder: rgb });
export const oceanicManta = hide("oceanic-manta", {
  ...counter,
  shoulder: rgb,
});
const shell = {
  shell: rgb,
  streak: rgb,
  seam: rgb,
  skin: rgb,
  edge: rgb,
  belly: rgb,
};
export const greenTurtle = hide("green-turtle", shell);
export const hawksbill = hide("hawksbill", shell);
export const marineIguana = hide("marine-iguana", { ...counter, crest: rgb });
export const seal = hide("seal", { ...counter, spots: rgb });

type Hide =
  | typeof whaleShark
  | typeof hammerhead
  | typeof dolphin
  | typeof reefManta
  | typeof oceanicManta
  | typeof greenTurtle
  | typeof hawksbill
  | typeof marineIguana
  | typeof seal;
export type HidePattern = z.infer<Hide>;

/** Dark slits down the side of the neck, `count` of them from `from`. */
const gills = (from: number, apart: number, count: number) =>
  `{let gx=q.s-${from}-.012*abs(q.a-.55);let gn=floor(gx/${apart}+.5);if(gn>=0.&&gn<${count}.&&q.a>.38&&q.a<.72){let ln=bar(gx-gn*${apart},.0018,.0014)*ss_(.38,.45,q.a)*ss_(.72,.65,q.a);c*=1.-.7*ln;h-=ln*.002;}}`;

/** The belly colour below a wavy line, the back colour above it. */
const countershade = (back: string, belly: string, at: number, soft: number) =>
  `c=mix(${back},${belly},ss_(${at - soft},${at + soft},q.a+.05*(vn(vec3f(q.s*14.,q.a*5.,2.))-.5)));`;

/** A manta's skin: x from wing tip to wing tip (-1 to 1), ch from the front edge to the back, on top or under. */
const WINGS = `let x=(q.s-.5)*2.;let ax=abs(x);let top=q.a<.5;let ch=select((q.a-.52)/.47,(q.a-.01)/.47,top);
let gillx=ax-.15;let gn=floor((ch-.31)/.055+.5);let slit=select(0.,bar(ch-.31-gn*.055-.12*gillx*gillx,.007,.006)*ss_(.085,.06,abs(gillx)),gn>=0.&&gn<5.&&!top);`;

/** The scutes of a shell: along it l (0 front to 1), across it z (-1 to 1). Sets the seam, and where in its own
 * scute a point is. */
const SCUTES = `let l=q.s;let z=(q.a-.2)/.2;let az=abs(z);
var seam=1.;var mid=vec2f(0.);var sid=0.;
let zig=.34+.05*abs(fract(l*5.2)-.5);
if(az<zig){let k=clamp(floor((l-.14)/.18)+1.,0.,4.);let lo=select(.14+(k-1.)*.18,0.,k<.5);let hi=select(.14+k*.18,1.,k>3.5);
 seam=min(min(abs(l-lo),abs(hi-l))*1.3,(zig-az)*.45);mid=vec2f((l-(lo+hi)*.5),z*.45);sid=k;}
else if(az<.82){let zz=(az-zig)/(.82-zig);let bend=.06*zz;let k=clamp(floor((l+bend-.24)/.21)+1.,0.,3.);let lo=select(.24+(k-1.)*.21-bend,0.,k<.5);let hi=select(.24+k*.21-bend,1.,k>2.5);
 seam=min(min(abs(l-lo),abs(hi-l))*1.3,min(az-zig,.82-az)*.45);mid=vec2f((l-(lo+hi)*.5),(az-.56)*.45);sid=5.+k+select(0.,4.,z<0.);}
else{let n=l*12.;seam=min(min(fract(n),1.-fract(n))/12.,(az-.82)*.45);mid=vec2f((fract(n)-.5)/12.,(az-.91)*.45);sid=13.+floor(n)+select(0.,20.,z<0.);}
let ray=atan2(mid.y,mid.x+.05);`;

/** Skin of head, neck and flippers: polygonal scales with pale seams. */
const scaled = (skin: string, edge: string) =>
  `else{let flip=q.a>.75;let pos=select(vec2f(q.s*13.,(q.a-.555)*52.),vec2f(q.s*24.,(q.a-.75)*70.),flip);
 let f=cell(pos);c=${skin}*(.75+.5*f.y);let rim=ss_(.42,.62,f.x);c=mix(c,${edge},rim*.8);h-=rim*.0012;
 let under=select(ss_(.68,.72,q.a),ss_(.86,.89,q.a),flip);c=mix(c,${edge}*1.15,under*(1.-.35*rim));
 if(!flip&&q.s>.9){c=mix(c,${skin}*.55,ss_(.9,.94,q.s));c=mix(c,vec3f(.012),bar(q.a-.652,.006,.004));}}`;

/** The WGSL that paints a hide with this pattern. */
export function hideCode(p: HidePattern): string {
  switch (p.name) {
    case "whale-shark": {
      const { back, belly, spots } = p.colours;
      return `gl=.35;${countershade(v3(back), v3(belly), 0.66, 0.035)}
let up=ss_(.66,.60,q.a);let head=ss_(.2,.13,q.s);
// bands of spots across the back, with thin pale stripes between them
let su=q.s*31.+1.1*(vn(vec3f(q.a*7.,q.s*9.,4.))-.5);let col=floor(su);let sv=q.a*13.+.5*(col-2.*floor(col*.5))+.45*(hash(vec3f(col,3.,1.))-.5);
let d=length(vec2f((fract(su)-.5)*1.05,fract(sv)-.5));let rad=.13+.19*hash(vec3f(col,floor(sv),5.));
let spot=ss_(rad+.07,rad-.05,d)*(1.-head);
let stripe=bar(fract(su)-.02,.05,.045)*ss_(.25,.7,vn(vec3f(q.s*60.,q.a*26.,1.)))*(1.-head)*ss_(.04,.14,q.a);
let fine=cell(vec2f(q.s*46.,q.a*48.));let freckle=ss_(.34,.2,fine.x)*head;
c=mix(c,${v3(spots)},up*max(max(spot,freckle),stripe*.55)*ss_(.985,.955,q.s));
${gills(0.205, 0.022, 5)}
let mouth=ss_(.013,.009,q.s)*bar(q.a-.55,.04,.02);c=mix(c,vec3f(.004),mouth);h-=mouth*.01;`;
    }
    case "hammerhead": {
      const { back, belly } = p.colours;
      return `gl=.45;sil=.12*ss_(.3,.7,q.a);${countershade(v3(back), v3(belly), 0.57, 0.07)}
c*=.92+.16*vn(vec3f(q.s*9.,q.a*4.,7.));
${gills(0.2, 0.018, 5)}
let mouth=bar(q.s-.085-.04*(1.-q.a)*(1.-q.a),.004,.003)*ss_(.82,.92,q.a);c*=1.-.8*mouth;
// the undersides of the pectoral fin tips are dusky
c=mix(c,${v3(back)}*.5,ss_(.9,.93,q.a)*ss_(.43,.47,q.s)*ss_(.5,.48,q.s));`;
    }
    case "dolphin": {
      const { back, flank, belly } = p.colours;
      return `gl=.75;
let w=.035*(vn(vec3f(q.s*9.,q.a*4.,3.))-.5);
// a dark cape that dips under the dorsal fin, a paler flank, a pale belly
c=mix(${v3(flank)},${v3(belly)},ss_(.6,.72,q.a+w+.08*ss_(.55,.9,q.s)*-1.));
let cape=.2+.2*exp(-pow((q.s-.45)/.16,2.))+.08*ss_(.3,.1,q.s);c=mix(c,${v3(back)},ss_(cape+.045,cape-.045,q.a+w));
c=mix(c,${v3(back)},ss_(.8,.92,q.s)*ss_(.75,.55,q.a));
let lip=bar(q.a-.52-.05*ss_(.04,.1,q.s),.008,.006)*ss_(.112,.098,q.s);c*=1.-.75*lip;h-=lip*.001;
c=mix(c,${v3(back)},bar(q.a-.45+(q.s-.135)*.9,.022,.012)*ss_(.07,.09,q.s)*ss_(.15,.13,q.s));
let blow=ss_(.035,.015,q.a)*bar(q.s-.118-q.a*.25,.006,.004);c=mix(c,vec3f(.006),blow);h-=blow*.002;`;
    }
    case "reef-manta": {
      const { back, shoulder, belly } = p.colours;
      return `gl=.35;${WINGS}
if(top){c=${v3(back)};
 // two soft pale shoulder patches that leave a dark Y along the back
 let n=vn(vec3f(x*9.,ch*9.,5.))-.5;let px=(ax-.25-.12*(ch-.25))/.19;let py=(ch-.27+.3*(ax-.25))/.16;
 let pad=ss_(1.25,.45,px*px+py*py+n*.8)*ss_(.035,.09,ax+.02*ss_(.3,.1,ch));c=mix(c,${v3(shoulder)},pad*(.8+.4*n));
 c=mix(c,${v3(shoulder)}*.6,ss_(.1,.02,ch)*ss_(.13,.2,ax)*ss_(.6,.35,ax)*.6);
}else{c=${v3(belly)};
 let f=cell(vec2f(x*17.,ch*13.));let zone=ss_(.22,.34,ch)*ss_(.34,.2,ax)*ss_(.055,.03,abs(ax-.15)*0.+0.);
 let between=ss_(.3,.4,ch)*ss_(.11,.06,ax)+ss_(.55,.62,ch)*ss_(.34,.2,ax);
 c=mix(c,vec3f(.012),ss_(.36,.24,f.x)*step(.55,f.y)*min(between,1.));
 c=mix(c,${v3(back)},max(ss_(.86,.99,ch+.04*vn(vec3f(x*30.,1.,1.))),ss_(.86,.95,ax))*.85);
 c=mix(c,vec3f(.006),slit*.85);}`;
    }
    case "oceanic-manta": {
      const { back, shoulder, belly } = p.colours;
      return `gl=.35;${WINGS}
if(top){c=${v3(back)};
 // crisp white shoulder patches with a straight front edge: a black T between them
 let n=(vn(vec3f(x*22.,ch*22.,5.))-.5)*.035;
 let pad=ss_(.075,.095,ax+n)*ss_(.13,.15,ch+n)*ss_(.012,-.012,ch-.47+.5*(ax-.1)+n)*ss_(.56,.53,ax);
 c=mix(c,${v3(shoulder)},pad);
}else{c=${v3(belly)};
 let f=cell(vec2f(x*19.,ch*15.));c=mix(c,${v3(back)},ss_(.3,.2,f.x)*step(.6,f.y)*ss_(.6,.68,ch)*ss_(.2,.1,ax));
 let n=(vn(vec3f(x*16.,ch*7.,9.))-.5)*.09;
 c=mix(c,${v3(back)},max(ss_(.76,.82,ch+n),ss_(.66,.76,ax+n)));
 c=mix(c,${v3(back)},ss_(.07,.02,ch)*ss_(.12,.08,ax));c=mix(c,vec3f(.006),slit*.85);}`;
    }
    case "green-turtle":
    case "hawksbill": {
      const { shell: base, streak, seam, skin, edge, belly } = p.colours;
      const paint =
        p.name === "green-turtle"
          ? // streaks fanning out in each smooth scute
            `let fan=vn(vec3f(ray*7.+sid*3.,length(mid)*9.,sid));let fan2=vn(vec3f(ray*17.+sid,length(mid)*20.,2.));
c=mix(${v3(base)},${v3(streak)},ss_(.45,.75,fan*.65+fan2*.35));c*=.8+.4*vn(vec3f(l*9.,z*5.,sid));
let sm=ss_(.009,.003,seam);c=mix(c,${v3(seam)},sm);h+=ss_(.0,.03,seam)*.0015;gl=.5;`
          : // tortoiseshell: amber and dark in ragged rays, each scute lapping over the next
            `let fan=vn(vec3f(ray*5.+sid*3.,length(mid)*13.,sid));let blot=vn(vec3f(l*30.,z*17.,sid*.7));
c=mix(${v3(base)},${v3(streak)},ss_(.42,.62,fan*.55+blot*.45));c=mix(c,${v3(seam)},ss_(.62,.78,vn(vec3f(l*19.,z*11.,8.))));
let lap=ss_(.0,.09,mid.x);c*=1.-.35*lap;h+=lap*.004-ss_(.05,.09,mid.x)*.001;
let sm=ss_(.006,.002,seam);c=mix(c,${v3(edge)}*.6,sm*.7);gl=.65;`;
      return `if(q.a<.4){${SCUTES}${paint}}
else if(q.a<.55){c=${v3(belly)}*(.9+.2*vn(vec3f(q.s*14.,q.a*40.,2.)));let pz=(q.a-.475)/.075;c*=1.-.25*max(ss_(.012,.004,abs(fract(q.s*6.+abs(pz)*.3)-.5)/6.),ss_(.04,.01,abs(pz)));gl=.3;}
${scaled(v3(skin), v3(edge))}`;
    }
    case "marine-iguana": {
      const { back, belly, crest } = p.colours;
      return `gl=.2;${countershade(v3(back), v3(belly), 0.72, 0.15)}
let f=cell(vec2f(q.s*120.,q.a*34.));c*=.8+.4*f.y;h+=(1.-ss_(.2,.6,f.x))*.0012;
// faint bands over the back and tail, and pale salt on the crown
c*=1.+.8*ss_(.55,.8,vn(vec3f(q.s*19.,q.a*1.5,3.)))*ss_(.7,.4,q.a);
c=mix(c,${v3(crest)},ss_(.56,.72,vn(vec3f(q.s*90.,q.a*26.,6.)))*ss_(.15,.08,q.s)*ss_(.35,.15,q.a));
c=mix(c,${v3(crest)},ss_(.965,.975,q.s)*ss_(.995,.985,q.s));
let lip=bar(q.a-.6,.012,.008)*ss_(.085,.07,q.s);c*=1.-.7*lip;h-=lip*.002;
c=mix(c,vec3f(.004),ss_(.55,.3,distance(vec2f(q.s*90.,q.a*14.),vec2f(1.6,3.2))));`;
    }
    case "seal": {
      const { back, belly, spots } = p.colours;
      return `gl=.42;sil=.08*ss_(.2,.75,q.a);${countershade(v3(back), v3(belly), 0.56, 0.14)}
let up=ss_(.86,.32,q.a);
// short slick coat grain
c*=.94+.12*vn(vec3f(q.s*65.,q.a*24.,2.));
// mottled harbor seal spots and irregular blotches across back and flanks
let su=q.s*24.+1.2*(vn(vec3f(q.s*10.,q.a*8.,3.))-.5);
let sv=q.a*11.+1.1*(vn(vec3f(q.a*7.,q.s*9.,5.))-.5);
let f=cell(vec2f(su,sv));
let f2=cell(vec2f(su*2.1+3.7,sv*1.9-1.4));
let blot=ss_(.38,.18,f.x)*step(.32,f.y);
let speck=ss_(.29,.14,f2.x)*step(.42,f2.y)*.75;
let spot=max(blot,speck)*ss_(.07,.16,q.s)*ss_(.98,.9,q.s);
c=mix(c,${v3(spots)},spot*(.28+.62*up));
// dark muzzle nose pad and subtle mouth line
let nose=ss_(.034,.012,q.s)*ss_(.52,.22,q.a);
c=mix(c,${v3(spots)}*.55,nose);
let nostril=bar(q.a-.28-q.s*1.2,.016,.009)*ss_(.042,.018,q.s);
c=mix(c,vec3f(.01),nostril);
let mouth=bar(q.a-.58-.08*ss_(.02,.08,q.s),.012,.007)*ss_(.095,.07,q.s);
c*=1.-.65*mouth;h-=mouth*.002;
// dark hind flippers toward the trailing edge
c=mix(c,${v3(spots)}*.85,ss_(.86,.97,q.s)*.35);`;
    }
  }
}
