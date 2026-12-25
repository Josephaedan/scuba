// Procedural plant and algae families built with ReefMesh.
// Part numbers (kept in vertex slot 8) are read by shaders/vegetation.ts:
//   0 = holdfast (rigid rock-hugging haptera, never stretches vertically)
//   1 = stipe    (slender flexible stem; stretches 0..1 to surface height on canopy species)
//   2 = blade    (ruffled kelp frond, strap, or seagrass ribbon; flutters around anchor stored in `off`)
//   3 = bladder  (pneumatocyst gas bladder attached to blade base)
//   4 = canopy   (surface-drifting kelp blades fanning out just under the waves)
import type { Vec3 } from "../maths/types";
import { add, cross, norm, sub } from "../maths/vec";
import { ReefMesh, type Skin } from "./builder";
import type { Level } from "./family";
import type { PlantData, PlantFamilyName } from "./plant-species";
import { rng, type Rng } from "./rng";

export const PLANT_PART = {
  holdfast: 0,
  stipe: 1,
  blade: 2,
  bladder: 3,
  canopy: 4,
} as const;

export abstract class PlantFamily {
  constructor(readonly data: PlantData) {}

  get family(): PlantFamilyName {
    return this.data.family;
  }

  mesh(variant: number, level: Level): ReefMesh {
    const m = new ReefMesh();
    this.build(m, rng(`${this.data.seed}/${variant}`), level);
    return m;
  }

  protected abstract build(m: ReefMesh, R: Rng, level: Level): void;
}

/** A conical tangle of branching haptera (root-like holdfast) gripping the rock. */
function buildHoldfast(
  m: ReefMesh,
  R: Rng,
  level: Level,
  radius: number,
  height: number,
): void {
  const arms = [14, 8, 4][level];
  const sides = [5, 4, 3][level];
  const segs = [4, 3, 2][level];
  const coreR = radius * 0.28;
  // Dense central core mound so no gap shows at the base of the stipes.
  m.tube(
    [
      [0, -0.06, 0],
      [0, height * 0.45, 0],
      [0, height * 0.95, 0],
    ],
    [radius * 0.45, coreR * 0.9, coreR * 0.45],
    [7, 5, 4][level],
    { part: PLANT_PART.holdfast as Skin, shade: 0.72 },
  );
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * Math.PI * 2 + R.range(-0.22, 0.22);
    const reach = radius * R.range(0.75, 1.15);
    const topH = height * R.range(0.55, 1.0);
    const path: Vec3[] = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const r = reach * (0.12 + 0.88 * t ** 0.85);
      const y = topH * (1 - t ** 1.35) - 0.05 * t;
      const wob = Math.sin(t * Math.PI * 2 + i) * 0.04 * radius;
      path.push([
        Math.cos(a) * r - Math.sin(a) * wob,
        y,
        Math.sin(a) * r + Math.cos(a) * wob,
      ]);
    }
    const r0 = radius * 0.095;
    m.tube(path, (k) => r0 * (1 - 0.62 * (k / segs)), sides, {
      part: PLANT_PART.holdfast as Skin,
      shade: R.range(0.68, 0.95),
    });
  }
}

