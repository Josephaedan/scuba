// Terrain render shader: bare rock and sand from the painted materials, with the site's growth over the rock.
import { LEE } from "./water";
import { COMMON } from "./common";
import type { SurfaceChoice } from "../materials/presets";
import { LAYERS, TILES } from "./materials";
import { surfaceWgsl } from "./surfaces";
import { CLOSE_UP } from "./closeup";
import { DETAIL, REACH, SEA_SHAPE } from "./detail";

const ROCK = LAYERS.indexOf("rock"),
  SAND = LAYERS.indexOf("sand");
const per = (metres: number) => (1 / metres).toFixed(5);

/**
 * The skin of the macro rock, which is looked at from a hand's breadth away: a fuzz of short brown turf full of pale
 * grit, broken by patches of pink coralline, maroon and orange crusts. The rock tile is made for a whole reef and
 * shows only its pits this close. Each size of grain fades out before it is finer than a pixel.
 */
const CRUST = /*wgsl*/ `
fn crustHeight(p:vec3f,w:vec4f)->f32{return .30*w.x*vn(p*37.)+.27*w.y*vn(p*97.+7.)+.25*w.z*vn(p*251.+3.)+.18*w.w*vn(p*610.+9.);}
fn macroCrust(rock:Surf,p:vec3f,dx:vec3f,dy:vec3f)->Surf{
 var s=rock;let px=max(length(dx),length(dy));
 let w=vec4f(1.)-smoothstep(vec4f(.3),vec4f(.8),px*vec4f(37.,97.,251.,610.));
 const E=.0012;let h=crustHeight(p,w);
 let slope=vec3f(crustHeight(p+vec3f(E,0.,0.),w)-h,crustHeight(p+vec3f(0.,E,0.),w)-h,crustHeight(p+vec3f(0.,0.,E),w)-h)/E;
 // every size has its mean where it has faded out, so that the colours do not shift with distance
 let grain=clamp(.5+(h-.5*dot(w,vec4f(.30,.27,.25,.18)))*2.1,0.,1.);
 let bend=p+.014*vec3f(vn(p*41.),vn(p*41.+5.),vn(p*41.+11.));
 let a=.7*vn(bend*4.3+3.)+.3*vn(bend*13.+3.);let b=.6*vn(bend*7.1+29.)+.4*vn(bend*23.+29.);let e=.65*vn(bend*8.7+61.)+.35*vn(bend*29.+61.);
 // turf, from olive to red brown, with pale grit caught in it
 var c=mix(vec3f(.105,.085,.032),vec3f(.21,.105,.045),smoothstep(.3,.7,a));
 c=mix(c,vec3f(.36,.28,.17),smoothstep(.50,.80,.6*b+.4*grain)*.75);
 c=mix(c,vec3f(.50,.44,.33),smoothstep(.80,.92,grain)*.8);
 // crusts lie flat and smooth, with a broken edge
 let edge=(grain-.5)*.16;
 let pink=smoothstep(.56,.62,e+edge);let maroon=smoothstep(.60,.65,a+edge)*(1.-pink);
 let orange=smoothstep(.70,.74,vn(bend*5.3+97.)+edge)*(1.-pink);
 c=mix(c,mix(vec3f(.27,.075,.105),vec3f(.44,.19,.23),smoothstep(.3,.8,grain)),pink*.9);
 c=mix(c,vec3f(.21,.035,.04),maroon*.85);c=mix(c,vec3f(.62,.19,.03),orange);
 let flat_=max(max(pink,maroon),orange);
 c*=.45+1.1*grain;
 s.c=c;s.g=rock.g*.2+slope*.0065*(1.-.5*flat_);s.ao=mix(1.,rock.ao,.35)*(.55+.45*smoothstep(.2,.55,grain));
 return s;}
`;

/** What the surface of the reef is made of, at a fragment. */
const REEF = /*wgsl*/ `
 let dx=dpdx(i.p);let dy=dpdy(i.p);let V=(g.cam.xyz-i.p)/max(d,.001);
 let near=1.-smoothstep(3.5,9.,d);
 let isMacro=i.b.w<0.;
 // a slow bend of the coordinates, so that no tile lies on a straight grid
 var p=i.p+(vec3f(vn(i.p*.8),vn(i.p*.8+31.7),vn(i.p*.8+73.1))-.5)*.45;
 let px=max(length(dx),length(dy));let cu=select(closeUp(px),0.,isMacro);p=closeWarp(p,cu);
 let flatness=select(0.,smoothstep(.72,.92,N.y)*smoothstep(-21.,-26.,i.p.y+3.*vn(i.p*.4)),!isMacro);
 var s=Surf(vec3f(0.),0.,vec3f(0.),1.,1.);
 if(flatness<.999){
  // near by, look into the relief: shift the sample along the view by the height of the rock
  if(near>0.){let h=sfHeight(${ROCK},p,N,${per(TILES.rock.size)},dx,dy);p+=(V-N*dot(V,N))/max(dot(V,N),.4)*(h-.5)*${(TILES.rock.relief * 0.8).toFixed(3)}*near;}
  s=sfTri(${ROCK},p,N,${per(TILES.rock.size)},0.,dx,dy);
  // the same rock far larger, for the ledges and hollows seen from a distance
  let big=sfTri(${ROCK},p.zxy,N.zxy,${per(7.3)},2.1,dx.zxy,dy.zxy);
  s.g+=big.g.yzx*1.9;s.c*=mix(vec3f(.55),vec3f(1.5),smoothstep(.25,.75,big.h));s.ao*=mix(1.,big.ao,.6);
  s.c*=.84+.93*vn(i.p*.9);
  s.c=mix(s.c,s.c*vec3f(1.25,.86,.70),smoothstep(.45,.75,vn(i.p*.55+20.)));
  s=rockGrowth(s,p,N,i.l.y,dx,dy);
  // turf, shell and stone read brown to grey on a reef, not green: the water's own light adds enough of that
  s.c*=vec3f(1.22,.87,.96);
  if(near>0.){ // finer grain at arm's length
   let fine=sfTri(${ROCK},p.yzx,N.yzx,${per(0.29)},.9,dx.yzx,dy.yzx);
   s.g+=fine.g.zxy*.75*near;s.c*=mix(1.,clamp(dot(fine.c,vec3f(.3,.55,.15))*6.5,.45,1.7),.6*near);s.ao*=mix(1.,fine.ao,.5*near);}
  if(isMacro){s=macroCrust(s,i.p,dx,dy);}
 }
 var sandy=0.;
 if(flatness>.001){
  // two sizes of the sand turned against each other, so that its shells do not line up
  let a=sfPlane(${SAND},p.xz*${per(TILES.sand.size)},0.,dx.xz*${per(TILES.sand.size)},dy.xz*${per(TILES.sand.size)});
  let b=sfPlane(${SAND},p.xz*${per(TILES.sand.size * 1.7)},2.3,dx.xz*${per(TILES.sand.size * 1.7)},dy.xz*${per(TILES.sand.size * 1.7)});
  let m=smoothstep(.40,.60,vn(i.p*.9+7.));
  let sc=mix(a.c,b.c,m)*(.72+.56*vn(i.p*.55));let sl=mix(a.s,b.s,m);
  sandy=flatness;if(flatness<.999){sandy=smoothstep(.30,.70,flatness*1.5-.25+(.5-s.h)*.6);}
  s.c=mix(s.c,sc,sandy);s.g=mix(s.g,vec3f(sl.x,0.,sl.y),sandy);s.ao=mix(s.ao,mix(a.ao,b.ao,m),sandy);
 }
 s=closeGrain(s,i.p,px,cu);
 if(cu>0.){s=closeSand(closeCrust(s,i.p,px,cu*(1.-sandy)),i.p,px,cu*sandy);}
 let rip=cos(i.p.z*9.+4.*vn(i.p*.8)+i.p.x*2.)*.10;
 var n=normalize(N-(s.g-N*dot(s.g,N))*exp(-d*.035)+vec3f(.2,0.,1.)*rip*sandy*exp(-d*.12));
 let rocky=1.-sandy;let gloss=.05*rocky;
`;

