// The curved spine of the big swimmers, shared by their vertex shaders and the big schools' flocking.
import { SUPPLE, SWING, type Supple } from "../wildlife/spine";

/**
 * spine(x, head, tail): where the spine is at x along the body (+.5 snout, -.5 tail), and which way it lies there,
 * as (along, across, angle). The head turns as far as x = .32 and is straight beyond it, so that it moves as one;
 * from the middle back the body curves evenly. Arcs, so that the spine keeps its length.
 */
export const SPINE = /*wgsl*/ `
fn spine(x:f32,head:f32,tail:f32)->vec3f{let reach=select(.5,.32,x>0.);var k=select(tail,head,x>0.)/reach;if(abs(k)<1e-3){k=1e-3;}
 let s=clamp(x,-reach,reach);let a=k*s;let c=vec2f(sin(a),1.-cos(a))/k+(x-s)*vec2f(cos(a),sin(a));return vec3f(c,a);}
// a point of the straight body, or a normal, carried onto the curved one
fn curved(q:vec3f,s:vec3f)->vec3f{return vec3f(s.x-sin(s.z)*q.z,q.y,s.y+cos(s.z)*q.z);}
fn swung(n:vec3f,a:f32)->vec3f{return vec3f(n.x*cos(a)-n.z*sin(a),n.y,n.x*sin(a)+n.z*cos(a));}
// the roll into a turn: how far, from the bend and the species' own way, kept in the fraction of the layer
fn bankOf(layer:f32,head:f32,tail:f32)->f32{return clamp(fract(layer)*8.*(head+tail),-.7,.7);}
`;

/**
 * For the big schools, which the graphics card moves: no quicker round than the species can swim (`radius` body
 * lengths), tighter by half when fleeing. Goes where the new heading `nd` is known, and the old one is f.d.
 * f.d goes only part of the way to `nd` each step (boids.ts), so `nd` may lead it by that much more.
 */
export const turnLimitWgsl = ({
  radius,
}: Supple) => /*wgsl*/ `let yo=atan2(f.d.z,f.d.x);var dy=atan2(nd.z,nd.x)-yo;dy=atan2(sin(dy),cos(dy));
 let most=max(sp,.2)/(${radius.toFixed(3)}*f.p.w)*mix(1.,1.5,alarm)*dt/min(1.,dt*mix(7.,12.,alarm)+1e-6);let yn=yo+clamp(dy,-most,most);let level=length(nd.xz);
 nd=vec3f(cos(yn)*level,nd.y,sin(yn)*level);`;

/** The same two filters as wildlife/spine.ts, on f.c1.z (head) and f.c2.x (tail); `od` is the old heading. */
export const bendStepWgsl = ({
  flex,
}: Supple) => /*wgsl*/ `let yaw=atan2(od.x*f.d.z-od.z*f.d.x,od.x*f.d.x+od.z*f.d.z);let lag=clamp(.5*f.p.w/max(sp,.1),.15,3.);
 let ahead=${SWING.toFixed(3)}*yaw/max(dt,.004)*lag;
 f.c1.z=clamp(mix(f.c1.z,ahead,1.-exp(-dt/(.1+.15*lag))),${(-flex / 2).toFixed(3)},${(flex / 2).toFixed(3)});
 f.c2.x=clamp(f.c2.x*exp(-dt/lag)+${SWING.toFixed(3)}*yaw,${(-flex / 2).toFixed(3)},${(flex / 2).toFixed(3)});`;

export const HAMMERHEAD = SUPPLE.hammerhead!;
