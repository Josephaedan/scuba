// Animals that do not move as fish do. The fragment shader is the fish's; the vertex shader reads how the species
// moves from its parameters (ext.w):
//   1  rippling dorsal and anal fins (triggerfish)
//   2  octopus: arms that writhe over the rock and trail behind when it jets
//   3  sitting on the rock: nothing but the sway of spines and arms
//   4  cuttlefish: a wave running along the fin skirt
//   5  dolphin: the tail beats up and down
//   6  manta: the wings flap, a wave running out to their tips
//   7  turtle: the front flippers row
//   8  marine iguana: swims with body and tail, legs held back; grazing (c2.x near 1) it stands on its legs
//   9  moray: swims as a fish does, and breathes by swinging its lower jaw; its mouth darkens inwards
//   10 seal: side-to-side phocid sculling of the hindquarters and hind flippers, head held steadier
//   11 ray: a wave runs back along the wing edges, strongly only while it swims; it lies along the slope
//   12 jelly: the bell draws in and relaxes, its tentacles following after
// Those of 5 to 8 and 10 are turned to the way up they are given, pitch and all.
// Those of 2 and 3 stand on the rock, so they are turned to its slope: up is in c2.y, c1.z and c2.z.
import { COMMON } from "./common";
import { BINDINGS, FSTRUCT, SHADE, SPS } from "./fish";
import { SPINE } from "./spine";

// the lining of a mouth: the deeper, the darker
const flat = "if(r>2.5){";
if (!SHADE.includes(flat)) throw new Error(`fish shader has no "${flat}"`);
/** The fish's shading with the lining of a mouth. */
export const MOUTH = SHADE.replace(
  flat,
  // a jelly's bell: see through from in front, milky towards its edge; the multisample pattern does the blending
  "if(r>4.5){if(dot(N,V)<0.){N=-N;}let edge=pow(1.-clamp(dot(N,V),0.,1.),1.8);let milk=L*(g.ambCol.rgb*1.3+g.sunCol.rgb*.5);var c=water(-V)*1.04+milk*(.05+.42*edge)+water(reflect(-V,N))*.08;return vec4f(c,.38+.5*edge);}\n " +
    "if(r>3.5){let dark=1.-.94*smoothstep(.2,1.,i.u.x);var c=lit(al*dark,i.p,N,1.,1.,.1,.02)*dark;return vec4f(fog(c,i.p),1.);}\n " +
    flat,
);

