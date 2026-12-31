// PROTOTYPE (issue #134): the passes after the scene, used when water, light or camera is asked for.
//  1. quarter size: a soft copy of the picture (forward scatter, bloom, local exposure) and the sun's shafts
//  2. half size: ambient occlusion, one bounce of light from what is near, and contact shadows toward the sun
//  3. full size: everything put together, the torch, depth of field, lens and tone curve
import { COMMON } from "../shaders/common";
import { POST } from "../shaders/post";
import { HF, mod } from "../render/gpu";
import type { Photoreal } from "./flags";

const HEAD = /*wgsl*/ `
@group(0)@binding(1) var hdr:texture_2d<f32>;@group(0)@binding(2) var dep:texture_depth_multisampled_2d;
@vertex fn vs(@builtin(vertex_index)i:u32)->@builtin(position)vec4f{return vec4f(f32(i&1u)*4.-1.,f32(i>>1u)*4.-1.,0.,1.);}
fn lin(p:vec2i)->f32{let z=textureLoad(dep,clamp(p,vec2i(0),vec2i(textureDimensions(hdr))-1),0);return .1*200./(200.-z*199.9);}
fn ign(p:vec2f)->f32{return fract(52.9829189*fract(dot(p,vec2f(.06711056,.00583715))));}
`;

const QUARTER =
  COMMON +
  HEAD +
  /*wgsl*/ `
@group(0)@binding(3) var smp:sampler;
@fragment fn fs(@builtin(position)c:vec4f)->@location(0)vec4f{
 let size=vec2f(textureDimensions(hdr));let px=c.xy*4.;let uv=px/size;
 var col=vec3f(0.);var w=0.;
 for(var y=-2;y<=2;y++){for(var x=-2;x<=2;x++){let k=exp(-f32(x*x+y*y)*.35);
  col+=min(textureSampleLevel(hdr,smp,uv+vec2f(f32(x),f32(y))*2.6/size,0.).rgb,vec3f(8.))*k;w+=k;}}
 // shafts: march the view, lit where the ripples above let the sun through and no rock stands in the way
 let q=vec2f(uv.x*2.-1.,1.-uv.y*2.);let ray=g.fwd.xyz+q.x*g.rt.xyz+q.y*g.up.xyz;let rl=length(ray);let d=ray/rl;
 let far=min(min(lin(vec2i(px))*rl,30.),select(30.,max(-.2-g.cam.y,0.)/d.y,d.y>0.));
 const N=30;let st=far/f32(N);let j=ign(c.xy+fract(g.cam.w)*11.);var s=0.;var open=1.;
 for(var k=0;k<N;k++){let t=(f32(k)+j)*st;let p=g.cam.xyz+d*t;if(p.y>-.2){break;}
  let o=p.xz-g.sun.xz/max(g.sun.y,.12)*p.y;
  let a=vn(vec3f(o*.75,g.cam.w*.22));let b=vn(vec3f(o*2.1+5.,g.cam.w*.33));
  let beam=smoothstep(.50,.80,a)*(.35+1.3*smoothstep(.45,.75,b));
  if(k%3==0){open=smoothstep(-.1,.4,terrainDistance(p+g.sun.xyz*1.2))*smoothstep(-.1,.8,terrainDistance(p+g.sun.xyz*4.));}
  s+=beam*open*exp(-t*2./g.fwd.w)*exp(p.y*.055)*st*smoothstep(.3,2.5,t);}
 return vec4f(col/w,s);}
`;

