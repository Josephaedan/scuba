// The diver's arms stay within what a human shoulder, elbow and wrist can do, wherever the diver looks.
import { expect, test } from "@playwright/test";
import { makeDiver } from "../src/diver/pose";
import { BN, FA, sd } from "../src/diver/skeleton";
import { makeSwim } from "../src/swim/swim";

const deg = 180 / Math.PI;
const unit = (v: number[]) => v.map((x) => x / Math.hypot(...v));
const angle = (a: number[], b: number[]) =>
  Math.acos(
    Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])),
  ) * deg;
/** A direction of the rest pose, turned by a bone of the posed diver. */
const turned = (out: Float32Array, bone: number, v: number[]) =>
  [0, 1, 2].map(
    (k) =>
      out[bone * 16 + k] * v[0] +
      out[bone * 16 + 4 + k] * v[1] +
      out[bone * 16 + 8 + k] * v[2],
  );
const upperArm = (shoulder: number) =>
  unit(BN[shoulder + 1].map((x, k) => x - BN[shoulder][k]));

/** Poses a diver at rest until every eased motion has settled, then reads the angles of one arm. */
function settle(aim: number[], z: number, side: -1 | 1) {
  const d = makeDiver([0, 0, 0], [1, 1, 1], [1, 1, 1], [1, 1, 1]);
  d.tip = [...BN[15]];
  const q = makeSwim(0);
  q.z = z;
  for (let i = 0; i < 90; i++)
    d.pose([0, -10, 0], q, [0, 0, -1], aim, 1 / 30, i / 30);
  const [shoulder, hand] = side < 0 ? [9, 13] : [11, 15];
  const upper = turned(d.out, shoulder, upperArm(shoulder)),
    fore = turned(d.out, shoulder + 1, sd(side, FA)),
    bar = turned(d.out, hand, [0, 1, 0]);
  return { d, elbow: angle(upper, fore), grip: angle(fore, bar), bar };
}

test("the torch arm never bends past human limits, whatever it is aimed at", () => {
  for (let lat = -90; lat <= 90; lat += 15)
    for (let lon = 0; lon < 360; lon += 15) {
      const a = lat / deg,
        o = lon / deg;
      const aim = [
        Math.sin(o) * Math.cos(a) * 12,
        -10 + Math.sin(a) * 12,
        -Math.cos(o) * Math.cos(a) * 12,
      ];
      const { d, elbow, grip, bar } = settle(aim, 0, 1);
      const at = `aimed at ${lon} across, ${lat} up`;
      // 0 is a straight arm; an elbow folds to about 140 and never opens past straight
      expect(elbow, `elbow, ${at}`).toBeGreaterThan(10);
      expect(elbow, `elbow, ${at}`).toBeLessThan(130);
      // a bar held in a fist stands 40 to 80 degrees from the forearm before the wrist gives out
      expect(grip, `wrist, ${at}`).toBeGreaterThan(40);
      expect(grip, `wrist, ${at}`).toBeLessThan(80);
      // the light leaves along the torch
      expect(angle(unit(d.ldir!), bar), `beam, ${at}`).toBeLessThan(1);
    }
});

test("the torch still points at what lies ahead of the diver", () => {
  for (const [x, y] of [
    [0, 0],
    [4, 0],
    [-4, 0],
    [0, -5],
    [0, 3],
  ]) {
    const { d } = settle([x, -10 + y, -12], 0, 1);
    const to = unit([x, -10 + y, -12].map((v, k) => v - d.lamp[k]));
    expect(angle(unit(d.ldir!), to), `target ${x}, ${y}`).toBeLessThan(6);
  }
});

test("the inflator arm stays within human limits while inflating and venting", () => {
  for (const z of [1, -1]) {
    const { elbow, grip } = settle([0, -10, -12], z, -1);
    expect(elbow).toBeGreaterThan(10);
    expect(elbow).toBeLessThan(135);
    expect(grip).toBeGreaterThan(40);
    expect(grip).toBeLessThan(80);
  }
});

