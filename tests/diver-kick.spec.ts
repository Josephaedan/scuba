// The legs and fins through every kick: how fast they beat, and that no joint or blade is pulled out of shape.
import { expect, test } from "@playwright/test";
import { FLUTTER_HZ, makeDiver, TIGHT_HOLD } from "../src/diver/pose";
import { BN, SD } from "../src/diver/skeleton";
import { makeSwim, type SwimInput } from "../src/swim/swim";

const deg = 180 / Math.PI;
const make = () => {
  const d = makeDiver([0, 0, 0], [1, 1, 1], [1, 1, 1], [1, 1, 1]);
  d.tip = [...BN[15]];
  return d;
};
type Diver = ReturnType<typeof make>;
const column = (o: Float32Array, bone: number, c: number) =>
  [0, 1, 2].map((k) => o[bone * 16 + c * 4 + k]);
const dot = (a: number[], b: number[]) =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const angle = (a: number[], b: number[]) =>
  Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) * deg;
/** Column `c` of the turn from bone `a` to bone `b`: how `b` is turned against `a`. */
const joint = (o: Float32Array, a: number, b: number, c: number) =>
  [0, 1, 2].map((r) => dot(column(o, a, r), column(o, b, c)));
/** Degrees that bone `b` is turned about the length `n` of bone `a`, apart from how it is bent against it. */
function twist(o: Float32Array, a: number, b: number, n: number[]) {
  const u = joint(o, a, b, 0),
    to = [0, 1, 2].map(
      (r) =>
        joint(o, a, b, 0)[r] * n[0] +
        joint(o, a, b, 1)[r] * n[1] +
        joint(o, a, b, 2)[r] * n[2],
    ),
    // undo the shortest bend that takes n to where it points now
    half = n.map((x, i) => x + to[i]),
    len = Math.hypot(...half),
    h = half.map((x) => x / len),
    mirror = (v: number[], m: number[]) =>
      v.map((x, i) => x - 2 * dot(v, m) * m[i]),
    v = mirror(mirror(u, h), n),
    side = [0, n[2], -n[1]];
  return Math.atan2(dot(v, side), v[0]) * deg;
}

interface Scene {
  name: string;
  input?: (t: number) => Partial<SwimInput>;
  room?: (t: number) => number;
}
const SCENES: Scene[] = [
  { name: "frog kick", input: () => ({ f: 1 }) },
  {
    name: "frog kick, turning and strafing",
    input: (t) => ({
      f: 1,
      t: Math.sin(t) > 0 ? 1 : -1,
      look: [Math.sin(t * 0.7) * 2, 0],
    }),
  },
  { name: "pivot", input: (t) => ({ t: t % 6 < 3 ? 1 : -1 }) },
  { name: "reverse", input: () => ({ s: 1 }) },
  {
    name: "frog to flutter and back",
    input: () => ({ f: 1 }),
    room: (t) => (t % 6 < 3 ? 3 : 0.5),
  },
  {
    name: "flutter, moving and at rest",
    input: (t) => ({ f: t % 8 < 4 ? 1 : 0 }),
    room: () => 0.5,
  },
  {
    name: "pitching up and down",
    input: (t) => ({
      f: 1,
      z: t % 6 < 3 ? 1 : -1,
      look: [0, Math.sin(t) * 1.3],
    }),
  },
];

/** Swims the scene at `fps`, calling `see` with the posed diver each frame once the first pose has settled. */
function swim(
  s: Scene,
  fps: number,
  see: (d: Diver, leg: 0 | 1) => void,
  secs = 16,
) {
  const d = make(),
    q = makeSwim(0),
    dt = 1 / fps;
  for (let i = 0; i < secs * fps; i++) {
    const t = i * dt;
    q.step(dt, { t: 0, z: 0, look: [q.yaw, 0], ...s.input?.(t) });
    d.pose([0, -10, 0], q, [0, 0, -1], [0, -10, -12], dt, t, s.room?.(t) ?? 3);
    if (t > 0.5) for (const leg of [0, 1] as const) see(d, leg);
  }
}

test("hips, knees and ankles turn and bend no further than a diver's, in every kick", () => {
  const thighRest = BN[4].map((x, k) => x - BN[3][k]),
    thighDir = thighRest.map((x) => x / Math.hypot(...thighRest));
  for (const fps of [20, 60, 144])
    for (const s of SCENES) {
      const worst = { ankle: 0, knee: 0, bend: 0 };
      swim(s, fps, (d, leg) => {
        const [thigh, shin, foot] = leg ? [6, 7, 8] : [3, 4, 5];
        worst.ankle = Math.max(
          worst.ankle,
          Math.abs(twist(d.out, shin, foot, SD)),
        );
        worst.knee = Math.max(
          worst.knee,
          Math.abs(twist(d.out, thigh, shin, thighDir)),
        );
        // the fin against the line of the shin
        const blade = joint(d.out, shin, foot, 1).map((x) => -x);
        worst.bend = Math.max(worst.bend, angle(blade, SD));
      });
      const at = `${s.name} at ${fps} frames a second`;
      expect(worst.ankle, `ankle turn, ${at}`).toBeLessThan(40);
      expect(worst.knee, `knee turn, ${at}`).toBeLessThan(45);
      expect(worst.bend, `ankle bend, ${at}`).toBeLessThan(65);
    }
});