const OCCLUDE =
  COMMON +
  HEAD +
  /*wgsl*/ `
fn at(px:vec2f,z:f32,size:vec2f)->vec3f{let q=vec2f(px.x/size.x*2.-1.,1.-px.y/size.y*2.);return g.cam.xyz+(g.fwd.xyz+q.x*g.rt.xyz+q.y*g.up.xyz)*z;}
/** A place in the world as a pixel, and how far along the view it is. */
fn to(p:vec3f,size:vec2f)->vec3f{let v=p-g.cam.xyz;let z=dot(v,g.fwd.xyz);
 let x=dot(v,g.rt.xyz)/(z*dot(g.rt.xyz,g.rt.xyz));let y=dot(v,g.up.xyz)/(z*dot(g.up.xyz,g.up.xyz));
 return vec3f((x*.5+.5)*size.x,(.5-y*.5)*size.y,z);}
@fragment fn fs(@builtin(position)c:vec4f)->@location(0)vec4f{
 let size=vec2f(textureDimensions(hdr));let px=floor(c.xy*2.)+.5;let ip=vec2i(px);let z=lin(ip);
 if(z>30.){return vec4f(0.,0.,0.,1.);}
 let P=at(px,z,size);
 // the face's way out, from the nearer neighbour on each side so that edges stay clean
 let zl=lin(ip-vec2i(2,0));let zr=lin(ip+vec2i(2,0));let zu=lin(ip-vec2i(0,2));let zd=lin(ip+vec2i(0,2));
 var dx=at(px+vec2f(2.,0.),zr,size)-P;if(abs(zl-z)<abs(zr-z)){dx=P-at(px-vec2f(2.,0.),zl,size);}
 var dy=at(px+vec2f(0.,2.),zd,size)-P;if(abs(zu-z)<abs(zd-z)){dy=P-at(px-vec2f(0.,2.),zu,size);}
 var n=normalize(cross(dy,dx));if(dot(n,g.cam.xyz-P)<0.){n=-n;}
 let noise=ign(c.xy);let turn=noise*6.28318;
 let t1=normalize(cross(n,select(vec3f(0.,1.,0.),vec3f(1.,0.,0.),abs(n.y)>.9)));let t2=cross(n,t1);
 var occ=0.;var bounce=vec3f(0.);
 const N=14;
 for(var k=0;k<N;k++){let r=(f32(k)+.5)/f32(N);let a=turn+f32(k)*2.39996;
  let dir=normalize((t1*cos(a)+t2*sin(a))*sqrt(r)+n*sqrt(1.-r*.92));
  let q=P+dir*(.06+.85*r*r+.1*noise*r);let s=to(q,size);
  if(s.z<=.1||s.x<0.||s.y<0.||s.x>=size.x||s.y>=size.y){continue;}
  let sz=lin(vec2i(s.xy));let behind=s.z-sz;
  if(behind>.02){let S=at(floor(s.xy)+.5,sz,size);let v=S-P;let l=length(v);
   let near=1.-smoothstep(.5,1.4,l);let facing=max(dot(n,v/max(l,.001))-.08,0.);
   occ+=near*smoothstep(0.,.25,facing);
   bounce+=min(textureLoad(hdr,vec2i(s.xy),0).rgb,vec3f(4.))*facing*near;}}
 // contact shadow: a short walk toward the sun, hidden where something drawn stands across it
 var lit_=1.;var t=.03+.05*noise;
 for(var k=0;k<12;k++){let q=P+n*.02+g.sun.xyz*t;let s=to(q,size);
  if(s.z<=.1||s.x<0.||s.y<0.||s.x>=size.x||s.y>=size.y){break;}
  let behind=s.z-lin(vec2i(s.xy));
  if(behind>.025&&behind<.45){lit_=mix(.68,1.,smoothstep(.3,.9,t));break;}
  t+=.04+t*.18;}
 let ao=clamp(1.-occ/f32(N)*1.45,.35,1.);
 return vec4f(bounce/f32(N),ao*lit_);}
`;

// the torch beam of the dive's own post pass, as written there
const torch = POST.slice(
  POST.indexOf(" if(g.misc.x>0.){let o="),
  POST.lastIndexOf(" let m=g.ldir.w;"),
)
  .replaceAll("lin*rl", "z*rl")
  .replaceAll("i.c.xy", "pos.xy");

