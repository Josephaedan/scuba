// Procedural plant and algae families built with ReefMesh.
// Part numbers (kept in vertex slot 8) are read by shaders/vegetation.ts:
//   0 = holdfast (rigid rock-hugging haptera, never stretches vertically)
//   1 = stipe    (slender flexible stem; stretches 0..1 to surface height on canopy species)
//   2 = blade    (smooth drooping kelp frond, strap, or seagrass ribbon; ruffled in shader)
//   3 = bladder  (pneumatocyst gas bladder attached to blade base)
//   4 = canopy   (surface-trailing flat kelp fronds forming a broken floating mat)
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
    this.build(m, rng(`${this.data.seed}/${variant}`), level, variant);
    return m;
  }

  protected abstract build(
    m: ReefMesh,
    R: Rng,
    level: Level,
    variant: number,
  ): void;
}

/** A conical tangle of branching haptera (root-like holdfast) gripping the rock. */
function buildHoldfast(
  m: ReefMesh,
  R: Rng,
  level: Level,
  radius: number,
  height: number,
): void {
  const arms = [18, 10, 5][level];
  const sides = [5, 4, 3][level];
  const segs = [5, 3, 2][level];
  const coreR = radius * 0.32;
  m.tube(
    [
      [0, -0.08, 0],
      [0, height * 0.48, 0],
      [0, height * 0.96, 0],
    ],
    [radius * 0.5, coreR * 0.95, coreR * 0.5],
    [8, 6, 4][level],
    { part: PLANT_PART.holdfast as Skin, shade: 0.68 },
  );
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * Math.PI * 2 + R.range(-0.22, 0.22);
    const reach = radius * R.range(0.75, 1.18);
    const topH = height * R.range(0.55, 1.0);
    const path: Vec3[] = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const r = reach * (0.1 + 0.9 * t ** 0.85);
      const y = topH * (1 - t ** 1.35) - 0.05 * t;
      const wob = Math.sin(t * Math.PI * 2 + i) * 0.045 * radius;
      path.push([
        Math.cos(a) * r - Math.sin(a) * wob,
        y,
        Math.sin(a) * r + Math.cos(a) * wob,
      ]);
    }
    const r0 = radius * 0.095;
    m.tube(path, (k) => r0 * (1 - 0.58 * (k / segs)), sides, {
      part: PLANT_PART.holdfast as Skin,
      shade: R.range(0.65, 0.92),
    });
  }
}

/**
 * A smooth, organically curved kelp blade without zig-zag polygon saw-teeth.
 * Fine corrugation wrinkles and softly ruffled margins are added smoothly in shaders/vegetation.ts
 * so silhouettes remain velvety smooth at every distance.
 */
function buildBlade(
  m: ReefMesh,
  anchor: Vec3,
  dir: Vec3,
  length: number,
  maxWidth: number,
  segs: number,
  droop: number,
  curl: number,
  part: number,
  shade: number,
  phase: number,
  anchorAsBase = true,
  roundedTip = false,
): void {
  const d = norm(dir);
  const upRef: Vec3 = Math.abs(d[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0];
  const side = norm(cross(d, upRef));
  const faceN = norm(cross(side, d));
  const baseIdx = m.v.length / 14;
  // Use 2 quads across (left, midrib, right) on high-detail near blades for smooth arched camber.
  const twoAcross = segs >= 8;
  const cols = twoAcross ? 3 : 2;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const wProfile = roundedTip
      ? Math.sin(Math.pow(t, 0.72) * Math.PI) ** 0.55
      : t <= 0.001 || t >= 0.999
        ? 0.0
        : Math.sin(Math.pow(t, 0.65) * Math.PI * 0.98) ** 0.75 *
          (1 - 0.25 * t * t);
    const halfW = maxWidth * 0.5 * Math.max(0, wProfile);
    // Smooth natural arch rising near the float then drooping gracefully downward.
    const arch =
      Math.sin(t * Math.PI * 0.68) * length * 0.08 - droop * length * t ** 1.75;
    const swaySide = Math.sin(t * Math.PI * 1.35 + phase) * curl * length;
    const spine = add(
      add(add(anchor, d, t * length), [0, 1, 0], arch),
      side,
      swaySide,
    );
    // Gentle dish/twist across the blade so light catches rippling folds smoothly.
    const twist = Math.sin(t * Math.PI * 2.1 + phase) * 0.24;
    const lVec = norm(add(side, faceN, twist));
    const rVec = norm(add(side, faceN, -twist));
    const nBase = norm(add(faceN, [0, 1, 0], 0.25 - 0.45 * t));
    const look = {
      part: part as Skin,
      shade: shade * (0.76 + 0.28 * t),
      ph: phase,
      base: anchorAsBase ? anchor : undefined,
    };
    const ruffleEdge = twoAcross
      ? Math.sin(t * Math.PI * 5.2 + phase) * halfW * 0.22
      : 0;
    m.vertex(
      add(add(spine, lVec, -halfW), faceN, ruffleEdge),
      norm(add(nBase, side, -0.22)),
      -1,
      t,
      look,
    );
    if (twoAcross) {
      m.vertex(add(spine, faceN, -halfW * 0.08), nBase, 0, t, look);
    }
    m.vertex(
      add(add(spine, rVec, halfW), faceN, -ruffleEdge),
      norm(add(nBase, side, 0.22)),
      1,
      t,
      look,
    );
  }
  for (let i = 0; i < segs; i++) {
    const a = baseIdx + i * cols;
    if (twoAcross) {
      m.quad(a, a + 1, a + 4, a + 3);
      m.quad(a + 1, a + 2, a + 5, a + 4);
    } else {
      m.quad(a, a + 1, a + 3, a + 2);
    }
  }
}

