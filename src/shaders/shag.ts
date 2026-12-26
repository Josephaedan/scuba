// The tufts of growth/shag.ts. Each blade is one triangle, lit at its corners.
import { COMMON } from "./common";

/** `soft`: inside the hull they darken with the plates of a soft-growth wreck (shaders/terrain.ts). */
export const shag = (soft: boolean) =>
  COMMON +
  /*wgsl*/ `
struct O{@builtin(position)c:vec4f,@location(0)col:vec3f};
fn h1(x:f32)->f32{return fract(sin(x*12.9898+4.1)*43758.547);}
@vertex fn vs(@builtin(vertex_index)vi:u32,@location(0)ps:vec4f,@location(1)nk:vec4f,@location(2)ls:vec4f)->O{
 let blade=f32(vi/3u);let corner=vi%3u;let seed=ls.z*91.7+blade*1.37;
 let N=normalize(nk.xyz);let far=g.fwd.w*1.3;let d=distance(ps.xyz,g.cam.xyz);
 // thinned out with distance, each tuft shrinking away before it is left out
 let keep=min(1.,exp((6.-d)/(far*.55)))*clamp((far-d)/(far*.25),0.,1.);
 let grow=smoothstep(0.,.12,keep*1.12-nk.w);
 let T=normalize(cross(N,select(vec3f(0,1,0),vec3f(1,0,0),abs(N.y)>.9)));let B=cross(N,T);
 let turn=blade*2.399+ls.z*6.28;let out=T*cos(turn)+B*sin(turn);
 // the blades stand all over a patch and lean every way, so that no tuft shows as a star of its own
 let lean=h1(seed+11.)*6.28;let splay=.15+.95*h1(seed);let bend=T*cos(lean)+B*sin(lean);
 let along=normalize(N+bend*splay+vec3f(0.,.18,0.));
 let long=ps.w*(.35+.95*h1(seed+3.))*grow;
 let side=normalize(cross(along,normalize(g.cam.xyz-ps.xyz+out*.4)));
 // fewer but wider blades further off
 let wide=(.004+.042*ps.w)*(1.+.10*d)*grow;
 var p=ps.xyz+out*sqrt(h1(seed+7.))*mix(.17,.35*ps.w,ls.w)-N*.015;
 var tip=0.;
 if(corner==2u){tip=1.;p+=along*long;let t=g.cam.w;
  p+=vec3f(sin(t*1.1+ps.x*1.7+ps.z),0.,cos(t*.9+ps.z*1.9))*long*.07;}
 else{p+=side*wide*select(-.5,.5,corner==1u);}
 let hue=h1(ls.z*17.);let tint=vn(ps.xyz*.8);
 var alb=mix(vec3f(.066,.062,.027),vec3f(.135,.118,.053),hue);
 alb=mix(alb,vec3f(.175,.125,.060),smoothstep(.55,.8,tint)*.6);
 alb*=mix(.95,2.3,tip)*(.75+.5*h1(seed+5.));
 let n=normalize(N*.8+along*.6);
 let ao=mix(.6,1.,tip)*clamp(ls.x*1.25,.22,1.);
 let D=max(distance(p,g.cam.xyz),.001);
 // dark inside the hull, by the same amounts as the plates it grows on (shaders/terrain.ts)
 let torch=g.misc.x*cone(normalize(p-g.lamp.xyz))*exp(-.2*distance(p,g.lamp.xyz));
 let dark=(1.-smoothstep(${soft ? ".06,.72" : ".02,.85"},ls.x))*(1.-torch);
 let raw=lit(alb,p,n,ao,ls.y,.35,.0)*(1.-${soft ? ".80" : ".38"}*dark)+alb*down(p.y)*g.ambCol.rgb*dark*${soft ? ".35" : ".7"};
 let w=vec3f(.25,.6,.15);
 // close to, it keeps its own olive and tan, as the crust it stands on does (shaders/terrain.ts)
 let own=dot(raw,w)*mix(vec3f(1.),alb/max(dot(alb,w),.001),.8);
 let fade=exp(-beam()*D);
 let col=mix(raw,own,.3*smoothstep(.04,.45,fade.y));
 return O(g.vp*vec4f(p,1.),col*fade+water((p-g.cam.xyz)/D)*(1.-exp(-beam()*max(D-${soft ? "30." : "2."}*dark,0.)))*(1.-${soft ? ".90" : ".32"}*dark*(1.-smoothstep(${soft ? "40.,60." : "11.,17."},D)))${soft ? "*(1.-.45*smoothstep(4.,13.,D)*(1.-smoothstep(28.,50.,D)))" : ""});}
@fragment fn fs(i:O)->@location(0)vec4f{return vec4f(i.col,1.);}
`;
