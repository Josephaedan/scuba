// Swimming physics: kicks, drag, buoyancy and steering.
import { clamp, ss } from "../maths/util";
import { add, dot, len } from "../maths/vec";

/* ============================ swimming ============================
   Nothing here sets a speed. A key asks for a kick; the kick plays through its phases; only the sweep pushes.
   Between kicks the diver coasts and water drag does the rest. Tune the feel with these numbers. */
export const SWIM = {
  push: 1.15,
  brake: 0.62,
  turn: 0.62,
  lean: 0.36, // m/s or rad/s gained by one full kick: forward, reverse, pivot, turn while swimming
  rest: { f: 1.25, b: 0.6, t: 0.45 }, // seconds of glide before the same kick can start again
  drag: [0.15, 0.22],
  side: [0.9, 0.6],
  spin: [0.75, 0.5], // linear and quadratic drag: along the body, across it, turning
  steer: [0.05, 0.36], // how strongly looking bends the course: at rest, plus per m/s of speed
  gas: 0.25,
  lift: 0.42,
}; // buoyancy: change per second, limit (m/s²)
export const SWEEP = [0.64, 0.92],
  push = (ph: number) =>
    ph > SWEEP[0] && ph < SWEEP[1]
      ? (Math.sin(((ph - SWEEP[0]) / (SWEEP[1] - SWEEP[0])) * Math.PI) ** 2 *
          2) /
        (SWEEP[1] - SWEEP[0])
      : 0; // area 1 over the sweep
export const wrap = (a: number) =>
  ((((a + Math.PI) % 6.2832) + 6.2832) % 6.2832) - Math.PI;
/** What the caller asks of the swimmer each step (see SwimState.step). */
export interface SwimInput {
  /** forward: truthy to kick forward */
  f?: boolean | number;
  /** stop (back-kick): truthy to stop */
  s?: boolean | number;
  /** turn: -1 left, 1 right */
  t: number;
  /** up/down */
  z: number;
  /** [yaw, pitch] the head looks toward */
  look: number[];
  /** steering strength */
  k?: number;
  /** speed boost */
  boost?: number;
}

/** One kick as it plays through its phases. `u` runs from .32 to 1; `stop` abandons the kick. */
export interface Kick {
  k: "b" | "f" | "t";
  u: number;
  dir: number;
  j: number;
  stop?: number;
}

/** One leg: its phase in the kick and how much it is driven. */
export interface Leg {
  ph: number;
  a: number;
}

/** The swimmer's state. The buddies and the swimmer share this shape. */
export interface SwimState {
  yaw: number;
  pit: number;
  w: number;
  v: number[];
  b: number;
  z: number;
  go: number;
  th: number;
  kick: Kick | null;
  last: string;
  rest: number;
  rate: number;
  legs: [Leg, Leg];
  step(dt: number, I: SwimInput): number;
}

