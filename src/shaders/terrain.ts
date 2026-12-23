// Terrain render shader: bare rock and sand from the painted materials, with the site's growth over the rock.
import { COMMON } from "./common";
import type { SurfaceChoice } from "../materials/presets";
import { LAYERS, TILES } from "./materials";
import { surfaceWgsl } from "./surfaces";
import { DETAIL, REACH } from "./detail";

const ROCK = LAYERS.indexOf("rock"),
  SAND = LAYERS.indexOf("sand");
const per = (metres: number) => (1 / metres).toFixed(5);

/** What the surface of the reef is made of, at a fragment. */
const REEF = /*wgsl*/ `
 let dx=dpdx(i.p);let dy=dpdy(i.p);let V=(g.cam.xyz-i.p)/max(d,.001);
 let near=1.-smoothstep(3.5,9.,d);
 // a slow bend of the coordinates, so that no tile lies on a straight grid
 var p=i.p+(vec3f(vn(i.p*.8),vn(i.p*.8+31.7),vn(i.p*.8+73.1))-.5)*.45;
 let flatness=smoothstep(.72,.92,N.y)*smoothstep(-21.,-26.,i.p.y+3.*vn(i.p*.4));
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
  if(near>0.){ // finer grain at arm's length
   let fine=sfTri(${ROCK},p.yzx,N.yzx,${per(0.29)},.9,dx.yzx,dy.yzx);
   s.g+=fine.g.zxy*.75*near;s.c*=mix(1.,clamp(dot(fine.c,vec3f(.3,.55,.15))*6.5,.45,1.7),.6*near);s.ao*=mix(1.,fine.ao,.5*near);}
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
 let rip=cos(i.p.z*9.+4.*vn(i.p*.8)+i.p.x*2.)*.10;
 var n=normalize(N-(s.g-N*dot(s.g,N))*exp(-d*.035)+vec3f(.2,0.,1.)*rip*sandy*exp(-d*.12));
 let rocky=1.-sandy;let gloss=.05*rocky;
`;

/** A test surface: all of the ground drawn as ship plating, with a rail's worth of edge every 2.4 m. */
const PLATING = /*wgsl*/ `
 let flatUp=abs(N.y)>.7;
 let hull=vec2f(select(select(i.p.x,i.p.z,abs(N.x)>abs(N.z)),i.p.x,flatUp),select(i.p.y,i.p.z,flatUp));
 let edge=smoothstep(.90,.99,abs(cos(hull.y*1.3)));
 let s=shipSurface(i.p,N,hull,edge);
 let n=normalize(N-(s.g-N*dot(s.g,N))*exp(-d*.035));
 let rocky=1.;let gloss=.03;
`;

export const terrainShader = (choice: SurfaceChoice, plating = false) =>
  COMMON +
  surfaceWgsl(choice) +
  DETAIL +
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
 let line=crackAt(i.b.xyz)*i.b.w;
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
