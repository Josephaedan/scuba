// The fine shape of near rock, as WGSL for the terrain's vertex shader. It moves points of the subdivided reef
// mesh: undercut ledges, cracks and knobs. It only shapes what is drawn. The terrain query does not know it, so
// it mostly carves into the rock: it stands out from the queried surface by REACH_OUT at most, far less than
// the 0.3 m or more that divers and fish keep from rock.
//
// The reef mesh is a grid of 0.45 m triangles (src/terrain/mesh.ts). Near the eye each is split into 16, then
// 4, then drawn as it is. The fine part of the shape (cracks, knobs) is faded to nothing between FINE, the
// rest (ledges) between COARSE, and each split begins only where the finer part has gone. A vertex that the
// next level does not have also slides onto the edge it splits as it fades, so levels meet with no gap and
// nothing jumps.

import { look } from "./looks";

/** Metres from the eye between which the two parts of the shape fade out. */
export const FINE = [6.5, 10] as const,
  COARSE = [14, 20] as const;
/** Most the drawn rock stands out from the surface the terrain query knows, and most it cuts into it, m. */
export const REACH_OUT = 0.06,
  CARVE = 0.75;
/* Metres from the eye by which a seabed tile's point has taken the shape of the next coarser grid, and of the
   one after. The tiles are chosen to suit (terrain/seabed.ts). */
export const SEA_WITHIN = [18, 36] as const;
/** The furthest the seabed is made, m. Where the water is clearer than that, the ground fades into it. */
export const REACH = 96;
const morph = (within: number): string => `${within - 6}.,${within - 0.5}`;

/**
 * The points of a seabed tile and the shape each has at its distance, for every shader that draws one. A point is
 * eight numbers: position, normal, and its height on the two coarser grids.
 */
export const SEA_SHAPE = /*wgsl*/ `
@group(0)@binding(4) var<storage,read> reefV:array<f32>;
/* How far a tile's point has taken the next grid's shape, by its distance over the floor, which is what tiles are
   chosen by. It is taken at the corners of the metre square the point is in and mixed between them, so that along
   an edge a finer tile's points follow the straight lines of its coarser neighbour exactly. */
fn seaMorph(p:vec2f,from_:f32,to:f32)->f32{let c=floor(p);let f=p-c;let e=g.cam.xz-c;
 return mix(mix(smoothstep(from_,to,length(e)),smoothstep(from_,to,length(e-vec2f(1.,0.))),f.x),
  mix(smoothstep(from_,to,length(e-vec2f(0.,1.))),smoothstep(from_,to,length(e-vec2f(1.))),f.x),f.y);}
fn seaShape(o:u32)->vec3f{let p=vec3f(reefV[o],reefV[o+1u],reefV[o+2u]);
 return vec3f(p.x,mix(mix(p.y,reefV[o+6u],seaMorph(p.xz,${morph(SEA_WITHIN[0])})),reefV[o+7u],seaMorph(p.xz,${morph(SEA_WITHIN[1])})),p.z);}
`;

export const DETAIL =
  SEA_SHAPE +
  /*wgsl*/ `
/** 1 on a crack, 0 away from any: thin lines where a bent noise crosses its middle, one set of them drawn out
 upwards into fissures. */
fn crackAt(p:vec3f)->f32{
 let q=p*.9+(vec3f(vn(p*2.3),vn(p*2.3+5.),vn(p*2.3+9.))-.5)*.5;
 let a=1.-smoothstep(.02,.085,abs(vn(q)-.5));
 let b=1.-smoothstep(.02,.07,abs(vn(q*vec3f(1.5,.4,1.5)+17.)-.5));
 return max(a*smoothstep(.34,.55,vn(p*.5+31.)),b*smoothstep(.42,.62,vn(p*.4+57.)));}
${look === "natural" ? `/* PROTOTYPE (#144). Rock broken into blocks: each has its own depth and its own tilted face, and they meet in short
   steps. Blocks of no set size or order, unlike layers. */
