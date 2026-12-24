// Terrain render shader: bare rock and sand from the painted materials, with the site's growth over the rock.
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

// Terrain where rock, sand and wreck meet. The length of the normal says which a vertex is: 1, 2, or 3 to 4 from
// the middle of a wreck's plate to its edge. h is where a vertex of the wreck is on the ship: m aft of the bow, to
// starboard and above the keel.
export const terrainLayered = (choice: SurfaceChoice) =>
  COMMON +
  surfaceWgsl(choice) +
  CLOSE_UP +
  SEA_SHAPE +
  /*wgsl*/ `
struct O{@builtin(position)c:vec4f,@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f,@location(3)h:vec3f};
// a point of a seabed tile, which is in the open: its normal's length already says sand or rock, and its light is
// baked as the block's was, so that no edge shows between them. Its points are ten numbers, the last two that light.
@vertex fn vsSea(@builtin(vertex_index)v:u32)->O{let o=v*10u;let q=seaShape(o);let nrm=vec3f(reefV[o+3u],reefV[o+4u],reefV[o+5u]);
 let baseW=1.-smoothstep(.005,.04,length(g.sun.xyz-vec3f(.35012,.88031,.32011)));
 let bakedSh=reefV[o+9u];
 let sh=select(mix(sunShadow(q+normalize(nrm)*.4,g.sun.xyz),bakedSh,baseW),bakedSh,baseW>.999);
 return O(g.vp*vec4f(q,1.),q,nrm,vec2f(reefV[o+8u],sh),vec3f(0.));}
@vertex fn vs(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f,@location(3)h:vec3f)->O{
 let baseW=1.-smoothstep(.005,.04,length(g.sun.xyz-vec3f(.35012,.88031,.32011)));
 let m=length(n);let N=n/max(m,1e-4);
 let occl=select(1.,clamp(l.x*1.4,0.,1.),m>2.5);
 let sh=select(mix(sunShadow(p+N*.4,g.sun.xyz)*occl,l.y,baseW),l.y,baseW>.999);
 return O(g.vp*vec4f(p,1.),p,n,vec2f(l.x,sh),h);}
@fragment fn fs(i:O)->@location(0)vec4f{
 let d=distance(i.p,g.cam.xyz);let m=length(i.n);let N=i.n/m;
 let sandy=clamp(1.-abs(m-2.),0.,1.);let ship=clamp(m-2.,0.,1.);let edge=clamp(m-3.,0.,1.);
 let dx=dpdx(i.p);let dy=dpdy(i.p);
 // Which way this triangle faces on the ship, so that the strakes run along it: across it, up it or through it.
 let f=abs(normalize(cross(dpdx(i.h),dpdy(i.h))+vec3f(1e-7,2e-7,3e-7)));
 var hull=i.h.xz;if(f.x>f.y&&f.x>f.z){hull=i.h.yz;}else if(f.z>f.y){hull=i.h.xy;}
 let px=max(length(dx),length(dy));let cu=closeUp(px);
 let hs=hullSlopes(i.p,N,hull);var s=shipSurface(i.p,N,hull,edge,ship);
 // Old plating: dull olive grey and tan, only a little of its rust showing.
 let lum=dot(s.c,vec3f(.3,.55,.15));
 // Two broad noises, each used twice to save working out more.
 let broad=vn(i.p*.33+51.);let patchy=vn(i.p*.5+12.);
 let tone=mix(vec3f(.86,.88,.66),vec3f(1.24,.96,.68),smoothstep(.35,.65,broad));
 s.c=mix(s.c,lum*tone,.62);
 s.g*=.6;
 // Every size of clump is read from a bent copy of the place: straight from the noise, their edges would run
 // along its grid and across a flat wall in straight lines.
 let bent=sfBend(i.p);
 // Crust stands in low broad lumps, paler on the edges and on what faces up.
 let lump=vn(bent*2.6)*.65+vn(bent*6.5+9.)*.35;
 let up=smoothstep(.45,.95,N.y);
 let pale=smoothstep(.50,.66,lump+.20*edge+.10*smoothstep(.3,.9,N.y))*(.22+.55*max(edge,up));
 s.c=mix(s.c,vec3f(.235,.20,.125),pale*.85);s.h+=.2*pale;
 s.c*=.8+.4*smoothstep(.2,.8,patchy);
 // Where the crust is thin the plating shows through it: the seams between strakes, staggered butts, and here and
 // there the line of a frame behind.
 let strake=floor(hull.y/1.5);
 let across=abs(fract(hull.y/1.5)-.5)*1.5;let butt=abs(fract((hull.x+strake*2.3)/5.4)-.5)*5.4;
 let bare=smoothstep(.34,.60,broad);
 let thin=max(bare,.45)*ship*(1.-smoothstep(18.,30.,d));
 let seam=max(smoothstep(.712,.737,across),smoothstep(2.665,2.690,butt));
 let lip=max(smoothstep(.62,.68,across),smoothstep(2.57,2.64,butt))*(1.-seam);
 let frame=(1.-smoothstep(.07,.2,abs(fract(hull.x/2.2)-.5)*2.2))*smoothstep(.52,.7,patchy);
 var n=normalize(N-(s.g-N*dot(s.g,N))*exp(-d*.035));
 // Turf and crust over most of the steel, in clumps of olive, tan, rust and cream with a fine grain close to.
 // Undersides and deep shade stay smooth.
 let cover=ship*smoothstep(-.55,.05,N.y)*smoothstep(.18,.55,i.l.x)*smoothstep(.40,.54,lump+.12*edge+.06*up);
 // the growth lies thinner along the seams, where the heads stand proud of it
 let rows=(1.-smoothstep(.03,.09,min(abs(across-.685),abs(butt-2.64))))*smoothstep(.30,.55,bare+.25);
 let lies=cover*(1.-.75*rows);
 if(cover>0.){
  let hue=vn(bent*1.9+71.);
  var turf=mix(vec3f(.115,.105,.050),vec3f(.27,.19,.095),smoothstep(.30,.55,hue));
  turf=mix(turf,vec3f(.17,.080,.050),smoothstep(.60,.70,hue)*.7);
  turf=mix(turf,vec3f(.31,.26,.165),smoothstep(.58,.70,lump+.1*edge+.06*up));
  // The grain of the painted turf up close. Further off it is too fine to see, and its mean colour stands in for
  // it, which costs far less.
  let mean=textureSampleLevel(sfC,sfS,vec2f(.5),TURF_LAYER,16.).rgb;
  var grain=mean*mean;
  let near=1.-smoothstep(5.,9.,d);
  if(near>0.){
   let fine=sfOne(TURF_LAYER,i.p,N,TURF_PER,.7,dx,dy);
   grain=mix(grain,fine.c,near);
   n=normalize(n-(fine.g-N*dot(fine.g,N))*.7*lies*near);
  }
  turf*=clamp(.35+dot(grain,vec3f(.3,.55,.15))*5.5,.5,1.7)*(.78+.3*smoothstep(.40,.70,lump));
  s.c=mix(s.c,turf,lies*.86);
 }
 // Seams and rivets last, so that they show through the thinner growth: a row of domed heads a hand's width
 // apart along each side of every seam, and rust weeping along it.
 let show=thin*(1.-.55*lies)*(1.-.5*pale);
 s.c*=1.-show*(.62*seam-.26*lip-.26*frame);
 let beside=max(smoothstep(.60,.73,across),smoothstep(2.55,2.68,butt))*ship;
 if(beside>0.){s.c=mix(s.c,vec3f(.20,.068,.022),smoothstep(.52,.34,patchy+.9*(lump-.5))*beside*.5*(1.-.4*cover));}
 let inRow=abs(across-.655)<abs(butt-2.605);
 // metres from the nearest head, along the row and across it
 let along=(fract(select(hull.y,hull.x,inRow)/.12)-.5)*.12;
 let off=select(butt-2.605,across-.655,inRow);
 let r=length(vec2f(along,off))/.027;
 let rivets=ship*(1.-.35*lies)*mix(.6,1.,bare)*(1.-smoothstep(5.,11.,d));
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
 if(cu>0.){var fine=closeGrain(Surf(alb,0.,vec3f(0.),cav,1.),i.p,px,cu);fine=closeSand(closeCrust(fine,i.p,px,cu*(1.-sandy)),i.p,px,cu*sandy);alb=fine.c;cav=fine.ao;n=normalize(n-(fine.g-n*dot(fine.g,n)));}
 // Inside the ship it is dark: what little of the sky reaches in was baked into the vertex.
 let inside=max(min(1.,ship*12.)*(1.-smoothstep(.10,.55,i.l.x)),(1.-ship)*clamp(-i.h.z,0.,1.));
 // Sand in the bottom of a hold has only the little light baked for it taken away by the day it sees, not by the
 // plating overhead as the steel round it has: without this it shows through a hatch as a pale band.
 alb*=1.-.6*inside*(1.-ship);
 // Plating that does not face the sky still gets the light the sand throws back up.
 alb*=1.+ship*.9*clamp(.6-n.y,0.,1.2)*(1.-inside);
 // The dark takes light from the surface, and from the last metres of water before it, which are inside the ship too
 // and have no light to fill in. The water between the diver and the ship still does, so far off the dark fades.
 // Close to, most of that way lies inside the hull, so a hold reads nearly black beside the open water. Farther
 // off that would cut hard black shapes into the murk, so it is gone by 17 m.
 let torch=g.misc.x*cone(normalize(i.p-g.lamp.xyz))*exp(-.2*distance(i.p,g.lamp.xyz));
 let dark=inside*(1.-torch);let away=(i.p-g.cam.xyz)/max(d,.001);
 var col=surfLit(alb,i.p,n,i.l.x,i.l.y,cav,gloss)*(1.-.78*dark)*exp(-beam()*d)+water(away)*(1.-exp(-beam()*max(d-9.*dark,0.)))*(1.-.72*dark*(1.-smoothstep(11.,17.,d)));
 // Close to, the crust keeps its own olive and tan instead of turning the colour of the water; far off it does not.
 let w=vec3f(.25,.6,.15);let own=dot(col,w)*mix(vec3f(1.),alb/max(dot(alb,w),.001),.8);
 col=mix(col,own,ship*.8*smoothstep(.04,.45,exp(-beam().y*d)));
 // where one could see as far as the ground is made, it goes into the water
 if(g.fwd.w*1.25+8.>${REACH}.){col=mix(col,water(away),smoothstep(${REACH - 16}.,${REACH - 2}.,distance(i.p.xz,g.cam.xz)));}
 return vec4f(col,1.);}
`
    .replaceAll("TURF_LAYER", `${LAYERS.indexOf("turf")}`)
    .replaceAll("TURF_PER", per(TILES.turf.size))
    .replaceAll("SAND_LAYER", `${SAND}`)
    .replaceAll("SAND_PER", per(TILES.sand.size))
    .replaceAll("ROCK_LAYER", `${ROCK}`)
    .replaceAll("ROCK_PER", per(TILES.rock.size));