const FINAL =
  COMMON +
  HEAD +
  /*wgsl*/ `
@group(0)@binding(3) var smp:sampler;
@group(0)@binding(4) var soft:texture_2d<f32>;
@group(0)@binding(5) var occ:texture_2d<f32>;
@group(0)@binding(6) var<uniform> on:vec4f; // water, light, camera, occlusion with the dive's own tone curve
/** Occlusion and bounce from the half-size picture, keeping to the pixels that lie at this depth. */
fn occluded(px:vec2f,z:f32)->vec4f{let h=vec2i(px*.5);let top=vec2i(textureDimensions(occ))-1;
 var sum=vec4f(0.);var w=0.;
 for(var y=-2;y<=1;y++){for(var x=-2;x<=1;x++){let q=clamp(h+vec2i(x,y),vec2i(0),top);
  let dz=abs(lin(q*2)-z)/max(z,.2);let k=exp(-dz*40.)+1e-4;sum+=textureLoad(occ,q,0)*k;w+=k;}}
 return sum/w;}
fn neutral(c0:vec3f)->vec3f{
 // the shoulder of Khronos PBR neutral: colours stay true and highlights roll off. Its toe is left out, which made
 // the shaded side of the reef murky.
 var c=c0;
 let peak=max(c.r,max(c.g,c.b));if(peak<.76){return c;}
 let np=1.-.0576/(peak+.24-.76);c*=np/peak;let k=1.-1./(.15*(peak-np)+1.);return mix(c,vec3f(np),k);}
/** Forward scatter: what is farther through the water is a little softer. */
fn scattered(uv:vec2f,p:vec2i,z:f32)->vec3f{var c=textureLoad(hdr,p,0).rgb;
 if(on.x>0.){let k=(1.-exp(-max(z-1.5,0.)*.035))*.22;c=mix(c,textureSampleLevel(soft,smp,uv,0.).rgb,k*step(z,150.));}
 return c;}
@fragment fn fs(@builtin(position)pos:vec4f)->@location(0)vec4f{
 let size=vec2f(textureDimensions(hdr));let top=vec2i(size)-1;let px=vec2i(pos.xy);let uv=pos.xy/size;
 let q=vec2f(uv.x*2.-1.,1.-uv.y*2.);
 let z=lin(px);let ray=g.fwd.xyz+q.x*g.rt.xyz+q.y*g.up.xyz;let rl=length(ray);let d=ray/rl;
 var c=scattered(uv,px,z);
 if(on.z>0.){
  // depth of field, focused on what is at the middle: the third nearest of nine places there
  var near:array<f32,35>;
  for(var k=0;k<35;k++){let o=vec2f(f32(k%7)-3.,f32(k/7)-2.)*vec2f(.055,.085);
   let v=lin(vec2i(size*(.5+o+vec2f(0.,.06))));var j=k;while(j>0&&near[max(j-1,0)]>v){near[j]=near[j-1];j--;}near[j]=v;}
  let focus=min(near[2],9.);
  let coc=min(abs(1./focus-1./max(z,.15))*focus*.0022,.0045)*size.y;
  let turn=ign(pos.xy)*6.28318;
  var sum=c;var w=1.;let reach=.0045*size.y;
  for(var k=0;k<24;k++){let r=sqrt((f32(k)+.5)/24.)*reach;let a=f32(k)*2.39996+turn;
   let p=clamp(px+vec2i(round(vec2f(cos(a),sin(a))*r)),vec2i(0),top);let zs=lin(p);
   var cs=min(abs(1./focus-1./max(zs,.15))*focus*.0022,.0045)*size.y;
   if(zs>z){cs=min(cs,coc*1.5);}else if(zs<focus){cs*=.6;}
   let k_=smoothstep(r-1.,r+1.,cs);sum+=mix(sum/w,scattered((vec2f(p)+.5)/size,p,zs),k_);w+=1.;}
  c=sum/w;
  // a lens splits the colours a little towards its corners
  let ab=vec2i(round(q*vec2f(1.,-1.)*dot(q,q)*size.y*.00065));
  c.r+=textureLoad(hdr,clamp(px+ab,vec2i(0),top),0).r-textureLoad(hdr,px,0).r;
  c.b+=textureLoad(hdr,clamp(px-ab,vec2i(0),top),0).b-textureLoad(hdr,px,0).b;
  c=max(c,vec3f(0.));
 }
 if(on.y+on.w>0.){
  let a=occluded(pos.xy,z);let fade=exp(-z*.075)*step(z,30.);
  c*=mix(1.,a.a,fade);
  c+=a.rgb*clamp(c/(dot(c,vec3f(.25,.6,.15))+.08),vec3f(0.),vec3f(1.6))*.55*fade;
 }
 let lin_=z;let far=min(lin_*rl,g.fwd.w*1.1);
 let o=6./size;let s=.2*(textureSampleLevel(soft,smp,uv,0.).a+textureSampleLevel(soft,smp,uv+o,0.).a+textureSampleLevel(soft,smp,uv-o,0.).a+textureSampleLevel(soft,smp,uv+o*vec2f(1.,-1.),0.).a+textureSampleLevel(soft,smp,uv-o*vec2f(1.,-1.),0.).a);
 let toSun=pow(max(dot(d,g.sun.xyz),0.),2.);
 if(on.x>0.){c+=vec3f(.20,.52,.55)*g.rayCol.rgb*g.sunCol.w*exp(g.cam.y*.012)*s*.064*(.3+2.*toSun);}
 else{c+=vec3f(.16,.50,.44)*g.rayCol.rgb*g.sunCol.w*exp(g.cam.y*.02)*s*.075*(.5+1.3*toSun);}
` +
  torch +
  /*wgsl*/ `
 c*=g.misc.y;
 if(on.z>0.){
  let blur=textureSampleLevel(soft,smp,uv,0.).rgb*g.misc.y;
  c+=max(blur-vec3f(.95),vec3f(0.))*.12;                                   // bloom
  let deep=clamp(-g.cam.y,0.,30.);c*=vec3f(1.+.004*deep,1.,1.); // white balance set for the depth
  c*=1.-.09*dot(q,q);
 }else{c*=1.-.20*dot(q,q)*select(1.,.35,on.y>0.);}
 if(on.y>0.){
  // each part of the picture exposed a little toward the middle tone, then a gentle S on a neutral curve
  let around=dot(textureSampleLevel(soft,smp,uv,0.).rgb,vec3f(.25,.6,.15))*g.misc.y;
  c*=clamp(pow(.2/(around+.02),.2),.86,1.25);
  c=neutral(c*1.2);
  c=max(mix(vec3f(dot(c,vec3f(.25,.60,.15))),c,1.02),vec3f(0.));
  c=mix(c,c*c*(3.-2.*c),.3);
  c=clamp(c,vec3f(0.),vec3f(1.));
 }else{
  c=max(mix(vec3f(dot(c,vec3f(.25,.60,.15))),c,.86),vec3f(0.));c=mix(c,c*smoothstep(vec3f(-.10),vec3f(.30),c),.3);
  c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),vec3f(0),vec3f(1));
 }
 c=pow(c,vec3f(1./2.2));
 let grain=hash(vec3f(pos.xy,fract(g.cam.w*7.)*91.))-.5;
 return vec4f(c+grain*select(.012,.024,on.z>0.)+(ign(pos.xy)-.5)/255.,1.);}
`;

