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
 // BCD air cell (m == 6u): visibly expands/contracts along its normal with the real buoyancy fill (bn[14][1].y in 0..1).
 if(m==6u){let fill=bn[14][1].y;let puff=mix(-.012,.036,fill);q+=nn*puff;}
 if((m<4u||m==6u||m==8u||m==9u)&&col0.r>1.1&&col0.r<2.){col=select(bn[14][0].yzw,bn[14][3].rgb,col0.r<1.65);}
 let w=(M*vec4f(q,1.)).xyz;return O(g.vp*vec4f(w,1.),w,(M*vec4f(nn,0.)).xyz,col,p,m);}
// anti-aliased mask: 1 where the field is positive
fn ins(f:f32)->f32{let w=max(fwidth(f),1e-5);return smoothstep(-w,w,f);}
@fragment fn fs(i:O)->@location(0)vec4f{let V=normalize(g.cam.xyz-i.p);let N=normalize(i.n);let q=i.bp;let acc=bn[14][0].yzw;
 let hy=vec2f(q.x,q.y-.684);let vis=ins(1.-length(hy/vec2f(.060,.031)))*step(q.z,-.048);let rim=ins(1.-length(hy/vec2f(.067,.038)))*step(q.z,-.032);let face=ins(1.-length((hy+vec2f(0.,.038))/vec2f(.040,.050)))*step(q.z,-.032);
 let sx=abs(q.x);
 let band=ins(.0045-abs(q.y-.147))+ins(.0045-abs(q.y-.203));let ribs=ins(abs(abs(i.col.y)-.030-.02*smoothstep(.2,.6,i.col.x))-.0022);let foot=ins(-.075-q.y);let line=ins(.009-abs(q.y-.335));let cuff=ins(.0035-abs(i.col.x-.078));let lane=ins(i.col.x);let edge=ins(i.col.x-.118-9.*i.col.y*i.col.y);
 let fpCuff=ins(.008-abs(i.col.x-.055));let fpStripe=ins(.24-abs(i.col.y-2.05))*ins(i.col.x-.08);
 // Air cell: one accent panel with a dark rim on its outer side. Jacket front: slate padding, dark piping, darker belt.
 let ce=abs(vec2f(q.y-.205,q.z-.026))-vec2f(.062,.026);let cr=.016-length(max(ce,vec2f(0.)))-min(max(ce.x,ce.y),0.);
 let cellIn=ins(cr)*step(.12,sx);let cellRim=ins(cr+.006)*step(.12,sx);let belt=ins(.112-q.y);let piping=1.-ins(i.col.x-.005);
 if(i.m==11u&&i.col.x<0.){discard;}
 if(i.m==0u&&i.col.r>2.){return vec4f(vec3f(2.6,2.8,2.7)*g.misc.x+.03,1.);}
 var a=i.col;var sp=.10;var glow=0.;
 if(i.m==4u){a=mix(vec3f(.030,.022,.085),vec3f(.060,.046,.150),smoothstep(-.35,.50,q.y));sp=.16;
  let k=lane;a=mix(a,acc,k);glow=k;
  if(q.y>.56&&sx<.09){a=mix(a,vec3f(.50,.31,.21),face);a=mix(a,acc,rim);a=mix(a,vec3f(.010,.045,.055),vis);sp=mix(sp,1.1,vis);glow=max(glow,rim*(1.-vis));}}
 else if(i.m==5u){let fin=bn[14][2].rgb;let t=smoothstep(.12,.66,i.col.x);a=mix(vec3f(.026,.020,.070),mix(fin*.72,fin*1.1,t)*mix(.62,1.,ribs),edge);sp=.12;
  a=mix(a,acc,cuff);glow=max(edge*.8,cuff);}
 else if(i.m==2u){a=mix(a,vec3f(.028,.022,.075),band);a=mix(a,vec3f(.028,.022,.075),foot);a=mix(a,acc,line);glow=line;sp=.35;}
 else if(i.m==10u){
  // Per-pixel painted FP navy wetsuit sleeve with razor-sharp cuff & coral accent stripe.
  let t=i.col.x;
  a=mix(vec3f(.030,.022,.085),vec3f(.058,.044,.142),smoothstep(0.,1.,t));sp=.16;
  let k=max(fpCuff,fpStripe);a=mix(a,acc,k);glow=k;
 }
 else if(i.m==3u){sp=.55;}
 else if(i.m==6u){a=mix(a,vec3f(.030,.034,.050),cellRim);a=mix(a,acc,cellIn);glow=cellIn*.6;}
 else if(i.m==11u){a=mix(vec3f(.095,.108,.136),vec3f(.050,.058,.078),belt);a=mix(a,vec3f(.020,.020,.038),piping);sp=.14;}
 var c=lit(a*(1.-.5*glow),i.p,N,1.,1.,.35,sp);let nv=max(dot(N,V),0.);let f=pow(1.-nv,2.6);
 c+=water(reflect(-V,N))*(f*(1.-.7*glow)*(.30+.55*max(N.y,0.))+vis*select(0.,.35,i.m==4u&&q.y>.52)); // soft rim keeps the dark suit readable
 c+=a*glow*(.13+.12*max(N.y+.3,0.))*down(i.p.y).g*g.watCol.g; // fluorescent dye: blue-green light excites it, so it keeps its hue at depth
 c+=vec3f(.7,.95,1.)*g.misc.x*.05*f*smoothstep(1.6,.1,distance(i.p,g.lamp.xyz));
 // At night, subtle back-spill from the torch-lit scene keeps the diver readable from behind.
 let night=clamp((g.rayCol.w-1.)/3.,0.,1.);
 c+=a*vec3f(.30,.36,.42)*g.misc.x*night*(.28+.45*max(dot(-N,V),0.))*(.6+.4*max(N.y,0.));
 return vec4f(fog(c,i.p),1.);}
`;
