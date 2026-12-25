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
