// Buddies: two divers who hold formation near the swimmer and follow it with their own swimming physics.
import { hypot2 } from "../maths/hypot";
import { makeDiver, tightRoom } from "./pose";
import { makeSwim, wrap } from "../swim/swim";
import { add, dirOf, len, sub } from "../maths/vec";
import { clamp } from "../maths/util";
import type { Field } from "../terrain/field";
import { buf, ST } from "../render/gpu";
import type { Camera } from "../input/controls";
import type { DiverRig } from "./pose";
import type { SwimState } from "../swim/swim";

/** A buddy diver: its posed body, its formation offset, its velocity, its bone buffer, and its own position and swimmer. */
export interface Buddy {
  d: DiverRig;
  o: number[];
  v: number[];
  b: GPUBuffer;
  p?: number[];
  s?: SwimState;
}

/** Two buddies: offsets from the swimmer, tank colour, fin colour and suit colour. */
export function createBuddies(dev: GPUDevice, tip: number[]): Buddy[] {
  const specs: [number, number, number, number[], number[], number[]][] = [
    [-2.7, -0.1, 2.3, [0.7, 0.72, 0.7], [0.1, 0.62, 0.52], [0.1, 0.62, 0.52]],
    [2.5, 1.0, 3.6, [0.7, 0.72, 0.7], [0.62, 0.52, 0.95], [0.62, 0.52, 0.95]],
  ];
  return specs.map(([x, y, z, tank, fin, suit], i) => {
    const d = makeDiver([0, 0, 0], tank, fin, suit, false);
    d.tip = tip;
    d.ph = i * 0.37 + 0.3;
    return {
      d,
      o: [x, y, z] as number[],
      v: [0, 0, 0],
      b: buf(dev, d.out, ST),
    };
  });
}

/** Moves each buddy toward its place in formation, then poses it. */
export function updateBuddies(
  dev: GPUDevice,
  buddies: Buddy[],
  field: Field,
  env: {
    cam: Camera;
    me: { yaw: number };
    diverYaw: number;
    dt: number;
    t: number;
  },
): void {
  const { cam, me, dt, t } = env;
  const { distance: smp, gradient: grad, sand } = field;
  const sy_ = Math.sin(env.diverYaw),
    cy_ = Math.cos(env.diverYaw);
  buddies.forEach((q, i) => {
    const o = q.o,
      g = add(cam.p, [
        cy_ * o[0] + sy_ * o[2],
        o[1] + 0.25 * Math.sin(t * 0.3 + i * 2),
        sy_ * o[0] - cy_ * o[2],
      ]);
    if (!q.p || !q.s || len(sub(q.p, cam.p)) > 14) {
      q.p = [...g];
      q.s = makeSwim(me.yaw);
    }
    for (let k = 0; k < 4; k++) {
      const h = smp(q.p);
      if (h < 1.0) q.p = add(q.p, grad(q.p), (1.0 - h) * (k ? 1 : 0.2));
    }
    const to = sub(g, q.p),
      L = hypot2(to[0], to[2]),
      S = q.s,
      far = L > 1.7,
      ly = far ? Math.atan2(to[0], -to[2]) : me.yaw,
      off = wrap(ly - S.yaw),
      ah = to[0] * Math.sin(S.yaw) - to[2] * Math.cos(S.yaw);
    S.v = q.v;
    const sp = len(S.v);
    // Now and then a buddy reaches for the inflator. Only the pose is told, so the swimming stays the same.
    const trim =
      Math.abs(to[1]) < 0.35
        ? Math.max(0, Math.sin(t * 0.23 + i * 2.7) - 0.86) * 2.8 -
          Math.max(0, Math.sin(t * 0.19 + i * 2.7 + 3.1) - 0.86) * 2.8
        : 0;
    S.step(dt, {
      f: far && Math.abs(off) < 1 && ah > sp * 1.2,
      s: !far && ah < -0.8 && sp > 0.15,
      t: Math.abs(off) > 0.75 ? Math.sign(off) : 0,
      z: clamp(to[1] * 0.8 - S.v[1] * 1.5, -0.5, 0.5),
      look: [ly, clamp(to[1] / Math.max(L, 2), -0.2, 0.2)],
      k: 1.55,
      boost: L > 3.2 ? 1.25 : 0,
    });
    q.v = S.v;
    const c = sub(q.p, cam.p),
      cl = len(c);
    if (cl < 1.9) q.v = add(q.v, c, (dt * 1.2) / cl);
    if (L < 1.7) q.v = add(q.v, [to[0], 0, to[2]], dt * 0.12);
    q.p = add(q.p, q.v, dt);
    q.p[1] = clamp(q.p[1], sand + 0.6, -1);
    const fw = dirOf(S.yaw + clamp(wrap(me.yaw - S.yaw), -0.5, 0.5), S.pit);
    q.d.pose(
      add(q.p, [0, 0.05 * Math.sin(t * 1.1 + i * 2), 0]),
      { ...S, z: clamp(S.z + trim, -1, 1) },
      fw,
      add(q.p, fw, 5),
      dt,
      t + i * 3,
      tightRoom(smp, q.p, S.yaw, S.pit),
    );
    dev.queue.writeBuffer(q.b, 0, q.d.out);
  });
}
