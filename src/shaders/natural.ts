// The natural look, which a site asks for with `surfaces.look`: rock and old steel from scans of real rock faces, rock
// broken into blocks, and corals in the colours and textures of photographs.
import { LAYERS, type LayerName } from "./materials";
import { SCANS } from "../materials/scans";

/** Colour and light of living tissue, as a lamp shows them: slightly livelier natural colour with deep shade between branches. */
export const NATURAL_FLESH = /*wgsl*/ `let grey=dot(alb0,vec3f(.3,.55,.15));let alb1=max(mix(vec3f(grey),alb0,.92),vec3f(0.))*.86;let glow=glow0*.82;let ao=pow(ao0,1.45);
 let edge_=pow(1.-abs(dot(n0,V)),3.)*.09;`;

/**
 * The corals' colours on the ground they stand on (terrain/coat.ts), for where the small ones are too far off to be
 * drawn. Broken up, so that it reads as many pieces and not as paint.
 */
export const COAT = /*wgsl*/ `
fn coated(alb:vec3f,k:vec4f,p:vec3f,d:f32)->vec3f{
 let far=smoothstep(6.,20.,d);if(k.w*far<.004){return alb;}
 let lump=vn(p*2.7+5.)*.6+vn(p*6.1+17.)*.4;
 // thinly covered ground shows a few spots of colour, thickly covered ground nearly all
 let on=smoothstep(1.-k.w-.22,1.-k.w+.22,lump*1.3-.15);
 return mix(alb,k.rgb*k.rgb*(.55+.9*lump),on*far*.92);}
`;

/** Rock broken into blocks: each has its own depth and its own tilted face, and they meet in short steps. */
export const BLOCKS = /*wgsl*/ `
/* Blocks of no set size or order, unlike layers. */
fn blocks(p:vec3f,seed:f32)->f32{
 let b=floor(p-.5);var sum=0.;var all=0.;
 for(var k=0;k<8;k++){let c=b+vec3f(f32(k&1),f32((k>>1)&1),f32(k>>2));
  let h=vec3f(hash(c+seed),hash(c+seed+11.3),hash(c+seed+23.9));
  let d=p-(c+.5+(h-.5)*.8);let w=exp(-9.*dot(d,d)*(.6+.8*h.y));
  sum+=w*(fract(h.x*7.3+h.z)+dot(d,(h.zxy-.5)*1.9));all+=w;}
 return sum/max(all,1e-5);}
`;
/** The coarse shape of near rock, in place of even ledges: blocks, a shelf here and there, and hollows. */
export const BROKEN = /*wgsl*/ `let wall=1.-smoothstep(.72,.97,n.y);
  let q=p+(vec3f(vn(p*.37+3.),vn(p*.37+19.),vn(p*.37+41.))-.5)*1.6;
  // great blocks and, in places, smaller ones broken off them
  let great=blocks(q*.42,3.);let small=blocks(q*1.05+7.,31.);let broken=smoothstep(.38,.62,vn(p*.3+77.));
  var cut=.46*smoothstep(.15,.85,great)+.24*broken*smoothstep(.25,.8,small);
  // here and there a shelf, thick or thin, each part of the rock tilted its own way
  let dip=(vec2f(vn(p*.13+5.),vn(p*.13+29.))-.5)*1.7;let y=p.y+dot(p.xz,dip);
  let shelf=smoothstep(.50,.66,vn(vec3f(q.x*.38,y*1.15,q.z*.38)+13.))*smoothstep(.45,.62,vn(p*.27+51.));
  cut+=.34*shelf*wall;
  // hollows
  cut+=.36*smoothstep(.62,.8,vn(q*.62+91.));
  cut=min(cut,.95)*pin*mix(.45,1.,wall);
  off-=n*cut*.5*w.y+normalize(vec3f(n.x,.0001,n.z))*cut*.35*w.y;cav=max(cav,smoothstep(.35,.95,cut)*.75*w.y);`;
/** Smaller chips out of it, close to. */
export const CHIPS = /*wgsl*/ `-.15*held*smoothstep(.3,.8,blocks(p*2.3+1.7*vn(p*.8),57.))`;

/* The skin of a hard coral at the scale of a whole colony. Pale tops and dark grooves
   (from the shape), fine grain that stays above a pixel, and patches where the coral has died and brown turf grows. */
export const LIVING = /*wgsl*/ `
  if(part==1){
   let lit=smoothstep(.45,1.05,shade);
   alb*=mix(.62,1.22,lit);
   let g1=1.-smoothstep(.2,.5,foot*55.);let g2=1.-smoothstep(.2,.5,foot*170.);
   let soft_=select(1.,.3,i.k.x<.007||i.k.x>.02);
   alb*=1.+(.34*(vn(i.q*55.)-.5)*g1+.4*(vn(i.q*170.)-.5)*g2)*soft_;
   n=normalize(n+(vec3f(vn(i.q*62.),vn(i.q*62.+5.),vn(i.q*62.+9.))-.5)*.42*g1*soft_+(vec3f(vn(i.q*190.),vn(i.q*190.+5.),vn(i.q*190.+9.))-.5)*.4*g2*soft_);
   // Porites and honeycomb coral: the lobes are in the shape. Soft colour, paler and warmer on top, and no dots or holes.
   if(i.k.x<.007||i.k.x>.02){let t=smoothstep(.0,1.,i.u.x);
    alb=mix(mix(i.trunk,i.col,.35),i.col*1.06+vec3f(.018,.012,.012),t)*(.88+.24*vn(i.q*5.+3.));
    if(i.k.x>.02){let m=vn(i.q*26.)*.7+vn(i.q*55.)*.3;alb*=1.-.16*(1.-smoothstep(.0,.07,abs(m-.5)))*(1.-smoothstep(.2,.5,foot*40.));}}
   // plates show the lines they grew by, and a pale living rim
   if(i.k.x>.007&&i.k.x<.009){alb*=.86+.22*sin(i.u.y*34.+vn(i.q*9.)*5.)*(1.-smoothstep(.2,.6,dv*34.));alb=mix(alb,i.col*1.5,smoothstep(.9,.985,i.u.y)*.7);}
   // the dead patches: each colony has its own, more of them low down and in the grooves
   let w=vn(i.q*4.2+i.col*90.)+.34*(vn(i.q*17.)-.5)+.2*(vn(i.q*60.)-.5)+.3*(1.-lit);
   let dead=smoothstep(.84,.93,w)*step(i.u.y,.97)*step(.5,soft_);
   let fuzz=.5+.9*vn(i.q*43.)*(.5+vn(i.q*130.));
   alb=mix(alb,mix(vec3f(.085,.07,.038),vec3f(.15,.125,.1),vn(i.q*23.+4.))*fuzz,dead*.9);
   // a pale lip where the living skin ends
   alb=mix(alb,i.col*1.15,smoothstep(.79,.84,w)*(1.-smoothstep(.84,.88,w))*.2);
  }`;

/**
 * Scanned rock: strata and broken faces, pale silt on what faces up, a thin dull film of algae, dark below.
 * `rust` and `overgrown` are the wreck's.
 */
export const naturalGround = (rust = 0.25, overgrown = 0) => {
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