/** A ruffled kelp blade curving out from `anchor`, storing `anchor` in vertex `off` so it moves with the stipe. */
function buildBlade(
  m: ReefMesh,
  anchor: Vec3,
  dir: Vec3,
  length: number,
  maxWidth: number,
  segs: number,
  ruffleAmp: number,
  ruffleFreq: number,
  droop: number,
  part: number,
  shade: number,
  phase: number,
  anchorAsBase = true,
): void {
  const d = norm(dir);
  const upRef: Vec3 = Math.abs(d[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0];
  const side = norm(cross(d, upRef));
  const faceN = norm(cross(side, d));
  const baseIdx = m.v.length / 14;
  // Build the curved spine of the blade and add wavy ruffled edges along both margins.
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    // Lanceolate profile: swells rapidly past the bladder, then tapers smoothly to a point.
    const wProfile =
      t < 0.001 || t > 0.999
        ? 0.0
        : Math.sin(Math.min(1, t * 1.12) * Math.PI * 0.9) ** 0.72 *
          (1 - t * 0.35);
    const halfW = maxWidth * 0.5 * wProfile;
    const arch =
      Math.sin(t * Math.PI * 0.75) * length * 0.14 - t * t * droop * length;
    const spine = add(add(anchor, d, t * length), faceN, arch);
    const wave =
      Math.sin(t * ruffleFreq + phase) *
      ruffleAmp *
      maxWidth *
      (0.25 + 0.75 * wProfile);
    // Tangent along the blade for smooth normals.
    const nBase = norm(add(faceN, d, Math.cos(t * ruffleFreq + phase) * 0.25));
    const nLeft = norm(add(nBase, side, -0.25));
    const nRight = norm(add(nBase, side, 0.25));
    const leftP = add(add(spine, side, -halfW), faceN, wave);
    const rightP = add(add(spine, side, halfW), faceN, -wave);
    const look = {
      part: part as Skin,
      shade: shade * (0.78 + 0.26 * t),
      ph: phase,
      base: anchorAsBase ? anchor : undefined,
    };
    m.vertex(leftP, nLeft, -1, t, look);
    m.vertex(rightP, nRight, 1, t, look);
  }
  for (let i = 0; i < segs; i++) {
    const a = baseIdx + i * 2;
    m.quad(a, a + 1, a + 3, a + 2);
  }
}

/** A pear-shaped pneumatocyst gas bladder at the base of a kelp blade. */
function buildBladder(
  m: ReefMesh,
  anchor: Vec3,
  dir: Vec3,
  radius: number,
  level: Level,
  phase: number,
): void {
  const d = norm(dir);
  const path: Vec3[] = [
    add(anchor, d, -radius * 0.1),
    add(anchor, d, radius * 0.9),
    add(anchor, d, radius * 1.9),
    add(anchor, d, radius * 2.7),
  ];
  const radii = [radius * 0.25, radius * 0.85, radius * 1.0, radius * 0.2];
  m.tube(
    path,
    radii,
    [7, 5, 4][level],
    {
      part: PLANT_PART.bladder as Skin,
      shade: 1.08,
      ph: phase,
      base: anchor,
    },
    undefined,
    true,
  );
}

