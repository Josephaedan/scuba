// PROTOTYPE (#144), for comparison only: four ways the surfaces of wrecks and rock could look, chosen with ?look=.
//   painted  A. broad, clean areas of colour, almost no grain
//   shapes   B. A, with its own look for deck, side, rail and underside, and light edges
//   living   C. calm surfaces under designed patches of growth
//   gathered E. B with a darker ship, and its growth gathered in clumps with bare runs between (growth/gather.ts)
//   soft     D. the painted materials, larger and quieter, in a limited palette
// palette=warm|cool|coral changes the colours of any of them.
import type { SurfaceChoice } from "../materials/presets";
import { LAYERS, TILES, type LayerName } from "./materials";
import { SCANS } from "../materials/scans";

export const LOOKS = ["painted", "shapes", "living", "soft", "gathered", "natural"] as const;
export type Look = (typeof LOOKS)[number];
// a worker has no page address: the page gives it its own as a name
const self_ = (globalThis as { name?: string }).name;
const q = new URLSearchParams(self_?.startsWith("?") ? self_ : (globalThis.location?.search ?? ""));
export const look = LOOKS.find((l) => l === q.get("look"));
const palette = q.get("palette") ?? "own";
/**
 * PROTOTYPE (#144): how the corals of the natural look are drawn, ?growth=.
 *   photo  true colours as a lamp shows them, with hard texture and deep shade between branches
 *   depth  as the eye sees them at depth: the water has taken much of the colour; dark bodies, lit edges
 *   lush   full colour, flesh the light shines through
 */
export const growthStyle = look !== "natural" ? undefined : ((q.get("growth") ?? "photo") as "photo" | "depth" | "lush");
const [SAT, DARK, GLOW, RIM, DEEP] = { photo: [0.8, 0.72, 0.7, 0.08, 1.5], depth: [0.56, 0.5, 1.2, 0.4, 1.3], lush: [1.05, 0.85, 1.9, 0.22, 1] }[growthStyle ?? "photo"];
/** Colour, then light, of living tissue. */
export const FLESH_STYLE = growthStyle
  ? `let grey=dot(alb0,vec3f(.3,.55,.15));let alb=max(mix(vec3f(grey),alb0,${SAT.toFixed(2)}),vec3f(0.))*${DARK.toFixed(2)};let glow=glow0*${GLOW.toFixed(2)};let ao=pow(ao0,${DEEP.toFixed(2)});
 let edge_=pow(1.-abs(dot(n,V)),3.)*${RIM.toFixed(2)};`
  : "let alb=alb0;let glow=glow0;let ao=ao0;let edge_=0.;";

const v3 = (c: readonly number[]) =>
  `vec3f(${c.map((x) => x.toFixed(4)).join(",")})`;
const scaled = (c: readonly number[], k: number) => c.map((x) => x * k);

/** Dark, middle and light steel; growth on tops; the pale of edges and silt. All linear. */
function colours(kind: string, rust: number) {
  const blend = (a: number[], b: number[], t: number) =>
    a.map((x, i) => x + (b[i] - x) * t);
  const r =
    palette === "warm" ? Math.max(rust, 0.85) : palette === "cool" ? rust * 0.3 : rust;
  const old = kind === "algae" || kind === "silt";
  const steel = old ? [0.13, 0.13, 0.08] : [0.15, 0.17, 0.14];
  const red = old ? [0.25, 0.13, 0.06] : [0.36, 0.115, 0.045];
  const mid = blend(steel, red, Math.min(1, r * 1.25));
  // E: the steel a tone deeper than the water behind it, so that the ship stands out as one shape
  if (look === "gathered") mid.forEach((x, i) => (mid[i] = x * [0.8, 0.62, 0.6][i]));
  return {
    dark: blend(scaled(mid, 0.45), [0.03, 0.05, 0.07], 0.35),
    mid,
    light: blend(scaled(mid, 1.55), [0.42, 0.3, 0.17], 0.3),
    top: old ? [0.2, 0.21, 0.1] : palette === "cool" ? [0.17, 0.26, 0.2] : [0.24, 0.195, 0.11],
    pale: old ? [0.33, 0.33, 0.22] : [0.48, 0.42, 0.28],
  };
}

