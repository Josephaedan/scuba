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
