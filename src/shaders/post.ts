// Post-processing: torch beam, haze and tone map.
import { COMMON } from "./common";

/** The torch's beam in the water, and its glare. Needs c, d, rl, lin (depth along the view) and the pixel. */
export const TORCH = /*wgsl*/ `
 // torch beam: equiangular samples around the lamp, shadowed by the reef
 if(g.misc.x>0.){let o=g.cam.xyz-g.lamp.xyz;let tc=-dot(o,d);let D=max(length(o+d*tc),.02);let a0=atan(-tc/D);let a1=atan((min(lin*rl,40.)-tc)/D);var b=0.;let jb=hash(vec3f(i.c.xy*1.37,fract(g.cam.w*3.1)*117.));
  for(var k=0;k<30;k++){let t=tc+D*tan(mix(a0,a1,(f32(k)+jb)/30.));let p=g.cam.xyz+d*t;let v=p-g.lamp.xyz;let q=length(v);let cn=cone(v/max(q,.001));
   if(cn>.002&&q<26.){b+=cn*lampShadow(p,5,.6)*pow(q,1.05)*exp(-q*(.05+1.5/g.fwd.w))*(.65+.7*vn(p*1.3+vec3f(0.,-g.cam.w*.12,g.cam.w*.1)))*exp(-t*1.4/g.fwd.w);}}
  c+=vec3f(.62,.90,.95)*b*(a1-a0)/(30.*D)*.020*g.lamp.w*mix(1.,1.85,clamp((g.rayCol.w-1.)/3.,0.,1.));}
 if(g.misc.x>0.&&g.lamp.w>.9){let o=g.lamp.xyz-g.cam.xyz;let tc=dot(o,d);if(tc>0.&&tc<lin*rl+.12){let D2=dot(o,o)-tc*tc;c+=vec3f(.9,1.,.92)*.0035/(D2+.0035)*pow(max(dot(-d,g.ldir.xyz),0.),1.5);}}
`;

/** The whole finish in one pass, for the prototype's darker light. The sunlit look has src/shaders/finish.ts. */
export const POST =
  COMMON +
  /*wgsl*/ `
@group(0)@binding(1) var hdr:texture_2d<f32>;@group(0)@binding(2) var dep:texture_depth_multisampled_2d;
struct O{@builtin(position)c:vec4f,@location(0)q:vec2f};
@vertex fn vs(@builtin(vertex_index)i:u32)->O{let p=vec2f(f32(i&1u)*4.-1.,f32(i>>1u)*4.-1.);return O(vec4f(p,0.,1.),p);}
@fragment fn fs(i:O)->@location(0)vec4f{let px=vec2i(i.c.xy);var c=textureLoad(hdr,px,0).rgb;let z=textureLoad(dep,px,0);
 let lin=.1*200./(200.-z*199.9);let ray=g.fwd.xyz+i.q.x*g.rt.xyz+i.q.y*g.up.xyz;let rl=length(ray);let far=min(lin*rl,g.fwd.w*1.1);let d=ray/rl;
 // The beams are stepped coarsely. The four pixels of a 2x2 block start a quarter of a step apart and are
 // averaged, which makes 56 steps of them with no random offset, so no dot pattern shows; across an edge in depth
 // each keeps its own. The steps end at the surface, so that no edge shows where one more of them falls under it.
 var s=0.;let j=(f32((u32(px.x&1)*2u+u32(px.y&1)*3u)&3u)+.5)*.25;
 let st=min(far,select(far,max(-.2-g.cam.y,0.)/d.y,d.y>0.))/14.;
 for(var k=0;k<14;k++){let t=(f32(k)+j)*st;let p=g.cam.xyz+d*t;if(p.y>-.2){break;}let q=p.xz-g.sun.xz/max(g.sun.y,.12)*p.y;
  let m=vn(vec3f(q*.42,g.cam.w*.16))*vn(vec3f(q*1.05+5.,g.cam.w*.24));s+=smoothstep(.27,.55,m)*exp(-t*2.2/g.fwd.w)*exp(p.y*.045)*st;}
 let half=.5-vec2f(px&vec2i(1));let level=step(fwidth(far),far*.08+.3);
 s+=dpdxFine(s)*half.x*level;s+=dpdyFine(s)*half.y*level;
 c+=vec3f(.16,.50,.44)*g.rayCol.rgb*g.sunCol.w*exp(g.cam.y*.02)*s*.060*(.5+1.3*pow(max(dot(d,g.sun.xyz),0.),2.));
` +
  TORCH +
  /*wgsl*/ `
 let m=g.ldir.w;
 c*=g.misc.y*(1.-.20*dot(i.q,i.q));c=max(mix(vec3f(dot(c,vec3f(.25,.60,.15))),c,.86),vec3f(0.));c=mix(c,c*smoothstep(vec3f(-.10),vec3f(.30),c),.55);
 c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),vec3f(0),vec3f(1));c=pow(c,vec3f(1./2.2));
 c+=(hash(vec3f(i.c.xy,fract(g.cam.w*7.)*91.))-.5)*.016;return vec4f(c+(j-.5)/255.,1.);}
`;

// Recording-only cut-out post pass: tone-maps the isolated animal with transparent alpha and zero haze/rays/vignette.
export const CUTOUT_POST = /*wgsl*/ `
struct G{vp:mat4x4f,rt:vec4f,up:vec4f,cam:vec4f,fwd:vec4f,misc:vec4f,sun:vec4f,lamp:vec4f,ldir:vec4f,mouth:vec4f,vel:vec4f,sunCol:vec4f,ambCol:vec4f,watCol:vec4f,rayCol:vec4f};
@group(0)@binding(0) var<uniform> g:G;
@group(0)@binding(1) var hdr:texture_2d<f32>;
@group(0)@binding(2) var dep:texture_depth_multisampled_2d;
struct O{@builtin(position)c:vec4f,@location(0)q:vec2f};
@vertex fn vs(@builtin(vertex_index)i:u32)->O{let p=vec2f(f32(i&1u)*4.-1.,f32(i>>1u)*4.-1.);return O(vec4f(p,0.,1.),p);}
@fragment fn fs(i:O)->@location(0)vec4f{
 let px=vec2i(i.c.xy);
 if(textureLoad(dep,px,0)<-1.){return vec4f(0.);}
 let h=textureLoad(hdr,px,0);
 let a=clamp(h.a,0.,1.);
 if(a<0.002){return vec4f(0.,0.,0.,0.);}
 var c=h.rgb/a;
 c*=g.misc.y;
 c=max(mix(vec3f(dot(c,vec3f(.25,.60,.15))),c,.86),vec3f(0.));
 c=mix(c,c*smoothstep(vec3f(-.10),vec3f(.30),c),.55);
 c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),vec3f(0.),vec3f(1.));
 c=pow(c,vec3f(1./2.2));
 return vec4f(c*a,a);
}
`;