test("kick switches smoothly from frog to flutter in tight spaces with hysteresis and back in open water", () => {
  const d = makeDiver([0, 0, 0], [1, 1, 1], [1, 1, 1], [1, 1, 1]);
  d.tip = [...BN[15]];
  const q = makeSwim(0);
  q.go = 1;
  // Open water: stays in frog kick (flutter = 0)
  for (let i = 0; i < 30; i++)
    d.pose([0, -10, 0], q, [0, 0, -1], [0, -10, -12], 1 / 30, i / 30, 2.0);
  expect(d.tight).toBe(false);
  expect(d.flutter).toBe(0);

  // Hysteresis band (0.85..1.15): does not enter flutter when coming from open water
  for (let i = 30; i < 45; i++)
    d.pose([0, -10, 0], q, [0, 0, -1], [0, -10, -12], 1 / 30, i / 30, 1.0);
  expect(d.tight).toBe(false);
  expect(d.flutter).toBe(0);

  // Tight space (< 0.85): smoothly blends into flutter kick
  d.pose([0, -10, 0], q, [0, 0, -1], [0, -10, -12], 1 / 30, 1.5, 0.6);
  expect(d.tight).toBe(true);
  expect(d.flutter).toBeGreaterThan(0);
  expect(d.flutter).toBeLessThan(1);
  for (let i = 46; i < 120; i++)
    d.pose([0, -10, 0], q, [0, 0, -1], [0, -10, -12], 1 / 30, i / 30, 0.6);
  expect(d.flutter).toBeGreaterThan(0.95);

  // Hysteresis band (0.85..1.15): stays in flutter when coming from tight space
  for (let i = 120; i < 150; i++)
    d.pose([0, -10, 0], q, [0, 0, -1], [0, -10, -12], 1 / 30, i / 30, 1.0);
  expect(d.tight).toBe(true);
  expect(d.flutter).toBeGreaterThan(0.95);

  // Open water (> 1.15): smoothly blends back to frog kick
  d.pose([0, -10, 0], q, [0, 0, -1], [0, -10, -12], 1 / 30, 5.0, 1.5);
  expect(d.tight).toBe(false);
  expect(d.flutter).toBeGreaterThan(0);
  expect(d.flutter).toBeLessThan(1);
  for (let i = 151; i < 230; i++)
    d.pose([0, -10, 0], q, [0, 0, -1], [0, -10, -12], 1 / 30, i / 30, 1.5);
  expect(d.flutter).toBe(0);
});

test("flutter kick stays narrow, alternating, and keeps knees within human range", () => {
  const d = makeDiver([0, 0, 0], [1, 1, 1], [1, 1, 1], [1, 1, 1]);
  d.tip = [...BN[15]];
  const q = makeSwim(0);
  q.go = 1;
  let maxKneeFlex = 0;
  let maxLeftWidth = 0;
  let sawOpposite = false;
  for (let i = 0; i < 180; i++) {
    d.pose([0, -10, 0], q, [0, 0, -1], [0, -10, -12], 1 / 30, i / 30, 0.5);
    if (d.flutter < 0.99) continue;
    // Left thigh (3->4), shin (4->5); Right thigh (6->7), shin (7->8)
    const lt = turned(d.out, 3, unit(BN[4].map((x, k) => x - BN[3][k])));
    const ls = turned(d.out, 4, unit(BN[5].map((x, k) => x - BN[4][k])));
    const rt = turned(d.out, 6, unit(BN[7].map((x, k) => x - BN[6][k])));
    maxKneeFlex = Math.max(maxKneeFlex, angle(lt, ls));
    maxLeftWidth = Math.max(maxLeftWidth, Math.abs(lt[0]));
    if (lt[1] * rt[1] < -0.01) sawOpposite = true;
  }
  expect(maxKneeFlex, "flutter knee bend stays slight").toBeLessThan(40);
  expect(maxLeftWidth, "flutter kick stays narrow").toBeLessThan(0.25);
  expect(sawOpposite, "legs alternate in opposite directions").toBe(true);
});

test("at 0.42 m tight wreck clearance, head, tank, shoulders, hips, knees and flutter fins stay clear of a flat plate", () => {
  const d = makeDiver([0, 0, 0], [1, 1, 1], [1, 1, 1], [1, 1, 1]);
  d.tip = [...BN[15]];
  const q = makeSwim(0);
  q.go = 1;
  // Diver centre is 0.42 m from a flat side wall (x = -0.42) and flat floor (y = -10.42)
  const wallX = -0.42;
  const floorY = -10.42;
  let minWall = Infinity;
  let minFloor = Infinity;
  for (let i = 0; i < 180; i++) {
    d.pose([0, -10, 0], q, [0, 0, -1], [0, -10, -12], 1 / 30, i / 30, 0.42);
    if (d.flutter < 0.99) continue;
    for (const bp of d.bodyPoints) {
      minWall = Math.min(minWall, bp[0] - wallX);
      minFloor = Math.min(minFloor, bp[1] - floorY);
    }
  }
  expect(
    minWall,
    "no body/tank/fin point crosses the side plate",
  ).toBeGreaterThan(0.05);
  expect(
    minFloor,
    "no body/tank/fin point crosses the floor plate",
  ).toBeGreaterThan(0.05);
});
