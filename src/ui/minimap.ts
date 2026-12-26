// Builds a compact top-down bathymetry map SVG from the dive's own Terrain mesh (no network requests).
import { hypot3 } from "../maths/hypot";
import type { Site } from "../config/parse";
import type { Terrain } from "../terrain/mesh";
import { floorAt, sampleFloor } from "../atlas/reef-map";
import { renderTopoSvg, worldToTopoUV } from "../atlas/topo";
import type { SiteTopo } from "../atlas/types";

export interface MiniMapInfo {
  topo: SiteTopo;
  svgContent: string;
  width: number;
  height: number;
  scale: number;
  u0: number;
  v0: number;
}

const MW = 380;
const MH = 196;

/**
 * Samples the built terrain mesh into a compact top-down SiteTopo and renders its solid bathymetry SVG.
 * Runs once during dive setup (~10 ms) and works for any site, including embedded dives and file:// URLs.
 */
export function buildMiniMap(
  site: Site,
  terrain: Pick<Terrain, "V" | "I"> & {
    field: Pick<Terrain["field"], "floorHeight">;
  },
): MiniMapInfo {
  const isWreck = site.terrain.pieces.some((p) => p.type === "wreck");
  const slope = site.terrain.pieces.find((p) => p.type === "slope");
  const rot = site.id === "usat-liberty" ? 67 : slope ? slope.bearing : 180;
  const rad = (rot * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dz = -Math.cos(rad);
  const R = (x: number, z: number): [number, number] => [
    x * dz - z * dx,
    x * dx + z * dz,
  ];

  // Fixed curated framing for USAT Liberty matching the approved dive screen; auto-fit for other sites.
  const isLiberty = site.id === "usat-liberty";
  const box: [number, number, number, number] = isLiberty
    ? [-92, -56, 92, 46]
    : [-64, -56, 64, 56];
  const step = 0.4;
  const [x0, z0, x1, z1] = box;
  const w = Math.round((x1 - x0) / step) + 1;
  const h = Math.round((z1 - z0) / step) + 1;
  const all = new Float32Array(w * h).fill(-999);
  const ground = new Float32Array(w * h).fill(-999);
  const mat = new Uint8Array(w * h);

  const { V, I } = terrain;
  for (let t = 0; t < I.length; t += 3) {
    const i0 = I[t] * 8;
    const i1 = I[t + 1] * 8;
    const i2 = I[t + 2] * 8;
    const [ax, az] = R(V[i0], V[i0 + 2]);
    const [bx, bz] = R(V[i1], V[i1 + 2]);
    const [cx, cz] = R(V[i2], V[i2 + 2]);
    const ay = V[i0 + 1];
    const by = V[i1 + 1];
    const cy = V[i2 + 1];
    const m = Math.max(
      Math.round(hypot3(V[i0 + 3], V[i0 + 4], V[i0 + 5])),
      Math.round(hypot3(V[i1 + 3], V[i1 + 4], V[i1 + 5])),
      Math.round(hypot3(V[i2 + 3], V[i2 + 4], V[i2 + 5])),
    );

    const denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(denom) < 1e-6) continue;
    const jMin = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / step));
    const jMax = Math.min(
      h - 1,
      Math.floor((Math.max(az, bz, cz) - z0) / step),
    );
    const iMin = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / step));
    const iMax = Math.min(
      w - 1,
      Math.floor((Math.max(ax, bx, cx) - x0) / step),
    );
    if (jMin > jMax || iMin > iMax) continue;

    for (let j = jMin; j <= jMax; j++) {
      const z = z0 + j * step;
      for (let i = iMin; i <= iMax; i++) {
        const x = x0 + i * step;
        const l = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / denom;
        const n = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / denom;
        const o = 1 - l - n;
        if (l < -1e-4 || n < -1e-4 || o < -1e-4) continue;
        const y = l * ay + n * by + o * cy;
        const k = i + j * w;
        if (y > all[k]) {
          all[k] = y;
          mat[k] = m;
        }
        if (m < 3 && y > ground[k]) ground[k] = y;
      }
    }
  }

  // A rock site's floor reaches past the mapped square, to the sides of the picture.
  const floor = isWreck
    ? undefined
    : sampleFloor(terrain.field.floorHeight, rot, [-120, -65, 120, 65]);
  for (let i = 0; i < all.length; i++) {
    if (all[i] < -900)
      all[i] = floor
        ? floorAt(floor, x0 + (i % w) * step, z0 + Math.floor(i / w) * step)
        : -site.terrain.sand.depth;
    if (ground[i] < -900) ground[i] = -site.terrain.sand.depth;
  }

  const topo: SiteTopo = {
    x0,
    z0,
    step,
    w,
    h,
    all: Array.from(all),
    ground: Array.from(ground),
    mat: Array.from(mat),
    ...(floor && { floor }),
    wreckless: !isWreck,
    uc: 0,
    north: R(0, -1),
    rotationDeg: rot,
    landmarks: [],
    start: {
      x: site.start.x,
      z: site.start.z,
      depth: site.start.depth,
      yaw: site.start.yaw,
      p: R(site.start.x, site.start.z),
    },
    bounds: box,
  };

  const scale = isLiberty ? 2.2 : Math.min(MW / (x1 - x0), MH / (z1 - z0));
  const u0 = isLiberty ? -86.4 : x0 - (MW / scale - (x1 - x0)) / 2;
  const v0 = isLiberty ? -50 : z0 - (MH / scale - (z1 - z0)) / 2;
  const svgContent = renderTopoSvg(topo, MW, MH, scale, u0, v0, {
    lines: true,
    maxDepth: 34,
    minDepth: 2,
    depthStep: 1,
  });
  return { topo, svgContent, width: MW, height: MH, scale, u0, v0 };
}

/** Computes the SVG transform for the diver arrow inside the mini-map. */
export function diverMapPosition(
  info: MiniMapInfo,
  x: number,
  z: number,
): [number, number] {
  const [u, v] = worldToTopoUV(info.topo, x, z);
  return [(u - info.u0) * info.scale, (v - info.v0) * info.scale];
}
