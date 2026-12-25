// Render shader for kelp, large algae, and seagrass.
// Features:
//   - Holdfasts stay rigid on the rock in real metres; stipes stretch smoothly to the surface on canopy kelps.
//   - Blades & gas bladders keep real-world proportions relative to their anchor point on the stipe (stored in `off`).
//   - Coherent ocean swell bends plants together; blades flutter individually.
//   - Diver, buddies, and nearby fish/dolphins (in `pushers`) smoothly push stipes and blades aside so nothing blocks.
//   - Translucent golden-amber backlit glow when looking through blades toward the sun.
import { COMMON } from "./common";

export const VEGETATION =
  COMMON +
  /*wgsl*/ `
struct VegPush{items:array<vec4f,8>,info:vec4f};
@group(0)@binding(1) var<uniform> vegPush:VegPush;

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
  var yNorm=0.;
  if(part==0){
    // Holdfast stays rigidly rooted in real-world metres.
    rel=rotY(p*spread,s,c);
    yNorm=0.;
  }else if(canopy){
    // On canopy kelps, the mesh y is normalized [0..1]; blades/bladders keep real-world offsets from their stipe anchor.
    let anchor=p-off;
    let ay=clamp(anchor.y,0.,1.02);
    let aWorld=vec3f(anchor.x*spread,ay*H,anchor.z*spread);
    let offWorld=off*spread;
    // Slight smooth drape as the frond reaches the surface canopy.
    rel=rotY(aWorld+offWorld,s,c);
    yNorm=clamp(rel.y/max(H,1.),0.,1.);
  }else{
    // Understory algae & seagrass scale uniformly by height H.
    let anchor=p-off;
    let aWorld=anchor*H;
    let offWorld=off*H;
    rel=rotY(aWorld+offWorld,s,c);
    yNorm=clamp(rel.y/max(H,0.2),0.,1.);
  }

  var w=ps.xyz+rel;

  // Coherent ocean swell bending the whole forest together.
  let sway=cs.w;
  if(sway>0. && part!=0){
    let ph=ps.x*.09+ps.z*.07;
    let swellAmp=mix(.22,.92,f32(canopy))*sway*pow(yNorm,1.35);
    let sx=sin(t*.68+ph)+.32*sin(t*1.45+ph*1.8);
    let sz=.55*cos(t*.56+ph*.9)+.22*sin(t*1.15+ph*2.1);
    w.x+=sx*swellAmp;
    w.z+=sz*swellAmp;
    w.y-=.06*abs(sx)*swellAmp;
  }

  // Individual blade & strap flutter around its attachment point.
  if((part==2 || part==4) && o.x>0.){
    let f=ph_+ps.x*.31+ps.z*.23;
    let fl=o.x*uv.y*uv.y;
    w.x+=sin(t*1.75+f+uv.y*5.2)*fl;
    w.y+=.35*sin(t*1.35+f*1.4+uv.y*4.1)*fl;
    w.z+=cos(t*1.52+f*.8+uv.y*4.7)*fl;
  }

  // Canopy blades & bull kelp straps smoothly float just beneath the sea surface (y <= -0.14 m).
  if(canopy && part!=0){
    let waveY=-.16+.05*sin(t*1.1+w.x*.35+w.z*.25);
    if(w.y>waveY){
      let over=w.y-waveY;
      let drift=vec2f(cos(t*.3+ps.z*.05),sin(t*.25+ps.x*.05));
      w.x+=drift.x*over*.75+sin(uy.w)*over*.55;
      w.z+=drift.y*over*.75+cos(uy.w)*over*.55;
      w.y=waveY-.06*min(over,1.5);
    }
  }

  // Diver, buddies, and fish smoothly bend kelp out of the way (never blocking).
  let give=o.y;
  if(give>0. && part!=0){
    let nPush=i32(vegPush.info.x+.5);
    let anchorW=smoothstep(0.02,0.22,yNorm);
    for(var k=0;k<8;k++){
      if(k>=nPush){break;}
      let pr=vegPush.items[k];
      let dv=w-pr.xyz;
      let r=pr.w;
      let d2=dot(dv,dv);
      if(d2<r*r*4.0){
        let d=sqrt(max(d2,1e-4));
        let fall=smoothstep(r*1.95,r*.25,d)*anchorW*give;
        let hz=vec2f(dv.x,dv.z);
        let hl=max(length(hz),1e-3);
        let dirXZ=select(vec2f(1.,0.),hz/hl,hl>0.01);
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

  let part=i32(i.part+.5);
  let V=normalize(g.cam.xyz-i.p);
  var n=normalize(i.n);
  if(dot(n,V)<0.){n=-n;}

  var alb=i.bladeCol;
  var glow=.35;
  var wet=.06;

  if(part==0){
    // Holdfast: dark knotted woody haptera.
    alb=i.stemCol*(.68+.38*vn(i.p*18.));
    glow=.04;
    wet=.02;
  }else if(part==1){
    // Stipe: smooth tough olive-brown cord with subtle glossy rim.
    alb=mix(i.stemCol,i.bladeCol,.32)*(.85+.25*vn(i.p*9.));
    glow=.12;
    wet=.12;
  }else if(part==3){
    // Pneumatocyst gas bladder: smooth, plump, slightly paler olive-amber float.
    alb=i.bladderCol*(.92+.18*vn(i.p*14.));
    glow=.42;
    wet=.24;
  }else{
    // Kelp blade / canopy frond / seagrass ribbon.
    let edge=abs(i.uv.x);
    // Longitudinal corrugated wrinkles characteristic of Macrocystis pyrifera.
    let rib=sin(i.uv.y*42.+vn(i.p*6.)*3.5)*.08+sin(i.uv.x*16.)*.05;
    let tipFade=smoothstep(0.,0.12,i.uv.y)*(.9+.18*(1.-i.uv.y));
    alb=mix(i.stemCol*.85,i.bladeCol,tipFade)*(0.86+0.26*vn(i.p*5.5)+rib);
    // Slightly thinner, brighter golden margin.
    alb=mix(alb,alb*1.28,smoothstep(.55,.98,edge)*.55);
    // Canopy blades receive strong overhead sunlight and glow warmly from below.
    glow=select(.58,.86,part==4);
    wet=.1;
    // Slight normal ripple for shimmering underwater highlights.
    n=normalize(n+vec3f(rib*.4,0.,rib*.35));
  }

  let L=down(i.p.y);
  let sunD=g.sun.xyz;
  let nl=max((dot(n,sunD)+.45)/1.45,0.);
  let back=pow(max(dot(-V,sunD),0.),2.2)*glow;
  let wrapBack=max(dot(-n,sunD),0.)*glow*.62;
  let sssCol=alb*vec3f(1.42,1.24,.48);

  // Ambient + direct sunlight + golden-amber backlit translucency.
  var col=alb*i.shade*L*(
    (.34+.28*n.y)*g.ambCol.rgb*.78+
    2.1*nl*i.caus*g.sunCol.rgb
  );
  col+=sssCol*L*g.sunCol.rgb*(back*1.8+wrapBack*.92);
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
