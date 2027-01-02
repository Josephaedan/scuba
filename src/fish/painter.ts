// Skin painter: runs once per species on the GPU, then mips the results.
import type { Fish } from "./base";
import { buf, mod } from "../render/gpu";
import { SPS } from "../shaders/fish";
import { COMMON } from "../shaders/common";

/* ---- skin painter: runs once per species on the GPU ---- */
export const PAINT = (zoo: Fish[]) =>
  COMMON +
  SPS +
  /*wgsl*/ `
@group(0)@binding(1) var<storage,read> sp:array<Sp>;@group(0)@binding(2) var<storage,read> ol:array<vec4f>;@group(0)@binding(3) var<uniform> L:vec4u;
@group(0)@binding(4) var oc:texture_storage_2d<rgba8unorm,write>;@group(0)@binding(5) var od:texture_storage_2d<rgba8unorm,write>;
struct Q{s:f32,y:f32,a:f32,p:vec3f};struct K{c:vec3f,sil:f32,gl:f32,h:f32};
fn ss_(a:f32,b:f32,x:f32)->f32{let t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
fn bar(x:f32,w:f32,f:f32)->f32{return 1.-ss_(w-f,w+f,abs(x));}
fn shade3(y:f32,b:vec3f,m:vec3f,v:vec3f)->vec3f{return mix(mix(v,m,ss_(-.85,-.15,y)),b,ss_(.05,.85,y));}
fn cell(p:vec2f)->vec2f{let i=floor(p);var b=vec2f(9.,0.);for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let c=i+vec2f(f32(x),f32(y));let o=vec2f(hash(vec3f(c,1.7)),hash(vec3f(c,8.3)));let d=distance(p,c+.2+.6*o);if(d<b.x){b=vec2f(d,hash(vec3f(c,4.1)));}}}return b;}
fn at(s:f32,a:f32)->vec4f{let x=clamp(s,0.,1.)*127.;let i=u32(min(x,126.));let o=mix(ol[L.x*128u+i],ol[L.x*128u+i+1u],x-f32(i));let c=cos(a*3.14159);let n=sin(a*3.14159);let k=2./o.w;let yn=sign(c)*pow(abs(c),k);return vec4f(.5-sp[L.x].mov.w*s,mix(o.y,o.x,.5+.5*yn),o.z*pow(max(n,0.),k),yn);}
fn skin0(l:u32,q:Q)->K{var c=vec3f(.5);var sil=0.;var gl=.4;var h=0.;switch(l){
${zoo.map((F) => `case ${F.layer}u:{${F.skin}}`).join("\n")}
default:{}}return K(c,sil,gl,h);}
fn skin(l:u32,s:f32,a:f32)->K{let w=at(s,a);let P=sp[l];let sd=vec3f(f32(l)*7.3,0.,0.);let W=vec2f(vn(w.xyz*22.+sd)-.5,vn(w.xyz*22.+sd+40.)-.5)*.0055+vec2f(vn(w.xyz*75.+sd)-.5,vn(w.xyz*75.+sd+40.)-.5)*.0038+vec2f(vn(w.xyz*230.+sd)-.5,vn(w.xyz*230.+sd+40.)-.5)*.0024;
 let q=Q(s+W.x,w.w+W.y*4.,a,w.xyz+vec3f(-W.x,W.y,0.));var k=skin0(l,q);
 let mo=vn(w.xyz*13.+sd)*.45+vn(w.xyz*41.+sd)*.33+vn(w.xyz*140.+sd)*.22;k.c*=.66+.68*mo;let gy=dot(k.c,vec3f(.3,.55,.15));k.c=mix(k.c,vec3f(gy)*vec3f(1.06,1.,.90),.10+.16*vn(w.xyz*9.+sd+9.));
 k.c=mix(k.c,k.c*vec3f(1.12,.98,.80),vn(w.xyz*6.+sd+3.)*.6);k.c=min(k.c,vec3f(.70));var hh=k.h*.0006;
 let hd=select(1.,ss_(P.look.y-.03,P.look.y+.03,s),P.look.y>0.);
 if(P.look.x>0.){let n=P.look.x;let g=vec2f(q.p.x*n/.8,(q.p.y+q.p.z*sign(-w.w)*.35)*n/.8*1.15);let r=floor(g.y);let f=vec2f(fract(g.x+.5*(r-2.*floor(r*.5)))-.5,fract(g.y)-.5);let d=length(vec2f(f.x-.30,f.y*.95));let sc=ss_(.92,.18,d);
  hh+=sc*.0034*P.ext.x*(24./n)*mix(.12,1.,hd);k.c*=mix(1.,.84+.22*sc,mix(.15,.75,hd)*P.ext.x);let hs=hash(vec3f(floor(g.x+.5*(r-2.*floor(r*.5))),r,2.));k.sil*=.80+.30*hs;k.c*=mix(1.,.80+.40*hs,hd*.8);
  let ll=bar(q.y-.30+.30*ss_(.3,.8,s),.020,.012)*ss_(P.look.y,P.look.y+.03,s)*(.5+.5*sin(q.p.x*n*7.8));k.c*=1.-.30*ll;hh-=ll*.0007;}
 // gill cover
 if(P.look.y>0.){let gx=s-P.look.y-.030*(1.-q.y*q.y*1.6)+.02;let on=ss_(.80,.55,abs(q.y+.10));let ln=bar(gx,.0035,.0025)*on;k.c*=1.-.42*ln;hh-=.0022*ln;hh+=.0040*on*ss_(-.06,0.,gx)*(1.-step(0.,gx));k.c*=1.-.20*on*ss_(.035,.0,gx)*step(0.,gx);
  let po=bar(gx+.055+.02*q.y,.0025,.002)*on*ss_(.1,-.2,q.y);k.c*=1.-.25*po;hh-=.0012*po;}
 // mouth, nostril, eye socket
 if(P.look.z>0.){let ms=s-P.ext.y;let my=P.look.w-.9*max(ms,0.)*sign(.5-P.ext.y*3.);let ml=bar(q.y-my,.055*(1.+2.*ss_(.04,.0,s)),.035)*ss_(P.look.z,P.look.z*.85,ms)*step(0.,ms);k.c=mix(k.c,select(vec3f(.05,.022,.018),vec3f(.75,.72,.62),P.ext.z>.5&&s<.018),ml*.88);hh-=.0035*ml;hh+=.0020*bar(q.y-my,.20,.10)*(1.-ml)*ss_(P.look.z*1.1,P.look.z*.7,ms)*step(0.,ms);}
 let ew=at(P.eye.x,acos(clamp(P.eye.y,-1.,1.))/3.14159);let ed=distance(q.p.xy,ew.xy)/P.iris.w;let rg=bar(ed-1.06,.10,.10);k.c*=1.-.30*rg;hh+=.0008*bar(ed-1.25,.10,.22);
 let nw=1.-ss_(.13,.22,distance(q.p.xy,ew.xy+vec2f(P.iris.w*1.75,P.iris.w*.35))/P.iris.w);if(P.look.z>0.){k.c*=1.-.75*nw;hh-=.001*nw;}
 k.h=hh;return k;}
@compute @workgroup_size(8,8) fn body(@builtin(global_invocation_id)id:vec3u){let n=vec2f(L.yz);if(any(id.xy>=L.yz)){return;}let u=(vec2f(id.xy)+.5)/n;let l=L.x;let s=u.x;let a=u.y;
 let ds=.7/n.x;let da=.7/n.y;
 // Here, and a little to each side for the slope. In a loop: the compiler copies skin(), the longest part, for every call.
 var k:K;var hs:array<f32,5>;let to=array<vec2f,5>(vec2f(s,a),vec2f(min(s+ds,1.),a),vec2f(max(s-ds,0.),a),vec2f(s,min(a+da,1.)),vec2f(s,max(a-da,0.)));
 for(var i=0;i<5;i++){let r=skin(l,to[i].x,to[i].y);hs[i]=r.h;if(i==0){k=r;}}
 let p0=at(s-ds,a).xyz;let p1=at(s+ds,a).xyz;let q0=at(s,max(a-da,0.)).xyz;let q1=at(s,min(a+da,1.)).xyz;
 let sx=(hs[1]-hs[2])/max(distance(p0,p1),2e-4);let sy=(hs[3]-hs[4])/max(distance(q0,q1),2e-4)*ss_(.0,.10,s);
 textureStore(oc,id.xy,vec4f(sqrt(clamp(k.c,vec3f(0.),vec3f(1.))),clamp(k.sil,0.,1.)));textureStore(od,id.xy,vec4f(clamp(vec2f(sx,sy)*.5,vec2f(-1.),vec2f(1.))*.5+.5,clamp(k.gl,0.,1.),1.));}
fn fin0(l:u32,k:u32,a:f32,b:f32)->vec4f{var c=vec3f(.5);var m=.6;switch(l){
${zoo.map((F) => `case ${F.layer}u:{${F.fin}}`).join("\n")}
default:{}}return vec4f(c,m);}
@compute @workgroup_size(8,8) fn fins(@builtin(global_invocation_id)id:vec3u){let n=vec2f(L.yz);if(any(id.xy>=L.yz)){return;}let u=(vec2f(id.xy)+.5)/n;let l=L.x;let b=u.x;let kf=u.y*6.;let k=min(u32(kf),5u);let a=clamp((fract(kf)-.04)/.92,0.,1.);let P=sp[l];
 let fw=vec2f(vn(vec3f(a*16.,b*7.,f32(l)*3.+f32(k)))-.5,vn(vec3f(a*16.,b*7.,f32(l)*3.+f32(k)+30.))-.5);let f=fin0(l,k,clamp(a+fw.x*.03,0.,1.),clamp(b+fw.y*.07,0.,1.));var c=f.rgb;var al=f.a;let ry=select(P.rays2[(k-4u)&3u],P.rays[k&3u],k<4u);let x=a*ry;let d=abs(fract(x)-.5)*2.;var r=ss_(.66,.98,d);let br=ss_(.45,.65,b);let d2=abs(fract(x*2.+.5)-.5)*2.;r=mix(r,max(r*.6,ss_(.60,.95,d2)),br);
 let seg=.94+.06*sin(b*110.+hash(vec3f(floor(x+.5),f32(k),1.))*6.);if(f.a<.99){c*=mix(.86,1.10,r)*seg;al=mix(f.a*(1.-.40*b),1.,r*mix(.70,.45,b));c*=.70+.60*(vn(vec3f(a*14.,b*5.,f32(l)))*.6+vn(vec3f(a*60.,b*16.,f32(l)))*.4);
  var web=0.;if(k==5u){web=P.rays2.z;}if(k==3u){web=P.rays2.w;}if(web>0.){let t=ss_(web,web+.12,b);let w=mix(.42,.24,b);al=mix(al,ss_(1.-w-.12,1.-w,d),t);c*=mix(1.,.9+.2*r,t);}
  else{al*=1.-ss_(.94,.985,b+.05*(1.-r)+.02*hash(vec3f(floor(x*2.),f32(k),3.)));}}
 textureStore(oc,id.xy,vec4f(sqrt(clamp(c,vec3f(0.),vec3f(1.))),clamp(al,0.,1.)));}
`;
export const MIPS = /*wgsl*/ `@group(0)@binding(0) var a:texture_2d<f32>;@group(0)@binding(1) var o:texture_storage_2d<rgba8unorm,write>;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id)i:vec3u){let n=textureDimensions(o);if(any(i.xy>=n)){return;}let q=vec2i(i.xy)*2;let m=vec2i(textureDimensions(a))-1;var s=vec4f(0.);for(var y=0;y<2;y++){for(var x=0;x<2;x++){s+=textureLoad(a,min(q+vec2i(x,y),m),0);}}textureStore(o,i.xy,s*.25);}`;

