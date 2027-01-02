// Diver render shader.
import { BEND, FIN_WGSL } from "../diver/fin";
import { COMMON } from "./common";

export const DIVER =
  COMMON +
  FIN_WGSL +
  /*wgsl*/ `
@group(0)@binding(1) var<storage,read> bn:array<mat4x4f>;
struct O{@builtin(position)c:vec4f,@location(0)p:vec3f,@location(1)n:vec3f,@location(2)col:vec3f,@location(3)bp:vec3f,@location(4)@interpolate(flat)m:u32};
@vertex fn vs(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)col0:vec3f,@location(3)b:vec4f,@location(4)e:vec2f)->O{let id=u32(b.x);
 let M=bn[id&15u]*b.z+bn[u32(b.y)]*(1.-b.z-e.y)+bn[u32(e.x)]*e.y;var q=p;var nn=n;
 let m=id>>4u;
 let hold=bn[14][1].z;let defl=bn[14][1].w;
 // Swap open left hand (7u) for closed fist (8u, 9u) while inflating or deflating.
 if((m==7u&&hold>.5)||((m==8u||m==9u)&&hold<=.5)){return O(vec4f(0.,0.,-2.,1.),vec3f(0.),vec3f(0.,1.,0.),col0,p,m);}
 // The open right hand (12u) gives way to the one closed round the torch, for the diver who carries it.
 if(m==12u&&bn[14][2].w>.5){return O(vec4f(0.,0.,-2.,1.),vec3f(0.),vec3f(0.,1.,0.),col0,p,m);}
 // Articulated thumb (9u): pivots smoothly from coral inflate button (def=0) up to white deflate button (def=1).
 if(m==9u&&b.w>0.){let t=defl*b.w;q+=vec3f(-.012,.038,.010)*t;}
 // Fin blade flex (5u): the blade curls into an arc of its own length; see diver/fin.ts.
 if(m==5u&&b.w>0.){// by the foot bone, not by p.x: a blade is wider than its foot is far from the middle, and would take both
  let f=bn[14][select(1,0,(id&15u)==5u)].x;q=bend(p,b.w,f);nn=turn(n,f*${BEND}*b.w);}
 var col=col0;
 // BCD donut wing (m == 6u): visibly expands/contracts along its normal with the real buoyancy fill (bn[14][1].y in 0..1).
 if(m==6u){let fill=bn[14][1].y;let puff=mix(-.012,.036,fill);q+=nn*puff;}
 if((m<4u||m==6u||m==8u||m==9u)&&col0.r>1.1&&col0.r<2.){col=select(bn[14][0].yzw,bn[14][3].rgb,col0.r<1.65);}
 let w=(M*vec4f(q,1.)).xyz;return O(g.vp*vec4f(w,1.),w,(M*vec4f(nn,0.)).xyz,col,p,m);}
// anti-aliased mask: 1 where the field is positive
fn ins(f:f32)->f32{let w=max(fwidth(f),1e-5);return smoothstep(-w,w,f);}
// anti-aliased seam line centered on f == 0 with half-width hw
fn seam(f:f32,hw:f32)->f32{let w=max(fwidth(f),1e-4);return 1.-smoothstep(hw-w,hw+w,abs(f));}
@fragment fn fs(i:O)->@location(0)vec4f{let V=normalize(g.cam.xyz-i.p);let N=normalize(i.n);let q=i.bp;let acc=bn[14][0].yzw;
 let hy=vec2f(q.x,q.y-.684);let vis=ins(1.-length(hy/vec2f(.060,.031)))*step(q.z,-.048);let rim=ins(1.-length(hy/vec2f(.067,.038)))*step(q.z,-.032);let face=ins(1.-length((hy+vec2f(0.,.038))/vec2f(.040,.050)))*step(q.z,-.032);
 let sx=abs(q.x);
 let band=ins(.0045-abs(q.y-.147))+ins(.0045-abs(q.y-.203));let ribs=ins(abs(abs(i.col.y)-.030-.02*smoothstep(.2,.6,i.col.x))-.0022);let foot=ins(-.075-q.y);let line=ins(.009-abs(q.y-.335));let cuff=ins(.0035-abs(i.col.x-.078));let lane=ins(i.col.x);
 let fpCuff=ins(.008-abs(i.col.x-.055));let fpStripe=ins(.24-abs(i.col.y-2.05))*ins(i.col.x-.08);
 let ce=abs(vec2f(q.y-.205,q.z-.026))-vec2f(.062,.026);let cr=.016-length(max(ce,vec2f(0.)))-min(max(ce.x,ce.y),0.);
 let cellIn=ins(cr)*step(.12,sx);let cellRim=ins(cr+.006)*step(.12,sx);let belt=ins(.112-q.y);let piping=1.-ins(i.col.x-.005);
 // Anti-aliased seams & panels (evaluated in uniform control flow for fwidth)
 let yoke=seam(q.y-.37+.04*cos(sx*16.),.0032)*step(sx,.22);
 let waistS=seam(q.y-.02,.003)*step(sx,.16);
 let legS=seam(q.z-.005,.0028)*step(q.y,-.05)*step(.04,sx);
 let collarS=seam(q.y-.535,.0035)*step(sx,.09);
 let seams=clamp(yoke+waistS+legS+collarS,0.,1.);
 let techPanel=ins(.055-abs(q.z-.005))*step(-.42,q.y)*step(q.y,.36)*step(.07,sx);
 let kneePad=ins(1.-length(vec2f((sx-.078)/.044,(q.y+.48)/.075)))*step(q.z,.01);
 let shPad=ins(1.-length(vec2f((sx-.155)/.048,(q.y-.455)/.055)))*step(-.04,q.z);
 let padMask=clamp(kneePad+shPad,0.,1.);
 let stripeBorder=seam(i.col.x,.0025);
 let backAO=ins(.14-sx)*ins(.43-q.y)*ins(q.y-.01)*step(.04,q.z);
 let beltAO=ins(.035-abs(q.y-.082))*step(sx,.15);
 let maskStrap=ins(.010-abs(q.y-.682))*step(-.03,q.z);
 let maskSkirt=ins(1.-length(hy/vec2f(.072,.042)))*step(q.z,-.028);
 let fEdge=ins(i.col.x-.138-9.2*i.col.y*i.col.y);
 let heelStrap=ins(.008-abs(i.col.x-.035));
 let fpCuffSeam=seam(i.col.x-.055,.006)+seam(i.col.y-2.05,.25)*ins(i.col.x-.08)*.4;
 if(i.m==11u&&i.col.x<0.){discard;}
 if(i.m==0u&&i.col.r>2.){return vec4f(vec3f(2.6,2.8,2.7)*g.misc.x+.03,1.);}
 // Procedural material micro-textures in rest-pose body space q (sticks cleanly during swimming)
 let neoGrain=vn(q*240.)*.55+vn(q*115.+3.7)*.45;
 let cordura=(.5+.5*sin(q.x*340.)*sin(q.y*340.+q.z*180.))*.45+vn(q*160.)*.55;
 let webRib=.5+.5*sin((q.y+q.x*.35)*440.);
 let brush=vn(vec3f(q.x*30.,q.y*260.,q.z*30.));
 let kneeBend=exp(-pow((q.y+.49)/.085,2.))*smoothstep(.04,-.06,q.z);
 let waistBend=exp(-pow((q.y-.04)/.10,2.));
 let folds=(kneeBend*.75+waistBend*.45)*sin(q.y*125.+vn(q*35.)*3.5);
 var a=i.col;var sp=.12;var glow=0.;var ao=1.;var wrap=.35;
 if(i.m==4u){
  // Technical wetsuit: deep charcoal-navy neoprene, articulated slate panels, rubberised pads & flatlock seams
  a=mix(vec3f(.018,.024,.038),vec3f(.036,.048,.070),smoothstep(-.45,.52,q.y));
  a*=1.+(neoGrain-.5)*.12+folds*.10;
  a=mix(a,vec3f(.062,.074,.092)*(.92+.16*neoGrain),techPanel*.75);
  let padHex=.5+.5*sin(q.x*260.)*sin(q.y*260.);
  a=mix(a,vec3f(.014,.016,.024)*(.86+.28*padHex),padMask*.85);
  let k=lane;
  a=mix(a,acc*(.78+.18*neoGrain),k);
  a*=1.-.38*clamp(seams+stripeBorder*.7,0.,1.);
  ao=1.-.42*clamp(backAO+beltAO*.65,0.,1.);
  sp=mix(.14,.07,padMask)*(1.+.25*(neoGrain-.5));
  glow=k*.08;
  if(q.y>.54){
   a=mix(a,vec3f(.015,.017,.024),maskStrap*.85);
   if(sx<.09){
    a=mix(a,vec3f(.46,.30,.22)*(.95+.10*neoGrain),face);
    a=mix(a,vec3f(.014,.016,.022),maskSkirt);
    a=mix(a,acc*.75,rim*(1.-vis));
    a=mix(a,vec3f(.008,.038,.052),vis);
    sp=mix(sp,1.45,vis);
    glow=max(glow,rim*(1.-vis)*.05);
   }
  }
 }else if(i.m==5u){
  // Technical Jet Fins: wide matte elastomer rails + molded blade ribs + naturally lit composite blade
  let fin=bn[14][2].rgb;
  let t=smoothstep(.12,.66,i.col.x);
  let rubGrain=vn(q*210.)*.5+.5;
  let railCol=vec3f(.018,.020,.028)*(.90+.20*rubGrain);
  let bladeTone=mix(fin*.62,fin*.92,t)*(.92+.14*rubGrain);
  a=mix(railCol,bladeTone*mix(.58,1.08,ribs),fEdge);
  a=mix(a,acc*.78,cuff);
  a=mix(a,vec3f(.032,.036,.048),heelStrap*(1.-fEdge));
  sp=mix(.14,.26,fEdge);
  glow=max(fEdge*.07,cuff*.08);
 }else if(i.m==2u){
  // Brushed aluminium cylinder, dark painted shoulder band, matte rubber boot & woven cam bands
  let rubGrain=vn(q*190.);
  a=mix(i.col*(.90+.18*brush),vec3f(.020,.024,.034)*(.85+.30*webRib),band);
  a=mix(a,vec3f(.018,.020,.028)*(.88+.22*rubGrain),foot);
  a=mix(a,vec3f(.022,.028,.042),line);
  sp=mix(.85,.10,clamp(band+foot,0.,1.));
  wrap=.22;
 }else if(i.m==10u){
  // First-person wetsuit sleeve
  let t=i.col.x;
  a=mix(vec3f(.018,.024,.038),vec3f(.036,.048,.070),smoothstep(0.,1.,t))*(.92+.16*neoGrain);
  let k=max(fpCuff,fpStripe);
  a=mix(a,acc*(.80+.16*neoGrain),k);
  a*=1.-.28*clamp(fpCuffSeam,0.,1.);
  sp=.14;glow=k*.06;
 }else if(i.m==3u){
  // Stainless steel hardware, buckles, D-rings, valve, first-stage & inflator buttons
  a=i.col*(.90+.20*brush);sp=.85;wrap=.20;
 }else if(i.m==6u){
  // Donut wing bladder: heavy Cordura ballistic nylon + dark stitched rim
  a=mix(vec3f(.064,.074,.092)*(.86+.28*cordura),vec3f(.016,.019,.028),cellRim);
  a=mix(a,acc*(.72+.22*cordura),cellIn);
  sp=.11;glow=cellIn*.05;
 }else if(i.m==11u){
  // Hogarthian harness webbing & waist belt
  a=mix(vec3f(.074,.086,.106)*(.86+.28*cordura),vec3f(.022,.026,.038)*(.82+.36*webRib),belt);
  a=mix(a,vec3f(.012,.014,.022),piping);
  sp=.11;
 }else if(i.m==7u||i.m==8u||i.m==9u||i.m==12u){
  // 5mm neoprene dive gloves with palm/finger grip texture
  let gripTex=vn(q*320.)*.6+vn(q*150.)*.4;
  a=vec3f(.022,.026,.038)*(.86+.28*gripTex);
  sp=.12;
 }else{
  // Hoses, pockets, knee pads, booties, mask skirt & torch body: matte EPDM rubber / Cordura
  a=i.col*(.88+.24*vn(q*220.));
  sp=.16;
 }
 var c=lit(a*(1.-.5*glow),i.p,N,ao,1.,wrap,sp);let nv=max(dot(N,V),0.);let f=pow(1.-nv,2.6);
 let envRef=water(reflect(-V,N));
 c+=envRef*(f*(1.-.7*glow)*(.30+.55*max(N.y,0.))*.82+vis*select(0.,.55,i.m==4u&&q.y>.52));
 if(i.m==2u||i.m==3u){c+=envRef*f*sp*.45;}
 c+=a*glow*(.13+.12*max(N.y+.3,0.))*down(i.p.y).g*g.watCol.g;
 c+=vec3f(.7,.95,1.)*g.misc.x*.05*f*smoothstep(1.6,.1,distance(i.p,g.lamp.xyz));
 // At night, subtle back-spill from the torch-lit scene keeps the diver readable from behind.
 let night=clamp((g.rayCol.w-1.)/3.,0.,1.);
 c+=a*vec3f(.30,.36,.42)*g.misc.x*night*(.28+.45*max(dot(-N,V),0.))*(.6+.4*max(N.y,0.));
 return vec4f(fog(c,i.p),1.);}
`;