test("each foot keeps its shape and never flips, and the blade's flex stays bounded and smooth", () => {
  for (const fps of [20, 60, 144])
    for (const s of SCENES) {
      const last: { axes: number[][]; flex: number }[] = [];
      const worst = { skew: 0, det: 1, spin: 0, flex: 0, flexRate: 0 };
      swim(s, fps, (d, leg) => {
        const axes = [0, 1, 2].map((c) => column(d.out, leg ? 8 : 5, c)),
          [x, y, z] = axes,
          flex = d.out[14 * 16 + leg * 4];
        worst.skew = Math.max(
          worst.skew,
          ...[
            dot(x, y),
            dot(y, z),
            dot(x, z),
            dot(x, x) - 1,
            dot(y, y) - 1,
            dot(z, z) - 1,
          ].map(Math.abs),
        );
        worst.det = Math.min(
          worst.det,
          x[0] * (y[1] * z[2] - y[2] * z[1]) +
            x[1] * (y[2] * z[0] - y[0] * z[2]) +
            x[2] * (y[0] * z[1] - y[1] * z[0]),
        );
        worst.flex = Math.max(worst.flex, Math.abs(flex));
        const was = last[leg];
        if (was) {
          const cos =
              (dot(x, was.axes[0]) +
                dot(y, was.axes[1]) +
                dot(z, was.axes[2]) -
                1) /
              2,
            turned = Math.acos(Math.min(1, Math.max(-1, cos)));
          worst.spin = Math.max(worst.spin, turned * deg * fps);
          worst.flexRate = Math.max(
            worst.flexRate,
            Math.abs(flex - was.flex) * fps,
          );
        }
        last[leg] = { axes, flex };
      });
      const at = `${s.name} at ${fps} frames a second`;
      expect(worst.skew, `square, ${at}`).toBeLessThan(1e-5);
      expect(worst.det, `right way out, ${at}`).toBeGreaterThan(0.999);
      // the snap of a frog kick is about 700 degrees a second; a flip would be thousands
      expect(worst.spin, `degrees a second, ${at}`).toBeLessThan(1000);
      expect(worst.flex, `flex, ${at}`).toBeLessThanOrEqual(0.75);
      expect(worst.flexRate, `flex a second, ${at}`).toBeLessThan(12);
    }
});

test("the flutter kick beats at a diver's pace however long the dive has lasted", () => {
  for (const from of [5, 600, 3600]) {
    const d = make(),
      q = makeSwim(0),
      dt = 1 / 60;
    let beat: number | undefined,
      thigh = 0,
      fastest = 0,
      swing = 0;
    for (let i = 0; i < 600; i++) {
      // speed ramps up and down the whole time
      q.go = 0.5 - 0.5 * Math.cos(i * dt * 2);
      d.pose([0, -10, 0], q, [0, 0, -1], [0, -10, -12], dt, from + i * dt, 0.5);
      const now = Math.atan2(d.out[3 * 16 + 6], d.out[3 * 16 + 5]);
      if (beat !== undefined) {
        const hz = (d.beat! - beat) / dt / (2 * Math.PI);
        expect(hz).toBeGreaterThan(FLUTTER_HZ.rest - 0.01);
        expect(hz).toBeLessThan(FLUTTER_HZ.moving + 0.01);
        if (i > 60) {
          fastest = Math.max(fastest, Math.abs(now - thigh) / dt);
          swing = Math.max(swing, Math.abs(now - thigh));
        }
      }
      beat = d.beat;
      thigh = now;
    }
    // a swing of 0.16 rad each way at under 1 beat a second cannot move the thigh faster than 1 rad/s
    expect(fastest, `thigh, rad/s, ${from} s into the dive`).toBeLessThan(1.1);
    expect(swing, "the legs do kick").toBeGreaterThan(0.001);
  }
});

test("a diver bobbing at the edge of a tight space does not switch kicks to and fro", () => {
  const d = make(),
    q = makeSwim(0),
    dt = 1 / 60;
  const changes: number[] = [];
  let was = false;
  // clearance swings right across both thresholds three times a second, as when pitching low over a floor
  for (let i = 0; i < 1200; i++) {
    const t = i * dt;
    d.pose(
      [0, -10, 0],
      q,
      [0, 0, -1],
      [0, -10, -12],
      dt,
      t,
      1 + 0.4 * Math.sin(t * 19),
    );
    if (d.tight !== was) changes.push(t);
    was = d.tight;
  }
  for (let i = 1; i < changes.length; i++)
    expect(changes[i] - changes[i - 1]).toBeGreaterThanOrEqual(
      TIGHT_HOLD - 0.02,
    );
});