const CORAL = [
  [0.5, 0.1, 0.13],
  [0.62, 0.22, 0.04],
  [0.55, 0.38, 0.07],
  [0.3, 0.1, 0.36],
];

/** The colours of the patches: what the site itself says grows there. */
function accents(list: SurfaceChoice["rock"]) {
  const own = list
    .filter((g) => g.colour && g.material !== "turf")
    .map((g) => g.colour as number[]);
  const from = palette === "coral" ? CORAL : own.length ? own : [[0.3, 0.27, 0.14]];
  return [0, 1, 2, 3].map((i) => scaled(from[i % from.length], i < from.length ? 1 : 1.3));
}

const per = (l: "rock" | "coralline" | "turf", k: number) =>
  ((1 / TILES[l].size) * k).toFixed(4);

/** F. Scanned rock: strata and broken faces, pale silt on what faces up, a thin dull film of algae, dark below. */
const naturalWgsl = (rust: number, overgrown: number) => {
  const L = (l: LayerName) => LAYERS.indexOf(l),
    at = (l: LayerName, k = 1) => (1 / ((SCANS[l]?.size ?? 1) * k)).toFixed(4);
  return /*wgsl*/ `
struct Look{c:vec3f,n:vec3f,ao:f32};
fn lkLum(c:vec3f)->f32{return dot(c,vec3f(.3,.55,.15));}
fn lookAt(p0:vec3f,N:vec3f,hull:vec2f,edge:f32,open_:f32,px:f32,ship:bool,dx:vec3f,dy:vec3f)->Look{
 let p=p0+sin(p0.yzx*.9+p0.zxy*.6)*.22;let d=distance(p0,g.cam.xyz);
 let close=1.-smoothstep(4.,11.,d);
 // at a sharp step the smoothed normal points up while the face is upright, and a scan laid on by it is drawn out into
 // streaks: there the face's own direction says which way to lay it
 let G0=cross(dx,dy);let G=G0/max(length(G0),1e-12)*select(-1.,1.,dot(G0,N)>0.);
 let T=normalize(mix(N,G,smoothstep(.88,.68,dot(G,N))));
 // two scans of whole faces, each holding its own stretch and meeting where the higher one stands out
 let a=sfTri(${L("rock")},p,T,${at("rock")},1.1,dx,dy);
 var s=a;
 let rough=sfTri(${L("oysters")},p,T,${at("oysters")},.5,dx,dy);
 if(!ship){
  let b=sfTri(${L("plating")},p,T,${at("plating")},.42,dx,dy);
  let k=.85*smoothstep(-.12,.12,(vn(p*.21+9.)*.7+vn(p*.6)*.3-.60)*2.2+(b.h-a.h)*.5);
  s.c=mix(vec3f(lkLum(a.c))*1.25,vec3f(lkLum(b.c))*1.35,k);s.g=mix(a.g,b.g,k);s.h=mix(a.h,b.h,k);s.ao=mix(a.ao,b.ao,k);
 }else{
  // steel long in the sea is no plate any more: a crust of lumps, eaten edges and scale
  let b=sfTri(${L("barnacles")},p,T,${at("barnacles")},.2,dx,dy);
  let k=smoothstep(.35,.65,vn(p*.5+3.)*.7+vn(p*1.7)*.3);
  s.c=vec3f(lkLum(mix(b.c*1.6,rough.c*.8,k)));s.g=mix(b.g,rough.g*1.1,k);s.h=mix(b.h,rough.h,k);s.ao=mix(b.ao,rough.ao,k);
 }
 // eaten, pitted stone over part of it
 let pit=smoothstep(.45,.68,vn(p*.45+27.)*.65+vn(p*1.3+5.)*.35)*select(.85,.0,ship);
 s.c=mix(s.c,vec3f(lkLum(rough.c))*.75,pit*.7);s.g=mix(s.g,s.g*.55+rough.g,pit);s.h=mix(s.h,rough.h,pit*.6);s.ao=mix(s.ao,min(s.ao,rough.ao),pit);
 if(close>0.){let f=sfTri(${L("coralline")},p0.yzx,T.yzx,${at("coralline", 0.6)},.9,dx.yzx,dy.yzx);
  s.g+=f.g.zxy*.7*close;s.c*=mix(1.,clamp(lkLum(f.c)*3.6,.45,1.7),.65*close);s.ao*=mix(1.,f.ao,.6*close);}
 let n=normalize(N-(s.g-N*dot(s.g,N))*.9*exp(-d*.018));
 let l=clamp(lkLum(s.c)*3.1,.12,1.6);
 var base=mix(vec3f(.040,.037,.034),vec3f(.25,.215,.170),smoothstep(.1,1.2,l));
 if(ship){let r=vn(p*.7+61.)*.6+vn(p*2.3)*.4;
  let red=mix(vec3f(.050,.024,.016),vec3f(.27,.100,.042),smoothstep(.1,1.1,l));
  base=mix(base*vec3f(.9,.95,.8),red,smoothstep(.62-.5*${rust.toFixed(2)},.95-.5*${rust.toFixed(2)},r)*.9+.1);}
 // a thin film of algae and dead crust, in dull tones close to the stone's own
 let w=vn(p*.55+71.)*.6+vn(p*2.1+13.)*.4;let w2=vn(p*.8+33.)*.6+vn(p*3.3+3.)*.4;
 let open=smoothstep(.05,.5,open_);
 base=mix(base,l*vec3f(.115,.105,.048),smoothstep(.44,.64,w)*open*.65);
 base=mix(base,l*vec3f(.170,.085,.082),smoothstep(.55,.70,w2)*.55);
 base=mix(base,l*vec3f(.19,.20,.17),smoothstep(.62,.72,vn(p*1.5+91.)*.6+vn(p*5.)*.4)*.4);
 // silt and sand come to rest on whatever faces up, down to the smallest step, and fill the hollows first
 let g2=sfTri(${L("turf")},p0,T,${at("turf")},.3,dx,dy);
 let rest=n.y*.75+N.y*.35+(w-.5)*.5-(s.h-.5)*.22;
 let silt=smoothstep(.46,.80,rest)*mix(.25,1.,open)*select(.95,${(0.72 - 0.25 * overgrown).toFixed(2)},ship);
 base=mix(base,mix(vec3f(.25,.22,.155),vec3f(.66,.60,.48),clamp(lkLum(g2.c)*2.3,0.,1.)),silt);
 // dark where the rock turns under
 let under=smoothstep(.15,-.6,N.y);
 base*=1.-.6*under;
 return Look(base*mix(.45,1.15,smoothstep(.1,.7,s.h)),normalize(mix(n,normalize(N-(g2.g-N*dot(g2.g,N))*.5),silt*.6)),s.ao*s.ao);}
`;
};

