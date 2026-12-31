// PROTOTYPE (issue #134): the shader text each technique changes. Applied after the site's own edits, in the same
// way (render/gpu.ts). Only what is asked for is touched.
import type { Photoreal } from "./flags";

/** Light from all round keeps the sand's warm colour from below and the water's blue from above. */
const HEMI = /*wgsl*/ `
fn prHemi(n:vec3f)->vec3f{return mix(vec3f(1.6,1.25,.90),vec3f(1.02,1.08,1.14),smoothstep(-.7,.75,n.y));}
`;

/**
 * Two nets of caustics slid across one another, so that only where both are bright is there a thread of light.
 * Red is taken as it goes down, so the threads near the top are warmer than the ground around them.
 */
const CAUSTICS = /*wgsl*/ `fn sunCaus(p:vec3f)->f32{let q=p.xz-g.sun.xz/max(g.sun.y,.12)*p.y;let t=g.cam.w*.6;
 let a=caustic(q*1.15,t);let b=caustic(q.yx*.83+vec2f(3.7,1.9),t*.87+4.);
 let net=min(a,1.6)*.55+min(b,1.6)*.45+2.2*min(a*b,1.2);
 return mix(1.,.55+1.15*net,exp(p.y*.045)*g.ambCol.w);}`;

/** Marine snow as a camera sees it: a great deal of fine dust close by, and a few soft flakes of floc. */
const MOTES = /*wgsl*/ `if(k>=2720u){let j=k-2720u;let h=vec3f(hash(vec3f(f,3.,1.)),hash(vec3f(f,1.,5.)),hash(vec3f(f,8.,2.)));let floc=j%23u==0u;let S=select(7.,11.,floc);
  let o=h*S+vec3f(sin(t*.4+f),-t*.03+.3*sin(t*.23+f*.7),cos(t*.31+f))*.25+cur.drift.xyz;w=g.cam.xyz+(fract((o-g.cam.xyz)/S)-.5)*S;
  let d=distance(w,g.cam.xyz);let e=fract(h.x*13.+h.y*7.);s=select(.0009+.0022*e*e*e,.006+.011*e*e,floc);
  let sunward=pow(max(dot(normalize(w-g.cam.xyz),g.sun.xyz),0.),3.);let cn=cone(normalize(w-g.lamp.xyz))*g.misc.x;
  c=vec4f(vec3f(.62,.82,.86)*down(min(w.y,-1.))*(g.ambCol.rgb*.55+g.sunCol.rgb*(.35+1.6*sunward))+cn*1.5/(1.+.2*d*d),smoothstep(S*.5,S*.2,d)*smoothstep(.25,.9,d)*select(.55,.16,floc));}
 else if(k<2600u){`;

/**
 * Water as underwater photographs show it (the revised image formation model): what comes from the object is lost
 * far faster in red than in blue, while the haze that builds up in front of it grows by its own, gentler rate.
 */
const FOG = /*wgsl*/ `fn fog(c:vec3f,p:vec3f)->vec3f{let v=p-g.cam.xyz;let d=length(v);let k=33./g.fwd.w;
 let T=exp(-vec3f(.090,.045,.043)*k*d);let B=1.-exp(-vec3f(.031,.036,.043)*k*d*(1.+.014*k*d));
 return c*T+water(v/max(d,.001))*B;}`;

/**
 * Finer relief and colour on rock, sand and steel, from a few centimetres down to a few millimetres: encrusting
 * patches, pits and grit, each size gone before it is finer than a pixel.
 */