/** A test surface: all of the ground drawn as ship plating, with a rail's worth of edge every 2.4 m. */
const PLATING = /*wgsl*/ `
 let flatUp=abs(N.y)>.7;
 let hull=vec2f(select(select(i.p.x,i.p.z,abs(N.x)>abs(N.z)),i.p.x,flatUp),select(i.p.y,i.p.z,flatUp));
 let edge=smoothstep(.90,.99,abs(cos(hull.y*1.3)));
 let s=shipSurface(i.p,N,hull,edge,1.);
 let n=normalize(N-(s.g-N*dot(s.g,N))*exp(-d*.035));
 let rocky=1.;let gloss=.03;
`;

export const terrainShader = (choice: SurfaceChoice, plating = false) =>
  COMMON +
  surfaceWgsl(choice) +
  CLOSE_UP +
  DETAIL +
  CRUST +
  /*wgsl*/ `
struct O{@builtin(position)c:vec4f,@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f,
 // where the point was before it was shaped, and the weight of the fine shape there
 @location(3)b:vec4f};
@fragment fn fs(i:O)->@location(0)vec4f{
 let d=distance(i.p,g.cam.xyz);
 // Where the rock is shaped, its materials are laid by the faces actually drawn, so that none is smeared along one.
 var face=normalize(cross(dpdy(i.p),dpdx(i.p)));if(dot(face,g.cam.xyz-i.p)<0.){face=-face;}
 let N=normalize(mix(normalize(i.n),face,.6*smoothstep(0.,.05,distance(i.p,i.b.xyz))));
 // the cracks, drawn again for each pixel so that their lines stay sharp
 let line=crackAt(i.b.xyz)*max(i.b.w,0.);
${plating ? PLATING : REEF}
 // Close to, the crevices are dark. Far off, where the mipmaps have averaged them away, they would only dull the
 // whole reef, so they fade out and broad pale and dark patches take their place.
 let far=smoothstep(5.,16.,d);let cav=mix(s.ao,1.,.7*far)*(1.-.7*line);
 let alb=s.c*(1.-.4*line)*mix(.62,1.,cav)*mix(1.,.55+1.25*smoothstep(.25,.75,vn(i.p*.75+40.)),far*rocky);

 var col=fog(surfLit(alb,i.p,n,i.l.x,i.l.y,cav,gloss),i.p);
 // in water so clear that the ground would be seen to end, it fades into the water before it does
 if(g.fwd.w*1.25+8.>${REACH}.){col=mix(col,water(normalize(i.p-g.cam.xyz)),smoothstep(${REACH - 16}.,${REACH - 2}.,distance(i.p.xz,g.cam.xz)));}
 return vec4f(col,1.);}
`;

/**
 * The ground of a wreck or slope site once more, its depth alone, so that what it hides is never shaded. It puts each
 * corner exactly where `vs` of terrainLayered() does, and writes no colour. Only `vp` of the globals is read.
 */
export const TERRAIN_DEPTH = /*wgsl*/ `
struct G{vp:mat4x4f};
@group(0)@binding(0) var<uniform> g:G;
@vertex fn vs(@location(0)p:vec3f)->@invariant @builtin(position)vec4f{return g.vp*vec4f(p,1.);}
@fragment fn fs()->@location(0)vec4f{return vec4f(0.);}
`;

export interface WreckLook {
  /** 0 (clean steel) to 1 (completely overgrown, no plating or rivets visible). */
  overgrowth: number;
  /** 0 (dull grey-olive steel) to 1 (deep rusty red-brown). */
  rust: number;
  /** Compile-time choice of overgrowth look: default coral keeps every existing site's shader byte-for-byte identical. */
  growthKind?: "coral" | "algae" | "silt";
  /** A flag flies from the wreck: compile its colours in. */
  flag?: boolean;
  /** A lit compartment has painted steel and pale silt: compile them in. */
  paint?: boolean;
  /** See `fuzz` in the site schema. */
  fuzz?: number[];
  /** On an algae wreck: a soft mat instead of clumps, and rust and lumps inside. */
  softGrowth?: boolean;
  /** See `solidShading` in the site schema. */
  solid?: boolean;
  /** See `solidTint` in the site schema. */
  tint?: boolean;
  /** See `crustTone` in the site schema. */
  tone?: [number, number, number];
}

const DEFAULT_WRECK_LOOK: WreckLook = { overgrowth: 0.35, rust: 0.25 };
const wgslNum = (x: number) =>
  Number.isInteger(x) ? `${x}.` : `${+x.toFixed(3)}`;

