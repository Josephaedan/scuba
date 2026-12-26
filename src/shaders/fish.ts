// Fish render and culling shaders, and the per-species parameter layout.
import { COMMON } from "./common";
import { SPINE } from "./spine";

export const SPS = `struct Sp{swim:vec4f,mov:vec4f,look:vec4f,eye:vec4f,iris:vec4f,rays:vec4f,rays2:vec4f,ext:vec4f};`;
export const FSTRUCT = `struct F{p:vec4f,d:vec4f,c1:vec4f,c2:vec4f};`;
// The parts of the fish shader that shaders/animal.ts shares. FISH is exactly these put together.
export const BINDINGS = /*wgsl*/ `
@group(0)@binding(1) var<storage,read> fs_:array<F>;@group(0)@binding(2) var<storage,read> idx:array<u32>;@group(0)@binding(3) var<storage,read> sp:array<Sp>;
@group(0)@binding(4) var tc:texture_2d_array<f32>;@group(0)@binding(5) var td:texture_2d_array<f32>;@group(0)@binding(6) var tf:texture_2d_array<f32>;@group(0)@binding(7) var sk:sampler;
struct O{@builtin(position)c:vec4f,@location(0)p:vec3f,@location(1)n:vec3f,@location(2)u:vec4f,@location(3)@interpolate(flat)m:vec4f,@location(4)q:vec3f};
fn wave(x:f32,ph:f32,s:vec4f,bend:f32)->f32{let b=clamp(.5-x,0.,1.1);return (s.x+s.y*pow(b,s.z))*sin(s.w*x+ph)+bend*b*b;}
`;
const SWIM = /*wgsl*/ `@vertex fn vs(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)u:vec4f,@builtin(instance_index)k:u32)->O{
 let f=fs_[idx[k]];let l=u32(f.c1.x);let P=sp[l];let X=normalize(f.d.xyz);let Z=normalize(cross(X,vec3f(0,1,0)));let Y=cross(Z,X);var q=p;var nn=n;let ph=f.d.w;
 if(f.c2.x>.001){let ey=select(vec3f(0.),n*P.iris.w,u.z>1.5&&u.z<2.5);let pc=p-ey;let g=1.+f.c2.x*.62*exp(-pow(abs(pc.x-.11)/.31,4.));q=vec3f(pc.x,pc.y*g-.03*f.c2.x*(g-1.),pc.z*g)+ey;nn=normalize(n*vec3f(1.,1.,1.)+vec3f((p.x-.11)*f.c2.x*2.2,0.,0.));}
 if(u.w!=0.){let fl=sin(ph*.62+f.c1.w)*P.mov.x;q.z+=u.w*fl*.9;q.x-=abs(u.w)*(.25+.25*cos(ph*.62+f.c1.w))*P.mov.x;}
 let e=.01;let dz=(wave(q.x+e,ph,P.swim,f.c1.z)-wave(q.x-e,ph,P.swim,f.c1.z))/(2.*e);q.z+=wave(q.x,ph,P.swim,f.c1.z);nn=normalize(vec3f(nn.x-dz*nn.z,nn.y,nn.z+dz*nn.x));
 let w=f.p.xyz+(X*q.x+Y*q.y+Z*q.z)*f.p.w;return O(g.vp*vec4f(w,1.),w,X*nn.x+Y*nn.y+Z*nn.z,u,vec4f(f.c1.x,f.c1.y,f.p.w,f.c1.w),p);}
`;
export const SHADE = /*wgsl*/ `@fragment fn fs(i:O)->@location(0)vec4f{let V=normalize(g.cam.xyz-i.p);var N=normalize(i.n);let l=i32(i.m.x+.5);let P=sp[l];let uv=i.u.xy;
 let dp1=dpdx(i.p);let dp2=dpdy(i.p);let du1=dpdx(uv);let du2=dpdy(uv);
 let C=textureSample(tc,sk,uv,l);let D=textureSample(td,sk,uv,l);let Fn=textureSample(tf,sk,uv,l);let L=down(i.p.y);let r=i.u.z;
 if(r<.5){ // hide
  let det=du1.x*du2.y-du1.y*du2.x;let sg=select(-1.,1.,det>=0.);var T=(dp1*du2.y-dp2*du1.y)*sg;var B=(dp2*du1.x-dp1*du2.x)*sg;T=T/max(length(T),1e-9);B=B/max(length(B),1e-9);
  let sl=(D.xy-vec2f(.50196))*4.;let G=N;N=normalize(N-T*sl.x-B*sl.y);if(dot(N,V)<0.){N=normalize(N+V*(.02-dot(N,V)));}
  let al=C.rgb*C.rgb*i.m.y*.40;let s=C.a;let gl=D.z;
  var c=lit(al*(1.-.62*s),i.p,N,1.,1.,.18,.05+gl*.42);
  let R=reflect(-V,N);let fr=pow(1.-max(dot(N,V),0.),4.);
  // silver flanks are mirrors: they show the water around them, broken up scale by scale
  let env=water(normalize(vec3f(R.x,R.y*.8+.10,R.z)));c+=env*(al+.04)*s*1.9+env*(gl*.05+fr*.40*(.4+gl));
  let film=.5+.5*cos(6.283*(dot(N,V)*1.6+vec3f(0.,.33,.67)));c+=env*film*s*.10+L*film*al*gl*.05;
  c+=al*L*g.sunCol.rgb*pow(max(dot(-V,g.sun.xyz),0.),3.)*fr*1.2; // rim light through thin flesh
  return vec4f(fog(c,i.p),1.);}
 if(r>1.5&&r<2.5){let e=i.u.xy;let d=length(e);let pd=select(d,length(e*vec2f(2.6,.75)),P.eye.w>.5);let a=atan2(e.y,e.x);let pu=P.eye.z*.80;
  var c0=P.iris.rgb*(.55+.75*vn(vec3f(cos(a)*5.,sin(a)*5.,d*5.)))*(.75+.5*smoothstep(pu,.85,d));c0=mix(c0,vec3f(.75,.62,.30),smoothstep(.05,.0,abs(pd-pu-.05))*.45);
  c0=mix(vec3f(.004,.005,.007),c0,smoothstep(pu-.03,pu+.03,pd));c0=mix(c0,vec3f(.012),smoothstep(.80,.93,d));
  var c=lit(c0*.5,i.p,N,1.,1.,.4,.0);let R=reflect(-V,N);let fr=.03+.5*pow(1.-max(dot(N,V),0.),4.);c+=water(R)*(fr+.55*smoothstep(.62,.80,R.y)*smoothstep(.99,.90,d));
  c+=L*g.sunCol.rgb*3.*pow(max(dot(N,normalize(V+g.sun.xyz)),0.),260.);let lv=normalize(g.lamp.xyz-i.p);c+=vec3f(1.,.97,.9)*g.misc.x*cone(-lv)*2.2*pow(max(dot(N,normalize(V+lv)),0.),300.);
  return vec4f(fog(c,i.p),1.);}
 if(dot(N,V)<0.){N=-N;}let al=Fn.rgb*Fn.rgb*i.m.y*.42;
 if(r>2.5){var c=lit(al,i.p,N,1.,1.,.2,.14);c+=water(reflect(-V,N))*(.02+.30*pow(1.-max(dot(N,V),0.),4.));return vec4f(fog(c,i.p),1.);}
 if(Fn.a<.10){discard;}
 // membranes glow when the sun is behind them
 var c=lit(al,i.p,N,1.,1.,.5,.10);c+=al*L*g.sunCol.rgb*sunCaus(i.p)*(.55+1.1*max(dot(-N,g.sun.xyz),0.));return vec4f(fog(c,i.p),Fn.a);}
`;
export const FISH = COMMON + FSTRUCT + SPS + BINDINGS + SWIM + SHADE;

