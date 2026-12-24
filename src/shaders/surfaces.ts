// How a surface is covered with the painted materials: sampled by world position from the sides that face it,
// laid over one another by height, and lit. A shader that includes this also includes COMMON first and appends
// the terrain query. Bindings 1 to 3 of group 0 are the two material arrays and their sampler.
import type { Growth, SurfaceChoice } from "../materials/presets";
import { LAYERS, TILES, type LayerName } from "./materials";

const num = (x: number) => (Number.isInteger(x) ? `${x}.` : `${+x.toFixed(5)}`);
const vec = (v: number[]) => `vec3f(${v.map(num).join(",")})`;
const id = (l: LayerName) => `${LAYERS.indexOf(l)}`;
/** Tiles per metre. */
const per = (l: LayerName) => num(1 / TILES[l].size);

/**
 * How each growth is placed. `where` is how much a surface suits it, from the normal N, the position p and how
 * open to the sun it is. Patches come from broad noise: `freq` sizes them, and `from` to `to` say how much of
 * the noise becomes a patch. `tint` is the colour when none is given, and `gain` brings the painted
 * brightness of the material to 1 before a colour is applied.
 */
const RULES: Record<
  Growth["material"],
  {
    where: string;
    freq: number;
    from: number;
    to: number;
    scatter?: true;
    tint?: number[];
    gain: number;
  }
> = {
  // Turf wants light: flat tops, in the shallows.
  turf: {
    where: "smoothstep(.30,.85,N.y)*smoothstep(-27.,-8.,p.y)*(.4+.6*sun)",
    freq: 1.1,
    from: 0.3,
    to: 0.6,
    gain: 6.5,
  },
  coralline: {
    where: "1.",
    freq: 1.25,
    from: 0.47,
    to: 0.66,
    tint: [0.34, 0.2, 0.19],
    gain: 1.4,
  },
  // Sponges and soft carpets take the walls and overhangs rather than the tops.
  sponge: {
    where: "(1.-.45*smoothstep(.45,.9,N.y))",
    freq: 0.85,
    from: 0.55,
    to: 0.66,
    tint: [0.42, 0.3, 0.12],
    gain: 1.45,
  },
  barnacles: {
    where: "(.72+.28*smoothstep(-.2,.7,N.y))",
    freq: 1.7,
    from: 0.47,
    to: 0.7,
    scatter: true,
    gain: 2.6,
  },
  oysters: {
    where: "(1.-.5*smoothstep(.6,.95,N.y))",
    freq: 1.3,
    from: 0.55,
    to: 0.72,
    scatter: true,
    gain: 3.8,
  },
};

/** The WGSL that lays one list of growths over `s`, which starts as bare rock or bare plating. */
const grow = (list: Growth[]) =>
  list
    .map((g, n) => {
      const r = RULES[g.material],
        tint = g.colour ?? r.tint,
        colour = tint
          ? `vec3f(dot(m.c,vec3f(.3,.55,.15)))*${num(r.gain)}*${vec(tint)}`
          : "m.c",
        seed = vec([17.3 * n + 5.1, 7.7 * n + 2.9, 11.9 * n + 8.3]);
      return ` { // ${g.material}
  let q=p*${num(r.freq)}+${seed};let cov=clamp(${num(g.amount ?? 1)}*(${r.where})*smoothstep(${num(r.from)},${num(r.to)},vn(q)*.72+vn(q*3.3)*.28),0.,1.);
  if(cov>.01){let m=sfTri(${id(g.material)},p,N,${per(g.material)},${num((n * 2.4) % 6.28)},dx,dy);sfOver(&s,m,${colour},cov,${r.scatter ? "true" : "false"});}
 }`;
    })
    .join("\n");

