// The ground seen through the magnified view. Its painted tiles have a texel every 2 mm, which close to shows as
// smears and steps, so the places they are read from are broken up and a finer grain is laid over them. All of it
// comes in only where a pixel covers less than half a millimetre, which swimming does not bring the rock to.
// A shader that includes this also includes COMMON and SURFACES first (for vn and Surf).

export const CLOSE_UP = /*wgsl*/ `
/* 0 in the ordinary view, 1 when a pixel is a fifth of a millimetre or less; px: what a pixel covers, m */
fn closeUp(px:f32)->f32{return 1.-smoothstep(.00022,.00055,px);}
fn closeNoise(p:vec3f)->vec3f{return vec3f(vn(p),vn(p+19.3),vn(p+43.7))-.5;}
/* where to read the tiles, so that no edge in them runs straight or in steps: a jitter of a texel or so */
fn closeWarp(p:vec3f,w:f32)->vec3f{if(w<=0.){return p;}
 return p+(closeNoise(p*330.)*.0028+closeNoise(p*900.)*.0012)*w;}
/* the noise's lattice is turned, or its grains would stand in rows */
const TILT=mat3x3f(.36,.48,-.8,-.8,.6,0.,.48,.64,.6);
/* grit and pits from half a centimetre down to under a millimetre, each size gone before it is finer than a pixel */
fn closeHeight(p:vec3f,f:vec3f)->f32{return .45*f.x*vn(TILT*p*170.+2.)+.33*f.y*vn(p.zxy*TILT*420.+7.)+.22*f.z*vn(TILT*p.yzx*1050.+11.);}
fn closeGrain(start:Surf,p:vec3f,px:f32,w:f32)->Surf{var s=start;if(w<=0.){return s;}
 let f=vec3f(1.)-smoothstep(vec3f(.25),vec3f(.8),px*vec3f(170.,420.,1050.));
 const E=.0004;let h=closeHeight(p,f);
 let slope=vec3f(closeHeight(p+vec3f(E,0.,0.),f)-h,closeHeight(p+vec3f(0.,E,0.),f)-h,closeHeight(p+vec3f(0.,0.,E),f)-h)/E;
 let grain=h-.5*dot(f,vec3f(.45,.33,.22));
 s.g+=slope*.0034*w;
 // grains light and dark against one another
 s.c*=max(1.+grain*2.6*w,.15);
 // pale grit and chips of shell caught in it, small dark holes, and fuzz of turf in patches
 let grit=smoothstep(.70,.80,vn(TILT*p*480.+5.))*f.y;let hole=smoothstep(.73,.86,vn(TILT*p.zxy*390.+31.))*f.y;
 let fuzz=smoothstep(.48,.66,vn(p*38.+13.));
 s.c=mix(s.c,s.c*1.4+vec3f(.13,.11,.08),grit*.5*w);
 s.c*=1.-.45*hole*w;
 s.c=mix(s.c,s.c*mix(vec3f(1.5,.6,.45),vec3f(.75,1.05,.5),smoothstep(.4,.6,vn(p*21.))),fuzz*smoothstep(.45,.75,vn(p*300.+71.))*.8*w);
 s.ao*=1.-.25*hole*w;
 return s;}
`;
