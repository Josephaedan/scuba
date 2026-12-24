// The magnified view's two shaders: one reads the drawn depth at chosen pixels, the other softens what is out of
// focus, as the shallow depth of field of a macro lens does.

/** Copies the depth at each pixel asked for. */
export const PROBE = /*wgsl*/ `
@group(0)@binding(0) var dep:texture_depth_multisampled_2d;
@group(0)@binding(1) var<storage,read> at:array<vec2u>;
@group(0)@binding(2) var<storage,read_write> got:array<f32>;
@compute @workgroup_size(64) fn cs(@builtin(global_invocation_id) i:vec3u){
 if(i.x<arrayLength(&at)){got[i.x]=textureLoad(dep,at[i.x],0);}}
`;

/**
 * The focus is on what is at the middle of the view. What is farther or nearer blurs with its share of
 * that distance, and so, a little, does the rim of the picture. u.x: how far the view is magnified, 0 to 1;
 * u.y: the share of that blur; u.z: how far away is sharp, or 0 to find it in the picture.
 */
export const LENS = /*wgsl*/ `
@group(0)@binding(0) var hdr:texture_2d<f32>;@group(0)@binding(1) var dep:texture_depth_multisampled_2d;
@group(0)@binding(2) var<uniform> u:vec4f;
@vertex fn vs(@builtin(vertex_index)i:u32)->@builtin(position)vec4f{
 return vec4f(f32(i&1u)*4.-1.,f32(i>>1u)*4.-1.,0.,1.);}
fn dist(p:vec2i)->f32{return .1*200./(200.-textureLoad(dep,p,0)*199.9);}
/* the blur's radius at a pixel, in pixels */
fn blur(p:vec2i,z:f32,focus:f32,size:vec2f)->f32{
 let q=(vec2f(p)+.5)/size*2.-1.;let rim=smoothstep(.55,1.25,length(q));
 // a margin around the focus stays sharp
 let off=max(abs(z-focus)/z-.035,0.);
 return min(off*.075+rim*.005,.019)*size.y*u.x*u.y;}
/* A glint a pixel wide would come out of the blur as a ring of dots, so bright light is averaged pressed down, and
 * let up again. A pixel on its own is as it was. */
fn press(c:vec3f)->vec3f{return c/(1.+max(c.r,max(c.g,c.b)));}
fn let_up(c:vec3f)->vec3f{return c/max(1.-max(c.r,max(c.g,c.b)),1e-3);}
fn at(p:vec2i)->vec3f{return press(textureLoad(hdr,p,0).rgb);}
@fragment fn fs(@builtin(position)c:vec4f)->@location(0)vec4f{
 let px=vec2i(c.xy);let size=vec2f(textureDimensions(hdr));let top=vec2i(size)-1;
 let mid=vec2i(size*.5);let step=i32(size.y*.018);
 // the third nearest of nine distances there: what is in front is what is looked at, but no lone hair
 var near:array<f32,9>;
 for(var k=0;k<9;k++){let a=f32(k)*.785398;let o=select(vec2f(cos(a),sin(a))*f32(step),vec2f(0.),k==8);
  let d=dist(mid+vec2i(round(o)));var j=k;while(j>0&&near[max(j-1,0)]>d){near[j]=near[j-1];j--;}near[j]=d;}
 let focus=select(near[2],u.z,u.z>0.);
 let z=dist(px);let own=blur(px,z,focus,size);
 var sum=at(px);var weight=1.;
 // wide enough to reach a nearer thing whose blur spreads over this pixel
 let reach=.019*size.y*u.x*u.y;
 if(reach<.5){return textureLoad(hdr,px,0);}
 let turn=fract(52.9829189*fract(dot(c.xy,vec2f(.06711056,.00583715))))*6.28318;
 const TAPS=40;
 for(var k=0;k<TAPS;k++){
  let r=sqrt((f32(k)+.5)/f32(TAPS))*reach;let a=f32(k)*2.39996+turn;
  let p=clamp(px+vec2i(round(vec2f(cos(a),sin(a))*r)),vec2i(0),top);
  let zs=dist(p);var cs=blur(p,zs,focus,size);
  // what lies behind spreads no farther than this pixel's own blur, or it would wash over what is in front
  if(zs>z){cs=min(cs,own*1.5);}
  let w=smoothstep(r-1.,r+1.,cs);
  // beyond this pixel's own blur, only what really reaches it counts
  let keep=mix(sum/weight,at(p),w);
  sum+=keep;weight+=1.;}
 return vec4f(let_up(sum/weight),1.);}
`;