/** A smooth pear-shaped pneumatocyst gas bladder at the base of a kelp blade. */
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
    add(anchor, d, -radius * 0.15),
    add(anchor, d, radius * 0.9),
    add(anchor, d, radius * 1.95),
    add(anchor, d, radius * 2.85),
  ];
  const radii = [radius * 0.26, radius * 0.85, radius * 1.0, radius * 0.22];
  m.tube(
    path,
    radii,
    [7, 5, 4][level],
    {
      part: PLANT_PART.bladder as Skin,
      shade: 1.06,
      ph: phase,
      base: anchor,
    },
    undefined,
    true,
  );
}

/**
 * Giant kelp (Macrocystis pyrifera):
 * - Tightly twisted bundle of 7 stipes rising as a solid, lush column (0.6-1.4 m wide).
 * - Closely packed long drooping overlapping blades hiding most of the stipe.
 * - Upper fronds bend flat along a shared current direction to form a floating overlapping canopy mat.
 */
export class GiantKelp extends PlantFamily {
  protected build(m: ReefMesh, R: Rng, level: Level, variant: number): void {
    const f = this.data.form;
    buildHoldfast(m, R, level, f.holdfastRadius, f.holdfastHeight);

    // Mix of massive mature curtains (variants 0 & 1) and thinner young plants (variant 2).
    const baseStipes = variant === 0 ? 13 : variant === 1 ? 10 : 5;
    const stipeCount =
      level === 2
        ? Math.max(3, Math.round(baseStipes * 0.5))
        : level === 1
          ? Math.max(4, Math.round(baseStipes * 0.7))
          : baseStipes;
    const stipeSegs = [12, 8, 5][level];
    const bladeSegs = [8, 4, 2][level];
    const stipeSides = [4, 4, 3][level];
    const bladeStep = [1, 1, 2][level];
    // Shared trailing canopy direction so adjacent plants knit together into a floating mat.
    const matYaw = 0.55 + R.range(-0.38, 0.38);
    const matDir: Vec3 = [Math.cos(matYaw), 0, Math.sin(matYaw)];
    // Gentle organic column lean and S-curve so stipes never look like dead-straight poles.
    const colCurveA = R.range(0, Math.PI * 2);
    const colSway = R.range(0.16, 0.38);
    const colBend = R.range(0.22, 0.52);

    for (let s = 0; s < stipeCount; s++) {
      const a0 = (s / stipeCount) * Math.PI * 2 + R.range(-0.3, 0.3);
      // Tightly twisted slender bundle producing a lush 0.6-1.4 m wide hanging curtain.
      const bundleR = R.range(0.03, variant === 2 ? 0.1 : 0.22);
      const twist = R.range(2.6, 4.4) * (s % 2 ? 1 : -1);
      const path: Vec3[] = [];
      for (let i = 0; i <= stipeSegs; i++) {
        const t = i / stipeSegs; // 0 = holdfast, 1 = surface
        const r =
          0.025 + bundleR * (0.45 + 0.75 * Math.sin(t * Math.PI * 0.72));
        const a = a0 + twist * t;
        const curveX =
          Math.cos(colCurveA) *
          (Math.sin(t * Math.PI * 1.35) * colSway + t * t * colBend);
        const curveZ =
          Math.sin(colCurveA) *
          (Math.sin(t * Math.PI * 1.15) * colSway + t * t * colBend);
        // Upper 20% bends smoothly flat toward the surface drift direction.
        const bend = Math.max(0, (t - 0.8) / 0.2) ** 2;
        path.push([
          Math.cos(a) * r + curveX + matDir[0] * bend * 1.35,
          t,
          Math.sin(a) * r + curveZ + matDir[2] * bend * 1.35,
        ]);
      }
      // Thinner, gently tapering natural stipes (not thick bamboo poles).
      m.tube(path, (i) => 0.0125 - 0.004 * (i / stipeSegs), stipeSides, {
        part: PLANT_PART.stipe as Skin,
        shade: R.range(0.72, 0.94),
        ph: s * 0.9,
      });

      // More blades (real 30-80 cm long x 5-15 cm wide size) keep the curtain dense and solid.
      const totalBlades = variant === 0 ? 44 : variant === 1 ? 36 : 24;
      for (let b = 0; b < totalBlades; b++) {
        if (b % bladeStep !== 0) continue;
        const t = Math.min(0.96, Math.max(0.04, R.range(0.04, 0.96)));
        const fi = t * stipeSegs;
        const idx = Math.min(stipeSegs - 1, Math.floor(fi));
        const frac = fi - idx;
        const p = add(path[idx], sub(path[idx + 1], path[idx]), frac);
        const yaw = a0 + b * 2.39996 + R.range(-0.95, 0.95);
        const len = f.bladeLen * R.range(0.52, 1.25) * (level === 2 ? 1.35 : 1);
        const w =
          f.bladeWidth *
          R.range(0.75, 1.18) *
          (level === 2 ? 2.2 : level === 1 ? 1.65 : 1);
        const phase = R.range(0, 6.28);
        const dir: Vec3 = [Math.cos(yaw), -R.range(0.18, 0.78), Math.sin(yaw)];
        if (level === 0 && s < 6 && b % 3 === 0)
          buildBladder(
            m,
            p,
            [Math.cos(yaw), 0.1, Math.sin(yaw)],
            0.025,
            level,
            phase,
          );
        const bladeStart = add(
          p,
          norm([Math.cos(yaw), 0.08, Math.sin(yaw)]),
          level === 0 && s < 6 && b % 3 === 0 ? 0.056 : 0.014,
        );
        buildBlade(
          m,
          bladeStart,
          dir,
          len,
          w,
          bladeSegs,
          R.range(0.28, 0.65),
          R.range(-0.14, 0.14),
          PLANT_PART.blade,
          R.range(0.68, 1.15),
          phase,
          true,
          false,
        );
      }

      // Floating horizontal canopy mat: long wide rounded overlapping fronds drifting flat across the surface.
      const top = path[stipeSegs];
      const matSide: Vec3 = [-matDir[2], 0, matDir[0]];
      if (s < (level === 2 ? 3 : 5)) {
        const trailLen = f.canopyLen * R.range(0.75, 1.25);
        const trailSegs = level === 2 ? 3 : 6;
        const trailPath: Vec3[] = [];
        const laneOff = (s - 2.0) * 0.48 + R.range(-0.22, 0.22);
        for (let i = 0; i <= trailSegs; i++) {
          const u = i / trailSegs;
          const off = laneOff * u + Math.sin(u * 2.8 + s * 1.4) * 0.34;
          trailPath.push([
            top[0] + matDir[0] * u * trailLen + matSide[0] * off,
            0.992 - u * 0.012,
            top[2] + matDir[2] * u * trailLen + matSide[2] * off,
          ]);
        }
        const canopyN = level === 2 ? 6 : level === 1 ? 9 : 13;
        for (let c = 0; c < canopyN; c++) {
          const u = Math.min(0.95, Math.max(0.02, R.range(0.02, 0.95)));
          const fi = u * trailSegs;
          const idx = Math.min(trailSegs - 1, Math.floor(fi));
          const bp = add(
            trailPath[idx],
            sub(trailPath[idx + 1], trailPath[idx]),
            fi - idx,
          );
          const sideSign = c % 2 === 0 ? 1 : -1;
          const bDir = norm(
            add(matDir, matSide, sideSign * R.range(0.25, 0.85)),
          );
          buildBlade(
            m,
            bp,
            [bDir[0], -0.015, bDir[2]],
            f.bladeLen * R.range(1.6, 2.5),
            0.22 * (level === 2 ? 2.2 : 1.75),
            level === 2 ? 2 : 5,
            0.02,
            R.range(-0.1, 0.1),
            PLANT_PART.canopy,
            R.range(0.65, 1.08),
            R.range(0, 6.28),
            true,
            true,
          );
        }
      }
    }
  }
}

