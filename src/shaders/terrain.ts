// Terrain render shader: bare rock and sand from the painted materials, with the site's growth over the rock.
import { COMMON } from "./common";
import type { SurfaceChoice } from "../materials/presets";
import { LAYERS, TILES } from "./materials";
import { surfaceWgsl } from "./surfaces";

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
  /*wgsl*/ `
struct O{@builtin(position)c:vec4f,@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f};
@vertex fn vs(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f)->O{return O(g.vp*vec4f(p,1.),p,n,l);}
@fragment fn fs(i:O)->@location(0)vec4f{
 let d=distance(i.p,g.cam.xyz);let N=normalize(i.n);
${plating ? PLATING : REEF}
 // Close to, the crevices are dark. Far off, where the mipmaps have averaged them away, they would only dull the
 // whole reef, so they fade out and broad pale and dark patches take their place.
 let far=smoothstep(5.,16.,d);let cav=mix(s.ao,1.,.7*far);
 let alb=s.c*mix(.62,1.,cav)*mix(1.,.55+1.25*smoothstep(.25,.75,vn(i.p*.75+40.)),far*rocky);
 return vec4f(fog(surfLit(alb,i.p,n,i.l.x,i.l.y,cav,gloss),i.p),1.);}
`;

// Terrain where rock, sand and wreck meet. The length of the normal says which a vertex is: 1, 2 or 3.
export const TERR_LAYERED =
  COMMON +
  /*wgsl*/ `
struct O{@builtin(position)c:vec4f,@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f,@location(3)h:vec3f};
@vertex fn vs(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f,@location(3)h:vec3f)->O{return O(g.vp*vec4f(p,1.),p,n,l,h);}
fn hgt(p:vec3f)->f32{return fbm(p*2.2)*.26+vn(p*7.)*.07+vn(p*19.)*.03;}
@fragment fn fs(i:O)->@location(0)vec4f{
 let d=distance(i.p,g.cam.xyz);let m=length(i.n);var n=i.n/m;let e=.02;let h=hgt(i.p);
 let sandy=clamp(1.-abs(m-2.),0.,1.);let ship=clamp(m-2.,0.,1.);
 let gr=vec3f(hgt(i.p+vec3f(e,0,0))-h,hgt(i.p+vec3f(0,e,0))-h,hgt(i.p+vec3f(0,0,e))-h)/e;
 let rip=cos(i.p.x*7.+4.*vn(i.p*.8)+i.p.z*1.5)*.11;
 n=normalize(n-(gr-n*dot(gr,n))*1.2*exp(-d*.05)*(1.-sandy*.85)+vec3f(1.,0.,.2)*rip*sandy*exp(-d*.12));
 let a=fbm(i.p*.9);let b=fbm(i.p*2.3+20.);let c=vn(i.p*6.);
 // black volcanic sand with pale grit and pebbles
 var sand=vec3f(.155,.140,.125)*(.75+.4*c)*(.8+.4*a);
 sand=mix(sand,vec3f(.46,.42,.36),smoothstep(.72,.80,vn(i.p*13.))*.55);
 sand=mix(sand,vec3f(.07,.065,.06),smoothstep(.45,.65,vn(i.p*4.3+5.))*.6);
 // bare reef rock
 var rock=mix(vec3f(.16,.13,.10),vec3f(.36,.31,.24),a);
 rock=mix(rock,vec3f(.40,.11,.23),smoothstep(.55,.68,b)*.7);
 rock*=.45+.5*c+.4*vn(i.p*27.);
 // The hull: the one place to put a surface material. ship says this is hull, i.h is where on the ship (m aft
 // of the bow, to starboard, above the keel) and edge is 1 on a plate edge, falling to 0 a metre or two away.
 // For now a plain muted colour, warmer than it should look because the water takes the red out.
 let edge=clamp(m-3.,0.,1.);
 var crust=mix(vec3f(.052,.052,.018),vec3f(.130,.055,.020),smoothstep(.40,.62,fbm(i.p*.55+11.)));  // dark olive to rust
 crust=mix(crust,vec3f(.070,.085,.038),smoothstep(.45,.75,vn(i.p*.9+40.))*.7);                     // green growth
 crust=mix(crust,vec3f(.36,.30,.19),smoothstep(.60,.70,fbm(i.p*1.35+3.))*.85);                    // irregular pale patches
 crust=mix(crust,vec3f(.28,.21,.10),edge*smoothstep(.35,.7,vn(i.p*2.4+19.)));                     // paler edges
 crust*=(.65+.35*c+.25*vn(i.p*27.))*(.65+.7*smoothstep(-.25,.25,h));
 // Plating that does not face the sky still gets the light the sand throws back up.
 crust*=1.+1.3*clamp(.6-n.y,0.,1.2);
 let alb=mix(mix(rock,sand,sandy),crust,ship);
 var col=fog(lit(alb,i.p,n,i.l.x,i.l.y,.1,.02*ship),i.p);
 // Close to, the crust keeps its own olive and tan instead of turning the colour of the water; far off it does not.
 let lum=vec3f(.25,.6,.15);let own=dot(col,lum)*mix(vec3f(1.),alb/max(dot(alb,lum),.001),.92);
 col=mix(col,own,ship*.9*smoothstep(.04,.45,exp(-beam().y*d)));
 return vec4f(col,1.);}
`;
