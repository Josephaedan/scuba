// Schooling compute shader.
import { FSTRUCT } from "./fish";

/** The terrain query (the "load" lookup of src/terrain/wgsl.ts) is appended where the pipeline is made. */
export const boidShader =
  FSTRUCT +
  /*wgsl*/ `
struct S{an:vec4f,a:vec4f,b:vec4f,cam:vec4f,o:vec4f};
@group(0)@binding(0) var<uniform> s:S;@group(0)@binding(1) var<storage,read> A:array<F>;@group(0)@binding(2) var<storage,read_write> B:array<F>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id)id:vec3u){let n=u32(s.a.x);let i=id.x;if(i>=n){return;}
 var f=A[i];let p=f.p.xyz;var v=f.d.xyz*f.c2.w;let dt=s.a.y;let r=s.b.x;var sep=vec3f(0);var al=vec3f(0);var co=vec3f(0);var c=0.;
 for(var j=0u;j<n;j++){if(j==i){continue;}let o=A[j];let d=p-o.p.xyz;let l2=dot(d,d);if(l2<r*r*9.){if(l2<r*r){sep+=d/(l2+.002)*r;}al+=o.d.xyz*o.c2.w;co+=o.p.xyz;c+=1.;}}
 var ac=min(length(sep),6.)*normalize(sep+vec3f(1e-5))*.8;if(c>0.){ac+=(al/c-v)*s.b.y+(co/c-p)*s.b.z;}
 let ta=s.an.xyz-p;let td=length(ta);ac+=ta/max(td,.01)*max(td-s.an.w*.55,0.)*.55;
 ac+=normalize(cross(vec3f(0,1,0),ta)+vec3f(1e-4))*s.b.w;ac.y-=v.y*1.2+(-ta.y)*.25;
 ac+=vec3f(sin(p.z*1.3+s.cam.w*.7+f.c1.w),.4*sin(p.x*1.7+s.cam.w*.9),cos(p.x*1.1+s.cam.w*.6))*.25;
 let h=terrainDistance(p);let m=.55+f.p.w;if(h<m*2.2){let e=.9;let gr=normalize(vec3f(terrainDistance(p+vec3f(e,0,0))-terrainDistance(p-vec3f(e,0,0)),terrainDistance(p+vec3f(0,e,0))-terrainDistance(p-vec3f(0,e,0)),terrainDistance(p+vec3f(0,0,e))-terrainDistance(p-vec3f(0,0,e)))+vec3f(0,1e-4,0));ac+=gr*(m*2.2-h)*5.;}
 let cd=p-s.cam.xyz;let cl=length(cd);ac+=cd/max(cl,.1)*max(2.4-cl,0.)*5.;if(p.y>-1.5){ac.y-=4.;}
 v+=ac*dt;let sp=clamp(length(v),s.a.z,s.a.w);let nd=normalize(v+vec3f(1e-5));f.p=vec4f(p+nd*sp*dt,f.p.w);let od=f.d.xyz;
 f.d=vec4f(normalize(mix(f.d.xyz,nd,min(1.,dt*7.))),f.d.w+dt*(4.+7.*sp/s.a.w));f.c2.w=sp;let tn=-(od.z*f.d.x-od.x*f.d.z)/max(dt,.004);f.c1.z=mix(f.c1.z,clamp(tn*.10,-.22,.22),min(1.,dt*5.));B[i]=f;}
`;

/** Adds shared current facing/station-holding when currents are enabled. `boidShader` itself stays untouched for equivalence. */
export const boidShaderWithCurrent = boidShader
  .replace(
    "@group(0)@binding(2) var<storage,read_write> B:array<F>;",
    "@group(0)@binding(2) var<storage,read_write> B:array<F>;@group(0)@binding(4) var<uniform> cur:vec4f;",
  )
  .replace(
    "v+=ac*dt;",
    "if(cur.w>.01){let cd_=normalize(cur.xyz+vec3f(1e-5,0.,0.));ac+=-cd_*min(cur.w,1.)*.85;}\n v+=ac*dt;",
  );