// Terrain where rock, sand and wreck meet. The length of the normal says which a vertex is: 1, 2, or 3 to 4 from
// the middle of a wreck's plate to its edge. h is where a vertex of the wreck is on the ship: m aft of the bow, to
// starboard and above the keel.
export const terrainLayered = (
  choice: SurfaceChoice,
  look: WreckLook = DEFAULT_WRECK_LOOK,
) => {
  const isSilt = look.growthKind === "silt",
    isAlgae = look.growthKind === "algae" || isSilt;
  const isSoft = isAlgae && !!look.softGrowth;
  // Algae and solid-shaded wrecks carry the material apart from the normal: where the corners of a triangle face
  // different ways, the normal between them is shorter, and a plate of the hull would pass for sand or rock.
  const carried = isAlgae || !!look.solid;
  const tinted = !!look.solid && look.tint !== false;
  return (
    COMMON +
    surfaceWgsl(choice) +
    CLOSE_UP +
    SEA_SHAPE +
    /*wgsl*/ `
const WRECK_OVERGROWTH:f32=${wgslNum(look.overgrowth)};
const WRECK_RUST:f32=${wgslNum(look.rust)};
struct O{@invariant @builtin(position)c:vec4f,@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f,@location(3)h:vec3f${carried ? `,@location(4)m:f32` : ""}};
// a point of a seabed tile, which is in the open: its normal's length already says sand or rock, and its light is
// baked as the block's was, so that no edge shows between them. Its points are ten numbers, the last two that light.
@vertex fn vsSea(@builtin(vertex_index)v:u32)->O{let o=v*10u;let q=seaShape(o);let nrm=vec3f(reefV[o+3u],reefV[o+4u],reefV[o+5u]);
 let baseW=1.-smoothstep(.005,.04,length(g.sun.xyz-vec3f(.35012,.88031,.32011)));
 let bakedSh=reefV[o+9u];
 let sh=select(mix(sunShadow(q+normalize(nrm)*.4,g.sun.xyz),bakedSh,baseW),bakedSh,baseW>.999);
 return O(g.vp*vec4f(q,1.),q,nrm,vec2f(reefV[o+8u],sh),vec3f(0.)${carried ? `,length(nrm)` : ""});}
@vertex fn vs(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f,@location(3)h:vec3f)->O{
 let baseW=1.-smoothstep(.005,.04,length(g.sun.xyz-vec3f(.35012,.88031,.32011)));
 let m=length(n);let N=n/max(m,1e-4);
 let occl=select(1.,clamp(l.x*1.4,0.,1.),m>2.5);
 let sh=select(mix(sunShadow(p+N*.4,g.sun.xyz)*occl,l.y,baseW),l.y,baseW>.999);
 return O(g.vp*vec4f(p,1.),p,n,vec2f(l.x,sh),h${carried ? `,m` : ""});}
@fragment fn fs(i:O)->@location(0)vec4f{
 let d=distance(i.p,g.cam.xyz);let m=${carried ? `i.m` : `length(i.n)`};let N=${carried ? `normalize(i.n)` : `i.n/m`};
 let sandy=clamp(1.-abs(m-2.),0.,1.);let ship=clamp(m-2.,0.,1.);let edge=clamp(m-3.,0.,1.)*step(m,4.1);
 let cargo=smoothstep(4.2,4.8,m);let rubber=smoothstep(5.2,5.8,m);
 let dx=dpdx(i.p);let dy=dpdy(i.p);
 // Which way this triangle faces on the ship, so that the strakes run along it: across it, up it or through it.
 let f=abs(normalize(cross(dpdx(i.h),dpdy(i.h))+vec3f(1e-7,2e-7,3e-7)));
 var hull=i.h.xz;if(f.x>f.y&&f.x>f.z){hull=i.h.yz;}else if(f.z>f.y){hull=i.h.xy;}
 let px=max(length(dx),length(dy));let cu=closeUp(px);
 // Relief finer than the pixels would shimmer on a slow swim, so it flattens as the pixels grow.
 let calm=1.-.35*smoothstep(.0008,.002,px);
 let ov=WRECK_OVERGROWTH;let ru=WRECK_RUST;
 let plateKeep=1.-smoothstep(.45,.90,ov);
 // Use the true triangle face normal for triplanar projection so steep lump sides and diagonal rods never stretch.
 var face=normalize(cross(dpdy(i.p),dpdx(i.p)));
 if(dot(face,g.cam.xyz-i.p)<0.){face=-face;}
 let triN=normalize(mix(N,face,.85));
 let hs=hullSlopes(i.p,N,hull);
 var s=Surf(vec3f(0.),0.,vec3f(0.),1.,1.);
 if(plateKeep>.001){s=shipSurface(i.p,N,hull,edge,ship*plateKeep);}
 // Every size of clump is read from a bent copy of the place so edges never run in straight grid lines.
 let bent=sfBend(i.p);
 let broad=vn(i.p*.33+51.);let patchy=vn(i.p*.5+12.);
 let lump=vn(bent*2.6)*.65+vn(bent*6.5+9.)*.35;
 let up=smoothstep(.45,.95,N.y);
 // Old plating tone: shifts from dull olive-grey and tan (low rust) to deep rusty red-brown (high rust).
 if(plateKeep>.001){
  let lum=dot(s.c,vec3f(.3,.55,.15));
  let olive=mix(vec3f(.86,.88,.66),vec3f(1.24,.96,.68),smoothstep(.35,.65,broad));
  let rustTone=mix(vec3f(1.45,.42,.20),vec3f(1.90,.62,.26),smoothstep(.30,.70,patchy));
  s.c=mix(s.c,lum*mix(olive,rustTone,ru),.62);
  s.g*=.6;
 }
 // Fully overgrown wrecks replace the plating texture entirely.
 // Compile-time growthKind==="algae" swaps out tropical pink crust, orange/yellow sponge spots and cream specks
 // for matted olive, tan and dark brown turf/silt with rough relief.
 if(plateKeep<.999&&m<6.5){
  let near=1.-smoothstep(5.,11.,d);
  let rs=sfOne(RUST_LAYER,i.p,triN,RUST_PER*2.15,.35,dx,dy);
  let rv=clamp(dot(rs.c,vec3f(.45,.38,.17)),0.,1.);
${
  isAlgae
    ? `  let rustSteel=mix(vec3f(.095,.082,.048),vec3f(.215,.165,.092),smoothstep(.02,.46,rv))*(.84+.32*patchy);
  let oliveSteel=mix(vec3f(.072,.076,.042),vec3f(.165,.152,.088),smoothstep(.04,.34,rv));
  var ovs=Surf(mix(oliveSteel,rustSteel,ru*.55),rs.h,rs.g*.85,mix(.64,1.,rs.ao),1.);
  // Matted olive-tan-brown turf and hydroid mat with rough relief (no pink crust, sponge pops or cream specks).
  let tf=sfTri(TURF_LAYER,bent,triN,TURF_PER*1.1,.5,dx,dy);
  let tfMask=smoothstep(.16,.54,lump*.65+patchy*.35+.24*edge+.16*up+(tf.h-.5)*.48);
  let tfDark=vec3f(.085,.082,.042);
  let tfMid=vec3f(.175,.162,.088);
  let tfTan=vec3f(.245,.215,.128);
  let tfCol=mix(mix(tfDark,tfMid,smoothstep(.18,.68,tf.h)),tfTan,smoothstep(.45,.90,up*.65+lump*.35)*(.65+.35*tf.h))*(.74+.36*tf.ao);
  ovs.c=mix(ovs.c,tfCol,tfMask*mix(.52,.92,smoothstep(.05,.55,i.l.x)));
  ovs.g=ovs.g*(1.-.4*tfMask)+tf.g*1.15*tfMask;
  ovs.h=mix(ovs.h,.32+.68*tf.h,tfMask);
  ovs.ao=mix(ovs.ao,mix(.56,1.,tf.ao),tfMask);
  if(near>.01){
   let bt=sfOne(TURF_LAYER,i.p,triN,TURF_PER*2.2,1.3,dx,dy);
   let bc=bt.cov*smoothstep(.25,.65,lump+.22*edge+.16*up)*near;
   ovs.c=mix(ovs.c,mix(tfDark,tfTan,smoothstep(.25,.8,bt.h)),bc*.55);
   ovs.g+=bt.g*1.05*bc;ovs.h=max(ovs.h,bt.h*bc);ovs.ao*=mix(1.,mix(.64,1.,bt.ao),.38*bc);
  }
  let gm=length(ovs.g);if(gm>1.85){ovs.g*=1.85/gm;}
  ovs.g*=calm;
  ovs.ao=clamp(ovs.ao*mix(.76,1.,smoothstep(.16,.68,tf.h)),.48,1.);`
    : `  let rustSteel=mix(vec3f(.135,.032,.016),vec3f(.40,.105,.034),smoothstep(.01,.44,rv))*(.82+.36*patchy);
  let oliveSteel=mix(vec3f(.085,.078,.055),vec3f(.18,.15,.095),smoothstep(.04,.30,rv));
  var ovs=Surf(mix(oliveSteel,rustSteel,ru),rs.h,rs.g*.65,mix(.58,1.,rs.ao),1.);
  // Triplanar coralline projected by geometric face normal so grains stay round on steep sides and diagonal rods.
  let co=sfTri(CORALLINE_LAYER,i.p,triN,CORALLINE_PER*.85,.8,dx,dy);
  let coMix=co.h;
  let pinkMask=smoothstep(.26,.58,lump*.65+patchy*.35+.24*edge+.12*up+(coMix-.5)*.45);
  let pinkCol=mix(vec3f(.30,.072,.072),vec3f(.50,.155,.130),smoothstep(.22,.78,coMix))*(.66+.54*co.ao);
  // Red-brown first, coral colours after: the crust is stained by the rust under it, and grows thin in the dark.
  let sunny=smoothstep(.08,.5,i.l.x);
  ovs.c=mix(ovs.c,mix(pinkCol,rustSteel*(.75+.6*coMix),.6*ru),pinkMask*mix(.35,.8,sunny));
  ovs.g=ovs.g*(1.-.45*pinkMask)+co.g*.95*pinkMask;
  ovs.h=mix(ovs.h,.3+.7*coMix,pinkMask);
  ovs.ao=mix(ovs.ao,mix(.46,1.,co.ao),pinkMask);
  // Site-configured wreck growth layers only within 16 m; beyond that mipmaps blur them to flat hue.
  // Turf and barnacles need light too.
${isAlgae ? "" : `  if(d<16.){let own=ovs.c;ovs=wreckGrowth(ovs,bent,triN,.75,dx,dy);ovs.c=mix(own,ovs.c,mix(.12,1.,sunny));}`}
  // Up-close piled barnacles and rough oysters for crisp bumpy relief against light and torch.
  if(near>.01){
   let ba=sfOne(BARNACLE_LAYER,i.p,triN,BARNACLE_PER*1.3,.5,dx,dy);
   let bc=ba.cov*smoothstep(.34,.68,lump+.24*edge+.14*up)*near;
   ovs.c=mix(ovs.c,ba.c*mix(vec3f(.62,.46,.36),vec3f(.92,.78,.64),smoothstep(.3,.8,ba.h)),bc*.78);
   ovs.g+=ba.g*.8*bc;ovs.h=max(ovs.h,ba.h*bc);ovs.ao*=mix(1.,mix(.52,1.,ba.ao),.5*bc);
   let oy=sfOne(OYSTER_LAYER,i.p,triN,OYSTER_PER*1.35,1.7,dx,dy);
   let oc=oy.cov*smoothstep(.38,.72,broad*.5+lump*.5+.20*edge)*near;
   ovs.c=mix(ovs.c,oy.c*vec3f(1.12,.74,.58),oc*.76);
   ovs.g+=oy.g*.76*oc;ovs.h=max(ovs.h,oy.h*oc);ovs.ao*=mix(1.,mix(.52,1.,oy.ao),.48*oc);
  }
  // Small bright pops of yellow and orange encrusting sponge, and sparse cream specks sitting on bumps.
  let spN=vn(bent*3.1+97.);
  let yel=smoothstep(.76,.83,spN+(coMix-.5)*.22)*smoothstep(.15,.7,N.y+.45*edge)*sunny;
  let ora=smoothstep(.71,.79,(1.-spN)*.65+lump*.35+(coMix-.5)*.22)*(1.-yel)*sunny;
  let crm=smoothstep(.84,.92,coMix+.22*edge+.12*up+(lump-.5)*.24)*(1.-yel)*(1.-ora)*sunny;
  ovs.c=mix(ovs.c,vec3f(.58,.36,.05)*(.62+.65*coMix),yel*.7);
  ovs.c=mix(ovs.c,vec3f(.62,.17,.03)*(.62+.65*coMix),ora*.8);
  ovs.c=mix(ovs.c,vec3f(.56,.49,.40)*(.68+.48*coMix),crm*.62);
  let gm=length(ovs.g);if(gm>1.75){ovs.g*=1.75/gm;}
  ovs.g*=calm;
  ovs.ao=clamp(ovs.ao*mix(.70,1.,smoothstep(.18,.68,coMix)),.34,1.);`
}
${
  isSilt
    ? `  // dark crust in clumps, and small patches where the rust shows
  ovs.c*=1.-.55*smoothstep(.54,.68,vn(bent*.9+13.)*.65+lump*.35);
  ovs.c=mix(ovs.c,mix(vec3f(.16,.055,.018),vec3f(.30,.12,.035),lump),smoothstep(.66,.76,vn(bent*1.6+5.))*.85);
`
    : ""
}  s=Surf(mix(ovs.c,s.c,plateKeep),mix(ovs.h,s.h,plateKeep),mix(ovs.g,s.g,plateKeep),mix(ovs.ao,s.ao,plateKeep),1.);
 }
 // Pale crust / silt on edges and upward faces.
 let paleCol=${isAlgae ? "vec3f(.245,.225,.142)" : "mix(vec3f(.235,.20,.125),vec3f(.33,.125,.07),ru*.9)"};
 let pale=smoothstep(.54,.70,lump+.20*edge+.10*smoothstep(.3,.9,N.y))*(.20+.52*max(edge,up));
 s.c=mix(s.c,paleCol,pale*mix(.85,.35,1.-plateKeep));s.h+=.2*pale;
 s.c*=.88+.24*smoothstep(.2,.8,patchy);
 // Where the crust is thin the plating shows through it: the seams between strakes, staggered butts, and here and
 // there the line of a frame behind. Completely hidden on fully overgrown wrecks.
 let strake=floor(hull.y/1.5);
 let across=abs(fract(hull.y/1.5)-.5)*1.5;let butt=abs(fract((hull.x+strake*2.3)/5.4)-.5)*5.4;
 let bare=smoothstep(.34,.60,broad);
 let thin=max(bare,.45)*ship*plateKeep*(1.-smoothstep(18.,30.,d));
 let seam=max(smoothstep(.712,.737,across),smoothstep(2.665,2.690,butt));
 let lip=max(smoothstep(.62,.68,across),smoothstep(2.57,2.64,butt))*(1.-seam);
 let frame=(1.-smoothstep(.07,.2,abs(fract(hull.x/2.2)-.5)*2.2))*smoothstep(.52,.7,patchy);
 var n=normalize(N-(s.g-N*dot(s.g,N))*exp(-d*.035));
 // Turf and crust over most of the steel, in clumps of olive, rust, pink-red and cream with a fine grain close to.
 let cover=ship*smoothstep(mix(-.55,-.65,1.-plateKeep),.05,N.y)*smoothstep(.18,.55,i.l.x)*smoothstep(mix(.40,.30,1.-plateKeep),.54,lump+.12*edge+.06*up);
 // the growth lies thinner along the seams, where the heads stand proud of it (only when plating shows)
 let rows=(1.-smoothstep(.03,.09,min(abs(across-.685),abs(butt-2.64))))*smoothstep(.30,.55,bare+.25)*plateKeep;
 let lies=cover*(1.-.75*rows);
 if(cover>0.&&m<6.5){
  let hue=vn(bent*1.9+71.);
${
  isAlgae
    ? `  var turf=mix(vec3f(.075,.076,.038),vec3f(.165,.152,.082),smoothstep(.25,.60,hue));
  turf=mix(turf,vec3f(.215,.185,.105),smoothstep(.55,.82,hue)*.75);
  turf=mix(turf,vec3f(.255,.225,.138),smoothstep(.55,.72,lump+.1*edge+.08*up));`
    : `  var turf=mix(vec3f(.085,.072,.032),vec3f(.21,.12,.055),smoothstep(.30,.55,hue));
  turf=mix(turf,mix(vec3f(.17,.080,.050),vec3f(.28,.068,.038),ru),smoothstep(.52,.68,hue)*.8);
  turf=mix(turf,mix(vec3f(.31,.26,.165),vec3f(.36,.17,.10),ru*.85),smoothstep(.58,.70,lump+.1*edge+.06*up));`
}
  // The grain of the painted turf up close. Further off it is too fine to see, and its mean colour stands in for
  // it, which costs far less.
  let mean=textureSampleLevel(sfC,sfS,vec2f(.5),TURF_LAYER,16.).rgb;
  var grain=mean*mean;
  let near=1.-smoothstep(5.,9.,d);
  if(near>0.){
   let fine=sfOne(TURF_LAYER,i.p,triN,TURF_PER,.7,dx,dy);
   grain=mix(grain,fine.c,near);
   n=normalize(n-(fine.g-N*dot(fine.g,N))*.85*calm*lies*near);
  }
  turf*=clamp(.35+dot(grain,vec3f(.3,.55,.15))*5.5,.45,1.75)*(.74+.36*smoothstep(.40,.70,lump));
  s.c=mix(s.c,turf,lies*mix(.86,.58,1.-plateKeep));
 }
${
  look.fuzz
    ? ` // A pale fuzz over most of the steel, with red and orange sponge showing through it in patches.
 if(ship>0.){
  let open_=smoothstep(.67,.75,vn(bent*3.3+31.)*.5+vn(bent*11.+7.)*.5);
  var fur=vec3f(${look.fuzz.map(wgslNum).join(",")})*(.82+.24*smoothstep(.25,.75,lump))*(.8+.4*vn(i.p*13.))*(.92+.16*vn(bent*1.1+4.));
  let algae=smoothstep(.44,.66,vn(i.p*4.3+71.)*.55+vn(i.p*11.+2.)*.45);
  fur=mix(fur,vec3f(.15,.17,.08)*(.7+.6*vn(i.p*37.)),algae*.62)*(.86+.28*vn(i.p*31.+9.));
  let red=mix(vec3f(.24,.04,.028),vec3f(.40,.12,.045),smoothstep(.45,.62,vn(bent*2.3+3.)))*(.7+.6*lump);
  s.c=mix(s.c,mix(fur,red,open_*.8),ship*.9);
 }
`
    : ""
}${
      isSoft
        ? ` // One unbroken mat of short algae and silt, mottled at many sizes, with no edge to any patch.
 if(ship>0.){
  let near=1.-smoothstep(7.,16.,d);
  let w1=vn(bent*.4+3.);let w2=vn(bent*1.3+17.);let w3=vn(bent*3.9+29.);let w4=mix(.5,vn(i.p*12.+41.),near);
  let tone=w1*.28+w2*.3+w3*.26+w4*.16;
  var mat=mix(vec3f(.034,.052,.028),vec3f(.094,.118,.062),smoothstep(.26,.62,tone));
  mat=mix(mat,vec3f(.160,.190,.125),smoothstep(.44,.82,tone)*(.45+.55*up)*.8);
  mat=mix(mat,vec3f(.112,.078,.040),smoothstep(.38,.80,vn(bent*.8+77.)*.7+w3*.3)*.55);
  mat*=mix(1.,.62+.76*vn(i.p*27.+5.),near);
  s.c=mix(s.c,mat,ship*.9);
 }
`
        : ""
    } // Seams and rivets last, so that they show through the thinner growth: hidden completely when plateKeep == 0.
 let show=thin*(1.-.55*lies)*(1.-.5*pale);
 s.c*=1.-show*(.62*seam-.26*lip-.26*frame);
 let beside=max(smoothstep(.60,.73,across),smoothstep(2.55,2.68,butt))*ship*plateKeep;
 if(beside>0.){s.c=mix(s.c,vec3f(.20,.068,.022),smoothstep(.52,.34,patchy+.9*(lump-.5))*beside*.5*(1.-.4*cover));}
 let inRow=abs(across-.655)<abs(butt-2.605);
 // metres from the nearest head, along the row and across it
 let along=(fract(select(hull.y,hull.x,inRow)/.12)-.5)*.12;
 let off=select(butt-2.605,across-.655,inRow);
 let r=length(vec2f(along,off))/.027;
 let rivets=ship*plateKeep*(1.-.35*lies)*mix(.6,1.,bare)*(1.-smoothstep(5.,11.,d));
 if(r<1.7&&rivets>0.){
  let head=1.-smoothstep(.8,1.,r);let ring=smoothstep(.85,1.1,r)*(1.-smoothstep(1.2,1.7,r));
  // the way away from the head's middle, in the world
  let su=select(sign(fract((hull.x+strake*2.3)/5.4)-.5),1.,inRow);
  let sv=select(1.,sign(fract(hull.y/1.5)-.5),inRow);
  let out_=select(hs[0]*su*off+hs[1]*along,hs[0]*along+hs[1]*sv*off,inRow)/.027;
  n=normalize(n+out_*1.9*head*rivets);
  s.c*=1.+rivets*(.5*head-.45*ring);
  s.c=mix(s.c,vec3f(.21,.085,.03),head*rivets*.45*step(.55,vn(i.p*7.+3.)));
 }
 var alb=s.c;var cav=s.ao;var gloss=.02;
 if(ship<.999){
  // Black volcanic sand with pale grit, and dark rock.
  let a=sfPlane(SAND_LAYER,i.p.xz*SAND_PER,0.,dx.xz*SAND_PER,dy.xz*SAND_PER);
  let b=sfPlane(SAND_LAYER,i.p.xz*SAND_PER*.59,2.3,dx.xz*SAND_PER*.59,dy.xz*SAND_PER*.59);
  let mixed=smoothstep(.40,.60,vn(i.p*.9+7.));
  let grain=dot(mix(a.c,b.c,mixed),vec3f(.3,.55,.15));
  var sc=vec3f(.34,.31,.27)*grain*(.6+.8*vn(i.p*.55));
  sc=mix(sc,vec3f(.40,.36,.30),smoothstep(.72,.80,vn(i.p*13.))*.45);
  let sl=mix(a.s,b.s,mixed);
  let wp=closeWarp(i.p,cu);var rock=sfTri(ROCK_LAYER,wp,N,ROCK_PER,0.,dx,dy);
  rock.c*=.6;rock=rockGrowth(rock,wp,N,i.l.y,dx,dy);
  let rip=cos(i.p.x*7.+4.*vn(i.p*.8)+i.p.z*1.5)*.11;
  let slope=mix(rock.g,vec3f(sl.x,0.,sl.y),sandy);
  let under=normalize(N-(slope-N*dot(slope,N))*exp(-d*.035)+vec3f(1.,0.,.2)*rip*sandy*exp(-d*.12));
  alb=mix(mix(rock.c,sc,sandy),alb,ship);
  cav=mix(mix(rock.ao,mix(a.ao,b.ao,mixed),sandy),cav,ship);
  n=normalize(mix(under,n,ship));
 }
 if(cu>0.){var fine=closeGrain(Surf(alb,0.,vec3f(0.),cav,1.),i.p,px,cu);fine=closeSand(closeCrust(fine,i.p,px,cu*(1.-sandy)${isAlgae ? "*(1.-ship)" : ""}),i.p,px,cu*sandy);alb=fine.c;cav=fine.ao;n=normalize(n-(fine.g-n*dot(fine.g,n)));}
 // Distinct surface for cargo vehicles and motorcycles: dark bare gunmetal iron, tyre-black rubber wheels,
 // thinned marine growth, and lighter pale silt settled on upward-facing surfaces so silhouettes pop from 2-5 m.
 if(cargo>.001){
  let grain=vn(i.p*9.5+3.)*.5+vn(i.p*24.+11.)*.5;
  let iron=mix(vec3f(.052,.056,.064),vec3f(.125,.072,.042),smoothstep(.45,.88,patchy*.6+grain*.4));
  let tyre=vec3f(.020,.022,.026)*(.82+.36*grain);
  let baseC=mix(iron,tyre,rubber);
  let silt=smoothstep(.32,.90,N.y)*(0.50+0.50*grain)*mix(1.,.45,rubber);
  let cCol=mix(baseC,vec3f(.30,.26,.20),silt*.50);
  alb=mix(alb,cCol,cargo);
  cav=mix(cav,mix(.55,1.,grain),cargo);
  gloss=mix(gloss,mix(.08,.01,rubber),cargo);
 }
 // Wrecked aircraft skin (corroded light alloy, silted and crusted) and old brass, past the cargo tones.
 let alloy=smoothstep(6.2,6.8,m);
 if(alloy>.001){
  let brass=smoothstep(7.2,7.8,m);
  let grain=vn(i.p*11.+17.)*.5+vn(i.p*29.+4.)*.5;
  let blotch=vn(i.p*3.1+23.);
  var metal=mix(vec3f(.16,.19,.14),vec3f(.30,.31,.22),smoothstep(.35,.7,blotch));
  metal=mix(metal,vec3f(.30,.13,.05),smoothstep(.56,.72,vn(i.p*2.2+61.)));
  metal=mix(metal,mix(vec3f(.34,.09,.02),vec3f(.60,.30,.05),grain),brass*smoothstep(.1,.45,blotch));
  metal=mix(metal,vec3f(.32,.12,.15),smoothstep(.70,.80,vn(i.p*5.3+9.))*.8*(1.-brass));
  metal=mix(metal,vec3f(.50,.48,.36),smoothstep(.66,.82,grain)*mix(.7,.3,brass));
  metal=mix(metal,vec3f(.36,.33,.22),smoothstep(.45,.95,N.y)*.45);
  alb=mix(alb,metal*(.7+.6*smoothstep(.2,.8,grain)),alloy);
  cav=mix(cav,mix(.7,1.,grain),alloy);
  gloss=mix(gloss,.04,alloy);
 }
 // Silt on the floor of a hold: pale olive-grey, speckled with flakes and shell.
 let silt=smoothstep(8.2,8.8,m);
 if(silt>.001){
  let fine=vn(i.p*17.+5.)*.5+vn(i.p*41.+13.)*.5;
  var mud=mix(vec3f(.17,.17,.10),vec3f(.31,.29,.18),smoothstep(.3,.7,vn(i.p*1.3+31.)));
  mud=mix(mud,vec3f(.21,.11,.05),smoothstep(.62,.76,vn(i.p*2.9+2.))*.7);
  mud=mix(mud,vec3f(.52,.50,.40),smoothstep(.72,.86,fine)*.6);
  alb=mix(alb,mud*(.6+.8*smoothstep(.2,.8,fine)),silt);
  cav=mix(cav,mix(.7,1.,fine),silt);
  gloss=mix(gloss,.0,silt);
 }
${
  look.tone
    ? ` // A deep wreck in natural light: no purple, and no pale tops.
 let lum=dot(alb,vec3f(.3,.55,.15));
 alb=mix(alb,(min(lum,.1)+max(lum-.1,0.)*.18)*vec3f(${look.tone.map(wgslNum).join(",")}),ship*.86);
`
    : ""
}${
      look.flag
        ? ` // A flag's cloth, long in the sea: stripes and field dulled by a film of growth.
 if(m>9.5&&m<12.5){
  var film=.8+.4*vn(i.p*9.);
  film*=.55+.75*smoothstep(.3,.75,vn(i.p*2.6+5.));
  let worn=smoothstep(.55,.75,vn(i.p*7.+13.));
  alb=select(select(vec3f(.009,.011,.009),vec3f(.052,.075,.055),m<10.5),mix(vec3f(.010,.015,.018),vec3f(.028,.040,.030),worn),m>11.5)*film;
  cav=1.;gloss=0.;n=N;
 }
`
        : ""
    }${
      look.paint
        ? ` // Painted steel long under water, pale, chipped and filmed over; and fine pale silt.
 if(m>12.5&&m<14.5){
  let soft=vn(i.p*2.3+7.);let fine=vn(i.p*19.+3.)*.5+vn(i.p*47.+11.)*.5;
  if(m<13.5){
   var c=mix(vec3f(.27,.37,.31),vec3f(.40,.47,.39),smoothstep(.35,.65,soft));
   c=mix(c,vec3f(.17,.19,.12),smoothstep(.62,.74,vn(i.p*4.7+19.))*.55);
   c=mix(c,vec3f(.27,.09,.045),smoothstep(.70,.76,vn(i.p*3.4+41.)*.7+fine*.3));
   c=mix(c,vec3f(.56,.56,.46),smoothstep(.70,.80,vn(i.p*13.+5.))*.6);
   alb=c*(.82+.36*fine);
  }else{
   alb=mix(vec3f(.36,.40,.31),vec3f(.44,.47,.37),soft)*(.9+.2*fine);
   alb=mix(alb,vec3f(.22,.12,.07),smoothstep(.80,.86,vn(i.p*9.+57.))*.7);
  }
  cav=mix(.82,1.,fine);gloss=0.;
 }
`
        : ""
    } // Old painted porcelain, cream and faded pink: only the Coolidge's Lady. Chipped, and silted where it faces up.
 if(m>14.5){
  let fine=vn(i.p*23.+19.)*.5+vn(i.p*61.+7.)*.5;
  var paint=select(vec3f(.52,.45,.30),vec3f(.34,.13,.11),m>15.5);
  paint=mix(paint,vec3f(.40,.26,.08),smoothstep(.56,.76,vn(i.p*7.+3.))*.55);
  paint=mix(paint,vec3f(.09,.065,.04),smoothstep(.73,.8,vn(i.p*19.+41.))*.6);
  paint=mix(paint,vec3f(.17,.165,.09),smoothstep(.2,.8,N.y)*.7+smoothstep(.55,.85,vn(i.p*3.5+9.))*.28);
  alb=paint*(.86+.24*fine);cav=mix(.75,1.,fine);gloss=.18;
 } // Inside the ship it is dark: what little of the sky reaches in was baked into the vertex.
 let inside=max(min(1.,ship*12.)*(1.-smoothstep(${isSoft ? ".06,.72" : isAlgae ? ".02,.85" : ".10,.55"},i.l.x)),(1.-ship)*clamp(-i.h.z,0.,1.));
 // Undersides and downward-facing inner rims read nearly black against the bright water on overgrown wrecks (softer on algae/Channel wrecks).
 let underDark=ship*ov*${tinted ? "0." : isAlgae ? ".09" : ".25"}*smoothstep(.0,-.65,N.y)*(1.-inside);
 // Sand in the bottom of a hold has only the little light baked for it taken away by the day it sees, not by the
 // plating overhead as the steel round it has: without this it shows through a hatch as a pale band.
 alb*=1.-.6*inside*(1.-ship);
 // Plating that does not face the sky still gets the light the sand throws back up (less on overgrown undersides).
 alb*=1.+ship*mix(.9,.35,ov)*clamp(.6-n.y,0.,1.2)*(1.-inside)*(1.-underDark);
 alb*=1.-underDark;
 // The dark takes light from the surface, and from the last metres of water before it, which are inside the ship too
 // and have no light to fill in. The water between the diver and the ship still does, so far off the dark fades.
 // Close to, most of that way lies inside the hull, so a hold reads nearly black beside the open water. Farther
 // off that would cut hard black shapes into the murk, so it is gone by 17 m.
 let torch=g.misc.x*cone(normalize(i.p-g.lamp.xyz))*exp(-.2*distance(i.p,g.lamp.xyz));
 let dark=inside*(1.-torch);
 // The steel in there still gets the light that the water throws in from the openings, from one side and a little
 // from above: enough to read its rust and lumps by, far less than outside.
 let glim=ship*inside*ov;let fill=normalize(vec3f(.62,.45,.64));
 let lean=1.+glim*2.2*(dot(n,fill)-dot(N,fill));
 let cargoFill=1.+cargo*0.75*(.55+.45*max(N.y,0.));
 let glow=alb*down(i.p.y)*g.ambCol.rgb*glim*clamp(lean,.3,1.9)*mix(.45,1.,cav)*.95*cargoFill;let away=(i.p-g.cam.xyz)/max(d,.001);
${
  isSoft
    ? `// The steel inside is rusted, lumpy and furred, never a smooth wall.
 let within=ship*inside;
 if(within>0.){
  let rusty=smoothstep(.36,.66,vn(i.p*1.1+61.)*.6+vn(i.p*3.7)*.4);
  let fur=smoothstep(.50,.72,vn(i.p*2.3+19.)*.65+vn(i.p*8.)*.35);
  var wall=mix(alb,vec3f(.21,.085,.030),rusty*.8);
  wall=mix(wall,vec3f(.10,.125,.052),fur*.7)*(.45+1.1*vn(i.p*.8+33.))*(.6+.8*vn(i.p*17.));
  alb=mix(alb,wall,within);
  let q=i.p*3.3;let q2=i.p*9.;
  let lumps=vec3f(vn(q+11.),vn(q+23.),vn(q+37.))-.5+(vec3f(vn(q2+43.),vn(q2+53.),vn(q2+67.))-.5)*.6;
  n=normalize(n+lumps*1.9*within*(1.-smoothstep(12.,22.,d)));
 }
 `
    : ""
}${
      tinted
        ? ` // The crust is dark blue-green, yellow-green where it faces the surface, and the hull's underside stands in its
 // own shade, darker than the water behind it, so that the ship's outline reads from far off.
 alb*=mix(vec3f(1.),mix(vec3f(.28,.5,.52),vec3f(.44,.66,.36),smoothstep(.45,.9,N.y)),ship);
 let shade=mix(1.,mix(.3,1.,smoothstep(-.3,.6,N.y)),ship);
 var surf=(surfLit(alb,i.p,n,i.l.x,i.l.y,cav,gloss)*(1.-.78*dark)+glow)*shade*exp(-beam()*d);
 // Close to, the crust keeps its own olive and tan instead of turning the colour of the water; far off it does not.
 // Only the surface is tinted, not the water before it, which would turn a far hull pale pink.
 let w=vec3f(.25,.6,.15);let own=dot(surf,w)*mix(vec3f(1.),alb/max(dot(alb,w),.001),.8);
 // A hull this size keeps a little of the day's scatter out of the water round it, so that its outline reads.
 let lee=${LEE};
 var col=mix(surf,own,ship*.8*smoothstep(.04,.45,exp(-beam().y*d)))+water(away)*(1.-exp(-beam()*max(d-9.*dark,0.)))*(1.-.72*dark*(1.-smoothstep(11.,17.,d)))*lee;
`
        : ` var col=(surfLit(alb,i.p,n,i.l.x,i.l.y,cav,gloss)*(1.-${isSoft ? ".80" : isAlgae ? ".38" : ".78"}*dark)+glow)*exp(-beam()*d)+water(away)*(1.-exp(-beam()*max(d-${isSoft ? "30." : isAlgae ? "2." : "9."}*dark,0.)))*(1.-${isSoft ? ".90" : isAlgae ? ".32" : ".72"}*dark*(1.-smoothstep(${isSoft ? "40.,60." : "11.,17."},d)))${isSoft ? "*(1.-.45*ship*smoothstep(4.,13.,d)*(1.-smoothstep(28.,50.,d)))" : ""};
 // Close to, the crust keeps its own olive and tan instead of turning the colour of the water; far off it does not.
 let w=vec3f(.25,.6,.15);let own=dot(col,w)*mix(vec3f(1.),alb/max(dot(alb,w),.001),.8);
 col=mix(col,own,ship*${isAlgae ? ".3" : ".8"}*smoothstep(.04,.45,exp(-beam().y*d)));
`
    } // where one could see as far as the ground is made, it goes into the water
 if(g.fwd.w*1.25+8.>${REACH}.){col=mix(col,water(away),smoothstep(${REACH - 16}.,${REACH - 2}.,distance(i.p.xz,g.cam.xz)));}
 return vec4f(col,1.);}
`
      .replaceAll("TURF_LAYER", `${LAYERS.indexOf("turf")}`)
      .replaceAll("TURF_PER", per(TILES.turf.size))
      .replaceAll("RUST_LAYER", `${LAYERS.indexOf("rust")}`)
      .replaceAll("RUST_PER", per(TILES.rust.size))
      .replaceAll("CORALLINE_LAYER", `${LAYERS.indexOf("coralline")}`)
      .replaceAll("CORALLINE_PER", per(TILES.coralline.size))
      .replaceAll("BARNACLE_LAYER", `${LAYERS.indexOf("barnacles")}`)
      .replaceAll("BARNACLE_PER", per(TILES.barnacles.size))
      .replaceAll("OYSTER_LAYER", `${LAYERS.indexOf("oysters")}`)
      .replaceAll("OYSTER_PER", per(TILES.oysters.size))
      .replaceAll("SAND_LAYER", `${SAND}`)
      .replaceAll("SAND_PER", per(TILES.sand.size))
      .replaceAll("ROCK_LAYER", `${ROCK}`)
      .replaceAll("ROCK_PER", per(TILES.rock.size))
  );
};
