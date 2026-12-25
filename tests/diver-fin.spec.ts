import { test, expect } from "@playwright/test";
import { diverMesh } from "../src/diver/mesh";

/**
 * Pure mesh invariants for the diver's fin blades (m == 5):
 * 1. Closed 2-manifold: every undirected edge is shared by exactly two triangles (zero holes/tears).
 * 2. Front and back faces never cross over a full kick cycle (flex f in [-0.75, +0.75]).
 */
test("diver fin blades are closed 2-manifolds and never self-cross across a full kick cycle", () => {
  const { v, fpViewAt } = diverMesh();
  const STRIDE = 15;
  const FIN_MAT = 5;

  const key = (x: number, y: number, z: number) =>
    `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;

  const edgeCountsByBone = new Map<number, Map<string, number>>();
  const bladeVertsByBone = new Map<
    number,
    { x: number; y: number; z: number; nz: number; d: number; fl: number }[]
  >();
  const triCount = Math.floor(fpViewAt / 3);
  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3 * STRIDE;
    const id = v[i0 + 9] | 0;
    const m = id >> 4;
    if (m !== FIN_MAT) continue;
    const bone = id & 15;
    if (!edgeCountsByBone.has(bone)) edgeCountsByBone.set(bone, new Map());
    if (!bladeVertsByBone.has(bone)) bladeVertsByBone.set(bone, []);
    const edges = edgeCountsByBone.get(bone)!;
    const bv = bladeVertsByBone.get(bone)!;

    const ks: string[] = [];
    for (let k = 0; k < 3; k++) {
      const o = i0 + k * STRIDE;
      const x = v[o],
        y = v[o + 1],
        z = v[o + 2],
        nz = v[o + 5],
        d = v[o + 6],
        fl = v[o + 12];
      ks.push(key(x, y, z));
      if (d >= 0.15) bv.push({ x, y, z, nz, d, fl });
    }
    for (let e = 0; e < 3; e++) {
      const a = ks[e],
        b = ks[(e + 1) % 3];
      if (a === b) continue;
      const ek = a < b ? `${a}|${b}` : `${b}|${a}`;
      edges.set(ek, (edges.get(ek) ?? 0) + 1);
    }
  }

  expect(edgeCountsByBone.size).toBe(2);

  for (const [bone, edges] of edgeCountsByBone.entries()) {
    let holes = 0;
    let nonManifold = 0;
    for (const c of edges.values()) {
      if (c === 1) holes++;
      else if (c > 2) nonManifold++;
    }
    expect(holes, `fin bone ${bone} has boundary/hole edges`).toBe(0);
    expect(nonManifold, `fin bone ${bone} has non-manifold edges`).toBe(0);

    // Check blade thickness separation over a full kick cycle (matches diver.ts shader formula).
    const verts = bladeVertsByBone.get(bone)!;
    const groups = new Map<string, typeof verts>();
    for (const p of verts) {
      const gk = `${Math.round(p.d * 1e5)},${Math.round(p.x * 1e5)}`;
      if (!groups.has(gk)) groups.set(gk, []);
      groups.get(gk)!.push(p);
    }

    for (let step = 0; step <= 20; step++) {
      const f = -0.75 + (step / 20) * 1.5;
      for (const pts of groups.values()) {
        // Compare paired flat blade faces (|nz| > 0.75) to avoid rounding at the side bevel rim.
        const front = pts.filter((p) => p.nz > 0.75);
        const back = pts.filter((p) => p.nz < -0.75);
        if (!front.length || !back.length) continue;
        const maxBackZ = Math.max(
          ...back.map((p) => p.z + f * p.fl * p.fl * 0.3),
        );
        const minFrontZ = Math.min(
          ...front.map((p) => p.z + f * p.fl * p.fl * 0.3),
        );
        expect(
          minFrontZ - maxBackZ,
          `fin bone ${bone} faces crossed at flex=${f.toFixed(2)}`,
        ).toBeGreaterThan(0.002);
      }
    }
  }
});

test("first-person hand, thumb, inflator body, and buttons are closed 2-manifolds (no open tube holes)", () => {
  const { v, fpViewAt, fpViewEnd } = diverMesh();
  const STRIDE = 15;
  const key = (x: number, y: number, z: number) =>
    `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;

  // Materials: 3 (gloss: inflator & buttons), 8 (grip: palm/knuckles/4 fingers), 9 (thumb).
  const checkMats = new Set([3, 8, 9]);
  const edges = new Map<string, number>();
  for (let t = Math.floor(fpViewAt / 3); t < Math.floor(fpViewEnd / 3); t++) {
    const i0 = t * 3 * STRIDE;
    const m = (v[i0 + 9] | 0) >> 4;
    if (!checkMats.has(m)) continue;
    const ks: string[] = [];
    for (let k = 0; k < 3; k++) {
      const o = i0 + k * STRIDE;
      ks.push(key(v[o], v[o + 1], v[o + 2]));
    }
    for (let e = 0; e < 3; e++) {
      const a = ks[e],
        b = ks[(e + 1) % 3];
      if (a === b) continue;
      const ek = a < b ? `${a}|${b}` : `${b}|${a}`;
      edges.set(ek, (edges.get(ek) ?? 0) + 1);
    }
  }
  let holes = 0;
  for (const c of edges.values()) if (c === 1) holes++;
  expect(holes, "FP hand/inflator/buttons have open boundary edges").toBe(0);
});
