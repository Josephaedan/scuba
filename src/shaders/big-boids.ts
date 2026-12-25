// Schools of big animals (hammerheads). The same flocking as the small fish's, with room kept by their size:
// from the diver, the surface and the rock, and never inside either of the last two or the diver.
import { boidShader, boidShaderWithCurrent } from "./boids";

const swap = (code: string, from: string, to: string) => {
  if (!code.includes(from)) throw new Error(`boid shader has no "${from}"`);
  return code.replace(from, to);
};

const bigEdits: [string, string][] = [
  // turn away from the diver sooner
  ["max(2.4-cl,0.)*5.", "max(2.2+f.p.w*1.2-cl,0.)*5."],
  ["if(p.y>-1.5){ac.y-=4.;}", "if(p.y>-2.-f.p.w){ac.y-=4.;}"],
  // whatever the flock wants: out of the rock, clear of the diver along the whole body, and under the surface
  [
    "f.p=vec4f(p+nd*sp*dt,f.p.w);",
    `var q=p+nd*sp*dt;let hq=terrainDistance(q);let keep=f.p.w*.45+.2;if(hq<keep){let e=.9;let gq=normalize(vec3f(terrainDistance(q+vec3f(e,0,0))-terrainDistance(q-vec3f(e,0,0)),terrainDistance(q+vec3f(0,e,0))-terrainDistance(q-vec3f(0,e,0)),terrainDistance(q+vec3f(0,0,e))-terrainDistance(q-vec3f(0,0,e)))+vec3f(0,1e-4,0));q+=gq*(keep-hq);}
 let along=q+nd*clamp(dot(s.cam.xyz-q,nd),-f.p.w*.5,f.p.w*.5);let off=along-s.cam.xyz;let gap=length(off);let least=f.p.w*.18+.55;if(gap<least){q+=off/max(gap,.05)*(least-gap);}
 q.y=min(q.y,-f.p.w*.25);f.p=vec4f(q,f.p.w);`,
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