export function makeSwim(yaw: number): SwimState {
  const s: SwimState = {
    yaw,
    pit: 0,
    w: 0,
    v: [0, 0, 0],
    b: 0,
    z: 0,
    go: 0,
    th: 0,
    kick: null,
    last: "",
    rest: 9,
    rate: 0,
    legs: [
      { ph: 0.32, a: 1 },
      { ph: 0.32, a: 1 },
    ],
    step: () => 0,
  };
  // I: f forward, s stop, t turn (-1 left, 1 right), z up/down, look [yaw, pitch], k steering strength, boost
  s.step = (dt, I) => {
    const C = SWIM,
      want = I.s ? "b" : I.f ? "f" : I.t ? "t" : "";
    s.rest += dt;
    s.th = 0;
    const cp = Math.cos(s.pit),
      Y = [Math.sin(s.yaw) * cp, Math.sin(s.pit), -Math.cos(s.yaw) * cp];
    if (
      !s.kick &&
      want &&
      s.rest > (s.last === want ? C.rest[want] * (I.boost ? 0.4 : 1) : 0.12)
    ) {
      s.kick = { k: want, u: 0.32, dir: I.t, j: dot(s.v, Y) > 0.25 ? 1 : 0.4 };
      s.last = want;
    }
    const q = s.kick;
    if (q) {
      if (want === "b" && q.k !== "b" && q.u < 0.58) q.stop = 1; // still drawing up: abandon the kick
      const r =
          (0.44 + 0.3 * ss(0.58, 0.68, q.u) * (1 - ss(0.88, 0.96, q.u))) *
          (q.k === "t" ? 1.25 : 1) *
          (q.stop ? -1.6 : 1),
        u0 = q.u;
      q.u = clamp(q.u + r * dt, 0.32, 1);
      const du = q.u - u0,
        back = 1.32 - q.u,
        L = s.legs;
      if (q.k === "b") {
        const x = q.stop ? 0 : push(back + du / 2) * du;
        s.v = add(s.v, Y, -C.brake * q.j * x);
        s.th = -x;
        for (const l of L) {
          l.ph = back;
          l.a = 0.85;
        }
      } else if (q.k === "f") {
        const x = q.stop ? 0 : push(q.u - du / 2) * du;
        s.v = add(s.v, Y, C.push * (I.boost || 1) * x);
        s.w += I.t * C.lean * x;
        s.th = x;
        L.forEach((l, i) => {
          l.ph = q.u;
          l.a +=
            ((I.t * (i ? 1 : -1) > 0 ? 0.45 : 1) - l.a) *
            (1 - Math.exp(-dt * 6));
        });
      }
      // pivot: the outside leg kicks forward while the inside leg kicks in reverse
      else {
        const i = q.dir > 0 ? 0 : 1,
          x = q.stop ? 0 : push(q.u - du / 2) * du;
        s.w += q.dir * C.turn * x;
        s.v = add(s.v, Y, 0.08 * x);
        s.th = x;
        L[i].ph = q.u;
        L[i].a = 1;
        L[1 - i].ph = back;
        L[1 - i].a = 0.6;
      }
      if (q.u >= 1 || (q.stop && q.u <= 0.32)) {
        s.kick = null;
        s.rest = 0;
        if (q.stop) s.last = "";
      }
    } else
      for (const l of s.legs) {
        if (l.ph >= 1) l.ph -= 1;
        l.ph = Math.min(0.32, l.ph + dt * 0.4);
        l.a += (1 - l.a) * (1 - Math.exp(-dt * 3));
      }
    // buoyancy builds and bleeds off slowly, like a jacket filling and venting
    s.z += (I.z - s.z) * (1 - Math.exp(-dt * 4));
    s.b = I.z
      ? clamp(s.b + I.z * C.gas * dt, -C.lift, C.lift)
      : s.b * Math.exp(-dt * 0.9);
    s.v[1] += s.b * dt;
    const va = dot(s.v, Y),
      vl = add(s.v, Y, -va),
      ka = Math.exp(
        -dt * (C.drag[0] + C.drag[1] * Math.abs(va)) * (va < 0 ? 1.7 : 1),
      ),
      kl = Math.exp(-dt * (C.side[0] + C.side[1] * len(vl)));
    s.v = add([vl[0] * kl, vl[1] * kl, vl[2] * kl], Y, va * ka);
    s.w *= Math.exp(-dt * (C.spin[0] + C.spin[1] * Math.abs(s.w)));
    // where the head points only trims the course, and only while water is moving past
    const run = clamp(va, 0, 1.3),
      trim =
        wrap(I.look[0] - s.yaw) * (C.steer[0] + C.steer[1] * run) * (I.k || 1);
    s.rate = s.w + trim;
    s.yaw += s.rate * dt;
    s.go +=
      ((s.kick ? 1 : clamp((len(s.v) - 0.22) / 0.45, 0, 1)) - s.go) *
      (1 - Math.exp(-dt * (s.kick ? 5 : 1.6)));
    const m = clamp(run * 1.4 + (I.f ? 0.4 : 0), 0, 1),
      tp = clamp(
        I.look[1] * 0.75 * m + I.z * 0.4 * m + (q && q.k === "b" ? 0.2 : 0),
        -0.95,
        0.95,
      );
    s.pit += (tp - s.pit) * (1 - Math.exp(-dt * 1.2));
    return s.w * dt;
  };
  return s;
}