/** Bull kelp (Nereocystis luetkeana): single tapering whip stipe, full round floating bulb, flat streaming straps. */
export class BullKelp extends PlantFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const f = this.data.form;
    buildHoldfast(m, R, level, f.holdfastRadius, 0.2);
    const segs = [12, 8, 5][level];
    const sides = [7, 5, 4][level];
    const path: Vec3[] = [];
    const driftA = 0.55 + R.range(-0.35, 0.35);
    const driftDir: Vec3 = [Math.cos(driftA), 0, Math.sin(driftA)];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const r = t * t * 0.6;
      path.push([driftDir[0] * r, t, driftDir[2] * r]);
    }
    m.tube(
      path,
      (i) => {
        const t = i / segs;
        return 0.006 + 0.014 * t ** 2.2;
      },
      sides,
      { part: PLANT_PART.stipe as Skin, shade: 0.9, ph: 0.5 },
    );

    const top = path[segs];
    const br = f.bulbRadius;
    m.tube(
      [
        [top[0], top[1] - br * 1.15, top[2]],
        [top[0], top[1] - br * 0.42, top[2]],
        [top[0], top[1] + br * 0.22, top[2]],
        [top[0], top[1] + br * 0.85, top[2]],
        [top[0], top[1] + br * 1.2, top[2]],
      ],
      [br * 0.3, br * 0.85, br * 1.05, br * 0.72, br * 0.18],
      [10, 7, 5][level],
      {
        part: PLANT_PART.bladder as Skin,
        shade: 1.12,
        ph: 0.5,
        base: top,
      },
      undefined,
      true,
    );

    const straps = level === 2 ? 7 : level === 1 ? 11 : f.straps;
    const strapSegs = [8, 5, 3][level];
    for (let i = 0; i < straps; i++) {
      const yaw = driftA + R.range(-0.55, 0.55);
      const dir: Vec3 = [Math.cos(yaw), -0.02, Math.sin(yaw)];
      const len = f.strapLen * R.range(0.75, 1.3);
      buildBlade(
        m,
        [top[0], top[1] + 0.005, top[2]],
        dir,
        len,
        f.strapWidth * (level === 2 ? 1.55 : 1),
        strapSegs,
        0.04,
        R.range(-0.07, 0.07),
        PLANT_PART.canopy,
        R.range(0.78, 1.18),
        R.range(0, 6.28),
        true,
        false,
      );
    }
  }
}