export const ANIMAL =
  COMMON +
  FSTRUCT +
  SPS +
  BINDINGS +
  SPINE +
  /*wgsl*/ `
@vertex fn vs(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)u:vec4f,@builtin(instance_index)k:u32)->O{
 let f=fs_[idx[k]];let l=u32(f.c1.x);let P=sp[l];let mode=u32(P.ext.w+.5);let ph=f.d.w;let time=ph+f.c1.w;
 var X=normalize(f.d.xyz);var up=vec3f(0.,1.,0.);var bend=f.c1.z;
 if(mode==2u||mode==3u||(mode>4u&&mode<9u)||mode==10u||mode==11u){up=normalize(vec3f(f.c2.y,f.c1.z,f.c2.z));bend=0.;}
 if(mode==2u||mode==3u||mode==11u){X=normalize(X-up*dot(X,up)+vec3f(1e-4,0.,0.));}
 var Z=normalize(cross(X,up));var Y=cross(Z,X);var q=p;var nn=n;let w=u.w;
 // the big swimmers (5 to 8, and 10) turn head first and bank: c2.w holds both angles of the spine
 var head=0.;var tail=0.;if((mode>4u&&mode<9u)||mode==10u){let t=round(f.c2.w/4096.);head=(f.c2.w-t*4096.)/800.;tail=t/800.;
  let r=bankOf(f.c1.x,head,tail);let Y0=Y;Y=Y0*cos(r)+Z*sin(r);Z=Z*cos(r)-Y0*sin(r);}
 let turn=head+tail;
 if(mode==1u||mode==4u||mode==9u){
  let fin=u32(u.y*6.);
  if(w!=0.&&u.z>.5&&u.z<1.5&&fin==3u){let fl=sin(ph*.62+f.c1.w)*P.mov.x;q.z+=w*fl*.9;q.x-=abs(w)*(.25+.25*cos(ph*.62+f.c1.w))*P.mov.x;}
  if(mode==4u&&u.z>.5&&u.z<1.5){let a=sin(q.x*34.-time*1.6);q.y+=abs(w)*a*.016;nn=normalize(nn+vec3f(-abs(w)*cos(q.x*34.-time*1.6)*.55,0.,0.));}
  if(mode==1u&&u.z>.5&&u.z<1.5&&fin<2u){let h=max(abs(q.y)-.13,0.);q.z+=h*sin(q.x*24.-time*1.8)*.55;nn=normalize(nn+vec3f(-h*cos(q.x*24.-time*1.8)*8.,0.,0.));}
  if(mode==9u&&(u.z<.5||u.z>2.5)){q.y-=w*(.5+.5*sin(g.cam.w*1.9+f.c1.w))*.09;}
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
 if(mode==5u){let e=.01;let dy=(wave(q.x+e,ph,P.swim,0.)-wave(q.x-e,ph,P.swim,0.))/(2.*e);q.y+=wave(q.x,ph,P.swim,0.);nn=normalize(vec3f(nn.x-dy*nn.y,nn.y+dy*nn.x,nn.z));}
 if(mode==6u&&w!=0.){let beat=ph-w*1.7+q.x*2.5;let lead=1.-turn*sign(q.z)*1.2;let lift=.21*pow(w,1.5)*sin(beat)*lead;let slope=.21*1.5*sqrt(w)*sin(beat)*2.*sign(q.z)*lead;
  q.y+=lift;q.z*=1.-.09*w*w*abs(sin(beat));nn=normalize(vec3f(nn.x,nn.y,nn.z-slope*nn.y));}
 if(mode==7u&&w!=0.){let side=sign(w);let t=abs(w);let go=1.-f.c2.x;
  if(t<1.5){let a=(.6*sin(ph)*(1.-side*turn*5.)+side*turn*3.)*go;let dz=abs(q.z)-.15;let dy=q.y+.015;
   q=vec3f(q.x+.1*t*cos(ph)*go,-.015+dy*cos(a)+dz*sin(a),side*(.15+dz*cos(a)-dy*sin(a)));}
  else{q.y+=.016*(t-2.)*sin(ph*.5)*go;}}
 if(mode==8u){let g=f.c2.x;
  if(w>=1.){let n=floor(w);let t=fract(w);let side=select(-1.,1.,n==1.||n==3.);let leg=select(.16,.13,n<2.5);
   q+=vec3f(leg*.78*t,-.052*t,side*.05*t*sqrt(1.-t*.6))*g;}
  let reach=smoothstep(.3,.0,q.x);q.z+=wave(q.x,ph,P.swim,bend)*(1.-g)*(.25+.75*reach);
  let head=smoothstep(.22,.45,q.x);q.y-=g*head*(.055-.008*sin(time*7.));}
 if(mode==10u){let e=.01;let r0=smoothstep(.35,-.08,q.x);let r1=smoothstep(.35,-.08,q.x+e);
  let w0=wave(q.x,ph,P.swim,0.)*r0;let w1=wave(q.x+e,ph,P.swim,0.)*r1;
  let dz=(w1-w0)/e;q.z+=w0;nn=normalize(vec3f(nn.x-dz*nn.z,nn.y,nn.z+dz*nn.x));}
 if(mode==11u){let go=smoothstep(.03,.25,f.c2.w);
  // w is how far out on the disc, or minus how far along the tail; y only ever rises, so it never sinks in
  if(w>0.){let amp=w*w*(.006+.075*go);let beat=q.x*15.+time*(1.2+4.5*go);q.y+=amp*(.5+.5*sin(beat));
   let dy=amp*.5*cos(beat)*15.;nn=normalize(vec3f(nn.x-dy*nn.y,nn.y,nn.z));}
  if(w<0.){q.z+=w*w*sin(time*(.7+3.*go)+w*3.)*(.012+.04*go);}}
 if(mode==12u){let beat=time*.9;let below=max(w-1.,0.);let draw=sin(beat-below*2.4);
  let squeeze=1.-.16*max(draw,-.4)*min(w,1.);q.x*=squeeze;q.z*=squeeze;q.y*=1.+.07*draw*step(w,1.);
  q.y+=.07*sin(beat-1.3);q.x+=.05*below*below*sin(time*.6+p.z*9.);}
 if(head!=0.||tail!=0.){let sc=spine(q.x,head,tail);q=curved(q,sc);nn=swung(nn,sc.z);}
 let at=f.p.xyz+(X*q.x+Y*q.y+Z*q.z)*f.p.w;return O(g.vp*vec4f(at,1.),at,X*nn.x+Y*nn.y+Z*nn.z,u,vec4f(floor(f.c1.x),f.c1.y,f.p.w,f.c1.w),p);}
` +
  MOUTH;