const SURFACE = /*wgsl*/ `
struct PrS{c:vec3f,n:vec3f};
fn prCell(q:vec3f)->vec2f{let i=floor(q);let f=q-i;var a=9.;var id=0.;let s=select(vec3f(-1.),vec3f(0.),f>vec3f(.5));
 for(var k=0;k<8;k++){let c=s+vec3f(f32(k&1),f32((k>>1)&1),f32(k>>2));let h=hash(i+c);
  let v=c+.5+(vec3f(h,fract(h*17.),fract(h*131.))-.5)*.7-f;let l=dot(v,v);if(l<a){a=l;id=fract(h*53.);}}
 return vec2f(sqrt(a),id);}
fn prHeight(p:vec3f,w:vec3f)->f32{
 var h=0.;
 if(w.x>0.){h+=w.x*.030*(vn(p*8.5)+.5*vn(p*17.+4.));}
 if(w.y>0.){let c=prCell(p*31.);h+=w.y*.012*(1.-c.x)*(.4+c.y);}
 if(w.z>0.){h+=w.z*.0030*vn(p*130.+9.);}
 return h;}
fn prSurface(alb:vec3f,p:vec3f,n:vec3f,sandy:f32,ship:f32,px:f32,d:f32)->PrS{
 let w=(vec3f(1.)-smoothstep(vec3f(.2),vec3f(.7),px*vec3f(12.,36.,120.)))*(1.-smoothstep(9.,16.,d));
 var c=alb;var m=n;
 if(max(w.x,max(w.y,w.z))<=0.){return PrS(c,m);}
 let E=.004;let hw=w*vec3f(1.-.75*sandy,1.-.55*sandy,1.);
 let h=prHeight(p,hw);
 let slope=vec3f(prHeight(p+vec3f(E,0.,0.),hw)-h,prHeight(p+vec3f(0.,E,0.),hw)-h,prHeight(p+vec3f(0.,0.,E),hw)-h)/E;
 m=normalize(n-(slope-n*dot(slope,n))*1.15);
 // hollows are darker than what stands up
 let cav=clamp((h-.5*dot(hw,vec3f(.045,.012,.003)))*26.,-.45,.35);
 c*=1.+cav*(1.-.6*sandy);
 let rocky=(1.-sandy)*(1.-ship*.35);
 if(rocky>0.){
  let bend=p+(vec3f(vn(p*19.),vn(p*19.+5.),vn(p*19.+11.))-.5)*.09;
  let a=vn(bend*4.6+3.)*.7+vn(bend*13.)*.3;let b=vn(bend*3.7+41.)*.7+vn(bend*11.+2.)*.3;let e=vn(bend*6.3+87.)*.7+vn(bend*21.)*.3;
  let lum=max(dot(alb,vec3f(.3,.55,.15)),.02);let tone=.55+2.6*lum;
  let k=rocky*w.y*.75;
  c=mix(c,vec3f(.30,.16,.16)*tone,smoothstep(.62,.74,a)*k*.45);      // rose coralline
  c=mix(c,vec3f(.17,.12,.14)*tone,smoothstep(.68,.80,b)*k*.4);      // purple crust
  c=mix(c,vec3f(.42,.20,.06)*tone,smoothstep(.77,.85,e)*k*.35);       // orange sponge
  c=mix(c,vec3f(.40,.34,.12)*tone,smoothstep(.79,.86,1.-b)*k*.3);     // yellow sponge
  c=mix(c,vec3f(.17,.15,.07)*tone,smoothstep(.62,.74,1.-a)*k*.55);   // olive turf
  if(w.y>0.){let s=prCell(bend*46.);let dot_=(1.-smoothstep(.22,.34,s.x))*step(.80,s.y);
   c=mix(c,select(vec3f(.62,.55,.42),vec3f(.55,.22,.30),s.y>.91)*tone,dot_*rocky*w.y*.85);
   c*=1.-.6*(1.-smoothstep(.16,.30,s.x))*step(s.y,.12)*rocky*w.y;}
 }
 if(sandy>0.&&w.y>0.){let s=prCell(p*55.);let bit=(1.-smoothstep(.2,.36,s.x))*sandy*w.y;
  c=mix(c,c*1.9+vec3f(.10),bit*step(.90,s.y));c=mix(c,c*vec3f(.35,.30,.28),bit*step(s.y,.09));
  c*=1.+(vn(p*240.)-.5)*.7*sandy*w.z;}
 if(ship>0.){
  // rust runs downwards in streaks, and flakes leave dark pits
  let run=vn(vec3f(p.x*11.,p.y*1.6,p.z*11.))*.6+vn(vec3f(p.x*29.,p.y*4.,p.z*29.))*.4;
  c=mix(c,c*vec3f(2.0,.85,.35)+vec3f(.035,.010,.0),smoothstep(.56,.74,run)*ship*w.x*.7);
  c*=1.-.55*smoothstep(.72,.82,vn(p*38.+61.))*ship*w.y;
 }
 return PrS(c,m);}
`;
const SURFACE_OFF = /*wgsl*/ `
struct PrS{c:vec3f,n:vec3f};
fn prSurface(alb:vec3f,p:vec3f,n:vec3f,sandy:f32,ship:f32,px:f32,d:f32)->PrS{return PrS(alb,n);}
`;