/** Giant kelp (Macrocystis pyrifera): holdfast, bundled stipes (y normalized 0..1), bladders, ruffled blades, canopy. */
export class GiantKelp extends PlantFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const f = this.data.form;
    buildHoldfast(m, R, level, f.holdfastRadius, f.holdfastHeight);

    const stipeCount =
      level === 2 ? Math.max(3, Math.round(f.stipes * 0.6)) : f.stipes;
    const stipeSegs = [12, 8, 5][level];
    const bladeSegs = [6, 4, 2][level];
    const stipeSides = [5, 4, 3][level];
    const bladeStep = [1, 2, 3][level];

    for (let s = 0; s < stipeCount; s++) {
      const a0 = (s / stipeCount) * Math.PI * 2 + R.range(-0.35, 0.35);
      const spreadR = R.range(0.08, 0.34);
      const twist = R.range(0.6, 1.4) * (s % 2 ? 1 : -1);
      const path: Vec3[] = [];
      for (let i = 0; i <= stipeSegs; i++) {
        const t = i / stipeSegs; // 0 = holdfast, 1 = surface
        const r = 0.04 + spreadR * Math.sin(t * Math.PI * 0.72) + t * t * 0.55;
        const a = a0 + twist * t;
        path.push([Math.cos(a) * r, t, Math.sin(a) * r]);
      }
      // Slender flexible stipe.
      m.tube(path, (i) => 0.017 - 0.005 * (i / stipeSegs), stipeSides, {
        part: PLANT_PART.stipe as Skin,
        shade: R.range(0.85, 1.05),
        ph: s * 1.13,
      });

      // Alternating ruffled blades with pear-shaped gas bladders along the stipe.
      const totalBlades = f.bladesPerStipe;
      for (let b = 0; b < totalBlades; b++) {
        const t = 0.08 + (b / (totalBlades - 1)) * 0.88;
        const fi = t * stipeSegs;
        const idx = Math.min(stipeSegs - 1, Math.floor(fi));
        const frac = fi - idx;
        const p = add(path[idx], sub(path[idx + 1], path[idx]), frac);
        const yaw = a0 + b * 2.39996 + R.range(-0.25, 0.25);
        const len = f.bladeLen * R.range(0.75, 1.25) * (0.72 + 0.38 * t);
        const w = f.bladeWidth * R.range(0.85, 1.15);
        const phase = R.range(0, 6.28);
        const dir: Vec3 = [
          Math.cos(yaw),
          R.range(0.18, 0.45) * 0.06,
          Math.sin(yaw),
        ];
        if (b % bladeStep !== 0) continue;
        // Skip tiny bladders at farthest LOD.
        if (level < 2) buildBladder(m, p, dir, 0.026, level, phase);
        const bladeStart = add(p, norm(dir), level < 2 ? 0.055 : 0.01);
        buildBlade(
          m,
          bladeStart,
          dir,
          len,
          w * (level === 2 ? 1.55 : 1),
          bladeSegs,
          0.35,
          14,
          0.16,
          PLANT_PART.blade,
          R.range(0.82, 1.18),
          phase,
          true,
        );
      }

      // Canopy fronds spreading horizontally just beneath the surface (t ≈ 1).
      const top = path[stipeSegs];
      const canopyN = level === 2 ? 4 : level === 1 ? 6 : f.canopyBlades;
      for (let c = 0; c < canopyN; c++) {
        const yaw = a0 + (c / canopyN) * Math.PI * 1.4 + R.range(-0.35, 0.35);
        const reach = R.range(0.08, 0.65);
        const start: Vec3 = [
          top[0] + Math.cos(yaw) * reach,
          0.985 + R.range(-0.02, 0.01),
          top[2] + Math.sin(yaw) * reach,
        ];
        const len = f.bladeLen * R.range(1.25, 2.05);
        const dir: Vec3 = [Math.cos(yaw), 0.0, Math.sin(yaw)];
        buildBlade(
          m,
          start,
          dir,
          len,
          f.bladeWidth * (level === 2 ? 1.6 : 1.18),
          bladeSegs,
          0.26,
          12,
          0.025,
          PLANT_PART.canopy,
          R.range(0.85, 1.22),
          R.range(0, 6.28),
          true,
        );
      }
    }
  }
}

