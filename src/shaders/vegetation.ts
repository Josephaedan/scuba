// Render shader for kelp, large algae, and seagrass.
// Features:
//   - Holdfasts stay rigid on the rock in real metres; stipes stretch smoothly to the surface on canopy kelps.
//   - Blades & gas bladders keep real-world proportions relative to their anchor point on the stipe (stored in `off`).
//   - Upper stipes and canopy fronds bend flat along the surface current to form a real overlapping floating mat.
//   - Coherent ocean swell bends plants together; blades flutter gently.
//   - Diver, buddies, and nearby fish (in `pushers`) smoothly push stipes and blades aside so nothing blocks.
//   - Smooth procedural blade corrugation, softly ruffled edges, and warm golden-amber backlit glow.
import { COMMON } from "./common";

export const VEGETATION =
  COMMON +
  /*wgsl*/ `
struct VegPush{items:array<vec4f,8>,info:vec4f};
@group(0)@binding(1) var<uniform> vegPush:VegPush;
@group(0)@binding(2) var<uniform> cur:vec4f;

struct O{
  @builtin(position) c:vec4f,
  @location(0) p:vec3f,
  @location(1) n:vec3f,
  @location(2) uv:vec2f,
  @location(3) @interpolate(flat) part:f32,
  @location(4) @interpolate(flat) bladeCol:vec3f,
  @location(5) @interpolate(flat) stemCol:vec3f,
  @location(6) @interpolate(flat) bladderCol:vec3f,
  @location(7) @interpolate(flat) fade:f32,
  @location(8) shade:f32,
  @location(9) caus:f32,
};

fn unpackVeg(x:f32)->vec3f{
  let i=u32(x);
  return pow(vec3f(f32(i>>16u),f32((i>>8u)&255u),f32(i&255u))/255.,vec3f(2.2));
}

fn rotY(v:vec3f,s:f32,c:f32)->vec3f{
  return vec3f(v.x*c-v.z*s,v.y,v.x*s+v.z*c);
}

@vertex fn vs(
  @location(0) p:vec3f,
  @location(1) n:vec3f,
  @location(2) uv:vec2f,
  @location(3) ps_:vec2f,
  @location(8) off:vec3f,
  @location(9) ph_:f32,
  @location(4) ps:vec4f,    // xyz = base position, w = height (m)
  @location(5) uy:vec4f,    // xyz = unused/up, w = yaw (rad)
  @location(6) cs:vec4f,    // rgb = blade colour (linear), w = sway
  @location(7) l:vec4f,     // x = canopy flag (1=surface kelp), y = spread scale, z = fade, w = packed stem colour
  @location(10) o:vec4f,    // x = flutter, y = give (pusher factor), z = packed bladder colour, w = sun shade
)->O{
  let part=i32(ps_.x+.5);
  let s=sin(uy.w);let c=cos(uy.w);
  let H=ps.w;
  let canopy=l.x>0.5;
  let spread=l.y;
  let t=g.cam.w;

  var rel:vec3f;
  var hang=vec3f(0.); // from the point that is pushed aside, on the stipe, to this vertex
  var yNorm=0.;
  if(part==0){
    rel=rotY(p*spread,s,c);
    yNorm=0.;
  }else if(canopy){
    let anchor=p-off;
    let ay=clamp(anchor.y,0.,1.02);
    let aWorld=vec3f(anchor.x*spread,ay*H,anchor.z*spread);
    let offWorld=off*spread;
    rel=rotY(aWorld+offWorld,s,c);
    hang=rotY(offWorld,s,c);
    yNorm=clamp(rel.y/max(H,1.),0.,1.);
  }else{
    let anchor=p-off;
    let aWorld=anchor*H;
    let offWorld=off*H;
    rel=rotY(aWorld+offWorld,s,c);
    hang=rotY(offWorld,s,c);
    yNorm=clamp(rel.y/max(H,0.2),0.,1.);
  }

  var w=ps.xyz+rel;

  // Coherent ocean swell and steady current bending the whole forest together.
  let sway=cs.w;
  if(sway>0. && part!=0){
    let ph=ps.x*.09+ps.z*.07;
    let yPow=pow(yNorm,1.35);
    let swellAmp=mix(.18,.78,f32(canopy))*sway*yPow;
    let sx=sin(t*.62+ph)+.30*sin(t*1.38+ph*1.8);
    let sz=.52*cos(t*.52+ph*.9)+.20*sin(t*1.12+ph*2.1);
    let curBend=cur.xz*mix(.85,2.4,f32(canopy))*sway*yPow;
    w.x+=sx*swellAmp+curBend.x;
    w.z+=sz*swellAmp+curBend.y;
    w.y-=.05*abs(sx)*swellAmp+.08*length(curBend);
  }

  // Gentle blade flutter around attachment point.
  if((part==2 || part==4) && o.x>0.){
    let f=ph_+ps.x*.31+ps.z*.23;
    let fl=o.x*uv.y*uv.y;
    w.x+=sin(t*1.65+f+uv.y*4.8)*fl;
    w.y+=.30*sin(t*1.28+f*1.4+uv.y*3.8)*fl;
    w.z+=cos(t*1.44+f*.8+uv.y*4.3)*fl;
  }

  // Canopy fronds and upper stipes bend flat along a shared current to form an overlapping floating mat.
  if(canopy && part!=0){
    let waveY=-.15+.04*sin(t*1.05+w.x*.32+w.z*.24);
    if(w.y>waveY){
      let over=w.y-waveY;
      let baseDir=select(vec2f(.85,.52),normalize(cur.xz),length(cur.xz)>.05);
      let drift=normalize(baseDir+vec2f(.12*sin(t*.3+ps.z*.04),.12*cos(t*.25+ps.x*.04)));
      w.x+=drift.x*over*1.25;
      w.z+=drift.y*over*1.25;
      w.y=waveY-.045*min(over,2.0);
    }
  }

  // Diver, buddies, and fish smoothly bend kelp out of the way (never blocking).
  // A blade moves as a whole with the point it grows from, and a stipe with its axis. Pushed one by one, the
  // vertices of a stipe right beside the diver would spread around the diver and draw it as wide as a plank.
  let give=o.y;
  if(part==1 && canopy){
    // The radius that plants.ts gives giant kelp; its rings are stretched like the plant, upwards by the height.
    hang=rotY(n*vec3f(spread,H,spread),s,c)*(.0125-.004*clamp(p.y,0.,1.));
  }else if(part==1){
    hang=rotY(n,s,c)*.028*H;
  }
  if(give>0. && part!=0){
    let nPush=i32(vegPush.info.x+.5);
    let anchorW=smoothstep(0.02,0.22,yNorm);
    for(var k=0;k<8;k++){
      if(k>=nPush){break;}
      let pr=vegPush.items[k];
      let dv=w-hang-pr.xyz;
      let r=pr.w;
      let d2=dot(dv,dv);
      if(d2<r*r*4.0){
        let d=sqrt(max(d2,1e-4));
        let fall=smoothstep(r*1.95,r*.25,d)*anchorW*give;
        let hz=vec2f(dv.x,dv.z);
        let hl=length(vec2f(length(hz),.06)); // softened, so that nothing at the very middle is torn apart
        let dirXZ=hz/hl;
        w.x+=dirXZ.x*fall*r*.95;
        w.z+=dirXZ.y*fall*r*.95;
        w.y-=fall*r*.18;
      }
    }
  }

  let N=normalize(rotY(n,s,c));
  var caus=1.;
  let far=distance(ps.xyz,g.cam.xyz);
  if(far<14.){caus=mix(sunCaus(w),1.,smoothstep(10.,14.,far));}
  return O(
    g.vp*vec4f(w,1.),
    w,
    N,
    uv,
    ps_.x,
    cs.rgb,
    unpackVeg(l.w),
    unpackVeg(o.z),
    l.z,
    ps_.y*o.w,
    caus,
  );
}

@fragment fn fs(i:O)->@location(0)vec4f{
  // Dithered LOD crossfade & distance fade.
  let noise=fract(52.9829189*fract(dot(floor(i.c.xy),vec2f(.06711056,.00583715))));
  if((i.fade>0. && noise>=i.fade) || (i.fade<0. && noise<-i.fade)){discard;}
  // Dither blades out between 0.8 m and 0.4 m from the camera so none ever crosses the view like a plank.
  let camDist=distance(i.p,g.cam.xyz);
  let nearFade=smoothstep(0.4,0.8,camDist);
  if(nearFade<=noise){discard;}

  let part=i32(i.part+.5);
  let V=normalize(g.cam.xyz-i.p);
  var n=normalize(i.n);
  if(dot(n,V)<0.){n=-n;}

  var alb=i.bladeCol;
  var glow=.35;
  var wet=.06;

  if(part==0){
    // Holdfast: dark knotted woody haptera.
    alb=i.stemCol*(.62+.42*vn(i.p*18.));
    glow=.03;
    wet=.02;
  }else if(part==1){
    // Stipe: smooth tough dark olive-brown cord with subtle glossy sheen.
    alb=mix(i.stemCol,i.bladeCol,.26)*(.84+.24*vn(i.p*9.));
    glow=.10;
    wet=.14;
  }else if(part==3){
    // Pneumatocyst gas bladder: smooth, plump, slightly paler honey-olive float.
    alb=i.bladderCol*(.92+.18*vn(i.p*14.));
    glow=.42;
    wet=.26;
  }else{
    // Kelp blade / canopy frond / seagrass ribbon.
    let edge=abs(i.uv.x);
    // Smooth organic ruffled margin cutout (low-frequency noise, no fern saw-teeth).
    let ruffleWave=sin(i.uv.y*13.+vn(i.p*3.1)*4.2)*.055+(vn(i.p*5.5)-.5)*.06;
    let margin=1.-smoothstep(.88+ruffleWave,.98+ruffleWave,edge);
    if(margin<.06 && part!=4){discard;}

    // Uneven, mostly lengthwise wrinkles (no regular dark stripes across the blade).
    let w1=vn(vec3f(i.uv.x*7.5,i.uv.y*2.4,i.p.y*.9+i.p.x*.5));
    let w2=vn(vec3f(i.uv.x*16.+4.,i.uv.y*5.2,i.p.z*.8));
    let corr=(w1*.65+w2*.35-.5)*.38+sin(i.uv.x*9.5+(w1-.5)*4.5)*.055;
    let tipFade=smoothstep(0.,.14,i.uv.y)*(.90+.16*(1.-i.uv.y));
    alb=mix(i.stemCol*.82,i.bladeCol,tipFade)*(.84+.32*vn(i.p*4.8)+corr);
    // Thinner, warmer amber edges catch backlit sunlight.
    alb=mix(alb,alb*vec3f(1.38,1.12,.68),smoothstep(.52,.95,edge)*.58);
    glow=select(.62,.90,part==4);
    wet=.12;
    n=normalize(n+vec3f(corr*.75,corr*.16,corr*.45));
  }

  let L=down(i.p.y);
  let sunD=g.sun.xyz;
  let nl=max((dot(n,sunD)+.45)/1.45,0.);
  let back=pow(max(dot(-V,sunD),0.),2.1)*glow;
  let wrapBack=max(dot(-n,sunD),0.)*glow*.62;
  // Warm amber-honey subsurface glow when backlit through olive-brown kelp.
  let sssCol=alb*vec3f(1.75,1.08,.30);

  var col=alb*i.shade*L*(
    (.22+.18*n.y)*g.ambCol.rgb*.62+
    1.75*nl*i.caus*g.sunCol.rgb
  );
  col+=sssCol*L*g.sunCol.rgb*(back*1.85+wrapBack*.75);
  col+=L*g.sunCol.rgb*wet*pow(max(dot(n,normalize(V+sunD)),0.),28.);

  // Torch contribution for close inspection and night dives.
  let lv=g.lamp.xyz-i.p;
  let ld=length(lv);
  let l=lv/max(ld,.001);
  let k=cone(-l)*g.misc.x;
  if(k>.001 && ld<14.){
    let tp=g.rayCol.w;
    let fall=tp*2.1/(1.+.05*ld*ld)*smoothstep(-.3,1.5,ld)*exp(-beam()*ld*.5);
    col+=alb*vec3f(1.,.97,.88)*k*(.25+.75*max((dot(n,l)+.3)/1.3,0.))*fall;
  }

  return vec4f(fog(col,i.p),1.);
}
`;