/** The sun's shadow worked out for each pixel from the distance field, in place of the softer one of each corner. */
const SHADOW = /*wgsl*/ `
fn prShadow(p:vec3f,n:vec3f,baked:f32,d:f32)->f32{
 if(d>28.||dot(n,g.sun.xyz)<-.1){return baked;}
 let o=p+n*.22;var sh=1.;var t=.12;
 for(var i=0;i<28;i++){if(t>=14.){break;}let h=terrainDistance(o+g.sun.xyz*t);sh=min(sh,7.*h/t+.34);if(sh<.03){sh=0.;break;}t+=clamp(h,.14,1.2);}
 return mix(min(baked,clamp(sh,0.,1.)*.92+.08*baked),baked,smoothstep(18.,28.,d));}
`;
const SHADOW_OFF = /*wgsl*/ `
fn prShadow(p:vec3f,n:vec3f,baked:f32,d:f32)->f32{return baked;}
`;

/** Living tissue: polyps and pores in relief, mottling, light passing through from behind and round the edges. */
const FLESH_DETAIL = /*wgsl*/ `
 let prNear=1.-smoothstep(3.,8.,distance(p,g.cam.xyz));
 var n=n0;var alb=alb0;
 if(prNear>0.){let q=p*140.;let b=vec3f(vn(q),vn(q+19.),vn(q+43.))-.5;let q2=p*420.;
  n=normalize(n0+(b*.9+(vec3f(vn(q2),vn(q2+7.),vn(q2+13.))-.5)*.55)*prNear);
  let m=vn(p*38.)*.6+vn(p*95.+5.)*.4;
  alb=alb0*(1.+(m-.5)*.75*prNear);
  alb=mix(alb,alb*1.5+vec3f(.05),smoothstep(.74,.86,vn(p*260.+3.))*.55*prNear);}
 let prThin=pow(1.-clamp(dot(n,V),0.,1.),2.);
`;
const FLESH_LIGHT = /*wgsl*/ ` c+=alb*L*glow*vec3f(1.25,.92,.78)*g.sunCol.rgb*(.30*prThin+.55*pow(max(dot(-V,g.sun.xyz),0.),2.)*(.4+prThin));
 c+=alb*L*prThin*g.ambCol.rgb*.22*glow;
`;

/** Scales laid in rows, each a shallow dome with a darker rim, on fish small enough to have ones that show. */
const SCALES = /*wgsl*/ `
  let prW=1.-smoothstep(.22,.6,prFw*75.);let prSmall=1.-smoothstep(.45,.9,i.m.z);
  let prU=vec2f(i.q.x*68.,i.q.y*96.);let prRow=floor(prU.y);
  let prC=vec2f(fract(prU.x+.5*(prRow-2.*floor(prRow*.5)))-.5,fract(prU.y)-.5);
  let prR=length(prC*vec2f(1.,1.15));let prK=prW*prSmall*smoothstep(-.40,-.25,-i.q.x);
  N=normalize(N+(T*prC.x+B*prC.y)*.9*prK);
  let prRim=smoothstep(.34,.52,prR)*prK;
  al*=1.-.38*prRim;al*=1.+.16*(hash(vec3f(floor(prU.x+.5*(prRow-2.*floor(prRow*.5))),prRow,i.m.x))-.5)*2.*prK;
  al*=mix(1.16,.82,smoothstep(-.6,.7,N.y));
`;
const SHEEN = /*wgsl*/ `
  let prH=normalize(V+g.sun.xyz);
  c+=L*g.sunCol.rgb*pow(max(dot(N,prH),0.),60.)*(.10+.45*gl+.25*s)*(1.-prRim);
  let prIr=.5+.5*cos(6.283*(dot(N,V)*2.2+i.q.x*1.6+vec3f(0.,.33,.67)));
  c+=prIr*L*(al*.6+.012)*g.sunCol.rgb*pow(max(dot(N,prH),0.),8.)*.9;
  c+=water(reflect(-V,N))*pow(1.-max(dot(N,V),0.),3.)*.22;
`;

