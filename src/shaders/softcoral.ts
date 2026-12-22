// Render shader for soft corals and sea fans.
import { COMMON } from "./common";

export const SOFTCORAL =
  COMMON +
  /*wgsl*/ `
@group(0)@binding(1) var ts:texture_2d_array<f32>;@group(0)@binding(2) var tn:texture_2d_array<f32>;@group(0)@binding(3) var sk:sampler;
struct O{@builtin(position)c:vec4f,@location(0)p:vec3f,@location(1)n:vec3f,@location(2)u:vec4f,@location(3)@interpolate(flat)col:vec3f,@location(4)@interpolate(flat)trunk:vec3f,@location(5)@interpolate(flat)m:vec3f,@location(6)q:vec3f,@location(7)caus:f32};
fn unpack(x:f32)->vec3f{let i=u32(x);return pow(vec3f(f32(i>>16u),f32((i>>8u)&255u),f32(i&255u))/255.,vec3f(2.2));}
@vertex fn vs(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)uv:vec2f,@location(3)ps_:vec2f,@location(4)ps:vec4f,@location(5)uy:vec4f,@location(6)cs:vec4f,@location(7)l:vec4f)->O{
 let U=uy.xyz;let a=normalize(cross(U,select(vec3f(0,1,0),vec3f(1,0,0),abs(U.y)>.9)));let b=cross(U,a);let s=sin(uy.w);let c=cos(uy.w);
 let X=a*c+b*s;let Z=cross(X,U);let seed=fract(sin(dot(cs.xy,vec2f(12.9898,78.233)))*43758.5);
 // each individual is a little taller or squatter than the next, by its own tint: the one shown alone moves with the eye
 let q=p*vec3f(1.,.86+.3*seed,1.);
 var w=ps.xyz+(X*q.x+U*q.y+Z*q.z)*ps.w;
 // the surge is one wave over the whole reef, so neighbours lean together; how far each bends is its species' own
 let ph=ps.x*.5+ps.z*.4;let t=g.cam.w;let h=max(p.y,0.);
 let surge=vec3f(sin(t*.9+ph)+.35*sin(t*2.1+ph*1.7),.0,.7*cos(t*.8+ph)+.25*sin(t*1.7+ph*2.3));
 w+=surge*h*h*cs.w*ps.w;
 // small separate stirring, so polyps are never quite still
 w+=vec3f(sin(t*2.3+p.x*23.+p.y*31.+seed*6.),0.,cos(t*1.9+p.z*27.+p.y*19.))*cs.w*h*ps.w*.02;
 let N=normalize(X*n.x+U*n.y+Z*n.z);
 // the sun's ripples, worked out per corner: far cheaper than per pixel over many layers of polyps, and only
 // near enough to see them, fading out before they stop
 var caus=1.;let far=distance(ps.xyz,g.cam.xyz);if(far<9.){caus=mix(sunCaus(w),1.,smoothstep(6.5,9.,far));}
 return O(g.vp*vec4f(w,1.),w,N,vec4f(uv,ps_),cs.rgb,unpack(l.w),vec3f(l.xyz),p*ps.w,caus);}
// Light on thin, watery tissue: it wraps round, and it glows when lit from behind.
// The torch is by the eye, so what the eye sees the torch sees: no torch shadow is marched, which would cost
// far more than everything else here.
fn flesh(alb:vec3f,p:vec3f,n:vec3f,V:vec3f,ao:f32,sh:f32,caus:f32,glow:f32,wet:f32)->vec3f{
 let L=down(p.y);let nl=max((dot(n,g.sun.xyz)+.55)/1.55,0.);
 var c=alb*L*(((.3+.2*n.y)*ao*ao+.07)*.66+1.75*nl*sh*caus*(.35+.65*ao));
 c+=alb*L*glow*ao*(.55*pow(max(dot(-V,g.sun.xyz),0.),3.)+.18*max(dot(-n,g.sun.xyz),0.)+.12);
 c+=L*wet*pow(max(dot(n,normalize(V+g.sun.xyz)),0.),24.)*sh;
 let lv=g.lamp.xyz-p;let ld=length(lv);let l=lv/max(ld,.001);let k=cone(-l)*g.misc.x;
 if(k>.001){let fall=2.3/(1.+.05*ld*ld)*smoothstep(-.3,1.8,ld)*exp(-beam()*ld*.5);
  c+=alb*vec3f(1.,.97,.90)*k*(.2+.8*max((dot(n,l)+.35)/1.35,0.))*(.4+.6*ao)*fall;
  c+=alb*glow*k*.22*fall+vec3f(wet*k*pow(max(dot(n,normalize(l+V)),0.),32.)*.35/(1.+.08*ld*ld));}
 return c;}
@fragment fn fs(i:O,@builtin(front_facing)front:bool)->@location(0)vec4f{
 let part=i32(i.u.z+.5);let shade=i.u.w;
 // detail levels cross over by a screen-space dither
 let noise=fract(52.9829189*fract(dot(floor(i.c.xy),vec2f(.06711056,.00583715))));let fade=i.m.z;
 let V=normalize(g.cam.xyz-i.p);var n=normalize(i.n);
 let dx=dpdx(i.u.xy);let dy=dpdy(i.u.xy);
 var layer=0;var uv=i.u.xy;var scale=vec2f(1.);
 if(part==0){scale=vec2f(2.,4.5);uv*=scale;}
 else if(part==5){scale=vec2f(2.,14.);uv*=scale;}
 else if(part==1){layer=1;}
 else if(part==2){layer=2;}
 else if(part==3){layer=2;scale=vec2f(.6);uv=uv*.6+.2;}
 else{layer=i32(floor(i.u.x));uv.x=fract(i.u.x);}
 var T:vec4f;var lod:f32;
 if(part==4){T=textureSampleGrad(tn,sk,uv,layer,dx,dy);let d=vec2f(textureDimensions(tn));lod=.5*log2(max(dot(dx*d,dx*d),dot(dy*d,dy*d))+1e-8);}
 else{T=textureSampleGrad(ts,sk,uv,layer,dx*scale,dy*scale);let d=vec2f(textureDimensions(ts));lod=.5*log2(max(dot(dx*scale*d,dx*scale*d),dot(dy*scale*d,dy*scale*d))+1e-8);}
 if((fade>0.&&noise>=fade)||(fade<0.&&noise<-fade)){discard;}
 // derivatives must be taken on every pixel, so before any branch that depends on the part
 // thin things fade out in the small mip levels; put the lost coverage back
 let a=T.a*(1.+max(lod,0.)*select(.22,.42,part==4));let fa=fwidth(a);
 let B=vec2f(dpdx(T.b),dpdy(T.b));let px=dpdx(i.p);let py=dpdy(i.p);
 var alpha=1.;
 if(part==1||part==2||part==4){// a hard edge: far mip levels average to half alpha, which alpha to coverage would draw as a field of dots
  alpha=clamp((a-.42)/clamp(fa,.04,.09)+.5,0.,1.);
  // a card seen edge-on would show as a sliver, so it thins away
  if(part!=4){alpha*=smoothstep(.1,.22,abs(dot(normalize(cross(px,py)),V)));}
  if(alpha<.04){discard;}}
 let white=T.g;var alb:vec3f;var glow=1.;var wet=.02;
 let pale=vec3f(.74,.70,.70);
 if(part==0){
  // translucent trunk: the colour of the canals inside shows through, with needles lying in the skin
  if(dot(n,V)<0.){n=-n;}
  let rim=pow(1.-max(dot(n,V),0.),2.);let inner=mix(i.col,i.trunk,.5+.4*vn(i.q*14.));
  alb=mix(inner*(.45+.75*T.r),mix(pale,i.trunk,.25)*T.r,smoothstep(.2,.8,white));
  // coloured needles among the white ones
  alb=mix(alb,i.col*.8,(1.-smoothstep(.36,.6,T.r))*.8);
  alb*=.78+.75*rim;glow=1.+rim;wet=.05;
  // bumps from the needles, as a slope of the painted height
  n=normalize(n-(px*B.x+py*B.y)/max(dot(px,px)+dot(py,py),1e-9)*.0022);}
 else if(part==5){if(dot(n,V)<0.){n=-n;}alb=mix(i.trunk,i.col,.45+.5*vn(i.q*60.))*(.55+.6*T.r);
  alb=mix(alb,pale*.8,smoothstep(.8,1.,white)*.25);alb*=.75+.5*vn(i.q*190.);glow=.2;wet=.03;}
 else if(part==4){if(dot(n,V)<0.){n=-n;}alb=mix(i.col,i.trunk,smoothstep(.05,.35,white)*.5)*(.35+.8*T.r)*(.8+.4*vn(i.q*9.));
  n=normalize(n+V*(1.-T.b)*.4);glow=.45;wet=.025;}
 else{
  // polyps: coloured tissue, pale tips and needles
  if(dot(n,V)<0.){n=normalize(n-2.*dot(n,V)*V*.6);}
  var tone=1.;if(lod<2.){tone=.82+.36*vn(i.q*38.);}
  alb=mix(i.col*(.3+.95*T.r*T.r)*tone,mix(pale,i.col,.3),smoothstep(.3,.9,white));
  if(part==3){alb=mix(i.col,alb,.5);n=normalize(n+V*.5);}
  glow=.75;wet=.015;}
 let c=flesh(alb*shade,i.p,n,V,clamp(i.m.x*(.45+.55*shade),0.,1.),i.m.y,i.caus,glow,wet);
 return vec4f(fog(c,i.p),alpha);}
`;
