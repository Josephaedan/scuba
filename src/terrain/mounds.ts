// Low rocky outcrops on the seabed beyond the boundary of a site, so that the floor there is not bare forever.
// They are part of the floor height, so the CPU and GPU terrain queries, the diver and the mesh all agree on them.
// Which outcrop is where depends only on the position. Nothing is drawn from the random stream.
import { hypot2 } from "../maths/hypot";
import { h3, vn } from "../maths/noise";

/** Side of the square that holds at most one outcrop, m. */
export const SQUARE = 14;
/** How many squares have one. */
const SHARE = 0.45;

/** Height of the outcrops over the plain floor at (x, z). Zero everywhere within `from` metres of the centre. */
export function moundHeight(x: number, z: number, from: number): number {
  // asked very often while the dive is built, nearly always about the reef
  if (x * x + z * z < from * from) return 0;
  const i = Math.floor(x / SQUARE),
    k = Math.floor(z / SQUARE);
  if (h3(i, 1, k) >= SHARE) return 0;
  const cx = (i + 0.3 + 0.4 * h3(i, 2, k)) * SQUARE,
    cz = (k + 0.3 + 0.4 * h3(i, 3, k)) * SQUARE,
    r = 2 + 2.2 * h3(i, 4, k);
  // The whole outcrop lies beyond the limit.
  if (hypot2(cx, cz) - r < from) return 0;
  const q = 1 - ((x - cx) ** 2 + (z - cz) ** 2) / (r * r);
  if (q <= 0) return 0;
  return (
    r *
    (0.35 + 0.35 * h3(i, 5, k)) *
    q *
    q *
    (1 + 0.35 * vn(x * 0.9, 5, z * 0.9))
  );
}

/** The same in WGSL, using the terrain query's noise (see wgsl.ts). */
export const moundWgsl = (from: number): string => `
fn terrainMound(x:f32,z:f32)->f32{let i=i32(floor(x/${SQUARE}.));let k=i32(floor(z/${SQUARE}.));if(terrainH3(vec3i(i,1,k))>=${SHARE}){return 0.;}
 let c=vec2f((f32(i)+.3+.4*terrainH3(vec3i(i,2,k)))*${SQUARE}.,(f32(k)+.3+.4*terrainH3(vec3i(i,3,k)))*${SQUARE}.);let r=2.+2.2*terrainH3(vec3i(i,4,k));
 if(length(c)-r<${from}.){return 0.;}let e=vec2f(x,z)-c;let q=1.-dot(e,e)/(r*r);if(q<=0.){return 0.;}
 return r*(.35+.35*terrainH3(vec3i(i,5,k)))*q*q*(1.+.35*terrainNoise(vec3f(x*.9,5.,z*.9)));}`;