export function photorealEdits(f: Photoreal): [string, string][] {
  const out: [string, string][] = [];
  const before = (mark: string, text: string) => out.push([mark, text + mark]);
  const swap = (from: string, to: string) => out.push([from, to]);

  if (f.light || f.surface || f.best) {
    before(
      "fn surfLit(",
      (f.surface ? SURFACE : SURFACE_OFF) +
        (f.light || f.best ? SHADOW : SHADOW_OFF),
    );
    // the reef and the seabed
    swap(
      "var col=fog(surfLit(alb,i.p,n,i.l.x,i.l.y,cav,gloss),i.p);",
      "let prS=prSurface(alb,i.p,n,sandy,0.,px,d);let prSh=prShadow(i.p,N,i.l.y,d);var col=fog(surfLit(prS.c,i.p,prS.n,i.l.x,prSh,cav,gloss),i.p);",
    );
    // a wreck and the ground it lies on
    swap(
      "var col=fog(surfLit(alb,i.p,n,i.l.x,i.l.y,cav,gloss)*",
      "let prS=prSurface(alb,i.p,n,sandy,ship,px,d);let prSh=prShadow(i.p,N,i.l.y,d);var col=fog(surfLit(prS.c,i.p,prS.n,i.l.x,prSh,cav,gloss)*",
    );
  }
  if (f.surface) {
    swap(
      "fn flesh(alb:vec3f,p:vec3f,n:vec3f,",
      "fn flesh(alb0:vec3f,p:vec3f,n0:vec3f,",
    );
    before(
      "let L=down(p.y);let nl=max((dot(n,g.sun.xyz)+.55)/1.55,0.);",
      FLESH_DETAIL,
    );
    before(
      "let lv=g.lamp.xyz-p;let ld=length(lv);let l=lv/max(ld,.001);let k=cone(-l)*g.misc.x*torch;",
      FLESH_LIGHT,
    );
  }
  if (f.light) {
    before("fn cone(", HEMI);
    swap("*.62*cav*g.ambCol.rgb", "*.62*cav*g.ambCol.rgb*prHemi(n)");
    swap("*.62*g.ambCol.rgb", "*.62*g.ambCol.rgb*prHemi(n)");
    swap("*.66*g.ambCol.rgb", "*.66*g.ambCol.rgb*prHemi(n)");
  }
  if (f.water) {
    swap(
      "fn fog(c:vec3f,p:vec3f)->vec3f{let v=p-g.cam.xyz;let d=length(v);let T=exp(-beam()*d);return c*T+water(v/max(d,.001))*(1.-T);}",
      FOG,
    );
    swap(
      "exp(KD*vec3f(.45,.6,.6)*min(y,0.))",
      "exp(vec3f(.033,.018,.021)*min(y,0.))",
    );
    swap(
      "fn sunCaus(p:vec3f)->f32{let q=p.xz-g.sun.xz/max(g.sun.y,.12)*p.y;return mix(1.,.45+1.7*caustic(q,g.cam.w*.6),exp(p.y*.055)*g.ambCol.w);}",
      CAUSTICS,
    );
  }
  if (f.water || f.best) {
    swap("if(k<2600u){", MOTES);
    swap("c.a*select(1.,-1.,k>=2600u)", "c.a*select(1.,-1.,k>=2600u&&k<2720u)");
  }
  if (f.animals) {
    swap(
      "let dp1=dpdx(i.p);",
      "let prFw=length(fwidth(i.q));let dp1=dpdx(i.p);",
    );
    swap("let al=C.rgb*C.rgb*i.m.y*.40;", "var al=C.rgb*C.rgb*i.m.y*.40;");
    before("var c=lit(al*(1.-.62*s),i.p,N,1.,1.,.18,.05+gl*.42);", SCALES);
    before("let film=.5+.5*cos(", SHEEN);
  }
  return out;
}

/** Instances of marine snow drawn: the dive's own, and the motes of the water technique. */
export const MOTE_COUNT = 11000;
