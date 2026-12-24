// Animals that do not move as fish do. The fragment shader is the fish's; the vertex shader reads how the species
// moves from its parameters (ext.w):
//   1  rippling dorsal and anal fins (triggerfish)
//   2  octopus: arms that writhe over the rock and trail behind when it jets
//   3  sitting on the rock: nothing but the sway of spines and arms
//   4  cuttlefish: a wave running along the fin skirt
//   5  moray: swims as a fish does, and breathes by swinging its lower jaw; its mouth darkens inwards
// Those of 2 and 3 stand on the rock, so they are turned to its slope: up is in c2.y, c1.z and c2.z.
import { COMMON } from "./common";
import { BINDINGS, FSTRUCT, SHADE, SPS } from "./fish";

// the lining of a mouth: the deeper, the darker
const MOUTH = SHADE.replace(
  "if(r>2.5){",
  "if(r>3.5){let dark=1.-.94*smoothstep(.2,1.,i.u.x);var c=lit(al*dark,i.p,N,1.,1.,.1,.02)*dark;return vec4f(fog(c,i.p),1.);}\n if(r>2.5){",
);

export const ANIMAL =
  COMMON +
  FSTRUCT +
  SPS +
  BINDINGS +
  /*wgsl*/ `
@vertex fn vs(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)u:vec4f,@builtin(instance_index)k:u32)->O{
 let f=fs_[idx[k]];let l=u32(f.c1.x);let P=sp[l];let mode=u32(P.ext.w+.5);let ph=f.d.w;let time=ph+f.c1.w;
 var X=normalize(f.d.xyz);var up=vec3f(0.,1.,0.);var bend=f.c1.z;
 if(mode==2u||mode==3u){up=normalize(vec3f(f.c2.y,f.c1.z,f.c2.z));bend=0.;X=normalize(X-up*dot(X,up)+vec3f(1e-4,0.,0.));}
 let Z=normalize(cross(X,up));let Y=cross(Z,X);var q=p;var nn=n;let w=u.w;
 if(mode==1u||mode==4u||mode==5u){
  let fin=u32(u.y*6.);
  if(w!=0.&&u.z>.5&&u.z<1.5&&fin==3u){let fl=sin(ph*.62+f.c1.w)*P.mov.x;q.z+=w*fl*.9;q.x-=abs(w)*(.25+.25*cos(ph*.62+f.c1.w))*P.mov.x;}
  if(mode==4u&&u.z>.5&&u.z<1.5){let a=sin(q.x*34.-time*1.6);q.y+=abs(w)*a*.016;nn=normalize(nn+vec3f(-abs(w)*cos(q.x*34.-time*1.6)*.55,0.,0.));}
  if(mode==1u&&u.z>.5&&u.z<1.5&&fin<2u){let h=max(abs(q.y)-.13,0.);q.z+=h*sin(q.x*24.-time*1.8)*.55;nn=normalize(nn+vec3f(-h*cos(q.x*24.-time*1.8)*8.,0.,0.));}
  if(mode==5u&&(u.z<.5||u.z>2.5)){q.y-=w*(.5+.5*sin(g.cam.w*1.9+f.c1.w))*.09;}
  q.z+=wave(q.x,ph,P.swim,bend);
 }
 if(mode==2u){
  let jet=clamp((f.c2.w-.35)*1.4,0.,1.);
  if(w>0.){let arm=floor(w)-1.;let t=fract(w);let g=(arm+.5)*.7853982;let side=vec3f(-sin(g),0.,cos(g));
   q+=side*sin(time*.55+arm*1.9+t*7.)*t*.09;q.y+=pow(max(sin(time*.31+arm*2.6+t*4.),0.),2.)*t*t*.16;
   let trail=vec3f(.04+t*.46,.13+(p.y-.06)*.4+.025*sin(time*1.7+arm+t*5.)*t,p.z*.22*(1.-t*.7));
   q=mix(q,trail,jet*smoothstep(.02,.22,t));}
  if(w<0.){let swell=1.+.05*sin(time*.9)+.06*jet*sin(time*3.);q=vec3f(q.x,(q.y-.2)*swell+.2,q.z*swell);}
 }
 if(mode==3u){q+=vec3f(sin(time*.5+p.z*21.),0.,cos(time*.41+p.x*19.))*abs(w)*.018;}
 let at=f.p.xyz+(X*q.x+Y*q.y+Z*q.z)*f.p.w;return O(g.vp*vec4f(at,1.),at,X*nn.x+Y*nn.y+Z*nn.z,u,vec4f(f.c1.x,f.c1.y,f.p.w,f.c1.w),p);}
` +
  MOUTH;