fn blocks(p:vec3f,seed:f32)->f32{
 let b=floor(p-.5);var sum=0.;var all=0.;
 for(var k=0;k<8;k++){let c=b+vec3f(f32(k&1),f32((k>>1)&1),f32(k>>2));
  let h=vec3f(hash(c+seed),hash(c+seed+11.3),hash(c+seed+23.9));
  let d=p-(c+.5+(h-.5)*.8);let w=exp(-9.*dot(d,d)*(.6+.8*h.y));
  sum+=w*(fract(h.x*7.3+h.z)+dot(d,(h.zxy-.5)*1.9));all+=w;}
 return sum/max(all,1e-5);}
` : ""}/** Offset from the base surface (xyz) and how deep in a hollow the point is, 0 to 1 (w). */
fn rockDetail(p:vec3f,n:vec3f,pin:f32,w:vec2f)->vec4f{
 if(w.y<=0.&&w.x<=0.){return vec4f(0.);}
 // nothing near the floor, so that sand stays flat and no gap opens where the rock meets it
 let above=smoothstep(.15,.9,p.y-terrainFloor(p.x,p.z));
 if(above<=0.){return vec4f(0.);}
 var off=vec3f(0.);var cav=0.;
 if(w.y>0.){
${look === "natural" ? `let wall=1.-smoothstep(.72,.97,n.y);
  let q=p+(vec3f(vn(p*.37+3.),vn(p*.37+19.),vn(p*.37+41.))-.5)*1.6;
  // great blocks and, in places, smaller ones broken off them
  let great=blocks(q*.42,3.);let small=blocks(q*1.05+7.,31.);let broken=smoothstep(.38,.62,vn(p*.3+77.));
  var cut=.46*smoothstep(.15,.85,great)+.24*broken*smoothstep(.25,.8,small);
  // here and there a shelf, thick or thin, each part of the rock tilted its own way
  let dip=(vec2f(vn(p*.13+5.),vn(p*.13+29.))-.5)*1.7;let y=p.y+dot(p.xz,dip);
  let shelf=smoothstep(.50,.66,vn(vec3f(q.x*.38,y*1.15,q.z*.38)+13.))*smoothstep(.45,.62,vn(p*.27+51.));
  cut+=.34*shelf*wall;
  // hollows
  cut+=.36*smoothstep(.62,.8,vn(q*.62+91.));
  cut=min(cut,.95)*pin*mix(.45,1.,wall);
  off-=n*cut*.5*w.y+normalize(vec3f(n.x,.0001,n.z))*cut*.35*w.y;cav=max(cav,smoothstep(.35,.95,cut)*.75*w.y);` : `// strata: the rock is undercut more and more up each band, then juts out again above: a ledge with an overhang
  let y=p.y*1.45+1.5*vn(p*vec3f(.35,.2,.35))+.45*vn(p*1.3);let band=fract(y);
  let under=smoothstep(.08,.8,band)*(1.-smoothstep(.84,.97,band));
  let patchy=smoothstep(.30,.58,vn(p*.55+11.));
  let wall=1.-smoothstep(.72,.97,n.y);
  let h=normalize(vec3f(n.x,.0001,n.z));
  let ledge=.40*under*patchy*wall*pin;
  off-=h*ledge*w.y;cav=max(cav,ledge/.40*.75*w.y);`}
 }
 if(w.x>0.){
  // a little is left where growth stands, and nothing at all under a small animal
  let held=min(1.,pin*4.)*mix(.1,1.,pin);
  let crack=crackAt(p)*held;
  let knob=(vn(p*3.1+3.)-.62)*.15*held${look === "natural" ? "-.15*held*smoothstep(.3,.8,blocks(p*2.3+1.7*vn(p*.8),57.))" : ""};
  off+=n*(knob-crack*.30)*w.x;cav=max(cav,crack*w.x);
 }
 return vec4f(off*above,cav*above);}
struct Base{p:vec3f,n:vec3f,l:vec2f,pin:f32};
@group(0)@binding(5) var<storage,read> reefPin:array<f32>;
@group(0)@binding(6) var<storage,read> reefI:array<u32>;
fn corner(i:u32)->Base{let o=i*8u;return Base(vec3f(reefV[o],reefV[o+1u],reefV[o+2u]),vec3f(reefV[o+3u],reefV[o+4u],reefV[o+5u]),vec2f(reefV[o+6u],reefV[o+7u]),reefPin[i]);}
fn mixed(a:Base,b:Base,c:Base,u:f32,v:f32)->Base{let t=1.-u-v;return Base(a.p*t+b.p*u+c.p*v,a.n*t+b.n*u+c.n*v,a.l*t+b.l*u+c.l*v,a.pin*t+b.pin*u+c.pin*v);}
/** Weights of the fine and coarse parts. A surface that is not rock (a wreck's normals are longer) has none. */
fn detailWeights(b:Base)->vec2f{if(length(b.n)>1.5){return vec2f(0.);}
 let d=distance(b.p,g.cam.xyz);return 1.-vec2f(smoothstep(${FINE[0]},${FINE[1]},d),smoothstep(${COARSE[0]},${COARSE[1]},d));}
/* The one vertex shader of the ground. A second pipeline for the seabed would compile the fragment shader a
   second time, which takes about a second, so the seabed's tiles come through this one too, marked by SEA. */
const SEA=0xffffffffu;
/* How far the shape moves the rock under each piece of growth, asked once (terrain/seat.ts). In: a point and its
   pin, then its normal and how far the piece rests on the rock around the point. Out: the coarse part, then the
   fine. A piece is also sunk towards the deepest rock under its rim, so that its edge does not float. One that
   lies flat on the rock would be lost that way, and is instead raised towards the highest: its distance is then
   given below zero. */
@group(0)@binding(10) var<storage,read> seats:array<vec4f>;
@group(0)@binding(11) var<storage,read_write> seatMoves:array<vec4f>;
fn seated(p:vec3f,n:vec3f,pin:f32,r:f32,w:vec2f)->vec3f{
 let c=rockDetail(p,n,pin,w).xyz;
 let u=normalize(cross(n,select(vec3f(0.,1.,0.),vec3f(1.,0.,0.),abs(n.y)>.9)));let v=cross(n,u);
 var low=0.;var high=0.;
 for(var k=0;k<6;k++){let a=f32(k)*1.0472;
  let off=dot(rockDetail(p+(u*cos(a)+v*sin(a))*abs(r),n,pin,w).xyz-c,n);low=min(low,off);high=max(high,off);}
 if(r<0.){return c+n*min(high,.1);}
 return c+n*max(low,-min(.15,.6*r));}
@compute @workgroup_size(64) fn seat(@builtin(global_invocation_id)id:vec3u){
 let i=id.x*2u;if(i>=arrayLength(&seats)){return;}
 let s=seats[i];let e=seats[i+1u];
 // as detailWeights has it, a surface that is not rock is not shaped
 let on=select(0.,1.,length(e.xyz)<=1.5);let n=normalize(e.xyz);
 seatMoves[i]=vec4f(seated(s.xyz,n,s.w,e.w,vec2f(0.,on)),0.);
 seatMoves[i+1u]=vec4f(seated(s.xyz,n,s.w,e.w,vec2f(on,0.)),0.);}
/* A point of a seabed tile beyond the sampled block, its points bound where the reef mesh's are. The last two
   numbers are its height on the two coarser grids. Its shape depends only on how far it is from the eye, whatever
   grid its tile is, so tiles of different grids meet with no gap. */
fn seaPoint(v:u32)->O{
 let o=v*8u;let n=vec3f(reefV[o+3u],reefV[o+4u],reefV[o+5u]);let q=seaShape(o);
 return O(g.vp*vec4f(q,1.),q,n,vec2f(1.,sunShadow(q+normalize(n)*.35,g.sun.xyz)),vec4f(q,0.));}
/* For the reef, an index of the split pattern holds the split (1, 2 or 4) and the two steps along the triangle's
   sides, and t is the triangle. The shape is wanted at up to five points: this one, two beside it for the normal,
   and the two it slides between as the split gets coarser. One call in a loop works them all out: a driver copies
   the whole of rockDetail into every place that calls it, and five copies are slow to compile. */
@vertex fn vsReef(@builtin(vertex_index)v:u32,@location(0)t:u32)->O{
 if(t==SEA){return seaPoint(v);}
 let n=v>>16u;let i=(v>>8u)&255u;let j=v&255u;let k=n-i-j;
 let a=corner(reefI[t*3u]);let b=corner(reefI[t*3u+1u]);let c=corner(reefI[t*3u+2u]);let s=1./f32(n);
 let q=mixed(a,b,c,f32(i)*s,f32(j)*s);let w=detailWeights(q);let N=normalize(q.n);
 // a vertex that the next coarser split lacks slides onto the edge between the two it lies between
 var d=vec2i(0);
 if(n==4u&&w.x<1.){if((i&1u)==1u&&(j&1u)==1u){d=vec2i(1,-1);}else if((i&1u)==1u&&(k&1u)==1u){d=vec2i(1,0);}else if((j&1u)==1u&&(k&1u)==1u){d=vec2i(0,1);}}
 let slides=any(d!=vec2i(0));
 let shaped=w.y>0.&&length(q.n)<1.5;
 let t1=normalize(cross(N,select(vec3f(1.,0.,0.),vec3f(0.,1.,0.),abs(N.y)<.9)));let t2=cross(N,t1);const E=.045;
 var here=vec4f(0.);var d1=vec3f(0.);var d2=vec3f(0.);var ends=vec3f(0.);
 let count=select(select(1u,3u,shaped),5u,slides);
 for(var m=0u;m<count;m++){
  var at=q.p;var out=N;var pin=q.pin;var by=w;
  if(m==1u){at+=t1*E;}else if(m==2u){at+=t2*E;}
  else if(m>2u){let side=select(-1,1,m==4u);let u=vec2f(vec2i(i32(i),i32(j))+d*side)*s;let e=mixed(a,b,c,u.x,u.y);
   at=e.p;out=normalize(e.n);pin=e.pin;by=detailWeights(e);}
  let r=rockDetail(at,out,pin,by);
  if(m==0u){here=r;}else if(m==1u){d1=r.xyz;}else if(m==2u){d2=r.xyz;}else{ends+=at+r.xyz;}
 }
 var p=q.p+here.xyz;
 if(slides){p=mix(ends*.5,p,w.x);}
 var nrm=q.n;
 if(shaped){
  // the normal of the shaped surface
  var m=normalize(cross(t1*E+d1-here.xyz,t2*E+d2-here.xyz));
  if(dot(m,N)<0.){m=normalize(m+N*1.2);}
  nrm=m;
 }
 // the fine shape fades near the floor, and so do the lines drawn for it
 let lines=w.x*smoothstep(.15,.9,q.p.y-terrainFloor(q.p.x,q.p.z));
 // Keep the exact baked shadow in baseline afternoon; smoothly blend to live ray-marched shadows for other sun directions.
 let baseW=1.-smoothstep(.005,.04,length(g.sun.xyz-vec3f(.35012,.88031,.32011)));
 let sh=select(mix(sunShadow(p+normalize(nrm)*.35,g.sun.xyz),q.l.y,baseW),q.l.y,baseW>.999);
 return O(g.vp*vec4f(p,1.),p,nrm,vec2f(q.l.x,sh)*(1.-here.w*vec2f(.45,.3)),vec4f(q.p,lines));}
`;
