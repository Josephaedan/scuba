// The light on living tissue, shared by the soft coral and reef growth shaders.
export const FLESH = /*wgsl*/ `
// Light on thin, watery tissue: it wraps round, and it glows when lit from behind.
// The torch is by the eye, so what the eye sees the torch sees: no torch shadow is marched, which would cost
// far more than everything else here.
fn flesh(alb:vec3f,p:vec3f,n:vec3f,V:vec3f,ao:f32,sh:f32,caus:f32,glow:f32,wet:f32)->vec3f{
 let L=down(p.y);let nl=max((dot(n,g.sun.xyz)+.55)/1.55,0.);
 var c=alb*L*(((.3+.2*n.y)*ao*ao+.07)*.66*g.ambCol.rgb+1.75*nl*sh*caus*(.35+.65*ao)*g.sunCol.rgb);
 c+=alb*L*glow*ao*(g.sunCol.rgb*(.55*pow(max(dot(-V,g.sun.xyz),0.),3.)+.18*max(dot(-n,g.sun.xyz),0.))+g.ambCol.rgb*.12);
 c+=L*g.sunCol.rgb*wet*pow(max(dot(n,normalize(V+g.sun.xyz)),0.),24.)*sh;
 let lv=g.lamp.xyz-p;let ld=length(lv);let l=lv/max(ld,.001);let k=cone(-l)*g.misc.x;
 if(k>.001){let fall=2.3/(1.+.05*ld*ld)*smoothstep(-.3,1.8,ld)*exp(-beam()*ld*.5);
  c+=alb*vec3f(1.,.97,.90)*k*(.2+.8*max((dot(n,l)+.35)/1.35,0.))*(.4+.6*ao)*fall;
  c+=alb*glow*k*.22*fall+vec3f(wet*k*pow(max(dot(n,normalize(l+V)),0.),32.)*.35/(1.+.08*ld*ld));}
 return c;}
`;
