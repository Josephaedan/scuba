// Shared WGSL: uniforms, water, fog and lighting. A shader that includes it also appends the terrain query
// (the "sample" lookup of src/terrain/wgsl.ts), which declares terrainDistance.
/* ============================ shaders ============================ */
export const COMMON = /*wgsl*/ `
struct G{vp:mat4x4f,rt:vec4f,up:vec4f,cam:vec4f,fwd:vec4f,misc:vec4f,sun:vec4f,lamp:vec4f,ldir:vec4f,mouth:vec4f,vel:vec4f,sunCol:vec4f,ambCol:vec4f,watCol:vec4f,rayCol:vec4f};
@group(0)@binding(0) var<uniform> g:G; // cam.w time, fwd.w visibility, misc: torch, exposure, w, h; ldir.w: 1 = muted look
// sunCol: rgb direct light, w shafts; ambCol: rgb ambient, w caustics; watCol: rgb water, w sky; rayCol: rgb shaft/sky tint
// soft shadow from the torch, marched through the reef's distance field
fn lampShadow(p:vec3f,n:i32,bias:f32)->f32{let v=g.lamp.xyz-p;let L=length(v);let d=v/L;var s=1.;var t=bias;for(var i=0;i<n;i++){if(t>L-.5){break;}let h=terrainDistance(p+d*t);s=min(s,.5+5.*h/t);if(s<=0.){return 0.;}t+=max(h,L/f32(n)*.5);}return smoothstep(0.,1.,s);}
// soft shadow from the sun/moon, marched through the terrain distance field
fn sunShadow(p:vec3f,dir:vec3f)->f32{var sh=1.;var t=.8;for(var i=0;i<16;i++){if(t>=26.){break;}let h=terrainDistance(p+dir*t);sh=min(sh,3.5*h/t+.35);if(sh<.02){return 0.;}t+=max(.6,h);}return clamp(sh,0.,1.);}
fn cone(d:vec3f)->f32{return smoothstep(.86,.985,dot(d,g.ldir.xyz));}
const KD=vec3f(.068,.031,.036); // per metre; red is softened (pure seawater is ~.3) or everything past 10 m would be grey-green
fn beam()->vec3f{let c=3.3/g.fwd.w;return vec3f(c*1.25+.05,c*.97,c);}
fn down(y:f32)->vec3f{return exp(KD*min(y,0.));}
fn water(d:vec3f)->vec3f{let u=.5+.5*d.y;let s=max(dot(d,g.sun.xyz),0.);
 var c=mix(vec3f(.0015,.020,.027),vec3f(.005,.070,.086),smoothstep(-.8,.15,d.y));c=mix(c,vec3f(.050,.310,.315),pow(smoothstep(-.05,1.,d.y),1.5));
 return (c*g.watCol.rgb+vec3f(.12,.30,.25)*g.sunCol.rgb*pow(s,6.))*exp(g.cam.y*.022);}
fn fog(c:vec3f,p:vec3f)->vec3f{let v=p-g.cam.xyz;let d=length(v);let T=exp(-beam()*d);return c*T+water(v/max(d,.001))*(1.-T);}
fn hash(p:vec3f)->f32{var q=fract(p*.1031);q+=dot(q,q.zyx+31.32);return fract((q.x+q.y)*q.z);}
fn vn(p:vec3f)->f32{let i=floor(p);var f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(i),hash(i+vec3f(1,0,0)),f.x),mix(hash(i+vec3f(0,1,0)),hash(i+vec3f(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3f(0,0,1)),hash(i+vec3f(1,0,1)),f.x),mix(hash(i+vec3f(0,1,1)),hash(i+vec3f(1,1,1)),f.x),f.y),f.z);}
fn fbm(p:vec3f)->f32{return vn(p)*.55+vn(p*2.1+7.)*.28+vn(p*4.3+3.)*.17;}
fn caustic(w:vec2f,t:f32)->f32{let p=(w/6.-floor(w/6.))*6.28318-250.;var i=p;var c=1.;for(var n=1;n<5;n++){let q=t*(1.-3.5/f32(n));
 i=p+vec2f(cos(q-i.x)+sin(q+i.y),sin(q-i.y)+cos(q+i.x));c+=1./length(vec2f(p.x/(sin(i.x+q)/.005),p.y/(cos(i.y+q)/.005)));}
 c=1.17-pow(c/4.,1.4);return min(pow(abs(c),8.),2.5);}
fn sunCaus(p:vec3f)->f32{let q=p.xz-g.sun.xz/max(g.sun.y,.12)*p.y;return mix(1.,.45+1.7*caustic(q,g.cam.w*.6),exp(p.y*.055)*g.ambCol.w);}
fn lit(alb:vec3f,p:vec3f,n:vec3f,ao:f32,sh:f32,wrap:f32,spec:f32)->vec3f{
 let L=down(p.y);let nl=max((dot(n,g.sun.xyz)+wrap)/(1.+wrap),0.);
 let m=g.ldir.w;var c=alb*L*(((.24+.22*n.y)*ao*ao+.05)*.62*g.ambCol.rgb+2.1*nl*sh*sunCaus(p)*g.sunCol.rgb);
 let v=g.cam.xyz-p;let d=length(v);let V=v/max(d,.001);
 c+=L*g.sunCol.rgb*spec*pow(max(dot(n,normalize(V+g.sun.xyz)),0.),24.)*sh;
 let lv=g.lamp.xyz-p;let ld=length(lv);let l=lv/max(ld,.001);var k=cone(-l)*g.misc.x;
 if(k>.001){k*=lampShadow(p+n*.25,8,.7);let tp=g.rayCol.w;let night=clamp((tp-1.)/3.,0.,1.);let fade=mix(1.,smoothstep(13.,6.5,ld),night);
  var E=vec3f(1.,.97,.90)*k*tp*fade*(.12+.88*max(dot(n,l),0.))*3.4/(1.+.022*ld*ld)*smoothstep(-.6,2.6,ld)*exp(-beam()*ld*.5);
  // Prevent night torch boost from bleaching close surfaces while keeping 1-5 m vivid.
  if(tp>1.01){let X=E*g.misc.y;let over=max(X-.45,vec3f(0.));E=(min(X,vec3f(.45))+over/(1.+1.35*over))/g.misc.y;}
  c+=alb*E;
  c+=spec*k*tp*fade*pow(max(dot(n,normalize(l+V)),0.),24.)*.5/(1.+.05*ld*ld);}
 return c;}
`;
