// Paints the tileable surface materials, once, in compute shaders. Everything here repeats exactly at the edge
// of the tile: all noise and all scattered shapes wrap on a whole number of cells.
//
// The first pass writes colour and height. The second reads the height back and writes the slope (for the
// normal), the shading in the crevices, and where the material covers what is under it.

/** The layers of the texture arrays. */
export const LAYERS = [
  "rock",
  "coralline",
  "turf",
  "sponge",
  "barnacles",
  "oysters",
  "sand",
  "plating",
  "rust",
] as const;
export type LayerName = (typeof LAYERS)[number];

/** For each layer: the side of its tile in metres, and the height of its relief in metres. */
export const TILES: Record<LayerName, { size: number; relief: number }> = {
  rock: { size: 1.7, relief: 0.085 },
  coralline: { size: 0.9, relief: 0.028 },
  turf: { size: 0.55, relief: 0.018 },
  sponge: { size: 0.95, relief: 0.045 },
  barnacles: { size: 0.62, relief: 0.03 },
  oysters: { size: 0.68, relief: 0.035 },
  sand: { size: 1.3, relief: 0.012 },
  plating: { size: 3.2, relief: 0.045 },
  rust: { size: 0.8, relief: 0.014 },
};

export const SIZE = 768;

export const PAINT_SURFACES = /*wgsl*/ `
@group(0)@binding(0) var o:texture_storage_2d<rgba16float,write>;
const TAU=6.2831853;
fn h4(c:vec2i,s:u32)->vec4f{var v=vec4u(vec2u(c+vec2i(1024)),s,s*7u+13u);v=v*1664525u+1013904223u;
 v.x+=v.y*v.w;v.y+=v.z*v.x;v.z+=v.x*v.y;v.w+=v.y*v.z;v^=v>>vec4u(16u);v.x+=v.y*v.w;v.y+=v.z*v.x;v.z+=v.x*v.y;v.w+=v.y*v.z;
 return vec4f(v>>vec4u(8u))/16777216.;}
fn wrap(c:vec2i,f:i32)->vec2i{return ((c%vec2i(f))+vec2i(f))%vec2i(f);}
// value noise over u in the unit square, f cells a side, repeating
fn vnp(u:vec2f,f:i32,s:u32)->f32{let p=u*f32(f);let i=vec2i(floor(p));var t=fract(p);t=t*t*(3.-2.*t);
 let a=h4(wrap(i,f),s).x;let b=h4(wrap(i+vec2i(1,0),f),s).x;let c=h4(wrap(i+vec2i(0,1),f),s).x;let d=h4(wrap(i+vec2i(1,1),f),s).x;
 return mix(mix(a,b,t.x),mix(c,d,t.x),t.y);}
fn fbp(u:vec2f,f:i32,s:u32,n:i32)->f32{var v=0.;var a=.5;var k=f;var sum=0.;for(var i=0;i<n;i++){v+=a*vnp(u,k,s+u32(i)*11u);sum+=a;a*=.55;k*=2;}return v/sum;}
fn warp(u:vec2f,f:i32,s:u32,by:f32)->vec2f{return u+(vec2f(fbp(u,f,s,3),fbp(u,f,s+50u,3))-.5)*by;}
struct Wo{f1:f32,f2:f32,id:vec4f,d:vec2f};
fn worley(u:vec2f,f:i32,s:u32)->Wo{let p=u*f32(f);let i=vec2i(floor(p));var w=Wo(9.,9.,vec4f(0.),vec2f(0.));
 for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let c=i+vec2i(x,y);let r=h4(wrap(c,f),s);let d=p-(vec2f(c)+.15+.7*r.xy);let l=length(d);
  if(l<w.f1){w.f2=w.f1;w.f1=l;w.id=h4(wrap(c,f),s+1u);w.d=d;}else if(l<w.f2){w.f2=l;}}}return w;}
fn rot(a:f32,v:vec2f)->vec2f{let c=cos(a);let s=sin(a);return vec2f(c*v.x+s*v.y,c*v.y-s*v.x);}
struct P{c:vec3f,h:f32};

fn rock(u:vec2f)->P{
 let w=warp(u,5,1u,.09);let big=fbp(w,4,2u,5);let mid=fbp(warp(u,9,3u,.05),11,4u,4);
 let cl=worley(warp(u,7,5u,.10),5,6u);let crack=smoothstep(.0,.10,cl.f2-cl.f1+.04*(vnp(u,40,7u)-.5));
 let open=smoothstep(.38,.60,fbp(u,3,8u,3));let cr=(1.-crack)*open;
 let fine=worley(warp(u,23,9u,.02),19,10u);let cr2=(1.-smoothstep(.0,.07,fine.f2-fine.f1))*smoothstep(.55,.75,vnp(u,11,11u));
 let pw=worley(warp(u,31,12u,.012),17,13u);var pit=0.;if(pw.id.x<.34){let r=.10+.30*pw.id.y*pw.id.y;pit=smoothstep(r,r*.35,pw.f1);}
 let sw=worley(u,57,14u);var pit2=0.;if(sw.id.x<.30){pit2=smoothstep(.34,.10,sw.f1);}
 let lump=worley(warp(u,13,15u,.03),12,16u);let bump=max(0.,1.-lump.f1*lump.f1*1.6)*lump.id.z;
 let grain=vnp(u,192,17u);let speck=worley(u,96,18u);
 var h=.50+.62*(big-.5)+.26*(mid-.5)+.22*bump-.30*cr-.06*cr2-.20*pit-.08*pit2+.05*(grain-.5);
 var c=mix(vec3f(.135,.108,.088),vec3f(.34,.29,.225),smoothstep(.30,.72,fbp(w,6,19u,4)));
 c=mix(c,vec3f(.24,.22,.19),smoothstep(.52,.70,fbp(u,8,20u,4))*.7);
 c=mix(c,vec3f(.21,.135,.085),smoothstep(.55,.72,fbp(u,13,21u,3))*.6);
 c*=(.72+.56*grain)*(1.-.62*cr)*(1.-.18*cr2)*(1.-.60*pit)*(1.-.40*pit2);
 if(speck.id.x<.05){c=mix(c,vec3f(.50,.45,.36),smoothstep(.40,.15,speck.f1)*.6);}
 return P(c,h);}

// lumpy nodules and lobed plates; near grey, to be tinted
fn coralline(u:vec2f)->P{
 let w=warp(warp(u,9,31u,.085),31,42u,.022);let a=worley(w,9,32u);let dome=sqrt(max(0.,1.-a.f1*a.f1*1.25));let groove=(1.-smoothstep(.0,.09,a.f2-a.f1))*smoothstep(.45,.70,vnp(u,23,41u));
 let b=worley(warp(u,19,33u,.03),27,34u);let knob=max(0.,1.-b.f1*b.f1*2.4)*step(.35,b.id.x);
 let gr=vnp(u,150,35u);let po=worley(u,80,36u);let pore=step(.75,po.id.x)*smoothstep(.28,.08,po.f1);
 let ring=smoothstep(.55,1.,sin(a.f1*19.+3.*vnp(u,30,37u)));
 let h=.14+.34*dome*(.5+.5*a.id.y)+.28*knob+.26*fbp(u,13,38u,4)-.12*groove+.04*gr-.06*pore+.025*ring;
 var v=(.66+.36*a.id.x)*(.80+.40*fbp(w,21,39u,3))*(.86+.28*gr)*(1.-.45*groove)*(1.-.35*pore)*(.92+.16*ring);
 let margin=smoothstep(.10,.16,a.f2-a.f1)*smoothstep(.30,.19,a.f2-a.f1);v+=.30*margin*step(.4,a.id.z)+.22*knob*step(.6,b.id.y);
 let pale=smoothstep(.62,.80,fbp(u,11,40u,3));
 return P(mix(vec3f(v),vec3f(v*1.25+.12),pale*.55),h);}

// a low fuzz of short strands
fn strand(u:vec2f,f:i32,s:u32)->vec3f{let p=u*f32(f);let i=vec2i(floor(p));var best=0.;var tone=0.;var tip=0.;
 for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let c=i+vec2i(x,y);for(var k=0u;k<3u;k++){let r=h4(wrap(c,f),s+k*3u);let q=h4(wrap(c,f),s+k*3u+1u);
  let a=r.z*TAU;let dir=vec2f(cos(a),sin(a));let d=p-(vec2f(c)+r.xy);let len=.45+.55*r.w;let t=clamp(dot(d,dir)/len,0.,1.);
  let bend=vec2f(-dir.y,dir.x)*(q.x-.5)*.5*t*t;let dist=length(d-dir*len*t-bend);let wd=.10*(1.-.6*t)+.02;
  let v=smoothstep(wd,wd*.3,dist)*(.35+.65*t)*(.6+.4*q.y);if(v>best){best=v;tone=q.z;tip=t;}}}}return vec3f(best,tone,tip);}
fn turf(u:vec2f)->P{
 let a=strand(warp(u,7,61u,.04),17,62u);let b=strand(u,31,75u);let base=fbp(u,9,63u,4);
 let h=.18+.30*base+.42*a.x+.26*b.x;
 var c=mix(vec3f(.080,.064,.034),vec3f(.170,.115,.058),smoothstep(.35,.7,base));
 let t=select(b,a,a.x>b.x);let m=max(a.x,b.x);
 let sc=mix(mix(vec3f(.14,.125,.050),vec3f(.29,.150,.070),t.y),vec3f(.46,.37,.22),t.z*t.z*.7);
 c=mix(c,sc,smoothstep(.05,.45,m));c*=(.62+.55*h)*(.8+.4*vnp(u,170,64u));
 return P(c,h);}

// soft cushions with pores; near grey, to be tinted
fn sponge(u:vec2f)->P{
 let w=warp(u,6,91u,.07);let cush=fbp(w,5,92u,4);let a=worley(warp(u,11,93u,.05),8,94u);let lobe=sqrt(max(0.,1.-a.f1*a.f1*1.1));
 let os=worley(warp(u,29,95u,.010),13,96u);var hole=0.;var rim=0.;
 if(os.id.x<.62){let r=.11+.17*os.id.y;hole=smoothstep(r,r*.6,os.f1);rim=smoothstep(r*2.1,r*1.2,os.f1)*(1.-hole);}
 let p=worley(u,66,97u);let pore=step(.35,p.id.x)*smoothstep(.34,.10,p.f1);
 let vein=1.-smoothstep(.0,.14,a.f2-a.f1);let fib=vnp(warp(u,40,98u,.02),120,99u);
 let h=.20+.30*cush+.34*lobe+.20*rim-.55*hole-.07*pore-.12*vein+.05*fib;
 var v=(.60+.55*cush)*(.82+.36*fib)*(1.-.40*pore)*(1.+.40*rim)*(1.-.35*vein);
 v=mix(v,.10,hole);
 return P(vec3f(v),h);}

// volcano-like cones of six ridged wall plates round a dark diamond opening, in clusters
fn barnacles(u:vec2f)->P{
 var best=P(vec3f(.085,.070,.048),0.);let gr=vnp(u,180,121u);let fz=vnp(u,70,122u);
 let fs=array<i32,4>(9,15,25,41);
 for(var k=0;k<4;k++){let f=fs[k];let p=warp(u,30,123u,.006)*f32(f);let i=vec2i(floor(p));let s=130u+u32(k)*5u;
  for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let c=i+vec2i(x,y);let r=h4(wrap(c,f),s);let q=h4(wrap(c,f),s+1u);
   let ctr=vec2f(c)+.5+(r.xy-.5)*.72;let cluster=vnp(ctr/f32(f),5,124u);
   if(cluster+.30*(q.x-.5)<select(.50,.40,k>1)){continue;}
   let R=(.34+.36*r.z*r.z+.08*r.w);let d=rot(r.w*TAU,p-ctr)*vec2f(1.,1.12);let th=atan2(d.y,d.x);
   let sect=th/TAU*6.+.5;let cell6=floor(sect);let across=abs(fract(sect)-.5)*2.;
   let rr=length(d)/(R*(1.+.075*cos(th*6.)+.09*(vnp(u,60,125u)-.5)+.03*sin(th*19.+q.y*9.)));
   if(rr>=1.){continue;}
   let scale=array<f32,4>(1.,.78,.55,.34)[k]*(.75+.5*q.y);
   let broken=q.z<.16;let grown=q.w>.74;
   let op=.40+.06*q.x;
   var hh=0.;var v=0.;var col=mix(vec3f(.50,.43,.32),vec3f(.31,.24,.18),q.y);
   let ridge=abs(fract(th/TAU*26.+.6*vnp(u,45,126u))-.5)*2.;
   let suture=smoothstep(.80,.97,across);
   if(rr>op){let t=(1.-rr)/(1.-op);hh=.16+.84*pow(t,.70);hh*=1.-.14*ridge*(1.-t*.5);hh*=1.-.22*suture;
    v=(.55+.55*t)*(1.-.38*ridge*(1.-.4*t))*(1.-.55*suture);
    v*=.88+.24*h4(vec2i(i32(cell6),0),s+2u).x;
    v*=1.+.25*sin(rr*34.+fz*5.)*.5;
    v+=.35*smoothstep(.20,.0,abs(rr-op-.05));}
   else{let t=rr/op;hh=.80-.22*(1.-t);let dd=rot(1.1*r.x,d)/(R*op);let dia=abs(dd.x)*.95+abs(dd.y)*1.75;
    v=mix(.55,.32,1.-t);
    if(dia<.92){let slit=smoothstep(.10,.03,abs(dd.y));let lips=smoothstep(.22,.10,abs(abs(dd.y)-.19));
     hh=.50+.20*lips-.14*slit;v=.10+.62*lips*(.7+.6*vnp(u,200,127u));v*=1.-.8*slit;}
    else if(dia<1.12){v=.07;hh=.44;}}
   if(broken){if(rr<.72){hh=.14+.06*gr;v=.13+.10*gr+.12*ridge*smoothstep(.45,.72,rr);col=vec3f(.45,.33,.25);}
    else{hh*=.55+.55*vnp(u,55,128u);}}
   var colr=col*v*(.82+.36*gr)*(.88+.24*fz);
   if(grown){let patchy=smoothstep(.34,.62,fbp(u,17,129u,3));let over=select(select(vec3f(.19,.12,.065),vec3f(.34,.10,.17),r.x>.45),vec3f(.40,.18,.06),r.x>.82);
    colr=mix(colr,over*(.45+.75*v)*(.7+.6*gr),patchy*.85);hh+=.07*patchy*(fz-.3);}
   hh=hh*scale*min(1.,R*1.9)+.015*(gr-.5);
   if(hh>best.h){best=P(colr,hh);}
  }}}
 return best;}

// Heaped rough shells whose two halves meet in a sharp zigzag, as cock's comb and rock oysters do: a few deep
// folds, a dark gape between pale lips, and a skin of crusts and knobs.
fn oysters(u:vec2f)->P{
 var best=P(vec3f(.085,.060,.052),0.);let gr=vnp(u,160,151u);
 let knobs=worley(warp(u,37,159u,.008),43,161u);let knob=max(0.,1.-knobs.f1*knobs.f1*3.)*step(.55,knobs.id.x);
 let patch_=fbp(u,14,157u,3);let patch2=fbp(u,23,158u,3);
 let fs=array<i32,3>(7,9,14);
 for(var k=0;k<3;k++){let f=fs[k];let p=warp(u,21,152u,.014)*f32(f);let i=vec2i(floor(p));let s=160u+u32(k)*5u;
  for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let c=i+vec2i(x,y);let r=h4(wrap(c,f),s);let q=h4(wrap(c,f),s+1u);
   let ctr=vec2f(c)+.5+(r.xy-.5)*.75;if(vnp(ctr/f32(f),4,153u)+.35*(q.x-.5)<.47){continue;}
   let R=.62+.22*r.z;let d=rot(r.w*TAU,p-ctr);
   let e=vec2f(d.x/R,d.y/(R*(.62+.20*q.z)));
   let th=atan2(e.y,e.x);
   // the folds, a whole number of them round the shell so that they close on themselves, deep at the lip and
   // smoothed away towards the hinge
   let folds=5.+floor(q.y*3.);let lipward=smoothstep(-.75,.55,cos(th));
   let zig=mix(.5,abs(fract(th/TAU*folds+.75*vnp(u,16,155u)+q.w)*2.-1.),.12+.88*lipward);
   let rr=length(e)/((.86+.30*zig+.22*(vnp(u,29,154u)-.5))*(.86+.20*lipward));if(rr>=1.){continue;}
   let body=sqrt(max(0.,1.-rr*rr*rr));
   let ridge=zig*smoothstep(.10,.85,rr);
   // ragged growth ridges, one behind another
   let lam=fract(rr*4.2+.8*vnp(u,30,156u));let lip=smoothstep(.62,.90,lam)*smoothstep(1.,.90,lam);
   let gape=smoothstep(.060,.020,abs(rr-.80))*lipward;let lips=smoothstep(.14,.06,abs(rr-.80))*(1.-gape)*lipward;
   var hh=.16+.38*q.w+body*(.20+.20*ridge)+.035*lip*body-.14*gape+.09*knob;
   hh*=smoothstep(1.,.88,rr)*.30+.70;
   var colr=mix(vec3f(.165,.105,.085),vec3f(.36,.26,.20),q.y);
   colr=mix(colr,vec3f(.26,.085,.12),step(.55,q.x)*.6);
   colr*=(.55+.90*gr)*(.50+.50*body)*(.72+.56*ridge);
   colr=mix(colr,vec3f(.52,.42,.36),lip*.14+lips*.55);
   colr=mix(colr,vec3f(.026,.012,.016),gape);
   // crusts and sponge over the shell, leaving the gape
   colr=mix(colr,vec3f(.20,.115,.055),smoothstep(.50,.68,patch_)*.65*(1.-gape));
   colr=mix(colr,vec3f(.38,.095,.045),smoothstep(.58,.68,patch2)*.7*(1.-gape));
   colr=mix(colr,vec3f(.46,.36,.30),knob*.45*(1.-gape));
   if(hh>best.h){best=P(colr,hh);}
  }}}
 return best;}

fn sand(u:vec2f)->P{
 let a=worley(u,170,181u);let b=worley(warp(u,60,182u,.004),90,183u);
 let low=fbp(u,6,184u,4);let gr=vnp(u,384,185u);
 var h=.28+.30*(low-.5)+.16*max(0.,1.-a.f1*a.f1*2.)*a.id.y+.10*gr;
 var c=vec3f(.50,.40,.29)*(.86+.28*a.id.x)*(.90+.20*low)*(.93+.14*gr);
 if(a.id.z<.04){c=vec3f(.20,.16,.12);} else if(a.id.z>.93){c=vec3f(.68,.61,.49);}
 if(b.id.x<.10){let m=smoothstep(.46,.28,b.f1);c=mix(c,mix(vec3f(.42,.28,.20),vec3f(.74,.66,.52),b.id.y),m);h+=m*.22;}
 // shells and shards
 let f=13;let p=u*f32(f);let i=vec2i(floor(p));
 for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){let cc=i+vec2i(x,y);let r=h4(wrap(cc,f),186u);let q=h4(wrap(cc,f),187u);if(q.x>.42){continue;}
  let d=rot(r.w*TAU,p-(vec2f(cc)+.2+.6*r.xy));let R=.16+.26*r.z*r.z;
  let fan=d-vec2f(0.,-R*.75);let th=atan2(fan.x,fan.y);let rl=length(fan)/(R*1.7);
  var m=0.;var ridge=0.;var lift=0.;
  if(q.y<.55){ // a ribbed fan shell
   if(abs(th)<1.05&&rl<1.+.05*sin(th*22.)){m=1.;ridge=sin(th*17.);lift=.30+.25*sqrt(max(0.,1.-length(d/R)*length(d/R)*.8))+.06*ridge+.04*sin(rl*30.);}}
  else if(q.y<.85){ // a broken rim
   let ring=abs(length(d)-R);if(ring<R*.26&&d.y>-.25*R){m=1.;ridge=sin(atan2(d.y,d.x)*14.);lift=.30+.16*(1.-ring/(R*.26));}}
  else{ // a pebble of coral rubble
   let l=length(d*vec2f(1.,1.5))/(R*.9)+.25*(vnp(u,90,188u)-.5);if(l<1.){m=1.;ridge=vnp(u,200,189u)*2.-1.;lift=.30+.45*sqrt(1.-l*l);}}
  if(m>0.&&lift>h){h=lift;var sc=mix(vec3f(.60,.44,.30),vec3f(.86,.80,.66),q.z);sc=mix(sc,vec3f(.46,.20,.17),step(.72,q.w));
   c=sc*(.74+.34*ridge)*(.78+.40*gr);}
 }}
 return P(c,h);}

// riveted strakes under a felt of fine growth: muted olive, tan and grey-green
fn plating(u:vec2f)->P{
 let gr=vnp(u,384,201u);let felt=fbp(warp(u,40,202u,.01),48,203u,3);
 let row=floor(u.y*4.);let v=(u.y*4.-row)*.8; // metres up the strake
 let shift=h4(vec2i(i32(row)%4,0),204u).x;let x=fract(u.x*2.+shift)*1.6; // metres along the plate
 let seam=min(v,.8-v);let butt=min(x,1.6-x);
 // a lapped seam: each strake stands proud along its lower edge
 var h=.34+.14*smoothstep(.10,.02,v)-.30*smoothstep(.014,.003,seam)-.22*smoothstep(.012,.003,butt);
 var riv=0.;
 let ax=(fract(u.x*40.)-.5)*.08; // rivets every 8 cm along the seams
 for(var k=0;k<3;k++){let off=array<f32,3>(.045,.095,.755)[k];riv=max(riv,1.-length(vec2f(ax,v-off))/.021);}
 let ay=(fract(u.y*40.)-.5)*.08;
 for(var k=0;k<2;k++){let off=array<f32,2>(.045,.095)[k];riv=max(riv,1.-length(vec2f(butt-off,ay))/.021);}
 riv=max(riv,0.);let dome=sqrt(min(1.,riv*1.8));
 let lost=step(.86,h4(vec2i(i32(floor(u.x*40.)),i32(floor(u.y*40.))),205u).x);
 h+=.36*dome*(1.-1.7*lost);
 let n1=worley(warp(u,21,206u,.02),26,207u);let nod=max(0.,1.-n1.f1*n1.f1*2.6)*smoothstep(.42,.70,fbp(u,6,208u,3));
 let n2=worley(warp(u,60,216u,.006),90,209u);let grit=step(.90,n2.id.x)*max(0.,1.-n2.f1*n2.f1*5.);
 h+=.24*nod+.08*grit+.12*(felt-.5)+.04*(gr-.5)+.16*(fbp(u,5,210u,4)-.5);
 var c=mix(vec3f(.090,.075,.032),vec3f(.235,.155,.062),smoothstep(.34,.68,fbp(warp(u,5,211u,.08),4,212u,4)));
 c=mix(c,vec3f(.140,.150,.092),smoothstep(.48,.68,fbp(u,6,213u,4))*.85);
 c=mix(c,vec3f(.052,.048,.024),smoothstep(.52,.70,fbp(u,11,214u,4))*.7);
 c*=(.62+.76*felt)*(.80+.40*gr);
 c=mix(c,vec3f(.36,.30,.17),nod*step(.45,n1.id.y)*.8);
 c=mix(c,vec3f(.46,.40,.27),grit*.8);
 c=mix(c,c*1.45+vec3f(.035,.022,.008),dome*(1.-lost));c*=1.-.45*smoothstep(.0,.2,riv)*smoothstep(.45,.2,riv)*(1.-lost);
 c*=1.-.55*smoothstep(.016,.004,min(seam,butt));
 c=mix(c,vec3f(.17,.060,.024),smoothstep(.56,.72,fbp(u,17,215u,4))*smoothstep(.20,.02,min(seam,butt))*.85);
 c*=1.-.50*dome*lost;
 return P(c,h);}

fn rust(u:vec2f)->P{
 let w=warp(u,8,221u,.07);let a=worley(w,9,222u);let edge=1.-smoothstep(.0,.11,a.f2-a.f1);
 let b=worley(warp(u,25,223u,.02),31,224u);let blister=max(0.,1.-b.f1*b.f1*2.2)*step(.55,b.id.x);
 let gr=vnp(u,256,225u);let n=fbp(u,12,226u,5);
 let h=.32+.30*a.id.x*(1.-edge)+.22*(a.d.x*(a.id.y-.5)+a.d.y*(a.id.z-.5))+.25*blister-.25*edge+.20*(n-.5)+.05*gr;
 var c=mix(vec3f(.085,.030,.012),vec3f(.30,.105,.025),smoothstep(.30,.70,n));
 c=mix(c,vec3f(.44,.22,.055),smoothstep(.55,.75,fbp(u,23,227u,3))*.7+blister*.4);
 c=mix(c,vec3f(.045,.022,.014),edge*.8);c*=(.68+.64*gr)*(.8+.4*a.id.w);
 return P(c,h);}

// One entry point to a material, named after it, so that the materials compile side by side.
${LAYERS.map(
  (
    name,
  ) => /*wgsl*/ `@compute @workgroup_size(8,8) fn ${name}_paint(@builtin(global_invocation_id)i:vec3u){
 let n=textureDimensions(o);if(any(i.xy>=n)){return;}let p=${name}((vec2f(i.xy)+.5)/vec2f(n));
 textureStore(o,i.xy,vec4f(clamp(p.c,vec3f(0.),vec3f(1.)),clamp(p.h,0.,1.)));}`,
).join("\n")}
`;

