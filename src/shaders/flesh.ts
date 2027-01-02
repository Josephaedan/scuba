// The light on living tissue, shared by the soft coral and reef growth shaders.
import { NATURAL_FLESH } from "./natural";

export const flesh = (natural = false) => /*wgsl*/ `
// Looking closely, growth that stands between the eye and what it looks at is not drawn, nor any the eye would be
// inside. The place looked at is in the w's of rt, up and mouth; vel.w is how far the view is open, 0 to 1, less
// than 0 when no animal is looked at.
fn inTheWay(p:vec3f)->bool{let open=abs(g.vel.w);if(open<=0.){return false;}
 let to=vec3f(g.rt.w,g.up.w,g.mouth.w)-g.cam.xyz;let L=length(to);let v=p-g.cam.xyz;let along=dot(v,to)/L;
 if(along<L*.65*open){return true;}
 // a narrow way through to an animal, half as wide as the view there
 let wide=L*length(g.up.xyz);
 return g.vel.w>0.&&along<L-max(wide*.25,.01)&&length(v-to*(along/L))<wide*.65*open*along/L;}
// Where rock stands between the torch and a corner of the growth, 0 to 1. Marched at the corners, not at every
// pixel of the many layers, and only where the torch's cone reaches.
fn torchReach(p:vec3f,n:vec3f)->f32{let v=g.lamp.xyz-p;let d=length(v);
 if(g.misc.x*cone(-v/max(d,.001))<=.001||d>13.){return 1.;}
 return lampShadow(p+n*.25,8,.7);}
// Light on thin, watery tissue: it wraps round, and it glows when lit from behind.
// "torch" is torchReach at the corners.
fn flesh(${natural ? "alb0" : "alb"}:vec3f,p:vec3f,${natural ? "n0" : "n"}:vec3f,V:vec3f,${natural ? "ao0" : "ao"}:f32,sh:f32,caus:f32,${natural ? "glow0" : "glow"}:f32,wet:f32,torch:f32)->vec3f{
${
  natural
    ? ` ${NATURAL_FLESH}
 let prNear=1.-smoothstep(3.,8.,distance(p,g.cam.xyz));
 var n=n0;var alb=alb1;
 if(prNear>0.){let q=p*140.;let b=vec3f(vn(q),vn(q+19.),vn(q+43.))-.5;let q2=p*420.;
  n=normalize(n0+(b*.9+(vec3f(vn(q2),vn(q2+7.),vn(q2+13.))-.5)*.55)*prNear);
  let m=vn(p*38.)*.6+vn(p*95.+5.)*.4;
  alb=alb1*(1.+(m-.5)*.70*prNear);
  alb=mix(alb,alb*1.45+vec3f(.045),smoothstep(.74,.86,vn(p*260.+3.))*.50*prNear);}
 let prThin=pow(1.-clamp(dot(n,V),0.,1.),2.);\n`
    : ""
} let L=down(p.y);let nl=max((dot(n,g.sun.xyz)+.55)/1.55,0.);
 var c=alb*L*(((.3+.2*n.y)*ao*ao+.07)*.66*g.ambCol.rgb+1.75*nl*sh*caus*(.35+.65*ao)*g.sunCol.rgb);
 c+=alb*L*glow*ao*(g.sunCol.rgb*(.55*pow(max(dot(-V,g.sun.xyz),0.),3.)+.18*max(dot(-n,g.sun.xyz),0.))+g.ambCol.rgb*.12);
 c+=L*g.sunCol.rgb*wet*pow(max(dot(n,normalize(V+g.sun.xyz)),0.),24.)*sh;
${natural ? " c+=(alb+.03)*L*edge_*(g.sunCol.rgb*sh+g.ambCol.rgb*.6);\n c+=alb*L*glow*vec3f(1.22,.94,.80)*g.sunCol.rgb*(.28*prThin+.50*pow(max(dot(-V,g.sun.xyz),0.),2.)*(.4+prThin))+alb*L*prThin*g.ambCol.rgb*.20*glow;\n" : ""} let lv=g.lamp.xyz-p;let ld=length(lv);let l=lv/max(ld,.001);let k=cone(-l)*g.misc.x*torch;
 if(k>.001){let tp=g.rayCol.w;let night=clamp((tp-1.)/3.,0.,1.);let fade=mix(1.,smoothstep(13.,6.5,ld),night);
  let fall=tp*fade*2.3/(1.+.05*ld*ld)*smoothstep(-.3,1.8,ld)*exp(-beam()*ld*.5);
  var E=vec3f(1.,.97,.90)*k*(.2+.8*max((dot(n,l)+.35)/1.35,0.))*(.4+.6*ao)*fall;
  if(tp>1.01){let X=E*g.misc.y;let over=max(X-.45,vec3f(0.));E=(min(X,vec3f(.45))+over/(1.+1.35*over))/g.misc.y;}
  c+=alb*E;
  c+=alb*glow*k*.22*fall/(1.+.25*night)+vec3f(wet*k*pow(max(dot(n,normalize(l+V)),0.),32.)*.35*tp*fade/(1.+.08*ld*ld));}
 return c;}
`;
