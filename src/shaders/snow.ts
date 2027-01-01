// Marine snow and bubbles render shader.
import { COMMON } from "./common";

/** Instances drawn: snow and bubbles, and the dust that the sunlit look adds after them (src/shaders/water.ts). */
export const SNOW_COUNT = 2720;
export const DUST_COUNT = 11000;

export const SNOW =
  COMMON +
  /*wgsl*/ `
@group(0)@binding(1) var<uniform> ventU:array<vec4f,2>;
// open: open-water current (m/s, speed); local: smoothed local sheltered current (m/s, speed);
// drift: accumulated marine snow displacement wrapped mod 16 m (never multiplied by total dive time t).
struct Cur{open:vec4f,local:vec4f,drift:vec4f};
@group(0)@binding(2) var<uniform> cur:Cur;
struct O{@builtin(position)c:vec4f,@location(0)q:vec2f,@location(1)a:vec4f};
@vertex fn vs(@builtin(vertex_index)v:u32,@builtin(instance_index)k:u32)->O{let q=vec2f(f32(v&1u),f32(v>>1u))*2.-1.;let f=f32(k);let t=g.cam.w;var w:vec3f;var s:f32;var c:vec4f;
 if(k<2600u){let h=vec3f(hash(vec3f(f,1.,3.)),hash(vec3f(f,7.,1.)),hash(vec3f(f,2.,9.)));let S=16.;
  let o=h*S+vec3f(sin(t*.3+f),-t*.05,cos(t*.25+f)*.8)*.5+cur.drift.xyz;w=g.cam.xyz+(fract((o-g.cam.xyz)/S)-.5)*S;s=.004+.007*h.x*h.y;
  let d=distance(w,g.cam.xyz);let cn=cone(normalize(w-g.lamp.xyz))*g.misc.x;c=vec4f(vec3f(.45,.75,.8)*down(g.cam.y)*g.ambCol.rgb*.8+cn*2./(1.+.12*dot(w-g.lamp.xyz,w-g.lamp.xyz)),smoothstep(8.,3.,d)*smoothstep(.2,.8,d)*.6);}
 else if(k<2690u){let slot=select(0.,1.,k>=2645u);let j=f-select(2600.,2645.,k>=2645u);let bAge=select(ventU[1].x,ventU[1].y,k>=2645u);let age=bAge-j*.03;let h=hash(vec3f(j,1.+slot*3.,2.));let h2=hash(vec3f(j,4.+slot*5.,7.));
  let sp=.10+.16*age;w=g.mouth.xyz+(cur.local.xyz-g.vel.xyz)*age+vec3f((h2-.5)*sp+.05*sin(age*7.+j),age*(.75+.35*h),(h-.5)*sp+.05*cos(age*6.+j*2.));s=(.004+.011*h2)*select(0.,1.,age>0.&&age<3.);c=vec4f(vec3f(.7,.95,1.)*down(g.cam.y)*g.watCol.rgb,.38);}
 else{let j=f-2690.;let vent=ventU[0];let defAmt=vent.w;let age=fract(t*.9+j*.04)*1.4;let h=hash(vec3f(j,9.,3.));let h2=hash(vec3f(j,5.,11.));
  let sp=.05+.12*age;w=vent.xyz+(cur.local.xyz-g.vel.xyz)*age+vec3f((h2-.5)*sp+.03*sin(age*9.+j),age*(.85+.45*h),(h-.5)*sp+.03*cos(age*8.+j*2.));s=(.0035+.0085*h2)*select(0.,1.,defAmt>.05&&age>0.&&age<1.3);c=vec4f(vec3f(.78,.96,1.)*down(g.cam.y)*g.watCol.rgb,.46*defAmt);}
 let W=w+(normalize(g.rt.xyz)*q.x+normalize(g.up.xyz)*q.y)*s;return O(g.vp*vec4f(W,1.),q,vec4f(c.rgb,c.a*select(1.,-1.,k>=2600u)));}
@fragment fn fs(i:O)->@location(0)vec4f{let r=length(i.q);if(r>1.){discard;}var a=abs(i.a.a)*(1.-r*r);if(i.a.a<0.){a=abs(i.a.a)*(.15+pow(r,4.)+2.*smoothstep(.35,.1,distance(i.q,vec2f(-.3,.4))));}return vec4f(i.a.rgb*a,a);}
`;