export function looksWgsl(choice: SurfaceChoice, kind = "coral", rust = 0.25, overgrown = 0) {
  if (!look) return "";
  if (look === "natural") return naturalWgsl(rust, overgrown);
  const c = colours(kind, rust),
    rock = {
      dark: [0.07, 0.06, 0.065],
      mid: [0.19, 0.145, 0.115],
      light: [0.33, 0.26, 0.19],
      top: [0.22, 0.2, 0.1],
      pale: [0.45, 0.38, 0.27],
    };
  const set = (name: string, p: typeof c) =>
    `const ${name}=array<vec3f,5>(${[p.dark, p.mid, p.light, p.top, p.pale].map(v3).join(",")});`;
  return /*wgsl*/ `
${set("LK_SHIP", c)}
${set("LK_ROCK", rock)}
const LK_SHIP_A=array<vec3f,4>(${accents(choice.wreck).map(v3).join(",")});
const LK_ROCK_A=array<vec3f,4>(${accents(choice.rock).map(v3).join(",")});
struct Look{c:vec3f,n:vec3f,ao:f32};
// a clean border, as wide as a pixel but never harder than a brush's edge
fn lkCut(x:f32,at:f32,soft:f32)->f32{return smoothstep(at-soft,at+soft,x);}
// Rounded patches of growth scattered through space. xyz: the way out from the nearest one's middle, w: how far
// out of it, 0 in the middle and 1 at its rim. id picks its colour.
struct Patch_{d:vec3f,r:f32,id:f32};
fn lkPatch(p:vec3f,keep:f32)->Patch_{let b=floor(p-.5);var o=Patch_(vec3f(0.),9.,0.);
 for(var k=0;k<8;k++){let c=b+vec3f(f32(k&1),f32((k>>1)&1),f32(k>>2));let h=hash(c+3.7);if(h>keep){continue;}
  let m=c+.5+(vec3f(hash(c+11.1),hash(c+23.3),hash(c+37.7))-.5)*.5;let R=.34+.24*hash(c+51.);let d=(p-m)/R;let l=length(d);
  if(l<o.r){o=Patch_(d,l,h/max(keep,.001));}}
 return o;}
fn lookAt(p:vec3f,N:vec3f,hull:vec2f,edge:f32,open_:f32,px:f32,ship:bool,dx:vec3f,dy:vec3f)->Look{
 var C=LK_ROCK;var A=LK_ROCK_A;if(ship){C=LK_SHIP;A=LK_SHIP_A;}
 let soft=.018+px*1.5;let q=p+sin(p.yzx*1.9+p.zxy*1.1)*.22;
 let big=vn(q*.42+5.)*.68+vn(q*1.15+17.)*.32;
 let shape=vn(q*.8+41.)*.65+vn(q*2.1+9.)*.35;
 let open=smoothstep(.1,.45,open_);
 var o=Look(C[1],N,1.);
 // the large, soft swell under every look
 let E=.12;let s0=vn(q*1.5);let swell=vec3f(vn(q*1.5+vec3f(E,0.,0.))-s0,vn(q*1.5+vec3f(0.,E,0.))-s0,vn(q*1.5+vec3f(0.,0.,E))-s0)/E;
${
  look === "painted" || look === "shapes" || look === "gathered"
    ? ` o.c=mix(C[0],C[1],lkCut(big,.40,soft+.03));o.c=mix(o.c,C[2],lkCut(big,.60,soft+.02)*.85);
 o.n=normalize(N-(swell-N*dot(swell,N))*.22);`
    : ""
}${
    look === "painted"
      ? `
 o.c=mix(o.c,C[3],lkCut(N.y+(shape-.5)*1.3,.52,soft+.05)*.9);
 o.c=mix(o.c,A[0],lkCut(shape,.67,soft+.015)*open*.8);
 o.c=mix(o.c,C[4],lkCut(edge+(shape-.5)*.7,.72,soft+.05)*.55);`
      : ""
  }${
    look === "shapes" || look === "gathered"
      ? `
 // sides: long runs down from the deck, as rust leaves them
 let along=select(p.x+p.z,hull.x,ship);
 let run=vn(vec3f(along*1.7,p.y*.16,3.))*.7+vn(vec3f(along*4.1,p.y*.3,8.))*.3;
 let side=1.-smoothstep(.3,.55,abs(N.y));
 o.c=mix(o.c,C[2],lkCut(run,.60,soft+.03)*side*.75);o.c=mix(o.c,C[0],lkCut(1.-run,.64,soft+.03)*side*.8);
 // decks and ledges: pale silt with islands of low growth
 let deck=lkCut(N.y+(shape-.5)*.45,.60,.10);o.c=mix(o.c,mix(mix(C[4],C[3],.35),C[3],lkCut(shape,.52,soft+.02)),deck*.92);
 // undersides: one cool dark
 o.c=mix(o.c,C[0]*.8,lkCut(-N.y+(shape-.5)*.3,.35,.2)*.85);
 // rails, rims and edges: a light crust, so that the outline stands clear of what is behind it
 o.c=mix(o.c,mix(C[4],C[2],.25)*1.12,lkCut(edge+(shape-.5)*.5,.62,.26)*${look === "gathered" ? ".6" : ".8"});
 o.c=mix(o.c,A[0],lkCut(shape,.69,soft+.015)*open*(1.-deck)*.85);`
      : ""
  }${
    look === "living"
      ? `
 o.c=mix(mix(C[0],C[1],.55),C[1],lkCut(big,.46,.06));o.c=mix(o.c,C[3],lkCut(N.y+(shape-.5),.55,.07)*.75);
 o.n=normalize(N-(swell-N*dot(swell,N))*.16);
 let want=mix(.16,.95,smoothstep(.38,.62,vn(q*.33+63.)))*mix(.35,1.,open)*mix(.55,1.,smoothstep(-.5,.5,N.y));
 for(var k=0;k<2;k++){
  let f=select(1.05,2.7,k==1);let wob=(vn(p*f*2.1+7.)-.5)*.9+(vn(p*f*6.+3.)-.5)*.25;
  let t=lkPatch(q*f+f32(k)*19.,want*select(1.,.75,k==1));let r=t.r+wob;let in_=1.-lkCut(r,.86,.07+px*f*2.);
  if(in_>.001){let own=A[u32(t.id*3.99)];
   // a pale growing rim, a flat body, a darker heart
   var c=mix(own*.72,own,lkCut(r,.34,.10));c=mix(c,own*1.18,lkCut(r,.66,.14));
   o.c=mix(o.c,c,in_);o.ao=mix(o.ao,1.,in_);
   let out_=t.d-N*dot(t.d,N);o.n=normalize(mix(o.n,normalize(N+out_*.55*smoothstep(.2,.9,r)),in_*.8));}
  else{o.ao*=mix(.86,1.,smoothstep(.86,1.12,r));}}
 o.c=mix(o.c,mix(C[4],C[2],.4),lkCut(edge,.55,.15)*.55);`
      : ""
  }${
    look === "soft"
      ? `
 var m=sfTri(select(${LAYERS.indexOf("rock")},${LAYERS.indexOf("coralline")},ship),q,N,select(${per("rock", 0.5)},${per("coralline", 0.4)},ship),.4,dx,dy);
 let l=clamp(dot(m.c,vec3f(.3,.55,.15))*select(3.2,.75,ship),0.,1.);
 o.c=mix(C[0],C[1],smoothstep(.12,.5,l*.6+big*.5-.1));o.c=mix(o.c,C[2],smoothstep(.5,.95,l*.7+big*.5-.1));
 o.n=normalize(N-(m.g-N*dot(m.g,N))*.42-(swell-N*dot(swell,N))*.15);o.ao=mix(.75,1.,m.ao);
 let tf=sfTri(${LAYERS.indexOf("turf")},q,N,${per("turf", 0.45)},.9,dx,dy);
 let grown=smoothstep(.42,.62,N.y*.55+shape*.75-.05+(tf.h-.5)*.25);
 o.c=mix(o.c,C[3]*(.65+.7*tf.h),grown*.9);
 o.c=mix(o.c,A[0]*(.75+.5*m.h),smoothstep(.60,.70,shape+(m.h-.5)*.12)*open*.75);
 o.c=mix(o.c,C[4],smoothstep(.45,.9,edge+(shape-.5)*.6)*.45);`
      : ""
  }${
    look === "gathered"
      ? `
 // rough to the touch: one kind of crust, in the steel's own colours, seen close to and gone by 12 m
 let close=1.-smoothstep(5.,12.,distance(p,g.cam.xyz));
 if(close>0.){let m=sfTri(${LAYERS.indexOf("coralline")},q,N,${per("coralline", 0.8)},.6,dx,dy);
  let k=close*select(.45,${(0.45 + 0.55 * overgrown).toFixed(2)},ship);
  o.c*=mix(1.,.62+.85*m.h,k);o.n=normalize(o.n-(m.g-N*dot(m.g,N))*.55*k);o.ao*=mix(1.,m.ao,.7*k);}`
      : ""
  }
 return o;}
`;
}
