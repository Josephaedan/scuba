// Shader-text prototypes. Each takes the final WGSL (site edits applied) and returns new WGSL.
const oneFog=(c)=>{
  // hulls and ground: shade the inside, then the shared fog like everything else
  c=c.replace(/ let shade=mix\(1\.,mix\(\.3,1\.[^\n]*\n var surf=[\s\S]*?\*lee;\n/,' var col=fog(surfLit(alb,i.p,n,i.l.x,i.l.y,cav,gloss)*(1.-.6*dark)+glow,i.p);\n');
  c=c.replace(/ var col=\(surfLit\(alb,i\.p,n,i\.l\.x[^\n]*\n[^\n]*\n[^\n]*\n col=mix\(col,own[^\n]*\n/,' var col=fog(surfLit(alb,i.p,n,i.l.x,i.l.y,cav,gloss)*(1.-.6*dark)+glow,i.p);\n');
  c=c.replace(/ if\(ship>\.5\)\{let gone=[\s\S]*?\*\.28,dark\);\}\n/,'');
  c=c.replace(/ col=mix\(col,own,select\(ship[^\n]*\n/,'');
  c=c.replace(/ if\(ship>\.5\)\{\n[\s\S]*?col=mix\(col,own[^\n]*\}\n/,'');
  c=c.replace(/return O\(g\.vp\*vec4f\(p,1\.\),col\*fade\+water\([^\n]*\);\}/,'return O(g.vp*vec4f(p,1.),raw*fade+water((p-g.cam.xyz)/D)*(1.-fade));}');
  c=c.replace(/\*\(1\.-T\)\*\(1\.-\.18\*[^\n]*?\)\)\)\);\}/,'*(1.-T);}');
  return c;
};
const fill=(k)=>(c)=>c
  .replaceAll('((.24+.22*n.y)*ao*ao+.05)',`(((.30+.20*n.y)*ao+.10+.14*max(-n.y,0.))*${k})`)
  .replaceAll('((.3+.2*n.y)*ao*ao+.07)',`(((.34+.18*n.y)*ao+.11+.12*max(-n.y,0.))*${k})`);
const sun=(k)=>(c)=>c.replaceAll('2.1*nl*sh',`${2.1*k}*nl*sh`).replaceAll('1.75*nl*sh',`${1.75*k}*nl*sh`)
  .replace(/\*s\*\.0(60|24|18|82)\*/,'*s*.090*');
const depthLoss=(r,gb)=>(c)=>c.replace(/const KD=vec3f\(([^,]+),([^,]+),([^)]+)\);/,(_,x,y,z)=>`const KD=vec3f(${(+x*r).toFixed(4)},${(+y*gb).toFixed(4)},${(+z*gb).toFixed(4)});`);
const clear=(k)=>(c)=>c.replace('let c=3.3/g.fwd.w;',`let c=${k}/g.fwd.w;`);
const crush=(k)=>(c)=>c.replace('smoothstep(vec3f(-.10),vec3f(.30),c),.55)',`smoothstep(vec3f(-.10),vec3f(.30),c),${k})`);
// brighter water towards the surface, so that shapes stand against it
const glow=(k)=>(c)=>c.replace('pow(smoothstep(-.05,1.,d.y),1.5));',`pow(smoothstep(-.35,.9,d.y),1.2)*${k});`);
const pipe=(...f)=>(c)=>f.reduce((x,g)=>g(x),c);
export default {
  now:(c)=>c,
  a:oneFog,
  b:pipe(oneFog,fill('2.2'),depthLoss(.35,.6),crush('.2')),
  c:pipe(oneFog,fill('1.9'),depthLoss(.45,.6),crush('.3'),clear('2.2'),sun(1.5)),
  d:pipe(oneFog,fill('.7'),sun(.7),clear('2.4'),glow('1.25'),crush('.55')),
};
