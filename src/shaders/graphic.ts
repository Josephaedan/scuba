// The graphic look of the animals: clear strips of colour from a dark back to a pale belly in place of a
// photographic hide. It is a second fragment shader over the same meshes, skins and vertex shaders, so the
// natural look, which the comparison with the original uses, stays exactly as it was.
import { SHADE } from "./fish";

export const GRAPHIC = /*wgsl*/ `
const CREAM=vec3f(.98,.92,.80);const PEARL=vec3f(.42,.54,.57);const SLATE=vec3f(.15,.27,.38);
fn lum(c:vec3f)->f32{return dot(c,vec3f(.3,.59,.11));}
fn sat(c:vec3f,k:f32)->vec3f{return max(mix(vec3f(lum(c)),c,k),vec3f(0.));}
/** The strips, from the back (0) to the belly (1). */
fn ramp(t:f32)->vec3f{let x=clamp(t,0.,1.)*4.;let i=i32(min(x,3.999));
 var c=array<vec3f,5>(vec3f(.030,.050,.095),vec3f(.075,.125,.21),SLATE,PEARL,CREAM);return mix(c[i],c[i+1],x-f32(i));}
/** The skin at a blur counted in the levels of a full-size skin, whatever this one's size is. */
fn skin(uv:vec2f,l:i32,level:f32)->vec3f{return textureSampleLevel(tc,sk,uv,l,max(0.,level+log2(f32(textureDimensions(tc).x)/1024.))).rgb;}
fn light(uv:vec2f,l:i32)->f32{let c=skin(uv,l,1.);return sqrt(lum(c*c));}
fn chroma(c:vec3f,least:f32)->f32{let h=max(c.r,max(c.g,c.b));return (h-min(c.r,min(c.g,c.b)))/max(h,least);}
/** An animal's own colours and pattern in three clear tones, cooler on the back and warmer below. */
fn tones(a:vec3f,round:f32)->vec3f{let r=clamp(round,0.,.999)*4.;
 return a*mix(vec3f(.62,.72,.92),vec3f(1.22,1.17,1.05),(floor(r)+smoothstep(.93,1.,fract(r)))/3.);}
/** Dark-backed swimmers wear the strips, unless their skin is colourful. */
fn strips(a:vec3f,uv:vec2f,l:i32,q:vec3f,N:vec3f)->vec3f{
 let b0=skin(uv,l,5.)*.3+skin(uv,l,6.)*.4+skin(uv,l,7.)*.3;let b=b0*b0;let m0=skin(uv,l,2.);
 let plain=1.-smoothstep(.42,.62,max(chroma(m0*m0,.03),chroma(b,.01)));
 let round=.5-.5*N.y+.035*sin(q.x*5.+1.);let edge=.07;
 let v=clamp(sqrt(lum(b))*.85+round*.56-.25,0.,.999)*5.;
 var band=ramp((floor(v)+smoothstep(1.-edge,1.,fract(v)))/4.)*mix(vec3f(1.),b/max(lum(b),.01),.35);
 // Markings stay: what is darker than the skin on both sides of it, never the edge between back and belly.
 let here=light(uv,l);let dx=vec2f(.011,0.);let dy=vec2f(0.,.022);
 let mark=max(min(light(uv+dx,l),light(uv-dx,l)),step(.27,q.x)*min(light(uv+dy,l),light(uv-dy,l)))-here;
 band=mix(band,a*.8,smoothstep(.05,.11,mark));
 return mix(tones(a,round),band,plain);}
fn smax(a:f32,b:f32,k:f32)->f32{let h=max(k-abs(a-b),0.)/k;return max(a,b)+h*h*k*.25;}
/** Mantas: white shoulder patches in one smooth sweep, edged by one strip, on a back that pales along the wing's rear edge. */
fn wings(a:vec3f,uv:vec2f)->vec3f{
 let ax=abs(uv.x-.5)*2.;let top=uv.y<.5;let ch=select((uv.y-.52)/.47,(uv.y-.01)/.47,top);let w=.007;
 let v=ch+.42*ax-.10*ax*ax;let mid=vec3f(.20,.33,.43);
 let dark=mix(mix(vec3f(.022,.036,.070),vec3f(.038,.064,.115),smoothstep(.70,.70+w*2.,v)),vec3f(.060,.105,.175),smoothstep(.98,.98+w*2.,v));
 let t=clamp((ax-.09)/.50,0.,1.);
 let d=smax(smax(.095-ax,.13-ch,.09),smax(ch-(.15+.34*pow(1.-t,1.5)),ax-.56,.05),.07);
 let upper=mix(mix(dark,mid,smoothstep(.028+w,.028,d)),CREAM,smoothstep(w,0.,d));
 let u=smax(ch-.80,ax-.72,.16);let pale=mix(CREAM,PEARL,smoothstep(-.10,-.10+w,u));
 var lower=mix(mix(pale,mid,smoothstep(0.,w,u)),dark,smoothstep(.05,.05+w,u));
 lower=mix(lower,vec3f(.03,.045,.08),smoothstep(.12,.05,lum(a))*step(ax,.26)*step(.24,ch)*step(ch,.62)); // belly spots
 return select(lower,upper,top);}
/** The torch, as lit() has it. */
fn torch(al:vec3f,p:vec3f,n:vec3f)->vec3f{
 let v=g.lamp.xyz-p;let ld=length(v);let l=v/max(ld,.001);var k=cone(-l)*g.misc.x;if(k<=.001){return vec3f(0.);}
 k*=lampShadow(p+n*.25,8,.7);let tp=g.rayCol.w;let night=clamp((tp-1.)/3.,0.,1.);let fade=mix(1.,smoothstep(13.,6.5,ld),night);
 var E=vec3f(1.,.97,.90)*k*tp*fade*(.12+.88*max(dot(n,l),0.))*3.4/(1.+.022*ld*ld)*smoothstep(-.6,2.6,ld)*exp(-beam()*ld*.5);
 if(tp>1.01){let X=E*g.misc.y;let over=max(X-.45,vec3f(0.));E=(min(X,vec3f(.45))+over/(1.+1.35*over))/g.misc.y;}
 return al*E;}
/** Soft light in two steps, cool below and warm above, with a bright edge, and the torch. */
fn paint(al:vec3f,p:vec3f,N:vec3f,V:vec3f)->vec3f{
 let L=down(p.y);let up=.5+.5*dot(N,normalize(g.sun.xyz+vec3f(0.,.6,0.)));let k=mix(.55,1.,smoothstep(.2,.8,up));
 var c=mix(al*vec3f(.42,.62,.80),al*vec3f(1.12,1.05,.96),k)*L*(1.05*g.sunCol.rgb+.30*g.ambCol.rgb);
 c+=(al*.5+.10)*L*g.sunCol.rgb*smoothstep(.62,.72,1.-max(dot(N,V),0.))*(.35+.65*max(N.y,0.));
 return c+torch(al*.55,p,N);}
@fragment fn fs(i:O)->@location(0)vec4f{let V=normalize(g.cam.xyz-i.p);var N=normalize(i.n);let l=i32(i.m.x+.5);let P=sp[l];let uv=i.u.xy;let r=i.u.z;
 _=td; // the relief is not drawn, but both looks share one set of bindings
 let C=textureSampleBias(tc,sk,uv,l,1.7).rgb;let fine=textureSampleBias(tc,sk,uv,l,.4).rgb;let Fn=textureSample(tf,sk,uv,l);let F=textureSampleBias(tf,sk,uv,l,1.);
 if(r<.5){
  var a=vec3f(0.);
  // an eagle ray flies as a manta does but keeps its own pattern: its eye is marked to tell them apart
  if(u32(P.ext.w+.5)==6u&&P.eye.w==0.){a=wings(C*C,uv);}
  else if(P.eye.w>1.5){a=strips(C*C,uv,l,i.q,N);}
  else{a=tones(sat(fine*fine,1.12),.5-.5*N.y)*.74;}
  return vec4f(fog(paint(a*i.m.y*.68,i.p,N,V),i.p),1.);}
 if(r>1.5&&r<2.5){
  let d=length(uv);var c=mix(vec3f(.004,.006,.010),paint(sat(P.iris.rgb,1.3)*.7,i.p,N,V),smoothstep(.70,.80,d));
  c+=vec3f(.8,.9,.9)*down(i.p.y)*g.sunCol.rgb*smoothstep(.80,.86,reflect(-V,N).y);return vec4f(fog(c,i.p),1.);}
 if(dot(N,V)<0.){N=-N;}
 // a jelly's bell: the water seen through it, milky towards its edge; the multisample pattern does the blending
 if(r>4.5){if(dot(N,V)<0.){N=-N;}let edge=pow(1.-clamp(dot(N,V),0.,1.),1.8);let milk=down(i.p.y)*(g.ambCol.rgb*1.3+g.sunCol.rgb*.5);return vec4f(water(-V)*1.04+milk*(.07+.45*edge)+water(reflect(-V,N))*.08,.4+.5*edge);}
 if(r>3.5){let deep=1.-.94*smoothstep(.2,1.,i.u.x);return vec4f(fog(paint(Fn.rgb*Fn.rgb*i.m.y*.6*deep,i.p,N,V)*deep,i.p),1.);} // mouth, darker inwards
 let own=F.rgb*F.rgb;
 if(r>2.5){return vec4f(fog(paint(own*vec3f(.72,.86,1.)*i.m.y*.6,i.p,N,V),i.p),1.);} // fleshy fins, cooled to go with the strips
 if(max(Fn.a,F.a)<.22){discard;}
 var c=paint(sat(own,1.15)*i.m.y*.55,i.p,normalize(N+vec3f(0.,.35,0.)),V);
 c+=own*down(i.p.y)*g.sunCol.rgb*.35*max(dot(-N,g.sun.xyz),0.);return vec4f(fog(c,i.p),1.);}
`;

/** The same shader with the animals drawn in the graphic look. */
export function graphic(code: string, shade: string = SHADE): string {
  if (!code.includes(shade)) throw new Error("the shader has no animal hide");
  return code.replace(shade, () => GRAPHIC);
}
