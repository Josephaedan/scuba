// Paints coral textures on the GPU: each stroke is an instanced quad, and its shape a tapered capsule.
// Red is brightness, green whiteness, blue the height across a stroke, alpha coverage.

export const PAINT = /*wgsl*/ `
struct S{ab:vec4f,r:vec4f};
@group(0)@binding(0) var<storage,read> s:array<S>;
struct O{@builtin(position)c:vec4f,@location(0)p:vec2f,@location(1)@interpolate(flat)ab:vec4f,@location(2)@interpolate(flat)r:vec4f};
@vertex fn vs(@builtin(vertex_index)v:u32,@builtin(instance_index)i:u32)->O{let q=s[i];let m=max(q.r.x,q.r.y)+.003;
 let lo=min(q.ab.xy,q.ab.zw)-m;let hi=max(q.ab.xy,q.ab.zw)+m;let p=mix(lo,hi,vec2f(f32(v&1u),f32(v>>1u)));
 return O(vec4f(p.x*2.-1.,1.-p.y*2.,0.,1.),p,q.ab,q.r);}
@fragment fn fs(i:O)->@location(0)vec4f{let a=i.ab.xy;let b=i.ab.zw;let ba=b-a;let h=clamp(dot(i.p-a,ba)/max(dot(ba,ba),1e-12),0.,1.);
 let r=mix(i.r.x,i.r.y,h);let d=length(i.p-a-ba*h);let px=fwidth(i.p.x);let cov=clamp((r-d)/max(px,1e-7)+.5,0.,1.);
 if(cov<=0.){discard;}
 let k=clamp(d/max(r,1e-7),0.,1.);return vec4f(i.r.z*(1.-.28*k*k),i.r.w,sqrt(1.-k*k),cov);}
`;

/** Halves a texture level, averaging four texels. */
export const MIP = /*wgsl*/ `
@group(0)@binding(0) var t:texture_2d<f32>;@group(0)@binding(1) var sm:sampler;
struct O{@builtin(position)c:vec4f,@location(0)u:vec2f};
@vertex fn vs(@builtin(vertex_index)i:u32)->O{let p=vec2f(f32(i&1u)*2.,f32(i>>1u)*2.);return O(vec4f(p.x*2.-1.,1.-p.y*2.,0.,1.),p);}
@fragment fn fs(i:O)->@location(0)vec4f{return textureSample(t,sm,i.u);}
`;
