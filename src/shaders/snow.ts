// Marine snow and bubbles render shader.
import { COMMON } from "./common";

/** Instances drawn: snow and bubbles, and the dust that the sunlit look adds after them (src/shaders/water.ts). */
export const SNOW_COUNT = 3320;
export const DUST_COUNT = 11000;

export const SNOW =
  COMMON +
  /*wgsl*/ `
// ventU[0]: deflate vent pos.xyz, defAmt
// ventU[1]: player breath age0, age1, 0, 0
// ventU[2]: buddy0 mouth.xyz, buddy0 breathAge
// ventU[3]: buddy1 mouth.xyz, buddy1 breathAge
@group(0)@binding(1) var<uniform> ventU:array<vec4f,4>;
// open: open-water current (m/s, speed); local: smoothed local sheltered current (m/s, speed);
// drift: accumulated marine snow displacement wrapped mod 16 m (never multiplied by total dive time t).
struct Cur{open:vec4f,local:vec4f,drift:vec4f};
@group(0)@binding(2) var<uniform> cur:Cur;
// info: (flatten, wobblePhase, dist, 0)
struct O{@builtin(position)c:vec4f,@location(0)q:vec2f,@location(1)a:vec4f,@location(2)w:vec3f,@location(3)info:vec4f};
@vertex fn vs(@builtin(vertex_index)v:u32,@builtin(instance_index)k:u32)->O{let q=vec2f(f32(v&1u),f32(v>>1u))*2.-1.;let f=f32(k);let t=g.cam.w;var w:vec3f;var s:f32;var c:vec4f;
 var info=vec4f(1.,0.,0.,0.);
 // Bubbles: player breath (2x240), BCD deflate (80), buddy breaths (2x80)
 if(k<2600u){let h=vec3f(hash(vec3f(f,1.,3.)),hash(vec3f(f,7.,1.)),hash(vec3f(f,2.,9.)));let S=16.;
  let o=h*S+vec3f(sin(t*.3+f),-t*.05,cos(t*.25+f)*.8)*.5+cur.drift.xyz;w=g.cam.xyz+(fract((o-g.cam.xyz)/S)-.5)*S;s=.004+.007*h.x*h.y;
  let d=distance(w,g.cam.xyz);let cn=cone(normalize(w-g.lamp.xyz))*g.misc.x;c=vec4f(vec3f(.45,.75,.8)*down(g.cam.y)*g.ambCol.rgb*.8+cn*2./(1.+.12*dot(w-g.lamp.xyz,w-g.lamp.xyz)),smoothstep(8.,3.,d)*smoothstep(.2,.8,d)*.6);}
 else{
  var orig:vec3f;var age:f32;var life:f32;var h1:f32;var h2:f32;var h3:f32;var visOn:f32=1.;var velLag:vec3f=g.vel.xyz;var j:f32;var spreadScale:f32=1.;
  if(k<3080u){
   let slot=select(0.,1.,k>=2840u);j=f-select(2600.,2840.,k>=2840u);let bAge=select(ventU[1].x,ventU[1].y,k>=2840u);
   h1=hash(vec3f(j,1.7+slot*5.1,2.3));h2=hash(vec3f(j,4.3+slot*7.7,7.1));h3=hash(vec3f(j,9.1+slot*3.3,5.9));
   let emitT=pow(j/240.,1.22)*1.38+.06*sin(j*1.7);
   age=bAge-emitT;life=3.8;orig=g.mouth.xyz;
  }else if(k<3160u){
   j=f-3080.;let vent=ventU[0];visOn=step(.05,vent.w);
   h1=hash(vec3f(j,9.3,3.1));h2=hash(vec3f(j,5.7,11.3));h3=hash(vec3f(j,2.9,8.7));
   age=fract(t*.85+j/80.)*1.65;life=1.6;orig=vent.xyz;spreadScale=.65;
  }else{
   let bi=select(0u,1u,k>=3240u);j=f-select(3160.,3240.,k>=3240u);
   let bm=select(ventU[2],ventU[3],bi==1u);
   h1=hash(vec3f(j,13.1+f32(bi)*4.,6.2));h2=hash(vec3f(j,8.4+f32(bi)*6.,1.9));h3=hash(vec3f(j,3.7+f32(bi)*9.,12.3));
   let emitT=pow(j/80.,1.2)*1.35;
   age=bm.w-emitT;life=3.5;orig=bm.xyz;velLag=vec3f(0.);
  }
  let isLarge=step(.87,h3);let isMed=step(.58,h3)*(1.-isLarge);let isTiny=1.-step(.58,h3);
  let rTiny=.0018+.0030*h2*h2;
  let rMed=.0055+.0080*h2;
  let rLarge=.0145+.0150*h2;
  let grow=1.+.24*min(age,3.);
  var baseR=(rTiny*isTiny+rMed*isMed+rLarge*isLarge)*grow;
  // Slightly smaller max radius for close-up first-person deflate vent so bubbles stay airy
  if(k>=3080u&&k<3160u){baseR*=.68;}
  let riseRate=.44+.18*h1+.28*isMed+.50*isLarge;
  let ang0=h1*6.28318;
  let coneR=(.028+.24*pow(max(age,0.),.82))*spreadScale*(.55+.75*h2)*(1.+.28*isTiny);
  let wobAmp=(.015*isTiny+.042*isMed+.085*isLarge)*smoothstep(0.,.5,age);
  let wobFreq=5.5+4.5*h1;
  let px=cos(ang0)*coneR+sin(age*wobFreq+j*2.1)*wobAmp;
  let pz=sin(ang0)*coneR+cos(age*(wobFreq*.87)+j*1.7)*wobAmp;
  let py=age*riseRate+.015*sin(age*3.+j);
  w=orig+(cur.local.xyz-velLag)*min(age,1.8)+vec3f(px,py,pz);
  let alive=visOn*smoothstep(0.,.06,age)*smoothstep(life,life-.75,age);
  let d=distance(w,g.cam.xyz);
  let pxSize=d*length(g.up.xyz)/max(g.misc.w,1.);
  s=max(baseR,1.35*pxSize)*step(.001,alive);
  let thin=clamp((baseR*baseR)/(max(s,1e-5)*max(s,1e-5)),.12,1.);
  let flat=1.+.18*isMed+(.48+.24*h1)*isLarge;
  let phase=age*8.+j*3.7;
  info=vec4f(flat,phase,d,1.);
  let envCol=down(min(w.y,-.5))*g.watCol.rgb;
  let nearSoft=smoothstep(.15,.55,d)*.35+.65;
  let alpha=alive*thin*nearSoft*select(1.,ventU[0].w,k>=3080u&&k<3160u);
  c=vec4f(envCol,alpha);
 }
 let W=w+(normalize(g.rt.xyz)*q.x*sqrt(info.x)+normalize(g.up.xyz)*q.y/sqrt(info.x))*s;
 return O(g.vp*vec4f(W,1.),q,vec4f(c.rgb,c.a*select(1.,-1.,k>=2600u)),w,info);}
@fragment fn fs(i:O)->@location(0)vec4f{
 // Marine snow & sunlit dust motes (a.a >= 0)
 if(i.a.a>=0.){let r=length(i.q);if(r>1.){discard;}let a=i.a.a*(1.-r*r);return vec4f(i.a.rgb*a,a);}
 // Soft Realism bubbles: wobbling oblate caps + total internal reflection (silvery sky top, dark water belly, clear center)
 let flat=i.info.x;let ph=i.info.y;let dist=i.info.z;
 var p=i.q;
 let capAmt=smoothstep(1.15,1.65,flat);
 let ang=atan2(p.y,p.x);
 let wob=capAmt*(.075*sin(ang*2.+ph)+.045*cos(ang*3.-ph*1.3)+.03*sin(ang*4.+ph*.7));
 if(p.y<0.){p.y*=1.+.28*capAmt*(1.-p.x*p.x);}
 let r=length(p)+wob;
 if(r>1.){discard;}
 let edge=smoothstep(1.,.86,r);
 let nz=sqrt(max(1.-r*r,.01));
 let nv=normalize(vec3f(p.x,p.y*1.12,nz));
 let V=normalize(g.cam.xyz-i.w);
 let rt=normalize(g.rt.xyz);let up=normalize(g.up.xyz);
 let N=normalize(rt*nv.x+up*nv.y+V*nv.z);
 let fres=pow(1.-max(nv.z,0.),2.1);
 let R=reflect(-V,N);
 let envRef=water(R);
 let topMask=smoothstep(-.10,.72,N.y);
 let botMask=smoothstep(.15,-.65,N.y);
 let sunDir=normalize(g.sun.xyz);
 let H=normalize(V+sunDir);
 let spec1=pow(max(dot(N,H),0.),72.);
 let spec2=pow(max(dot(N,normalize(V+vec3f(0.,1.,0.))),0.),18.)*topMask;
 let lv=g.lamp.xyz-i.w;let ld=length(lv);let ldir=lv/max(ld,.001);
 let torch=cone(-ldir)*g.misc.x*pow(max(dot(N,normalize(V+ldir)),0.),32.)/(1.+.15*ld*ld);
 let skyTint=(vec3f(.62,.90,.96)*g.watCol.rgb+vec3f(.45,.55,.58)*g.sunCol.rgb)*down(min(i.w.y,-.5));
 let deepTint=water(vec3f(0.,-1.,0.))*.55;
 let mirr=mix(deepTint,skyTint*1.55+envRef*.9,topMask);
 let col=mix(envRef*.85,mirr,.35+.65*fres)+g.sunCol.rgb*down(min(i.w.y,-.5))*(spec1*2.4+spec2*.55)+vec3f(.8,.95,1.)*torch;
 let darkBelly=botMask*fres*.28;
 let fc=fog(col,i.w);
 let fadeFar=smoothstep(g.fwd.w*.95,g.fwd.w*.25,dist);
 let a=clamp(abs(i.a.a)*edge*(.06+.52*fres+.32*topMask*fres+.22*spec2+.35*spec1+darkBelly)*fadeFar,0.,.92);
 return vec4f(fc*a,a);}
`;
