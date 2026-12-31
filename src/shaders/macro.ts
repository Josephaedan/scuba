// The small animals: colours come with the mesh (src/macro), so there are no textures. The vertex shader
// moves the parts; which part a vertex is, and how freely it moves, is in its fourth attribute.
import { COMMON } from "./common";

/* per animal: where and how large; its heading and how far it has walked; its way up and whether it is walking;
   a number of its own, how visible it is, how much it rocks, and whether it shades the rock; for a rider on a
   fan, the way up the fan to where it sits, and the fan's tint */
const INSTANCE = /*wgsl*/ `@location(4)at:vec4f,@location(5)head:vec4f,@location(6)up:vec4f,@location(7)own:vec4f,@location(9)lift:vec4f,@location(10)tint:vec4f`;

export const MACRO =
  COMMON +
  /*wgsl*/ `
struct O{@builtin(position)c:vec4f,@location(0)p:vec3f,@location(1)n:vec3f,@location(2)col:vec4f,@location(3)q:vec3f,@location(4)@interpolate(flat)fade:f32,@location(5)glow:vec3f,@location(6)@interpolate(flat)soft:f32};
@vertex fn vs(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)col:vec4f,@location(3)m:vec4f,@location(8)gl:vec4f,${INSTANCE})->O{
 let kind=u32(m.x+.5);let w=m.y;let ph=m.z;let t=g.cam.w+own.x*40.;let walk=head.w;let stride=up.w;var q=p;
 if(kind==1u){q.y+=sin(q.x*19.-walk*3.-t*.9+ph*6.28)*w*.011;q.z+=sin(q.x*13.-t*.7+ph*6.28)*w*.006*sign(q.z);q.x+=sin(q.x*11.-walk*4.)*.007*stride;}
 if(kind==2u){q+=vec3f(sin(t*1.1+ph)*.8,sin(t*2.3+ph*2.)*.2,sin(t*1.5+ph*1.3))*w*.017;}
 if(kind==3u){q+=vec3f(sin(t*1.2+ph),.0,sin(t*1.5+ph*1.7))*w*.018;}
 if(kind==4u){let k=w*sqrt(w);q+=vec3f(sin(t*.6+ph*2.)*.05,sin(t*1.1+ph+w*1.5)*.055,sin(t*.9+ph+w*2.)*.10+sin(t*2.9+ph*3.)*.022)*k;}
 if(kind==5u){let a=walk*9.+ph;q.x+=cos(a)*.045*w*stride;q.y+=max(sin(a),0.)*.05*w*stride;q.x+=sin(t*.43+ph)*.004*w;}
 if(kind==6u){let r=pow(max(sin(t*2.6+ph),0.),3.);q+=vec3f(-.022,.026,-sign(q.z)*.012)*r*w;}
 if(kind==7u){q+=vec3f(sin(t*.53+ph),sin(t*.71+ph*2.),sin(t*.8+ph*3.))*.0035*w;}
 if(kind==8u){q.y+=sin(t*2.2)*w*w*.05*own.z;}
 // a whole shrimp rocks from side to side
 if(kind>=5u){q.z+=sin(t*1.3)*max(p.y,0.)*.05*own.z;}
 let U=normalize(up.xyz);let X=normalize(head.xyz-U*dot(head.xyz,U)+vec3f(1e-5,0.,0.));let Z=normalize(cross(X,U));
 // a thread thinner than a pixel is widened to stay whole
 if(m.w>0.){let far=distance(at.xyz,g.cam.xyz);q+=n*max(0.,far*.00055*min(length(g.up.xyz)/.66,1.)/at.w-m.w);}
 // a fan is drawn a little taller or squatter than the next by its tint (softcoral.ts): its rider goes with it
 let seed=fract(sin(dot(tint.xy,vec2f(12.9898,78.233)))*43758.5);
 let wp=at.xyz+lift.xyz*(.3*seed-.14)+(X*q.x+U*q.y+Z*q.z)*at.w;
 return O(g.vp*vec4f(wp,1.),wp,X*n.x+U*n.y+Z*n.z,col,p,own.y,gl.rgb*gl.rgb,gl.a);}
@fragment fn fs(i:O)->@location(0)vec4f{
 let noise=fract(52.9829189*fract(dot(floor(i.c.xy),vec2f(.06711056,.00583715))));
 let foot=length(fwidth(i.q));
 if(noise>=i.fade){discard;}
 let V=normalize(g.cam.xyz-i.p);var n=normalize(i.n);if(dot(n,V)<0.){n=-n;}
 // fine grain in the skin, gone before it can shimmer
 let near=clamp(1.6-foot*170.,0.,1.)*(1.-i.soft);
 let q=i.q*150.;let grain=(vn(q)-.5)*near;
 n=normalize(n+(vec3f(vn(q*.8+17.),vn(q*.8+31.),vn(q*.8+53.))-.5)*.34*near);
 if(dot(n,V)<0.){n=normalize(n+V*(.02-dot(n,V)));}
 let c=i.col.rgb*i.col.rgb;let gloss=i.col.a;
 let skin=c*(1.+grain*.34);let al=skin*.5;
 let ao=mix(.55,1.,smoothstep(0.,.1,i.q.y));
 let L=down(i.p.y);
 var out_=lit(al,i.p,n,ao,sunShadow(i.p+n*.12,g.sun.xyz),.35,.03+gloss*.12);
 let R=reflect(-V,n);let fr=pow(1.-max(dot(n,V),0.),4.);
 // a wet skin: the water around it in its grazing edges, and sharp points of light
 out_+=water(R)*(.012+.22*fr)*gloss;
 out_+=L*g.sunCol.rgb*pow(max(dot(R,g.sun.xyz),0.),70.)*gloss*.55*ao;
 let lv=g.lamp.xyz-i.p;out_+=vec3f(1.,.97,.9)*g.misc.x*cone(-normalize(lv))*pow(max(dot(n,normalize(V+normalize(lv))),0.),120.)*gloss*.35;
 // thin flesh lets the light through
 out_+=al*L*g.sunCol.rgb*(.10+.8*pow(max(dot(-V,g.sun.xyz),0.),3.))*fr;
 // Seen from close by it is lit as for a photograph: a lamp just off the eye gives the reds and oranges back,
 // which the water has taken from the sunlight. It is set against the exposure, so that white keeps its shape at
 // every depth.
 let flash=1.-smoothstep(1.1,3.2,distance(i.p,g.cam.xyz));
 let S=normalize(V+normalize(g.up.xyz)*.7-normalize(g.rt.xyz)*.45);
 let d=clamp((dot(n,S)+.3)/1.3,0.,1.);
 var photo=skin*(.14+.72*d*d+.1*d)*mix(.75,1.,ao)+vec3f(pow(max(dot(n,normalize(S+V)),0.),60.)*gloss*.22);
 photo+=skin*water(n)*.6;
 // thin flesh is redder at its edges, where the lamp shines through it
 photo+=skin*(1.-skin)*fr*1.6;
 photo=photo/g.misc.y+out_*.08;
 // with the torch off only a little of it is left, so that nothing shines in a dark place
 var col=mix(fog(out_,i.p),photo*mix(.6,1.,g.misc.x)*mix(clamp(dot(g.ambCol.rgb,vec3f(.3,.55,.15)),.08,1.),1.,g.misc.x),flash*mix(.5,.93,g.misc.x));
 // fluorescence: given back for the blue that reaches it, so none in the dark
 if(any(i.glow>vec3f(0.))){col+=i.glow*lit(vec3f(1.),i.p,n,ao,1.,.35,0.).b;}
 return vec4f(col,1.);}
`;

/** A soft patch of shade on the rock under each animal, so that it does not look to float. */
export const MACRO_SHADE = /*wgsl*/ `
struct G{vp:mat4x4f};
@group(0)@binding(0) var<uniform> g:G;
struct O{@builtin(position)c:vec4f,@location(0)q:vec2f,@location(1)@interpolate(flat)k:f32};
@vertex fn vs(@builtin(vertex_index)v:u32,${INSTANCE})->O{
 var k=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(1,1),vec2f(-1,-1),vec2f(1,1),vec2f(-1,1));let q=k[v];
 let U=normalize(up.xyz);let X=normalize(head.xyz-U*dot(head.xyz,U)+vec3f(1e-5,0.,0.));let Z=normalize(cross(X,U));
 let wp=at.xyz+(X*q.x*.62+Z*q.y*.42+U*.02)*at.w;
 return O(g.vp*vec4f(wp,1.),q,own.y*own.w);}
@fragment fn fs(i:O)->@location(0)vec4f{
 let d=length(i.q);let s=(1.-smoothstep(.25,1.,d))*.6*i.k;
 return vec4f(vec3f(1.-s),1.);}
`;
