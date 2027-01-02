// The finishing passes of the sunlit look, in place of the single pass of post.ts:
//  1. quarter size: a soft copy of the picture and the sun's shafts, stopped by what stands in their way
//  2. half size: how closed in each place is, the light it gets from what is near, and contact shadows
//  3. full size: everything put together, the torch and the tone curve
import { COMMON } from "./common";
import { TORCH } from "./post";

const HEAD = /*wgsl*/ `
@group(0)@binding(1) var hdr:texture_2d<f32>;@group(0)@binding(2) var dep:texture_depth_multisampled_2d;
@vertex fn vs(@builtin(vertex_index)i:u32)->@builtin(position)vec4f{return vec4f(f32(i&1u)*4.-1.,f32(i>>1u)*4.-1.,0.,1.);}
fn depthAt(p:vec2i)->f32{let z=textureLoad(dep,clamp(p,vec2i(0),vec2i(textureDimensions(hdr))-1),0);return .1*200./(200.-z*199.9);}
fn ign(p:vec2f)->f32{return fract(52.9829189*fract(dot(p,vec2f(.06711056,.00583715))));}
`;

export const FINISH_QUARTER =
  COMMON +
  HEAD +
  /*wgsl*/ `
@group(0)@binding(3) var smp:sampler;
@fragment fn fs(@builtin(position)c:vec4f)->@location(0)vec4f{
 let size=vec2f(textureDimensions(hdr));let px=c.xy*4.;let uv=px/size;
 var col=vec3f(0.);var w=0.;
 for(var y=-2;y<=2;y++){for(var x=-2;x<=2;x++){let k=exp(-f32(x*x+y*y)*.35);
  col+=min(textureSampleLevel(hdr,smp,uv+vec2f(f32(x),f32(y))*2.6/size,0.).rgb,vec3f(8.))*k;w+=k;}}
 let v=vec2f(uv.x*2.-1.,1.-uv.y*2.);let ray=g.fwd.xyz+v.x*g.rt.xyz+v.y*g.up.xyz;let rl=length(ray);let d=ray/rl;
 var far=min(depthAt(vec2i(px))*rl,g.fwd.w*1.1);if(d.y>0.){far=min(far,max(-.2-g.cam.y,0.)/d.y);}
 const N=24;let full=far/f32(N);let at=vec2i(c.xy);
 // the four pixels of a 2x2 block start a quarter of a step apart, and are averaged at the end: no dots show
 let j=(f32((u32(at.x&1)*2u+u32(at.y&1)*3u)&3u)+.5)*.25;var s=0.;var open=1.;
 for(var k=0;k<N;k++){let t=(f32(k)+j)*full;let p=g.cam.xyz+d*t;if(p.y>-.2){break;}let q=p.xz-g.sun.xz/max(g.sun.y,.12)*p.y;
  if(k%3==0){open=smoothstep(-.1,.4,terrainDistance(p+g.sun.xyz*1.2))*smoothstep(-.1,.8,terrainDistance(p+g.sun.xyz*4.));}
  let st=full*open;
  let m=vn(vec3f(q*.42,g.cam.w*.16))*vn(vec3f(q*1.05+5.,g.cam.w*.24));s+=smoothstep(.27,.55,m)*exp(-t*2.2/g.fwd.w)*exp(p.y*.045)*st;}
 return vec4f(col/w,s);}
`;