/** Bull kelp (Nereocystis luetkeana): single tapering whip stipe, bulbous floating pneumatocyst, crown of long straps. */
export class BullKelp extends PlantFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const f = this.data.form;
    buildHoldfast(m, R, level, f.holdfastRadius, 0.19);
    const segs = [12, 8, 5][level];
    const sides = [7, 5, 4][level];
    const path: Vec3[] = [];
    const driftA = R.range(0, Math.PI * 2);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const r = t * t * 0.45;
      path.push([Math.cos(driftA) * r, t, Math.sin(driftA) * r]);
    }
    // Stipe is slender near holdfast and swells smoothly toward the surface float.
    m.tube(
      path,
      (i) => {
        const t = i / segs;
        return 0.01 + 0.028 * t ** 2.1;
      },
      sides,
      { part: PLANT_PART.stipe as Skin, shade: 0.95, ph: 0.5 },
    );

    const top = path[segs];
    const br = f.bulbRadius;
    // Floating smooth ovoid gas bladder (pneumatocyst) anchored at `top` so it keeps real-world round proportions.
    m.tube(
      [
        [top[0], top[1] - br * 1.1, top[2]],
        [top[0], top[1] - br * 0.4, top[2]],
        [top[0], top[1] + br * 0.25, top[2]],
        [top[0], top[1] + br * 0.85, top[2]],
        [top[0], top[1] + br * 1.2, top[2]],
      ],
      [br * 0.28, br * 0.82, br * 1.05, br * 0.72, br * 0.18],
      [10, 7, 5][level],
      {
        part: PLANT_PART.bladder as Skin,
        shade: 1.18,
        ph: 0.5,
        base: top,
      },
      undefined,
      true,
    );

    // Crown of long glossy strap-like blades streaming out from the bulb.
    const straps = level === 2 ? 6 : level === 1 ? 9 : f.straps;
    const strapSegs = [8, 5, 3][level];
    for (let i = 0; i < straps; i++) {
      const yaw = driftA + R.range(-0.95, 0.95);
      const dir: Vec3 = [Math.cos(yaw), 0.0, Math.sin(yaw)];
      const len = f.strapLen * R.range(0.75, 1.3);
      buildBlade(
        m,
        [top[0], top[1] + 0.004, top[2]],
        dir,
        len,
        f.strapWidth * (level === 2 ? 1.5 : 1),
        strapSegs,
        0.18,
        10,
        0.04,
        PLANT_PART.canopy,
        R.range(0.85, 1.2),
        R.range(0, 6.28),
        true,
      );
    }
  }
}

/** Stalked understory kelp (Pterygophora californica): rigid woody stem crowned by spreading leathery blades. */
export class StalkedKelp extends PlantFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const f = this.data.form;
    buildHoldfast(m, R, level, 0.14, 0.1);
    const stemSegs = [6, 4, 3][level];
    const lean = R.range(0.08, 0.24);
    const leanA = R.range(0, Math.PI * 2);
    const path: Vec3[] = [];
    for (let i = 0; i <= stemSegs; i++) {
      const t = i / stemSegs;
      path.push([
        Math.cos(leanA) * lean * t * t,
        t,
        Math.sin(leanA) * lean * t * t,
      ]);
    }
    m.tube(
      path,
      (i) => f.stipeRadius * (1.15 - 0.35 * (i / stemSegs)),
      [6, 5, 3][level],
      { part: PLANT_PART.stipe as Skin, shade: 0.78, ph: leanA },
    );

    const top = path[stemSegs];
    const bladeCount = level === 2 ? 5 : f.blades;
    const bladeSegs = [8, 5, 3][level];
    // Central upright terminal blade.
    buildBlade(
      m,
      top,
      [Math.cos(leanA) * 0.2, 1, Math.sin(leanA) * 0.2],
      f.bladeLen * 1.15,
      f.bladeWidth * 1.15,
      bladeSegs,
      0.16,
      9,
      0.12,
      PLANT_PART.blade,
      1.08,
      R.range(0, 6.28),
      true,
    );
    // Ring of stiff lateral sporophyll blades fanning out horizontally/upward.
    for (let i = 0; i < bladeCount; i++) {
      const a = (i / bladeCount) * Math.PI * 2 + R.range(-0.22, 0.22);
      const lift = R.range(0.15, 0.55);
      const root = add(
        path[stemSegs - 1],
        sub(top, path[stemSegs - 1]),
        R.range(0.45, 0.98),
      );
      buildBlade(
        m,
        root,
        [Math.cos(a), lift, Math.sin(a)],
        f.bladeLen * R.range(0.75, 1.08),
        f.bladeWidth * (level === 2 ? 1.4 : 1),
        bladeSegs,
        0.15,
        8,
        0.22,
        PLANT_PART.blade,
        R.range(0.8, 1.12),
        R.range(0, 6.28),
        true,
      );
    }
  }
}