export interface PhotorealPost {
  /** Draws the picture of `hdr` and `dep` to `canvas`. */
  encode(
    en: GPUCommandEncoder,
    hdr: GPUTextureView,
    dep: GPUTextureView,
    width: number,
    height: number,
    canvas: GPUTextureView,
  ): void;
}

export const usesPost = (f: Photoreal) =>
  f.water || f.light || f.camera || f.best;

export async function createPhotorealPost(
  dev: GPUDevice,
  format: GPUTextureFormat,
  query: string,
  globals: GPUBuffer,
  field: () => [GPUTextureView, GPUSampler],
  flags: Photoreal,
): Promise<PhotorealPost> {
  const make = (code: string, label: string, fmt: GPUTextureFormat) => {
    const m = mod(dev, code + query, label);
    return dev.createRenderPipelineAsync({
      label,
      layout: "auto",
      vertex: { module: m, entryPoint: "vs" },
      fragment: { module: m, targets: [{ format: fmt }] },
      primitive: { topology: "triangle-list" },
    });
  };
  const [pQ, pO, pF] = await Promise.all([
    make(QUARTER, "photoreal quarter", HF),
    make(OCCLUDE, "photoreal occlusion", HF),
    make(FINAL, "photoreal final", format),
  ]);
  const smp = dev.createSampler({ magFilter: "linear", minFilter: "linear" });
  const on = dev.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  dev.queue.writeBuffer(
    on,
    0,
    new Float32Array([
      +flags.water,
      +flags.light,
      +flags.camera,
      +(flags.best && !flags.light),
    ]),
  );
  let size = "",
    quarter: GPUTexture,
    half: GPUTexture;
  const target = (w: number, h: number) =>
    dev.createTexture({
      size: [w, h],
      format: HF,
      usage:
        GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
  const group = (
    p: GPURenderPipeline,
    entries: [number, GPUBindingResource][],
  ) =>
    dev.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: entries.map(([binding, resource]) => ({ binding, resource })),
    });
  return {
    encode(en, hdr, dep, width, height, canvas) {
      if (size !== `${width}x${height}`) {
        size = `${width}x${height}`;
        quarter?.destroy();
        half?.destroy();
        quarter = target(Math.ceil(width / 4), Math.ceil(height / 4));
        half = target(Math.ceil(width / 2), Math.ceil(height / 2));
      }
      const [sdf, fieldSampler] = field();
      const g: [number, GPUBindingResource] = [0, { buffer: globals }];
      const draw = (
        view: GPUTextureView,
        p: GPURenderPipeline,
        bind: GPUBindGroup,
      ) => {
        const pass = en.beginRenderPass({
          colorAttachments: [{ view, loadOp: "clear", storeOp: "store" }],
        });
        pass.setPipeline(p);
        pass.setBindGroup(0, bind);
        pass.draw(3);
        pass.end();
      };
      const q = quarter.createView(),
        h = half.createView();
      draw(
        q,
        pQ,
        group(pQ, [
          g,
          [1, hdr],
          [2, dep],
          [3, smp],
          [8, sdf],
          [9, fieldSampler],
        ]),
      );
      if (flags.light || flags.best)
        draw(h, pO, group(pO, [g, [1, hdr], [2, dep]]));
      draw(
        canvas,
        pF,
        group(pF, [
          g,
          [1, hdr],
          [2, dep],
          [3, smp],
          [4, q],
          [5, h],
          [6, { buffer: on }],
          [8, sdf],
          [9, fieldSampler],
        ]),
      );
    },
  };
}