export const FINISH_HALF =
  COMMON +
  HEAD +
  /*wgsl*/ `
fn at(px:vec2f,z:f32,size:vec2f)->vec3f{let q=vec2f(px.x/size.x*2.-1.,1.-px.y/size.y*2.);return g.cam.xyz+(g.fwd.xyz+q.x*g.rt.xyz+q.y*g.up.xyz)*z;}
// a place in the world as a pixel, and how far along the view it is
fn to(p:vec3f,size:vec2f)->vec3f{let v=p-g.cam.xyz;let z=dot(v,g.fwd.xyz);
 let x=dot(v,g.rt.xyz)/(z*dot(g.rt.xyz,g.rt.xyz));let y=dot(v,g.up.xyz)/(z*dot(g.up.xyz,g.up.xyz));
 return vec3f((x*.5+.5)*size.x,(.5-y*.5)*size.y,z);}
@fragment fn fs(@builtin(position)c:vec4f)->@location(0)vec4f{
 let size=vec2f(textureDimensions(hdr));let px=floor(c.xy)*2.+.5;let ip=vec2i(px);let z=depthAt(ip);
 if(z>30.){return vec4f(0.,0.,0.,1.);}
 let P=at(px,z,size);
 // the face's way out, from the nearer neighbour on each side so that edges stay clean
 let zl=depthAt(ip-vec2i(2,0));let zr=depthAt(ip+vec2i(2,0));let zu=depthAt(ip-vec2i(0,2));let zd=depthAt(ip+vec2i(0,2));
 var dx=at(px+vec2f(2.,0.),zr,size)-P;if(abs(zl-z)<abs(zr-z)){dx=P-at(px-vec2f(2.,0.),zl,size);}
 var dy=at(px+vec2f(0.,2.),zd,size)-P;if(abs(zu-z)<abs(zd-z)){dy=P-at(px-vec2f(0.,2.),zu,size);}
 var n=normalize(cross(dy,dx));if(dot(n,g.cam.xyz-P)<0.){n=-n;}
 // sixteen different turns in each 4x4 block, which closedIn() averages whole, so that no noise is left to shimmer
 let b=vec2u(c.xy);let e=b.x^b.y;let noise=(f32(((e&1u)<<3u)|((b.y&1u)<<2u)|(e&2u)|((b.y&2u)>>1u))+.5)/16.;let turn=noise*6.28318;
 let t1=normalize(cross(n,select(vec3f(0.,1.,0.),vec3f(1.,0.,0.),abs(n.y)>.9)));let t2=cross(n,t1);
 var occ=0.;var bounce=vec3f(0.);
 const N=12;
 for(var k=0;k<N;k++){let r=(f32(k)+.5)/f32(N);let a=turn+f32(k)*2.39996;
  let dir=normalize((t1*cos(a)+t2*sin(a))*sqrt(r)+n*sqrt(1.-r*.92));
  let q=P+dir*(.06+.85*r*r+.1*noise*r);let s=to(q,size);
  if(s.z<=.1||s.x<0.||s.y<0.||s.x>=size.x||s.y>=size.y){continue;}
  let sz=depthAt(vec2i(s.xy));let behind=s.z-sz;
  if(behind>0.){let S=at(floor(s.xy)+.5,sz,size);let v=S-P;let l=length(v);
   let near=1.-smoothstep(.5,1.4,l);let facing=max(dot(n,v/max(l,.001))-.08,0.);
   occ+=near*smoothstep(0.,.25,facing)*smoothstep(0.,.08,behind);
   bounce+=min(textureLoad(hdr,vec2i(s.xy),0).rgb,vec3f(4.))*facing*near;}}
 // contact shadow: a short walk toward the sun, dimmed where something drawn stands across it
 var sunlit=1.;var t=.03+.05*noise;
 for(var k=0;k<10;k++){let q=P+n*.02+g.sun.xyz*t;let s=to(q,size);
  if(s.z<=.1||s.x<0.||s.y<0.||s.x>=size.x||s.y>=size.y){break;}
  let behind=s.z-depthAt(vec2i(s.xy));
  sunlit=min(sunlit,1.-.32*smoothstep(.02,.10,behind)*smoothstep(.45,.25,behind)*smoothstep(.9,.3,t));
  t+=.04+t*.18;}
 return vec4f(bounce/f32(N),clamp(1.-occ/f32(N)*1.45,.35,1.)*sunlit);}
`;