/**
 * Stalked kelp (Pterygophora californica):
 * Rigid dark woody stipe with two opposite rows (pinnate) of long drooping leathery blades along its upper stalk.
 */
export class StalkedKelp extends PlantFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const f = this.data.form;
    buildHoldfast(m, R, level, 0.16, 0.12);
    const stemSegs = [8, 5, 3][level];
    const lean = R.range(0.1, 0.25);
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
      (i) => f.stipeRadius * (1.2 - 0.38 * (i / stemSegs)),
      [7, 5, 3][level],
      { part: PLANT_PART.stipe as Skin, shade: 0.72, ph: leanA },
    );

    const sideA = leanA + Math.PI * 0.5;
    const rowCount =
      level === 2 ? 4 : level === 1 ? 6 : Math.floor(f.blades / 2);
    const bladeSegs = [8, 5, 3][level];
    // Terminal central blade curving gently up and over.
    const top = path[stemSegs];
    buildBlade(
      m,
      top,
      [Math.cos(leanA) * 0.45, 0.85, Math.sin(leanA) * 0.45],
      f.bladeLen * 1.15,
      f.bladeWidth * 1.18,
      bladeSegs,
      0.42,
      R.range(-0.08, 0.08),
      PLANT_PART.blade,
      1.05,
      R.range(0, 6.28),
      true,
      false,
    );
    // Two opposite rows along the top ~40% of the stalk, drooping gracefully outward like real Pterygophora.
    for (let r = 0; r < rowCount; r++) {
      const u = 0.58 + (r / Math.max(1, rowCount - 1)) * 0.38;
      const fi = u * stemSegs;
      const idx = Math.min(stemSegs - 1, Math.floor(fi));
      const root = add(path[idx], sub(path[idx + 1], path[idx]), fi - idx);
      for (const side of [-1, 1]) {
        const yaw = sideA + (side > 0 ? 0 : Math.PI) + R.range(-0.22, 0.22);
        buildBlade(
          m,
          root,
          [Math.cos(yaw), R.range(0.05, 0.26), Math.sin(yaw)],
          f.bladeLen * R.range(0.78, 1.12) * (0.85 + 0.25 * (1 - r / rowCount)),
          f.bladeWidth * (level === 2 ? 1.45 : 1),
          bladeSegs,
          R.range(0.36, 0.58),
          R.range(-0.08, 0.08),
          PLANT_PART.blade,
          R.range(0.76, 1.1),
          R.range(0, 6.28),
          true,
          false,
        );
      }
    }
  }
}

