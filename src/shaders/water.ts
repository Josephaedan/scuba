// What a site changes in the shared shader text. See shaderEdits in src/render/gpu.ts.

/** The water's deep, level, overhead and sunward colours, as common.ts writes them, and their blue forms. */
const BLUE: [string, string][] = [
  ["vec3f(.0015,.020,.027)", "vec3f(.0012,.014,.040)"],
  ["vec3f(.005,.070,.086)", "vec3f(.004,.048,.125)"],
  ["vec3f(.050,.310,.315)", "vec3f(.038,.215,.430)"],
  ["vec3f(.12,.30,.25)", "vec3f(.11,.24,.30)"],
];

/** On a wreck site a school fish may not step into anything solid, however hard the others push. */
const FINE: [string, string][] = [
  [
    "f.p=vec4f(p+nd*sp*dt,f.p.w)",
    "var np=p+nd*sp*dt;let nh=terrainDistance(np);if(nh<.1&&nh<terrainDistance(p)){np=p;}f.p=vec4f(np,f.p.w)",
  ],
];

export function siteEdits(
  water: "green" | "blue" = "green",
  wreck = false,
): [string, string][] {
  return [...(water === "blue" ? BLUE : []), ...(wreck ? FINE : [])];
}
