// Chooses, on the graphics card, which pieces of growth are in the picture and at which levels of detail. It keeps
// the same rules as the page does for the pieces it still goes through itself (growth/choose.ts, growth/render.ts).
import { COARSE, FINE } from "./detail";

/** Size over distance at which each lighter level takes over. */
export const SEEN = { 3: [0.09, 0.06], 4: [0.036, 0.022] } as const;

export const CHOOSE = /* wgsl */ `
struct Sight{eyeAt:vec4f,look:vec4f,eye:vec4f,F:vec4f,Rt:vec4f,U:vec4f,patchAt:vec4f,more:vec4f};
struct Row{a:vec4f,b:vec4f,c:vec4f,d:vec4f,e:vec4f};
// coarse.w: how far off it is drawn. fine.w: its place in the order in which pieces are thinned out.
struct Piece{row:Row,coarse:vec4f,fine:vec4f,kind:u32,s:f32,x:f32,y:f32};
// at: its first draw, its room at each level, its first row, its species
struct Kind{at:vec4u,lods:vec4f,ext:vec4f};
@group(0)@binding(0) var<uniform> v:Sight;
@group(0)@binding(1) var<storage,read> pieces:array<Piece>;
@group(0)@binding(2) var<storage,read> kinds:array<Kind>;
@group(0)@binding(3) var<storage,read> open:array<f32>;
@group(0)@binding(4) var<storage,read> sun:array<f32>;
@group(0)@binding(5) var<storage,read_write> draws:array<atomic<u32>>;
@group(0)@binding(6) var<storage,read_write> rows:array<Row>;
fn put(k:Kind,level:u32,r:Row,fade:f32,share:f32){
 var o=r;
 // a level on its way out is thinned by what it leaves out, and is left so
 o.d.z=select(fade,fade*share,fade>=0.&&share<1.);
 let n=atomicAdd(&draws[(k.at.x+level)*5u+1u],1u);
 if(n<k.at.y){rows[k.at.z+level*k.at.y+n]=o;}}
@compute @workgroup_size(64) fn choose(@builtin(global_invocation_id) id:vec3u){
 if(id.x>=u32(v.more.w)){return;}
 let b=pieces[id.x];let growthFar=v.Rt.w;
 let p=b.row.a.xyz;let to=p-v.eyeAt.xyz;let L=length(to);
 let own=b.coarse.w*growthFar;let end=min(v.F.w,own);
 if(L>end||(L>3.&&dot(to,v.look.xyz)/L<v.look.w)){return;}
 // what the magnified view looks at is the page's to draw, and so is what is against the lens
 if(v.patchAt.w>0.&&distance(p,v.patchAt.xyz)<.25+b.s){return;}
 if(L<.2+b.s*.15){return;}
 var share=1.;
 if(growthFar<1.){share=clamp((end-L)/(end*.2),0.,1.);}
 let density=v.U.w;
 if(density<1.){share*=select(0.,clamp((density-b.fine.w)/.08,0.,1.),density>0.);}
 if(share<=0.){return;}
 let near=select(L,distance(p,v.eye.xyz),v.more.z>0.);
 var r=b.row;
 // it grows out of its colour on the ground, slowly and from nothing, so that none springs up
 if(b.coarse.w<1e8){r.a.w*=min(1.,(1.-L/own)/.45);}
 r.a=vec4f(p+b.coarse.xyz*(1.-smoothstep(${COARSE[0]}.,${COARSE[1]}.,near))+b.fine.xyz*(1.-smoothstep(${FINE[0]},${FINE[1]}.,near)),r.a.w);
 let k=kinds[b.kind];let size=r.a.w;let ext=k.ext.x;
 // wholly past an edge of the picture
 let R=size*(1.3*ext+.3+4.*r.c.w*ext*ext)+.3;
 let q=r.a.xyz-v.eye.xyz;let ahead=dot(q,v.F.xyz);
 let wide=vec2f(v.eye.w*v.eyeAt.w,v.eye.w);
 if(ahead<-R||abs(dot(q,v.Rt.xyz))-ahead*wide.x>R*sqrt(1.+wide.x*wide.x)||abs(dot(q,v.U.xyz))-ahead*wide.y>R*sqrt(1.+wide.y*wide.y)){return;}
 r.d.y=sun[id.x];r.e.x=open[k.at.w];
 let d=near/v.more.y*v.more.x;
 let sooner=clamp(size/.6,.35,1.);
 var last=0.;
 for(var level=0u;level<4u;level++){
  var band:vec2f;
  if(level<2u){band=select(k.lods.zw,k.lods.xy,level==0u)*sooner;}
  else{
   let at=select(vec2f(${SEEN[4][0]},${SEEN[4][1]}),vec2f(${SEEN[3][0]},${SEEN[3][1]}),level==2u);
   band.y=max(size/at.y,last*1.15);band.x=min(size/at.x,band.y*.87);}
  last=band.y;
  if(d>=band.y){continue;}
  let f=(d-band.x)/(band.y-band.x);
  if(f>0.){
   put(k,level,r,select(1.,1.-2.*f,f>.5),share);
   put(k,level+1u,r,min(1.,2.*f),share);
  }else{put(k,level,r,1.,share);}
  return;
 }
 put(k,4u,r,1.,share);}
`;
