// Render shader for hard and cup corals, anemones, sponges, black and whip corals, hydroids and turf. All of
// their surface detail is worked out here: they have no textures. Part numbers are those of growth/builder.
import { COMMON } from "./common";
import { look } from "./looks";
import { FLESH } from "./flesh";

/* PROTOTYPE (#144), look "natural": the skin of a hard coral at the scale of a whole colony. Pale tops and dark grooves
   (from the shape), fine grain that stays above a pixel, and patches where the coral has died and brown turf grows. */
const LIVING = /*wgsl*/ `
  if(part==1){
   let lit=smoothstep(.45,1.05,shade);
   alb*=mix(.62,1.22,lit);
   let g1=1.-smoothstep(.2,.5,foot*55.);let g2=1.-smoothstep(.2,.5,foot*170.);
   alb*=1.+.34*(vn(i.q*55.)-.5)*g1+.4*(vn(i.q*170.)-.5)*g2;
   n=normalize(n+(vec3f(vn(i.q*62.),vn(i.q*62.+5.),vn(i.q*62.+9.))-.5)*.42*g1+(vec3f(vn(i.q*190.),vn(i.q*190.+5.),vn(i.q*190.+9.))-.5)*.4*g2);
   // Porites: knobs a few centimetres wide, bent out of line by noise, with dark grooves between them
   if(i.k.x<.007){
    let q=i.q+(vec3f(vn(i.q*19.),vn(i.q*19.+7.),vn(i.q*19.+13.))-.5)*.03;let k=1.-smoothstep(.25,.7,foot/.03);
    // Points scattered through the block are laid flat onto the face, so that each makes a whole round knob; where
    // two meet the higher one shows, with a soft groove between. Measured from the shape's own face, not the bumps.
    let N0=normalize(i.n)*sign(dot(i.n,V_)+1e-6);
    let c=q/.03;let b=floor(c);var sum=1e-5;var lean=vec3f(0.);
    if(k>0.){for(var j=0;j<27;j++){let o=b+vec3f(f32(j%3),f32((j/3)%3),f32(j/9))-1.;let h=hash(o);
     let d=o+.5+(vec3f(h,fract(h*17.),fract(h*131.))-.5)*.8-c;let deep=dot(d,N0);let t=d-N0*deep;
     let m=pow((.7+.3*fract(h*53.))*exp(-deep*deep*1.3-dot(t,t)*1.7),14.);sum+=m;lean-=t*m;}}
    let high=smoothstep(.36,.74,pow(sum,1./14.));lean/=sum;let sunny=dot(lean,g.sun.xyz)*.9+dot(lean,V_)*.1;
    alb*=mix(.8,(.5+.56*high)*clamp(1.+1.5*sunny,.45,1.6),k);ao*=mix(.85,.4+.6*high,k);n=normalize(n+lean*1.9*k);}
   // honeycomb: pale raised walls round dark pits
   if(i.k.x>.02){
    let k=1.-smoothstep(.2,.6,foot/.034);let v=cells(i.q/.034);let pit=smoothstep(.1,.42,v.b-v.a);
    let tg=v.to-n*dot(v.to,n);alb=mix(alb,mix(i.col*1.02,i.trunk*(.42+.3*v.id),pit)*(.85+.3*vn(i.q*170.)),k);
    ao*=1.-.35*pit*k;n=normalize(n+tg*1.1*smoothstep(.5,.15,v.b-v.a)*k);}
   // plates show the lines they grew by, and a pale living rim
   if(i.k.x>.007&&i.k.x<.009){alb*=.86+.22*sin(i.u.y*34.+vn(i.q*9.)*5.)*(1.-smoothstep(.2,.6,dv*34.));alb=mix(alb,i.col*1.5,smoothstep(.9,.985,i.u.y)*.7);}
   // the dead patches: each colony has its own, more of them low down and in the grooves
   let w=vn(i.q*4.2+i.col*90.)+.34*(vn(i.q*17.)-.5)+.2*(vn(i.q*60.)-.5)+.3*(1.-lit);
   let dead=smoothstep(.84,.93,w)*step(i.u.y,.97);
   let fuzz=.5+.9*vn(i.q*43.)*(.5+vn(i.q*130.));
   alb=mix(alb,mix(vec3f(.085,.07,.038),vec3f(.15,.125,.1),vn(i.q*23.+4.))*fuzz,dead*.9);
   // a pale lip where the living skin ends
   alb=mix(alb,i.col*1.15,smoothstep(.79,.84,w)*(1.-smoothstep(.84,.88,w))*.2);
  }`;

