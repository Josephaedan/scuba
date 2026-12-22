// Coral and growth render shader.
import { COMMON } from "./common";

export const CORAL =
  COMMON +
  /*wgsl*/ `
struct O{@builtin(position)c:vec4f,@location(0)p:vec3f,@location(1)n:vec3f,@location(2)t:f32,@location(3)col:vec3f,@location(4)l:vec2f};
@vertex fn vs(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)tf:vec2f,@location(3)ps:vec4f,@location(4)uy:vec4f,@location(5)cs:vec4f,@location(6)l:vec2f)->O{
 let U=uy.xyz;let a=normalize(cross(U,select(vec3f(0,1,0),vec3f(1,0,0),abs(U.y)>.9)));let b=cross(U,a);let s=sin(uy.w);let c=cos(uy.w);
 let X=a*c+b*s;let Z=cross(X,U);var w=ps.xyz+(X*p.x+U*p.y+Z*p.z)*ps.w;let ph=ps.x*.5+ps.z*.4;let t=g.cam.w;
 w+=vec3f(sin(t*.9+ph)+.4*sin(t*2.3+p.x*9.+ph*3.),0.,.7*cos(t*.8+ph)+.4*sin(t*2.+p.z*9.))*tf.y*tf.y*cs.w*ps.w;
 return O(g.vp*vec4f(w,1.),w,X*n.x+U*n.y+Z*n.z,tf.x,cs.rgb,l);}
@fragment fn fs(i:O,@builtin(front_facing)f:bool)->@location(0)vec4f{let V=normalize(g.cam.xyz-i.p);var n=normalize(i.n);if(dot(n,V)<0.){n=-n;}
 let pale=mix(i.col,vec3f(.75,.62,.66),.65);var alb=mix(pale,i.col,smoothstep(.15,.7,i.t));alb*=.45+.9*vn(i.p*24.);
 let rim=pow(1.-max(dot(n,V),0.),2.);
 return vec4f(fog(lit(alb*(1.+.5*rim),i.p,n,i.l.x,i.l.y,.5,.04),i.p),1.);}
`;