/** Skin texture sizes: body width and height, fin width and height, and the mip levels of each. */
export const TIERS = [
  { w: 1024, h: 384, levels: 7, fw: 256, fh: 768, flevels: 6 },
  { w: 512, h: 192, levels: 6, fw: 128, fh: 384, flevels: 5 },
  { w: 256, h: 96, levels: 5, fw: 64, fh: 192, flevels: 4 },
];
/** The most species one painting shader holds. */
const PER_SHADER = 8;

/* COMMON names the terrain query, which no painter calls. A stand-in lets the painters compile before the
   terrain is built. */
const NO_TERRAIN = "fn terrainDistance(p:vec3f)->f32{return 1.;}";

/**
 * Starts compiling the painters for the species of one size. It runs off the main thread, so it starts before
 * anything else and goes on while the reef is built.
 */
export function compileSkins(dev: GPUDevice, zoo: Fish[]) {
  const mm = mod(dev, MIPS, "mips"),
    cp = (m: GPUShaderModule, e: string) =>
      dev.createComputePipelineAsync({
        layout: "auto",
        compute: { module: m, entryPoint: e },
      }),
    // A few species to a shader: the compiler's time grows much faster than the shader does.
    chunks = Array.from(
      { length: Math.ceil(zoo.length / PER_SHADER) },
      (_, i) => zoo.slice(i * PER_SHADER, (i + 1) * PER_SHADER),
    );
  const ready = Promise.all([
    cp(mm, "main"),
    ...chunks.map((chunk) => {
      const m = mod(dev, PAINT(chunk) + NO_TERRAIN, "skins");
      return Promise.all([cp(m, "body"), cp(m, "fins")]);
    }),
  ] as const);
  // A dive closed before it paints never asks for the pipelines, and then a failure is nobody's business.
  ready.catch(() => {});
  return { chunks, ready };
}

