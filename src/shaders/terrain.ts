// Terrain render shader.
import { COMMON } from "./common";

export const TERR =
  COMMON +
  /*wgsl*/ `
struct O{@builtin(position)c:vec4f,@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f};
@vertex fn vs(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f)->O{return O(g.vp*vec4f(p,1.),p,n,l);}
fn hgt(p:vec3f)->f32{return fbm(p*2.2)*.30+vn(vec3f(p.x*.8,p.y*5.5+1.5*vn(p*.9),p.z*.8))*.11+vn(p*11.)*.045+vn(p*31.)*.014;}
@fragment fn fs(i:O)->@location(0)vec4f{
 let d=distance(i.p,g.cam.xyz);var n=normalize(i.n);let e=.02;let h=hgt(i.p);
 let flatness=smoothstep(.72,.92,n.y)*smoothstep(-21.,-26.,i.p.y+3.*vn(i.p*.4));
 let gr=vec3f(hgt(i.p+vec3f(e,0,0))-h,hgt(i.p+vec3f(0,e,0))-h,hgt(i.p+vec3f(0,0,e))-h)/e;
 let rip=cos(i.p.z*9.+4.*vn(i.p*.8)+i.p.x*2.)*.10;
 n=normalize(n-(gr-n*dot(gr,n))*1.15*exp(-d*.05)*(1.-flatness*.85)+vec3f(.2,0.,1.)*rip*flatness*exp(-d*.12));
 let a=fbm(i.p*.9);let b=fbm(i.p*2.3+20.);let c=vn(i.p*6.);
 var rock=mix(vec3f(.16,.13,.10),vec3f(.38,.33,.26),a);
 rock=mix(rock,vec3f(.42,.10,.24),smoothstep(.55,.68,b)*.75);              // coralline algae
 rock=mix(rock,vec3f(.62,.22,.05),smoothstep(.63,.72,fbm(i.p*1.7+50.))*.8);  // encrusting sponge
 rock=mix(rock,vec3f(.30,.10,.42),smoothstep(.60,.70,fbm(i.p*1.3+90.))*.8);  // purple soft-coral carpet
 rock=mix(rock,vec3f(.17,.21,.07),smoothstep(.5,.95,n.y)*smoothstep(-24.,-7.,i.p.y)*.65);let m1=vn(i.p*4.7);let m2=vn(i.p*7.3+40.);let m3=vn(i.p*3.1+80.);
 rock=mix(rock,vec3f(.40,.31,.12),smoothstep(.60,.70,m1)*.8);rock=mix(rock,vec3f(.13,.17,.08),smoothstep(.55,.68,m2)*.8);
 rock=mix(rock,vec3f(.20,.27,.34),smoothstep(.66,.74,m3)*.75);rock=mix(rock,vec3f(.62,.56,.42),smoothstep(.74,.80,vn(i.p*9.+11.))*.7);
 rock*=(.3+.35*c+.45*vn(i.p*27.))*(1.+.55*(vn(i.p*64.)-.5)*exp(-d*.12))*(.35+1.5*smoothstep(.09,.24,h));
 let sand=vec3f(.60,.53,.40)*(.82+.25*c)*(.85+.3*a);
 return vec4f(fog(lit(mix(rock,sand,flatness),i.p,n,i.l.x,i.l.y,.1,0.),i.p),1.);}
`;

// Terrain where rock, sand and wreck meet. The length of the normal says which a vertex is: 1, 2 or 3.
export const TERR_LAYERED =
  COMMON +
  /*wgsl*/ `
struct O{@builtin(position)c:vec4f,@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f};
@vertex fn vs(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)l:vec2f)->O{return O(g.vp*vec4f(p,1.),p,n,l);}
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
 // A wreck long under water: hardly any bare rust, but a muted felt of olive, tan and grey-green, pale lumps of
 // it thickest along the edges and rails.
 let edge=clamp(m-3.,0.,1.);
 // The water takes the red out, so these are warmer than the colours they are meant to be seen as.
 var crust=mix(vec3f(.085,.062,.020),vec3f(.225,.135,.048),smoothstep(-.35,.45,fbm(i.p*.55+11.)));  // olive to tan
 crust=mix(crust,vec3f(.125,.115,.065),smoothstep(.00,.45,vn(i.p*.9+40.))*.85);                     // grey-green
 crust=mix(crust,vec3f(.17,.062,.025),smoothstep(.42,.62,vn(i.p*2.6+31.))*.35);                      // a little rust
 crust=mix(crust,vec3f(.045,.040,.020),smoothstep(.10,.50,vn(i.p*1.9+63.))*.7);                     // dark felt
 // seams where the plates were riveted
 let seam=max(smoothstep(.95,.995,abs(cos(i.p.y*2.1))),smoothstep(.97,.998,abs(cos(i.p.z*.9))));
 crust*=1.-.35*seam;
 crust=mix(crust,vec3f(.24,.075,.10),smoothstep(.45,.65,vn(i.p*1.1))*.3);                           // coralline algae
 crust=mix(crust,vec3f(.40,.15,.03),smoothstep(.55,.70,vn(i.p*1.7+50.))*.3);                       // sponge
 crust=mix(crust,vec3f(.46,.36,.17),smoothstep(.50,.68,vn(i.p*3.7+3.))*.55);                        // pale growth
 crust=mix(crust,vec3f(.66,.50,.26),edge*smoothstep(-.35,.25,vn(i.p*2.4+19.)+.5*vn(i.p*6.)));       // cream crust
 crust=mix(crust,vec3f(.62,.50,.30),smoothstep(.62,.74,vn(i.p*8.+11.))*.55);                        // shell and grit
 crust*=(.45+.5*c+.4*vn(i.p*27.))*(1.+.5*(vn(i.p*64.)-.5)*exp(-d*.12))*(.4+1.4*smoothstep(-.25,.25,h));
 let alb=mix(mix(rock,sand,sandy),crust,ship);
 var col=fog(lit(alb,i.p,n,i.l.x,i.l.y,.1,.02*ship),i.p);
 // Close to, the crust keeps its own olive and tan instead of turning the colour of the water; far off it does not.
 let lum=vec3f(.25,.6,.15);let own=dot(col,lum)*mix(vec3f(1.),alb/max(dot(alb,lum),.001),.75);
 col=mix(col,own,ship*.75*smoothstep(.04,.45,exp(-beam().y*d)));
 return vec4f(col,1.);}
`;
