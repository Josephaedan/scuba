// Schools of big animals (hammerheads). The same flocking as the small fish's, with room kept by their size:
// from the diver, the surface and the rock, and never inside either of the last two or the diver.
// Panic turns are gentler for big aligned schools so they burst away together instead of scattering into rock.
import { boidShader, boidShaderWithCurrent } from "./boids";
import { bendStepWgsl, HAMMERHEAD, turnLimitWgsl } from "./spine";

const swap = (code: string, from: string, to: string) => {
  if (!code.includes(from)) throw new Error(`boid shader has no "${from}"`);
  return code.replace(from, to);
};

const bigEdits: [string, string][] = [
  ["let nd=normalize", "var nd=normalize"],
  // keep large schools swimming strongly in one direction even at higher speeds
  ["(al/c-v)*s.b.y", "(al/c-v)*s.b.y*2.4"],
  // the school fills a wide, flat space round its station, and turns back gently at the edge of it
  ["let td=length(ta);", "let td=length(ta*vec3f(1.,2.5,1.));"],
  ["max(td-s.an.w*.55,0.)*.55;", "min(max(td-s.an.w*.3,0.)*.6,3.);"],
  // turn away from the diver sooner
  ["max(2.4-cl,0.)*5.", "max(2.2+f.p.w*1.2-cl,0.)*5."],
  // they quicken as the diver comes within a few body lengths, those next to them a little, the far ones not at all
  ["let flight=.7+.8*shy+f.p.w*.5;", "let flight=.7+.8*shy+f.p.w*2.;"],
  ["alarm=max(alarm,neighAlarm*.90);", "alarm=max(alarm,neighAlarm*.5);"],
  // keep large aligned schools more cohesive during a panic burst
  [
    "(away*1.4+side*bias*.95)*alarm*(10.+s.a.w*2.)",
    "(away*.75+side*bias*.18)*alarm*(5.+s.a.w*1.2)",
  ],
  ["if(p.y>-1.5){ac.y-=4.;}", "if(p.y>-2.-f.p.w){ac.y-=4.;}"],
  // whatever the flock wants: step in small slices so burst speeds never tunnel into rock,
  // stay clear of the diver along the whole body, and under the surface
  [
    "f.p=vec4f(p+nd*sp*dt,f.p.w);",
    `${turnLimitWgsl(HAMMERHEAD)}
 var q=p;let keep=f.p.w*.45+.2;let total=sp*dt;let ns=max(1,i32(ceil(total/.25)));let sd_=total/f32(ns);
 for(var st=0;st<ns;st++){q+=nd*sd_;let hq=terrainDistance(q);if(hq<keep){let e=.9;let gq=normalize(vec3f(terrainDistance(q+vec3f(e,0,0))-terrainDistance(q-vec3f(e,0,0)),terrainDistance(q+vec3f(0,e,0))-terrainDistance(q-vec3f(0,e,0)),terrainDistance(q+vec3f(0,0,e))-terrainDistance(q-vec3f(0,0,e)))+vec3f(0,1e-4,0));q+=gq*(keep-hq);}}
 let along=q+nd*clamp(dot(s.cam.xyz-q,nd),-f.p.w*.5,f.p.w*.5);let off=along-s.cam.xyz;let gap=length(off);let least=f.p.w*.18+.55;if(gap<least){q+=off/max(gap,.05)*(least-gap);}
 q.y=min(q.y,-f.p.w*.25);f.p=vec4f(q,f.p.w);`,
  ],
  // it turns head first: the spine's two angles take the place of the small fish's tail bend
  [
    "f.c1.z=mix(f.c1.z,clamp(tn*.10,-.22,.22),min(1.,dt*5.));",
    bendStepWgsl(HAMMERHEAD),
  ],
];

export const bigBoidShader = bigEdits.reduce(
  (code, [from, to]) => swap(code, from, to),
  boidShader,
);

/** Big animal schooling shader with shared current holding/facing (Darwin's Arch hammerheads). */
export const bigBoidShaderWithCurrent = bigEdits.reduce(
  (code, [from, to]) => swap(code, from, to),
  boidShaderWithCurrent,
);