/**
 * Colour (square root of linear, so dark shades keep their steps) with height in alpha; and the detail
 * texture: slope along u and v in metres per metre, halved, then occlusion, then cover.
 */
export const DERIVE_SURFACES = /*wgsl*/ `
struct U{scatter:u32,slope:f32};
@group(0)@binding(0) var<uniform> L:U;
@group(0)@binding(1) var t:texture_2d<f32>;
@group(0)@binding(2) var oc:texture_storage_2d<rgba8unorm,write>;
@group(0)@binding(3) var od:texture_storage_2d<rgba8unorm,write>;
fn at(p:vec2i)->f32{let n=vec2i(textureDimensions(t));return textureLoad(t,(p+n)%n,0).a;}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id)i:vec3u){
 let n=textureDimensions(t);if(any(i.xy>=n)){return;}let p=vec2i(i.xy);let c=textureLoad(t,p,0);
 let sx=(at(p+vec2i(1,0))-at(p-vec2i(1,0)))*.5*f32(n.x)*L.slope;
 let sy=(at(p+vec2i(0,1))-at(p-vec2i(0,1)))*.5*f32(n.y)*L.slope;
 var above=0.;let dirs=array<vec2f,8>(vec2f(1,0),vec2f(.7,.7),vec2f(0,1),vec2f(-.7,.7),vec2f(-1,0),vec2f(-.7,-.7),vec2f(0,-1),vec2f(.7,-.7));
 for(var k=0;k<8;k++){for(var r=1;r<=3;r++){above+=max(0.,at(p+vec2i(dirs[k]*f32(r*r*2+1)))-c.a);}}
 let ao=clamp(1.-above/24.*5.5,.15,1.);
 // cover: scattered things take only where they stand, with a dark ring round their feet
 var cover=1.;if(L.scatter==1u){cover=smoothstep(.015,.07,c.a);}
 textureStore(oc,i.xy,vec4f(sqrt(c.rgb),c.a));
 textureStore(od,i.xy,vec4f(clamp(vec2f(sx,sy)*.25+.5,vec2f(0.),vec2f(1.)),ao,cover));}
`;
