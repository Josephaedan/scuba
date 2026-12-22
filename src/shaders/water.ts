// What a site changes in the shared shader text. See shaderEdits in src/render/gpu.ts.

/** The water's deep, level, overhead and sunward colours, as common.ts writes them, and their blue forms. */
const BLUE: [string, string][] = [
  ["vec3f(.0015,.020,.027)", "vec3f(.002,.026,.066)"],
  ["vec3f(.005,.070,.086)", "vec3f(.008,.090,.215)"],
  ["vec3f(.050,.310,.315)", "vec3f(.085,.350,.610)"],
  ["vec3f(.12,.30,.25)", "vec3f(.20,.36,.42)"],
];

const AWAY = [".45,0.,0.", "0.,.45,0.", "0.,0.,.45"]
  .map((e) => `terrainDistance(p+vec3f(${e}))-terrainDistance(p-vec3f(${e}))`)
  .join(",");

/**
 * On a wreck site a school fish may not step into anything solid, however hard the others push, and one that
 * finds itself inside leaves the shortest way. Growth keeps some of its own colour close to, as the hull does.
 */
const WRECK: [string, string][] = [
  // The torch's shadow ray must not stride over a plate: short steps, and enough of them to reach the lamp.
  // And a ray that goes into solid is stopped, or a plate far from the lit surface would only dim the light.
  ["if(s<=0.){return 0.;}t+=", "if(s<=0.||h<-.1){return 0.;}t+="],
  ["t+=max(h,L/f32(n)*.5);}", "t+=max(h,.4);}"],
  ["lampShadow(p+n*.25,8,.7)", "lampShadow(p+n*.25,28,.7)"],
  ["lampShadow(p,5,.6)", "lampShadow(p,16,.6)"],
  [
    "f.p=vec4f(p+nd*sp*dt,f.p.w)",
    `var np=p+nd*sp*dt;let d0=terrainDistance(p);if(d0<0.){np=p+normalize(vec3f(${AWAY})+vec3f(0.,1e-4,0.))*sp*dt;}else{let nh=terrainDistance(np);if(nh<.1&&nh<d0){np=p;}}f.p=vec4f(np,f.p.w)`,
  ],
  [
    "return vec4f(fog(lit(alb*(1.+.5*rim),i.p,n,i.l.x,i.l.y,.5,.04),i.p),1.);",
    "var col=fog(lit(alb*(1.+.5*rim),i.p,n,i.l.x,i.l.y,.5,.04),i.p);let lum=vec3f(.25,.6,.15);let own=dot(col,lum)*mix(vec3f(1.),alb/max(dot(alb,lum),.001),.7);col=mix(col,own,.75*smoothstep(.04,.45,exp(-beam().y*distance(i.p,g.cam.xyz))));return vec4f(col,1.);",
  ],
];

export function siteEdits(
  water: "green" | "blue" = "green",
  wreck = false,
): [string, string][] {
  return [...(water === "blue" ? BLUE : []), ...(wreck ? WRECK : [])];
}