/** Feather boa kelp (Egregia menziesii): sleek flat rachis fringed with smooth rounded overlapping paddle bladelets. */
export class FeatherBoa extends PlantFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const f = this.data.form;
    buildHoldfast(m, R, level, 0.17, 0.12);
    const fronds = level === 2 ? 2 : f.fronds;
    const segs = [12, 8, 5][level];
    const bladelets = level === 2 ? 10 : level === 1 ? 18 : f.bladelets;

    for (let s = 0; s < fronds; s++) {
      const a = (s / fronds) * Math.PI * 2 + R.range(-0.4, 0.4);
      const path: Vec3[] = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const r = 0.04 + t * 0.36 + Math.sin(t * Math.PI) * 0.14;
        path.push([
          Math.cos(a) * r + Math.sin(t * 5.0 + s * 1.7) * 0.08,
          t * (0.98 - 0.12 * t * t),
          Math.sin(a) * r + Math.cos(t * 4.2 + s) * 0.06,
        ]);
      }
      m.ribbon(path, [Math.sin(a), 0, -Math.cos(a)], () => 0.019, {
        part: PLANT_PART.stipe as Skin,
        shade: 0.72,
        ph: a,
      });
      // Smooth rounded spoon-shaped bladelets (roundedTip = true) so there are zero jagged points.
      for (let b = 1; b < bladelets; b++) {
        const t = b / bladelets;
        const fi = t * segs;
        const idx = Math.min(segs - 1, Math.floor(fi));
        const p = add(path[idx], sub(path[idx + 1], path[idx]), fi - idx);
        const phase = R.range(0, 6.28);
        for (const side of [-1, 1]) {
          const outA = a + side * 1.0 + R.range(-0.26, 0.26);
          if (level === 0 && b % 7 === 0) {
            buildBladder(
              m,
              p,
              [Math.cos(outA), 0.18, Math.sin(outA)],
              0.016,
              level,
              phase,
            );
          }
          buildBlade(
            m,
            p,
            [Math.cos(outA), R.range(0.05, 0.3), Math.sin(outA)],
            f.bladeletLen * R.range(0.75, 1.2),
            0.055 * (level === 2 ? 1.5 : 1),
            level === 2 ? 3 : 5,
            0.18,
            R.range(-0.08, 0.08),
            PLANT_PART.blade,
            R.range(0.76, 1.12),
            phase,
            true,
            true,
          );
        }
      }
    }
  }
}

/** Surfgrass (Phyllospadix scouleri): dense shaggy tuft of slender dark-green arching ribbons. */
export class Seagrass extends PlantFamily {
  protected build(m: ReefMesh, R: Rng, level: Level): void {
    const f = this.data.form;
    const count =
      level === 2
        ? Math.round(f.blades * 0.45)
        : level === 1
          ? Math.round(f.blades * 0.72)
          : f.blades;
    const segs = [5, 4, 2][level];
    for (let i = 0; i < count; i++) {
      const rr = Math.sqrt(R.next()) * f.spread;
      const a = R.range(0, Math.PI * 2);
      const base: Vec3 = [Math.cos(a) * rr, -0.02, Math.sin(a) * rr];
      // Shared gentle lean from coastal surge makes dense tufts read like real flowing surfgrass.
      const leanA = 0.55 + R.range(-0.55, 0.55);
      const lean = R.range(0.28, 0.65);
      const h = R.range(0.58, 1.12);
      const phase = R.range(0, 6.28);
      const path: Vec3[] = [];
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        path.push([
          base[0] + Math.cos(leanA) * lean * t * t * h,
          base[1] + h * Math.sin(t * Math.PI * 0.52) * 0.94,
          base[2] + Math.sin(leanA) * lean * t * t * h,
        ]);
      }
      const hw = f.bladeWidth * (level === 2 ? 1.4 : 1);
      m.ribbon(
        path,
        [-Math.sin(leanA), 0, Math.cos(leanA)],
        (t) => hw * (1 - 0.82 * t * t),
        {
          part: PLANT_PART.blade as Skin,
          shade: R.range(0.7, 1.12),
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
