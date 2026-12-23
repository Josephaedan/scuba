// Sky render shader.
import { COMMON } from "./common";

export const SKY =
  COMMON +
  /*wgsl*/ `
struct O{@builtin(position)c:vec4f,@location(0)q:vec2f};
@vertex fn vs(@builtin(vertex_index)i:u32)->O{let p=vec2f(f32(i&1u)*4.-1.,f32(i>>1u)*4.-1.);return O(vec4f(p,1.,1.),p);}
@fragment fn fs(i:O)->@location(0)vec4f{let d=normalize(g.fwd.xyz+i.q.x*g.rt.xyz+i.q.y*g.up.xyz);var c=water(d);
 if(d.y>.04){let t=-g.cam.y/d.y;let h=g.cam.xyz+d*t;let T=exp(-beam()*t*.55);let k=g.cam.w;
  let w=vec2f(vn(vec3f(h.xz*.9,k*.6))-.5+.5*vn(vec3f(h.xz*2.7,k))-.25,vn(vec3f(h.zx*.9+9.,k*.6))-.5+.5*vn(vec3f(h.zx*2.7+5.,k))-.25);
  let n=normalize(vec3f(w.x*.42,1.,w.y*.42));let cs=dot(d,n);let win=smoothstep(.60,.72,cs);
  let sky=vec3f(.55,.85,1.)*1.5*g.watCol.w*g.rayCol.rgb;let sg=pow(max(dot(normalize(d+vec3f(w.x,0.,w.y)*.25),g.sun.xyz),0.),90.)*14.;
  c=mix(c,mix(water(vec3f(d.x,-d.y,d.z))*1.4,sky+vec3f(1.,.95,.85)*g.sunCol.rgb*sg,win),T*vec3f(.75,.95,1.));}
 return vec4f(c,1.);}
`;