export const REEF =
  COMMON +
  /*wgsl*/ `
struct O{@builtin(position)c:vec4f,@location(0)p:vec3f,@location(1)n:vec3f,@location(2)u:vec4f,@location(3)@interpolate(flat)col:vec3f,@location(4)@interpolate(flat)trunk:vec3f,@location(5)@interpolate(flat)m:vec3f,@location(6)q:vec3f,@location(7)caus:f32,@location(8)@interpolate(flat)k:vec3f,@location(9)torch:f32};
fn unpack(x:f32)->vec3f{let i=u32(x);return pow(vec3f(f32(i>>16u),f32((i>>8u)&255u),f32(i&255u))/255.,vec3f(2.2));}
@vertex fn vs(@location(0)p:vec3f,@location(1)n:vec3f,@location(2)uv:vec2f,@location(3)ps_:vec2f,@location(8)off:vec3f,@location(9)ph_:f32,@location(4)ps:vec4f,@location(5)uy:vec4f,@location(6)cs:vec4f,@location(7)l:vec4f,@location(10)o:vec4f)->O{
 let U=uy.xyz;let a=normalize(cross(U,select(vec3f(0,1,0),vec3f(1,0,0),abs(U.y)>.9)));let b=cross(U,a);let s=sin(uy.w);let c=cos(uy.w);
 let X=a*c+b*s;let Z=cross(X,U);
 let open=o.x;let part=i32(ps_.x+.5)%16;
 // a closing polyp draws each corner back to where it came from, until nothing of it is left
 let q=p-off*(1.-open);
 var w=ps.xyz+(X*q.x+U*q.y+Z*q.z)*ps.w;
 // a sponge on a wreck is lumpy and uneven in outline
 if(part==3&&l.x>1.5){w+=(X*n.x+U*n.y+Z*n.z)*(vn(w*11.)+.5*vn(w*27.)-.75)*.2*ps.w;}
 // the same surge as the soft corals, so neighbours lean together; how far each bends is its species' own
 let ph=ps.x*.5+ps.z*.4;let t=g.cam.w;let h=max(q.y,0.);
 let surge=vec3f(sin(t*.9+ph)+.35*sin(t*2.1+ph*1.7),.0,.7*cos(t*.8+ph)+.25*sin(t*1.7+ph*2.3));
 w+=surge*h*h*cs.w*ps.w;
 // and each tentacle, frond or strand stirs by itself, more towards its tip
 var tip=0.;if(part==2||part==8||part==4){tip=uv.y*uv.y*open;if(part!=2){tip=uv.y*uv.y;}}
 let f=ph_+dot(ps.xyz,vec3f(3.1,1.7,2.3));
 w+=vec3f(sin(t*1.5+f+q.y*9.),.45*sin(t*1.1+f*2.),cos(t*1.2+f*1.3+q.x*11.))*(o.y*ps.w*tip);
 let N=normalize(X*n.x+U*n.y+Z*n.z);
 var caus=1.;let far=distance(ps.xyz,g.cam.xyz);if(far<9.){caus=mix(sunCaus(w),1.,smoothstep(6.5,9.,far));}
 return O(g.vp*vec4f(w,1.),w,N,vec4f(uv,ps_),cs.rgb,unpack(l.w),vec3f(l.xyz),p*ps.w,caus,vec3f(o.zw,open),torchReach(w,N));}
` +
  FLESH +
  /*wgsl*/ `
// The nearest and second nearest of points scattered one to a cell: the way to the nearest, and both distances.
struct V{to:vec3f,a:f32,b:f32,id:f32};
fn cells(q:vec3f)->V{
 let i=floor(q);let f=q-i;var r=V(vec3f(0),9.,9.,0.);
 let s=select(vec3f(-1),vec3f(0),f>vec3f(.5));
 for(var z=0;z<2;z++){for(var y=0;y<2;y++){for(var x=0;x<2;x++){
  let c=s+vec3f(f32(x),f32(y),f32(z));let h=hash(i+c);
  let d=c+.5+(vec3f(h,fract(h*17.),fract(h*131.))-.5)*.62-f;let l=length(d);
  if(l<r.a){r.b=r.a;r.a=l;r.to=d;r.id=h;}else if(l<r.b){r.b=l;}}}}
 return r;}
@fragment fn fs(i:O)->@location(0)vec4f{
 // 16 more than its part marks a shape made for the magnified view
 if(inTheWay(i.p)){discard;}
 let code=i32(i.u.z+.5);let part=code%16;let close=code>=16;let shade=i.u.w;
 let noise=fract(52.9829189*fract(dot(floor(i.c.xy),vec2f(.06711056,.00583715))));let fade=i.m.z;
 if((fade>0.&&noise>=fade)||(fade<0.&&noise<-fade)){discard;}
 let V_=normalize(g.cam.xyz-i.p);var n=normalize(i.n);
 // derivatives must be taken on every pixel, so before any branch
 let foot=length(fwidth(i.q));let du=fwidth(i.u.x);let dv=fwidth(i.u.y);
 let open=i.k.z;
 // the magnified view's share: 0 in the ordinary view, and wherever a pixel covers more than the detail it brings
 let cu=select(0.,1.-smoothstep(.0003,.0008,foot),close);
 var alb=i.trunk;var glow=.2;var wet=.02;var alpha=1.;var ao=1.;
 if(part==1||part==3){
  if(dot(n,V_)<0.){n=-n;}
  // a sheet's rim breaks up into the rock, and darkens as it thins
  if(i.u.y<0.){
   let in_=-1.-i.u.y;
   if(i.m.x<1.5){if(vn(i.q*34.+11.)*.6+vn(i.q*93.)*.4>.18+in_*4.){discard;}}
   // on a wreck it breaks up far into the sheet, in bays as well as crumbs
   else if(vn(i.q*13.+11.)*.6+vn(i.q*41.)*.4>.2+in_*1.3){discard;}
   ao=.55+.45*smoothstep(0.,.25,in_);
  }
  let cell=i.k.x;
  // detail fades out as a cell shrinks towards a pixel
  let near=1.-smoothstep(${look === "natural" ? ".14,.36" : ".25,.6"},foot/cell);
  alb=${look === "natural" ? "select(i.trunk*(.55+.9*fbm(i.q*14.)),mix(i.trunk,i.col,.25+.6*fbm(i.q*3.+7.)),part==1)" : "i.trunk*(.55+.9*fbm(i.q*14.))"};
  n=normalize(n+(vec3f(vn(i.q*27.),vn(i.q*27.+5.),vn(i.q*27.+9.))-.5)*.75*(1.-smoothstep(.15,.5,foot*27.)));
  if(near>0.){
   let v=cells(i.q/cell);let edge=v.b-v.a;let dir=v.to/max(v.a,.01);let tg=dir-n*dot(dir,n);
   if(part==1){
    // each corallite: a raised pale wall, a ring inside it and a dark mouth, the tip colour in the middle
    let wall=1.-smoothstep(.02,.22,edge);let mouth=1.-smoothstep(.14,.3,v.a);
    let ring=smoothstep(.2,.32,v.a)*(1.-smoothstep(.32,.48,v.a));
    var c=mix(alb*.8,mix(i.trunk,i.col,.55),wall);c=mix(c,i.col,ring*(.5+.5*v.id));
    c=mix(c,mix(i.trunk*.35,i.col*1.15,step(.55,v.id)*.6+open*.3),mouth);
    alb=mix(alb,c,near);
    // the walls stand up, the middle sinks
    let slope=smoothstep(.55,.2,edge)*.9-smoothstep(.45,.1,v.a)*.8;
    n=normalize(n+tg*slope*near*.85);
    // close to, the wall is ridged across: the plates of its skeleton under the flesh
    if(cu>0.){
     let t1=normalize(cross(n,select(vec3f(0,1,0),vec3f(1,0,0),abs(n.y)>.9)));let turn=atan2(dot(v.to,cross(n,t1)),dot(v.to,t1));
     let on=smoothstep(.55,.3,edge)*smoothstep(.16,.28,v.a)*cu*near;
     let rib=sin(turn*26.+v.id*40.+vn(i.q*150.)*2.5);
     alb*=1.+.28*rib*on+.2*(vn(i.q*230.)-.5)*on;
     n=normalize(n+normalize(cross(n,tg)+vec3f(1e-5))*cos(turn*26.+v.id*40.)*.4*on);}
   }else{
    let hole=1.-smoothstep(.14,.36,v.a+(1.-i.k.y)*.16+v.id*.32);
    let vein=1.-smoothstep(.04,.2,edge);
    var c=alb*(.9+.2*v.id);
    c=mix(c,i.col,vein*.16*smoothstep(.35,.7,vn(i.q*31.)));c*=1.-hole*(.55+.35*i.k.y);
    alb=mix(alb,c,near);
    n=normalize(n+tg*(hole*(.4+i.k.y)-.12)*smoothstep(0.,.2,edge)*near);
    ao*=1.-hole*near*.35*i.k.y;
    // fine grain
    let f=cells(i.q/(cell*.34));n=normalize(n+(f.to-n*dot(f.to,n))*.32*smoothstep(0.,.3,f.b-f.a)*near*(1.-smoothstep(.2,.5,foot/(cell*.34))));
   }
  }else if(part==1){alb=mix(alb,i.col,.22);}
  // on a wreck no sheet or sponge is of one even colour, and sponges are full of pores
  ${look === "natural" ? LIVING : ""}
  if(i.m.x>1.5${look === "natural" ? "&&part==3" : ""}){
   alb*=.55+.9*smoothstep(.2,.8,vn(i.q*19.+2.));
   if(part==3){let v=cells(i.q/.034);let k=1.-smoothstep(.2,.5,foot/.034);
    let pore=(1.-smoothstep(.16,.34,v.a+v.id*.2))*k;alb*=1.-.75*pore;n=normalize(n+(v.to-n*dot(v.to,n))*.9*pore);}
  }
  // the pale growing edge of plates, and pale rims
  if(part==1){alb=mix(alb,i.col*1.1,smoothstep(.9,.98,i.u.y)*${look === "natural" ? ".25" : ".8"}*step(i.k.y,.5));}
  alb*=.82+.36*vn(i.q*71.);
  glow=select(.15,.35,part==3);wet=.025;
 }else if(part==2&&close&&i.u.y>.001){
  // close to, a tentacle is soft, clear flesh: smooth all round, paler and lit through towards its end, the tip
  // itself coloured
  let t=i.u.y;
  // a smooth normal leans away at the outline, and is not to be turned over there
  n=normalize(n-V_*min(dot(n,V_),0.)*1.05);
  let edge=1.-max(dot(n,V_),0.);
  alb=mix(mix(i.trunk,i.col,.3)*.45,i.col*.72,smoothstep(.05,.8,t));
  if(i.k.y>.5){alb*=mix(.7,1.25,smoothstep(.3,.7,.5+.5*sin(t*37.)));}
  // the muscle runs along it, seen faintly through the skin, and it is freckled with pale dots
  alb*=1.+.13*sin(i.u.x*75.4+vn(i.q*60.)*2.)*(1.-edge)+.16*(vn(i.q*140.)-.5);
  alb=mix(alb,alb*1.3+vec3f(.06),smoothstep(.7,.86,vn(i.q*520.))*.5*cu);
  alb=mix(alb,mix(i.col,vec3f(.68,.42,.5),.75),smoothstep(.82,.93,t));
  alb+=mix(i.col,vec3f(.8,.7,.55),.25)*edge*edge*.22;
  ao=.45+.55*smoothstep(0.,.55,t);
  glow=.35+.55*edge;wet=.02;
 }else if(part==2){
  let t=i.u.y;
  if(dot(n,V_)<0.){n=-n;}
  let base=mix(i.trunk,i.col,.55)*.75;
  alb=mix(base,i.col,smoothstep(.05,.75,t));
  // banded and knobbed tentacles, or a pale blunt tip
  if(i.k.y>.5){alb*=mix(.55,1.35,smoothstep(.3,.7,.5+.5*sin(t*37.)));}
  alb=mix(alb,mix(i.col,vec3f(.75,.72,.62),.55),smoothstep(.86,.99,t));
  // the disc: fine stripes running into the mouth
  if(t<.001){alb=base*(.6+.5*smoothstep(-.3,.6,sin(atan2(i.q.z,i.q.x)*52.+vn(i.q*40.)*3.)));}
  alb*=.85+.3*vn(i.q*55.);
  let rim=pow(1.-max(dot(n,V_),0.),2.);alb*=.8+.6*rim;glow=.6+.6*rim;wet=.02;
 }else if(part==0){
  if(dot(n,V_)<0.){n=-n;}
  let a=atan2(i.q.z,i.q.x);
  if(i.k.x<.00001){
   // a kind with next to no cell has a smooth, plain column: no pale dots, and only faint fine lines
   alb=i.trunk*(.92+.16*vn(i.q*23.))*(.97+.06*smoothstep(-.2,.7,sin(a*44.)));
  }else{
   alb=i.trunk*(.75+.5*vn(i.q*23.))*(.88+.24*smoothstep(-.2,.7,sin(a*44.)));
   let v=cells(i.q/.02);alb=mix(alb,mix(i.col,i.trunk,.5),(1.-smoothstep(.12,.3,v.a))*(1.-smoothstep(.2,.5,foot/.02)));
  }
  glow=.5;wet=.05;
 }else if(part==4){
  if(dot(n,V_)<0.){n=-n;}
  alb=mix(i.trunk,i.col,smoothstep(.2,1.,i.u.y))*(.6+.6*vn(i.q*46.));glow=.25;wet=.008;
  ao=.55+.45*i.u.y;
  // a hair seen close is shaded as if it were round, and is paler at its end
  if(close){let x=abs(i.u.x);alb*=(1.-.35*x*x)*(.85+.35*i.u.y)*(.8+.4*vn(i.q*330.));wet=0.;}
  // a wreck's tufts are lit as the face they stand on, or every other hair shows as a black fleck
  if(i.m.x>1.5){n=normalize(n*.3+vec3f(0.,1.,0.));ao=.75+.25*i.u.y;alb=mix(alb,i.col*(.7+.5*vn(i.q*90.)),.4);}
 }else if(part==9){
  if(dot(n,V_)<0.){n=-n;}
  // close to, the mat is no sheet: its threads stand on the rock itself
  if(close){discard;}
  // the mat under the turf: patches of its colours, thinning to nothing at a ragged edge
  let a=vn(i.q*31.);let b=vn(i.q*11.+7.);
  if(vn(i.q*38.+3.)*.6+vn(i.q*97.)*.4>.2+i.u.y*.55){discard;}
  alb=mix(i.trunk*(.6+.8*a),i.col*.6,smoothstep(.45,.75,b));
  // purple patches on the reef, rust on a wreck
  alb=mix(alb,select(vec3f(.2,.09,.11),vec3f(.2,.11,.04),i.m.x>1.5),smoothstep(.62,.8,vn(i.q*19.+21.))*.7)*1.35;
  let k=1.-smoothstep(.2,.5,foot/.016);
  let v=cells(i.q/.016);alb*=mix(1.,.75+.5*v.id,k);n=normalize(n+(v.to-n*dot(v.to,n))*.45*smoothstep(0.,.35,v.b-v.a)*k);
  glow=.2;wet=.01;
 }else if(part==5){
  if(dot(n,V_)<0.){n=-n;}
  let rib=sin(i.u.x*100.5)*(1.-smoothstep(.2,.55,du*16.));
  alb=i.trunk*(.72+.56*vn(i.q*120.))*(1.+.16*rib);
  alb=mix(alb,i.trunk*.45,smoothstep(.55,.8,vn(i.q*9.))*.6);
  alb=mix(alb,i.col,smoothstep(.55,.74,i.u.y)*(1.-smoothstep(.76,.95,i.u.y))*.55);
  let t=normalize(cross(n,vec3f(.2,.9,.4)));n=normalize(n+t*rib*.22);
  glow=.25;wet=.04;
 }else if(part==6){
  if(dot(n,V_)<0.){n=-n;}
  // thin walls running into the mouth
  let septa=.5+.5*sin(i.u.x*150.8)*(1.-smoothstep(.2,.55,du*24.));
  alb=mix(i.trunk,i.col,.55)*(.35+.9*septa*(1.-i.u.y*.4));
  alb*=1.-.88*smoothstep(.35,.9,i.u.y);glow=.35;wet=.05;
 }else if(part==7){
  if(dot(n,V_)<0.){n=-n;}
  let near=1.-smoothstep(.25,.6,foot/.009);
  alb=i.trunk*(.75+.5*vn(i.q*27.));
  alb=mix(alb,i.col,max(smoothstep(.75,1.,i.u.y),smoothstep(.8,1.25,shade)*.55));
  if(near>0.){let v=cells(i.q/.009);let dot_=1.-smoothstep(.18,.38,v.a);
   alb=mix(alb,i.col*1.1,dot_*near*.55);n=normalize(n-(v.to-n*dot(v.to,n))*near*.9);}
  glow=.35;wet=.02;
 }else if(part==10){
  // a gorgonian's twig, knobbly with polyps; only its ends are the light colour
  if(dot(n,V_)<0.){n=-n;}
  let x=abs(i.u.x);
  if(x>1.-(1.-smoothstep(.0015,.004,foot))*.75*vn(i.q*190.)){discard;}
  alb=mix(i.trunk,i.col,select(smoothstep(.62,.95,i.u.y),1.,shade>1.24));
  alb*=(.75+.5*vn(i.q*150.))*(1.-.25*x*x);
  // the water takes the red first: a few metres off, a bush is a dark blue-violet and only its tips still show
  let far=distance(i.p,g.cam.xyz);
  ${look === "natural" ? "" : "alb=mix(alb,alb*vec3f(.02,.04,.045)+vec3f(.001,.002,.003),smoothstep(1.4,5.,far));"}
  glow=.25;wet=.006;
 }else{
  // a feather: a stem with two rows of side hairs, cut from a flat strip
  if(dot(n,V_)<0.){n=-n;}
  let x=abs(i.u.x);let y=i.u.y*34.-x*4.5;
  let fy=max(dv*34.+du*4.5,.001);
  let hair=clamp((.2+.09*open-abs(fract(y)-.5))/fy+.5,0.,1.)*step(x,.75+.22*vn(vec3f(floor(y)*.7,i.u.x*.3,0.)*3.));
  let stem=clamp((.11-x)/max(du,.001)+.5,0.,1.);
  alpha=max(stem,mix(hair,.42,smoothstep(.35,.9,fy))*(1.-.3*x));
  if(alpha<.06){discard;}
  alb=mix(i.trunk,i.col,max(smoothstep(.1,.5,x),smoothstep(.85,1.,i.u.y))*(.75+.25*open));
  alb*=.8+.4*vn(i.q*90.);glow=.5;wet=.01;
 }
 // through the magnified view: skin and skeleton have a grain
 if(cu>0.&&part!=8&&part!=2&&part!=4){
  let a=vn(i.q*330.)-.5;let b=vn(i.q.zxy*870.+5.)-.5;
  alb*=1.+(a*.5+b*.4)*cu;
  alb=mix(alb,alb*1.25+vec3f(.02),smoothstep(.74,.88,vn(i.q.yzx*760.+3.))*cu*.35);
  n=normalize(n+(vec3f(vn(i.q*410.),vn(i.q*410.+7.),vn(i.q*410.+13.))-.5)*.55*cu);
 }
 let ship=step(1.5,i.m.x);
 let c=flesh(alb*clamp(shade,0.,1.3),i.p,n,V_,clamp((i.m.x-2.*ship)*ao*(.4+.6*min(shade,1.)),0.,1.),i.m.y,i.caus,glow,wet,i.torch);
 var col=fog(c,i.p);
 return vec4f(col,alpha);}
`;