export const surfaceWgsl = (choice: SurfaceChoice) => /*wgsl*/ `
@group(0)@binding(1) var sfC:texture_2d_array<f32>;@group(0)@binding(2) var sfD:texture_2d_array<f32>;@group(0)@binding(3) var sfS:sampler;
// c: albedo. h: height, 0 to 1. g: the slope of the relief, in the world. ao: light reaching into crevices.
struct Surf{c:vec3f,h:f32,g:vec3f,ao:f32,cov:f32};
struct Flat{c:vec3f,h:f32,s:vec2f,ao:f32,cov:f32};
// one projection of a layer: uv in tiles, turned by ang so that layers and scales do not line up
fn sfPlane(layer:i32,uv:vec2f,ang:f32,dx:vec2f,dy:vec2f)->Flat{let cs=cos(ang);let sn=sin(ang);let R=mat2x2f(cs,sn,-sn,cs);let q=R*uv;
 let a=textureSampleGrad(sfC,sfS,q,layer,R*dx,R*dy);let b=textureSampleGrad(sfD,sfS,q,layer,R*dx,R*dy);
 return Flat(a.rgb*a.rgb,a.a,transpose(R)*((b.rg-.5)*4.),b.b,b.a);}
// a layer by world position from the two or three sides the normal faces
fn sfTri(layer:i32,p:vec3f,N:vec3f,per:f32,ang:f32,dx:vec3f,dy:vec3f)->Surf{
 var w=max(abs(N)-.42,vec3f(0.));w*=w;w/=w.x+w.y+w.z;var s=Surf(vec3f(0.),0.,vec3f(0.),0.,0.);
 let q=p*per;let qx=dx*per;let qy=dy*per;
 if(w.x>.004){let f=sfPlane(layer,q.zy,ang,qx.zy,qy.zy);s.c+=f.c*w.x;s.h+=f.h*w.x;s.g+=vec3f(0.,f.s.y,f.s.x)*w.x;s.ao+=f.ao*w.x;s.cov+=f.cov*w.x;}
 if(w.y>.004){let f=sfPlane(layer,q.xz,ang,qx.xz,qy.xz);s.c+=f.c*w.y;s.h+=f.h*w.y;s.g+=vec3f(f.s.x,0.,f.s.y)*w.y;s.ao+=f.ao*w.y;s.cov+=f.cov*w.y;}
 if(w.z>.004){let f=sfPlane(layer,q.xy,ang,qx.xy,qy.xy);s.c+=f.c*w.z;s.h+=f.h*w.z;s.g+=vec3f(f.s.x,f.s.y,0.)*w.z;s.ao+=f.ao*w.z;s.cov+=f.cov*w.z;}
 return s;}
// a layer from the one side the normal faces most: a third of the cost, for grain too fine to show where sides change
fn sfOne(layer:i32,p:vec3f,N:vec3f,per:f32,ang:f32,dx:vec3f,dy:vec3f)->Surf{
 let a=abs(N);let q=p*per;let qx=dx*per;let qy=dy*per;
 if(a.y>=max(a.x,a.z)){let f=sfPlane(layer,q.xz,ang,qx.xz,qy.xz);return Surf(f.c,f.h,vec3f(f.s.x,0.,f.s.y),f.ao,f.cov);}
 if(a.x>a.z){let f=sfPlane(layer,q.zy,ang,qx.zy,qy.zy);return Surf(f.c,f.h,vec3f(0.,f.s.y,f.s.x),f.ao,f.cov);}
 let f=sfPlane(layer,q.xy,ang,qx.xy,qy.xy);return Surf(f.c,f.h,vec3f(f.s.x,f.s.y,0.),f.ao,f.cov);}
// A place bent out of true by up to about 0.1 m, smoothly, for laying patches so that none has a straight or a
// round edge. Sines, which cost far less than the noise.
fn sfBend(p:vec3f)->vec3f{return p+sin(p.yzx*4.3+p.zxy*2.3)*.085;}
// the height alone, from one texture, for looking into the relief
fn sfHeight(layer:i32,p:vec3f,N:vec3f,per:f32,dx:vec3f,dy:vec3f)->f32{
 var w=max(abs(N)-.42,vec3f(0.));w*=w;w/=w.x+w.y+w.z;var h=0.;let q=p*per;let qx=dx*per;let qy=dy*per;
 if(w.x>.004){h+=textureSampleGrad(sfC,sfS,q.zy,layer,qx.zy,qy.zy).a*w.x;}
 if(w.y>.004){h+=textureSampleGrad(sfC,sfS,q.xz,layer,qx.xz,qy.xz).a*w.y;}
 if(w.z>.004){h+=textureSampleGrad(sfC,sfS,q.xy,layer,qx.xy,qy.xy).a*w.z;}
 return h;}
// Lays m over what is there. Crust fills the low places first and leaves the high points showing. Scattered
// shells keep their own outline: at the edge of a cluster only the tallest remain.
fn sfOver(s:ptr<function,Surf>,m:Surf,colour:vec3f,cov:f32,scatter:bool){
 var k=0.;
 if(scatter){k=m.cov*smoothstep(0.,.05,m.h-(1.-cov)*.42)*smoothstep(.01,.08,cov);(*s).ao*=mix(1.,m.ao,cov*(1.-k));}
 else{k=smoothstep(-.10,.10,cov*1.7-.95+(m.h-(*s).h)*1.1)*smoothstep(0.,.12,cov);}
 (*s).c=mix((*s).c,colour,k);(*s).g=(*s).g*(1.-.7*k)+m.g*k;(*s).h=mix((*s).h,.45+.55*m.h,k);(*s).ao=mix((*s).ao,m.ao,k);}

// Growth over bare rock at p, whose smooth normal is N. sun: how open the place is to the sun, 0 to 1.
fn rockGrowth(start:Surf,p:vec3f,N:vec3f,sun:f32,dx:vec3f,dy:vec3f)->Surf{var s=start;
${grow(choice.rock)}
 return s;}
fn wreckGrowth(start:Surf,p:vec3f,N:vec3f,sun:f32,dx:vec3f,dy:vec3f)->Surf{var s=start;
${grow(choice.wreck)}
 return s;}

// How the two hull coordinates run across the surface, from the screen derivatives: the gradient of each in the
// world. It takes screen derivatives, so call it in uniform control flow.
fn hullSlopes(p:vec3f,N:vec3f,hull:vec2f)->mat2x3f{
 let dx=dpdx(p);let dy=dpdy(p);let hx=dpdx(hull);let hy=dpdy(hull);
 let a=cross(dy,N);let b=cross(N,dx);var det=dot(dx,a);det=select(1.,det,abs(det)>1e-12);
 return mat2x3f((a*hx.x+b*hy.x)/det,(a*hx.y+b*hy.y)/det);}

/* The plating of a wreck: riveted strakes, a little rust, and pale lumpy crust on the edges and upward faces.
   hull: metres along the hull and round it, any smooth coordinates of the surface. edge: 0 in the middle of a
   plate, 1 on an edge or a rail. on: 0 where there is no plating and the result is thrown away, to cost nothing
   there. It takes screen derivatives, so call it in uniform control flow. */
fn shipSurface(p:vec3f,N:vec3f,hull:vec2f,edge:f32,on:f32)->Surf{
 let dx=dpdx(p);let dy=dpdy(p);let hx=dpdx(hull);let hy=dpdy(hull);
 let m2=hullSlopes(p,N,hull);let gu=m2[0];let gv=m2[1];
 let f=sfPlane(${id("plating")},hull*${per("plating")},0.,hx*${per("plating")},hy*${per("plating")});
 var s=Surf(f.c,f.h,gu*f.s.x+gv*f.s.y,f.ao,1.);
 if(on<=0.){return s;}
 let up=smoothstep(.35,.9,N.y);
 // old felt is patchy at the scale of the whole plate
 s.c*=.72+.56*vn(p*.55+11.);
 let rq=p*1.35+31.;let rc=smoothstep(.60,.74,vn(rq)*.7+vn(rq*3.7)*.3)*(1.-.5*up);
 if(rc>.01){let m=sfTri(${id("rust")},p,N,${per("rust")},.4,dx,dy);sfOver(&s,m,m.c,rc*.8,false);}
 let cq=p*2.1+57.;let cc=clamp((1.05*edge+.42*up+.10)*smoothstep(.34-.22*edge,.66-.16*edge,vn(cq)*.65+vn(cq*3.1)*.35)+.35*edge,0.,1.);
 if(cc>.01){let m=sfTri(${id("coralline")},p,N,${num(1.6 / TILES.coralline.size)},1.1,dx,dy);let l=dot(m.c,vec3f(.3,.55,.15));
  sfOver(&s,m,vec3f(l)*mix(vec3f(.62,.50,.29),vec3f(.40,.37,.24),vn(p*1.7)),cc,false);s.g+=m.g*.6*cc;s.h+=.2*edge*cc;}
 return wreckGrowth(s,sfBend(p),N,.7,dx,dy);}

// lit() for these materials: light also has to reach into their crevices, and the torch close to a surface is
// rolled off so that it brightens without bleaching
fn surfLit(alb:vec3f,p:vec3f,n:vec3f,ao:f32,sh:f32,cav:f32,gloss:f32)->vec3f{
 let L=down(p.y);let nl=max((dot(n,g.sun.xyz)+.1)/1.1,0.);
 var c=alb*L*(((.24+.22*n.y)*ao*ao+.05)*.62*cav*g.ambCol.rgb+2.1*nl*sh*sunCaus(p)*mix(1.,cav,.5)*g.sunCol.rgb);
 let v=g.cam.xyz-p;let d=length(v);let V=v/max(d,.001);
 c+=L*g.sunCol.rgb*gloss*pow(max(dot(n,normalize(V+g.sun.xyz)),0.),24.)*sh*cav;
 let lv=g.lamp.xyz-p;let ld=length(lv);let l=lv/max(ld,.001);var k=cone(-l)*g.misc.x;
 if(k>.001){k*=lampShadow(p+n*.25,8,.7);let tp=g.rayCol.w;let night=clamp((tp-1.)/3.,0.,1.);let fade=mix(1.,smoothstep(13.,6.5,ld),night);
  var E=vec3f(1.,.97,.90)*k*tp*fade*(.05+.95*max(dot(n,l),0.))*3.4/(1.+.022*ld*ld)*smoothstep(-.6,2.6,ld)*exp(-beam()*ld*.5);
  // what will reach the tone curve: beyond the knee it rises ever more slowly, to about 1.1
  let X=E*g.misc.y;let over=max(X-.4,vec3f(0.));E=(min(X,vec3f(.4))+over/(1.+1.4*over))/g.misc.y;
  c+=alb*E*mix(1.,cav,.7);
  c+=gloss*k*tp*fade*pow(max(dot(n,normalize(l+V)),0.),32.)*.6*cav/(1.+.12*ld*ld);}
 return c;}
`;