/** Feather boa kelp (Egregia menziesii): flat strap-like rachises fringed with dozens of ruffled bladelets. */
export class FeatherBoa extends PlantFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const f = this.data.form;
    buildHoldfast(m, R, level, 0.16, 0.11);
    const fronds = level === 2 ? 2 : f.fronds;
    const segs = [10, 7, 4][level];
    const bladelets = level === 2 ? 6 : level === 1 ? 10 : f.bladelets;

    for (let s = 0; s < fronds; s++) {
      const a = (s / fronds) * Math.PI * 2 + R.range(-0.4, 0.4);
      const path: Vec3[] = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const r = 0.04 + t * 0.34 + Math.sin(t * Math.PI) * 0.14;
        path.push([
          Math.cos(a) * r + Math.sin(t * 5.2 + s * 1.7) * 0.07,
          t * (0.98 - 0.1 * t * t),
          Math.sin(a) * r + Math.cos(t * 4.4 + s) * 0.05,
        ]);
      }
      // Flat central rachis strap.
      m.ribbon(path, [Math.sin(a), 0, -Math.cos(a)], () => 0.02, {
        part: PLANT_PART.stipe as Skin,
        shade: 0.78,
        ph: a,
      });
      // Lush fringing bladelets and occasional ovoid bladders along both sides.
      for (let b = 1; b < bladelets; b++) {
        const t = b / bladelets;
        const fi = t * segs;
        const idx = Math.min(segs - 1, Math.floor(fi));
        const p = add(path[idx], sub(path[idx + 1], path[idx]), fi - idx);
        const phase = R.range(0, 6.28);
        for (const side of [-1, 1]) {
          const outA = a + side * 1.05 + R.range(-0.28, 0.28);
          if (level < 2 && b % 6 === 0) {
            buildBladder(
              m,
              p,
              [Math.cos(outA), 0.25, Math.sin(outA)],
              0.015,
              level,
              phase,
            );
          }
          buildBlade(
            m,
            p,
            [Math.cos(outA), R.range(0.08, 0.42), Math.sin(outA)],
            f.bladeletLen * R.range(0.75, 1.3),
            0.048 * (level === 2 ? 1.6 : 1),
            level === 2 ? 2 : 4,
            0.42,
            14,
            0.14,
            PLANT_PART.blade,
            R.range(0.8, 1.2),
            phase,
            true,
          );
        }
      }
    }
  }
}

/** Surfgrass (Phyllospadix scouleri): dense bright-green meadow tuft of arching ribbon blades. */
export class Seagrass extends PlantFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const f = this.data.form;
    const count =
      level === 2
        ? Math.round(f.blades * 0.45)
        : level === 1
          ? Math.round(f.blades * 0.7)
          : f.blades;
    const segs = [5, 3, 2][level];
    for (let i = 0; i < count; i++) {
      const rr = Math.sqrt(R.next()) * f.spread;
      const a = R.range(0, Math.PI * 2);
      const base: Vec3 = [Math.cos(a) * rr, -0.02, Math.sin(a) * rr];
      const leanA = a + R.range(-0.6, 0.6);
      const lean = R.range(0.2, 0.58);
      const h = R.range(0.62, 1.12);
      const phase = R.range(0, 6.28);
      const path: Vec3[] = [];
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        path.push([
          base[0] + Math.cos(leanA) * lean * t * t * h,
          base[1] + h * Math.sin(t * Math.PI * 0.55) * 0.96,
          base[2] + Math.sin(leanA) * lean * t * t * h,
        ]);
      }
      const hw = f.bladeWidth * (level === 2 ? 1.5 : 1);
      m.ribbon(
        path,
        [-Math.sin(leanA), 0, Math.cos(leanA)],
        (t) => hw * (1 - 0.85 * t * t),
        {
          part: PLANT_PART.blade as Skin,
          shade: R.range(0.75, 1.18),
          ph: phase,
          base,
        },
      );
    }
  }
}

export const PLANT_FAMILIES: Record<
  PlantFamilyName,
  new (data: PlantData) => PlantFamily
> = {
  giantKelp: GiantKelp,
  bullKelp: BullKelp,
  stalkedKelp: StalkedKelp,
  featherBoa: FeatherBoa,
  seagrass: Seagrass,
};