const swap = (code: string, from: string, to: string) => {
  if (!code.includes(from)) throw new Error(`fish shader has no "${from}"`);
  return code.replace(from, to);
};
// The big swimmers of the fish shader, sharks and the like: curved and banked into their turns (shaders/spine.ts).
// Their rows carry the head's angle in c1.z and the tail's in c2.x, where the others have a tail bend and a puff.
const SUPPLE_SWIM = (
  [
    [
      "let Y=cross(Z,X);var q=p;",
      "let Y0=cross(Z,X);let r=bankOf(f.c1.x,f.c1.z,f.c2.x);let Y=Y0*cos(r)+Z*sin(r);let Zr=Z*cos(r)-Y0*sin(r);var q=p;",
    ],
    ["if(f.c2.x>.001){", "if(false){"],
    [
      "P.swim,f.c1.z)-wave(q.x-e,ph,P.swim,f.c1.z))",
      "P.swim,0.)-wave(q.x-e,ph,P.swim,0.))",
    ],
    ["q.z+=wave(q.x,ph,P.swim,f.c1.z);", "q.z+=wave(q.x,ph,P.swim,0.);"],
    [
      "nn=normalize(vec3f(nn.x-dz*nn.z,nn.y,nn.z+dz*nn.x));",
      "nn=normalize(vec3f(nn.x-dz*nn.z,nn.y,nn.z+dz*nn.x));let sc=spine(q.x,f.c1.z,f.c2.x);q=curved(q,sc);nn=swung(nn,sc.z);",
    ],
    ["(X*q.x+Y*q.y+Z*q.z)", "(X*q.x+Y*q.y+Zr*q.z)"],
    ["X*nn.x+Y*nn.y+Z*nn.z", "X*nn.x+Y*nn.y+Zr*nn.z"],
    ["vec4f(f.c1.x,f.c1.y", "vec4f(floor(f.c1.x),f.c1.y"],
  ] as [string, string][]
).reduce((code, [from, to]) => swap(code, from, to), SWIM);
export const SUPPLE_FISH =
  COMMON + FSTRUCT + SPS + BINDINGS + SPINE + SUPPLE_SWIM + SHADE;
// picks, per school and frame, which fish are on screen and which deserve the detailed mesh
export const CULL =
  COMMON +
  FSTRUCT +
  /*wgsl*/ `
@group(0)@binding(1) var<storage,read> A:array<F>;@group(0)@binding(2) var<storage,read_write> hi:array<u32>;@group(0)@binding(3) var<storage,read_write> lo:array<u32>;@group(0)@binding(4) var<storage,read_write> ar:array<atomic<u32>,8>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id)id:vec3u){let i=id.x;if(i>=arrayLength(&A)){return;}let f=A[i];let s=f.p.w;let d=distance(f.p.xyz,g.cam.xyz);if(d>g.fwd.w*1.7+2.){return;}
 let c=g.vp*vec4f(f.p.xyz,1.);let m=s*2.2;if(d>s*1.5&&(c.w<-s||abs(c.x)>c.w+m||abs(c.y)>c.w+m*1.8)){return;}
 if(d<s*11.){hi[atomicAdd(&ar[1],1u)]=i;}else{lo[atomicAdd(&ar[5],1u)]=i;}}
`;