export const FINISH =
  COMMON +
  HEAD +
  /*wgsl*/ `
@group(0)@binding(3) var smp:sampler;
@group(0)@binding(4) var soft:texture_2d<f32>;
@group(0)@binding(5) var closed:texture_2d<f32>;
// closeness and bounced light from the half-size picture, keeping to the pixels that lie at this depth
fn closedIn(px:vec2f,z:f32)->vec4f{let h=vec2i(px*.5);let top=vec2i(textureDimensions(closed))-1;
 var sum=vec4f(0.);var w=0.;
 for(var y=-2;y<=1;y++){for(var x=-2;x<=1;x++){let q=clamp(h+vec2i(x,y),vec2i(0),top);
  let dz=abs(depthAt(q*2)-z)/max(z,.2);let k=exp(-dz*10.)+1e-4;sum+=textureLoad(closed,q,0)*k;w+=k;}}
 return sum/w;}
// the shoulder of the Khronos PBR neutral curve: colours stay true and highlights roll off
fn neutral(c0:vec3f)->vec3f{var c=c0;let peak=max(c.r,max(c.g,c.b));if(peak<.76){return c;}
 let np=1.-.0576/(peak+.24-.76);c*=np/peak;let k=1.-1./(.15*(peak-np)+1.);return mix(c,vec3f(np),k);}
fn scattered(uv:vec2f,p:vec2i,z:f32)->vec3f{var c=textureLoad(hdr,p,0).rgb;
 let k=(1.-exp(-max(z-1.5,0.)*.035))*.22;return mix(c,textureSampleLevel(soft,smp,uv,0.).rgb,k*step(z,150.));}
@fragment fn fs(@builtin(position)pos:vec4f)->@location(0)vec4f{
 let size=vec2f(textureDimensions(hdr));let top=vec2i(size)-1;let px=vec2i(pos.xy);let uv=pos.xy/size;let v=vec2f(uv.x*2.-1.,1.-uv.y*2.);
 let lin=depthAt(px);let ray=g.fwd.xyz+v.x*g.rt.xyz+v.y*g.up.xyz;let rl=length(ray);let d=ray/rl;
 var c=scattered(uv,px,lin);let around=textureSampleLevel(soft,smp,uv,0.);
 // subtle camera depth of field focused near the centre subject, plus faint corner lens dispersion
 var nearD:array<f32,35>;
 for(var k=0;k<35;k++){let o=vec2f(f32(k%7)-3.,f32(k/7)-2.)*vec2f(.055,.085);
  let val=depthAt(vec2i(size*(.5+o+vec2f(0.,.06))));var j=k;while(j>0&&nearD[max(j-1,0)]>val){nearD[j]=nearD[j-1];j--;}nearD[j]=val;}
 let focus=min(nearD[2],9.);
 let coc=min(abs(1./focus-1./max(lin,.15))*focus*.0020,.0040)*size.y;
 let turn=ign(pos.xy)*6.28318;
 var sum=c;var w=1.;let reach=.0040*size.y;
 for(var k=0;k<20;k++){let r=sqrt((f32(k)+.5)/20.)*reach;let a=f32(k)*2.39996+turn;
  let p=clamp(px+vec2i(round(vec2f(cos(a),sin(a))*r)),vec2i(0),top);let zs=depthAt(p);
  var cs=min(abs(1./focus-1./max(zs,.15))*focus*.0020,.0040)*size.y;
  if(zs>lin){cs=min(cs,coc*1.5);}else if(zs<focus){cs*=.6;}
  let k_=smoothstep(r-1.,r+1.,cs);sum+=mix(sum/w,scattered((vec2f(p)+.5)/size,p,zs),k_);w+=1.;}
 c=sum/w;
 let ab=vec2i(round(v*vec2f(1.,-1.)*dot(v,v)*size.y*.00060));
 c.r+=textureLoad(hdr,clamp(px+ab,vec2i(0),top),0).r-textureLoad(hdr,px,0).r;
 c.b+=textureLoad(hdr,clamp(px-ab,vec2i(0),top),0).b-textureLoad(hdr,px,0).b;
 c=max(c,vec3f(0.));
 if(lin<30.){let a=closedIn(pos.xy,lin);let fade=exp(-lin*.075)*smoothstep(30.,24.,lin);
  c*=mix(1.,a.a,fade);
  c+=a.rgb*clamp(c/(dot(c,vec3f(.25,.6,.15))+.08),vec3f(0.),vec3f(1.6))*.55*fade;}
 // four places half a pixel of the small picture apart: each kind of pixel in its 2x2 blocks counts the same
 let o=2./size;let s=.25*(textureSampleLevel(soft,smp,uv+o,0.).a+textureSampleLevel(soft,smp,uv-o,0.).a+textureSampleLevel(soft,smp,uv+o*vec2f(1.,-1.),0.).a+textureSampleLevel(soft,smp,uv-o*vec2f(1.,-1.),0.).a);
 c+=vec3f(.16,.50,.44)*g.rayCol.rgb*g.sunCol.w*exp(g.cam.y*.02)*s*.060*(.5+1.3*pow(max(dot(d,g.sun.xyz),0.),2.));
` +
  TORCH.replaceAll("i.c.xy", "pos.xy") +
  /*wgsl*/ `
 c*=g.misc.y;
 // subtle bloom and depth white-balance
 c+=max(around.rgb*g.misc.y-vec3f(.95),vec3f(0.))*.12;
 let deep=clamp(-g.cam.y,0.,30.);c*=vec3f(1.+.004*deep,1.,1.);
 c*=1.-.08*dot(v,v);
 // each part of the picture exposed a little toward the middle tone, then a gentle S
 // and the dark of a night dive left dark
 let near=dot(around.rgb,vec3f(.25,.6,.15))*g.misc.y;
 c*=clamp(pow(.2/(near+.02),.2),.86,mix(.75,1.25,smoothstep(0.,.05,near)));
 c=neutral(c*1.2);c=max(mix(vec3f(dot(c,vec3f(.25,.6,.15))),c,1.02),vec3f(0.));c=mix(c,c*c*(3.-2.*c),.3);
 c=pow(clamp(c,vec3f(0.),vec3f(1.)),vec3f(1./2.2));
 return vec4f(c+(hash(vec3f(pos.xy,fract(g.cam.w*7.)*91.))-.5)*.012+(ign(pos.xy)-.5)/255.,1.);}
`;