/**
 * Creates the skin and fin textures of one size, one layer per species. zoo holds the species of that size, in
 * layer order. spb and olb are their parameter and outline buffers.
 *
 * `paint` waits for the compiler, then paints every layer once. It does nothing if `stopped` says the dive is
 * over by then. It draws nothing from any random stream.
 */
export function paintSkins(
  dev: GPUDevice,
  zoo: Fish[],
  spb: GPUBuffer,
  olb: GPUBuffer,
  tier: number,
  { chunks, ready }: ReturnType<typeof compileSkins>,
) {
  const { w: TW, h: TH, levels: LV, fw, fh, flevels } = TIERS[tier],
    tx = (w: number, h: number, n: number) =>
      dev.createTexture({
        size: [w, h, Math.max(1, zoo.length)],
        mipLevelCount: n,
        format: "rgba8unorm",
        usage: 4 | 8,
      }),
    tC = tx(TW, TH, LV),
    tD = tx(TW, TH, LV),
    tF = tx(fw, fh, flevels),
    fsm = dev.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
      maxAnisotropy: 8,
    });
  // Each species' two sizes, uploaded while the reef is built, in the prototype's order.
  const sizes = new Map(
    zoo.map((F) => {
      const u = (w: number, h: number) =>
        buf(dev, new Uint32Array([F.layer, w, h, 0]), GPUBufferUsage.UNIFORM);
      return [F, { body: u(TW, TH), fins: u(fw, fh) }];
    }),
  );
  const vw = (t: GPUTexture, l: number, n: number) =>
      t.createView({
        dimension: "2d",
        baseArrayLayer: l,
        arrayLayerCount: 1,
        baseMipLevel: n,
        mipLevelCount: 1,
      }),
    bgp = (p: GPUComputePipeline, e: [number, GPUBindingResource][]) =>
      dev.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: e.map(([binding, resource]) => ({ binding, resource })),
      });
  const paint = async (stopped: () => boolean) => {
    const [pm, ...painters] = await ready;
    if (stopped()) return;
    // one submission to a shader, so that no command runs long enough to be stopped
    for (const [i, chunk] of chunks.entries()) {
      const [pb, pf] = painters[i] as [GPUComputePipeline, GPUComputePipeline],
        en = dev.createCommandEncoder(),
        c = en.beginComputePass();
      for (const F of chunk) {
        const size = sizes.get(F)!;
        c.setPipeline(pb);
        c.setBindGroup(
          0,
          bgp(pb, [
            [1, { buffer: spb }],
            [2, { buffer: olb }],
            [3, { buffer: size.body }],
            [4, vw(tC, F.layer, 0)],
            [5, vw(tD, F.layer, 0)],
          ]),
        );
        c.dispatchWorkgroups(TW / 8, TH / 8);
        c.setPipeline(pf);
        c.setBindGroup(
          0,
          bgp(pf, [
            [1, { buffer: spb }],
            [3, { buffer: size.fins }],
            [4, vw(tF, F.layer, 0)],
          ]),
        );
        c.dispatchWorkgroups(fw / 8, fh / 8);
        c.setPipeline(pm);
        for (const [t, w, h, n] of [
          [tC, TW, TH, LV],
          [tD, TW, TH, LV],
          [tF, fw, fh, flevels],
        ] as [GPUTexture, number, number, number][])
          for (let i = 1; i < n; i++) {
            c.setBindGroup(
              0,
              bgp(pm, [
                [0, vw(t, F.layer, i - 1)],
                [1, vw(t, F.layer, i)],
              ]),
            );
            c.dispatchWorkgroups(
              Math.ceil((w >> i) / 8),
              Math.ceil((h >> i) / 8),
            );
          }
      }
      c.end();
      dev.queue.submit([en.finish()]);
      // Wait for the card between chunks so Dawn/Metal never merges all species into one long submit (#152).
      await dev.queue.onSubmittedWorkDone();
      if (stopped()) return;
    }
  };
  return { tC, tD, tF, fsm, paint };
}
