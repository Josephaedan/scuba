// How the fin blade bends in the water. The shader and the tests share these numbers.
import type { Vec3 } from "../maths/types";
import { BN } from "./skeleton";

/** The stiff foot pocket ends here, m beyond the ankle; the blade bends from there. */
export const BLADE_FROM = 0.15;
/** Length of the blade that bends, m. A vertex's flex weight is its distance along this, 0 to 1. */
export const BLADE_LENGTH = 0.52;
/** Turn of the blade tip against the foot per unit of flex, rad. Full flex (0.75) is about 36 degrees. */
export const BEND = 0.85;
// the blade's middle plane in the rest pose; both feet are level with each other
const ROOT_Y = BN[5][1] - BLADE_FROM,
  MID_Z = BN[5][2] - 0.007;

/**
 * A rest-pose point of the blade, `w` of the way along it, bent by `flex`. The middle of the blade becomes an arc of
 * the same length and each cross-section turns with it, so the blade stays one flat sheet: it is never stretched,
 * sheared or thinned. The WGSL below does the same.
 */
export function bendBlade(p: Vec3, w: number, flex: number): Vec3 {
  const full = flex * BEND;
  if (w <= 0 || Math.abs(full) < 1e-4) return [...p];
  const a = full * w,
    r = BLADE_LENGTH / full,
    off = p[2] - MID_Z;
  return [
    p[0],
    ROOT_Y - r * Math.sin(a) + off * Math.sin(a),
    MID_Z + r * (1 - Math.cos(a)) + off * Math.cos(a),
  ];
}

export const FIN_WGSL = /*wgsl*/ `
fn bend(q:vec3f,w:f32,flex:f32)->vec3f{let full=flex*${BEND};if(abs(full)<1e-4){return q;}
 let a=full*w;let r=${BLADE_LENGTH}/full;let off=q.z-(${MID_Z});
 return vec3f(q.x,${ROOT_Y}-r*sin(a)+off*sin(a),(${MID_Z})+r*(1.-cos(a))+off*cos(a));}
fn turn(n:vec3f,a:f32)->vec3f{return vec3f(n.x,n.y*cos(a)+n.z*sin(a),n.z*cos(a)-n.y*sin(a));}
`;
