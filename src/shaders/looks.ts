// PROTOTYPE (#144), for comparison only: four ways the surfaces of wrecks and rock could look, chosen with ?look=.
//   painted  A. broad, clean areas of colour, almost no grain
//   shapes   B. A, with its own look for deck, side, rail and underside, and light edges
//   living   C. calm surfaces under designed patches of growth
//   gathered E. B with a darker ship, and its growth gathered in clumps with bare runs between (growth/gather.ts)
//   soft     D. the painted materials, larger and quieter, in a limited palette
// palette=warm|cool|coral changes the colours of any of them.
import type { SurfaceChoice } from "../materials/presets";
import { LAYERS, TILES } from "./materials";

export const LOOKS = ["painted", "shapes", "living", "soft", "gathered"] as const;
export type Look = (typeof LOOKS)[number];
const q = new URLSearchParams(globalThis.location?.search ?? "");
export const look = LOOKS.find((l) => l === q.get("look"));
const palette = q.get("palette") ?? "own";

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

export function looksWgsl(choice: SurfaceChoice, kind = "coral", rust = 0.25, overgrown = 0) {
  if (!look) return "";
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
