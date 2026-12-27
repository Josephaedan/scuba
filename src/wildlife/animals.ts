// How the animals that are not forever swimming move: resting on the rock, crawling and jetting over it, or
// hanging in the water.
import { hypot2 } from "../maths/hypot";
import type { Individual } from "./population";
import type { Scene } from "../app/scene";
import { clamp, rr } from "../maths/util";
import { add, dot, len, norm, sub } from "../maths/vec";
import { floorNormal } from "./spots";

/** d without its part along up: the way along the slope. */
const along = (d: number[], up: number[]) =>
  norm(add(d, up, -dot(d, up) + 1e-4));

/** Lies where it was put. A fish now and then shifts a little on its fins. */
function rest(f: Individual, dt: number, t: number): void {
  f.ph += dt * 1.6;
  // a short dart forward and back again, at times of its own
  const beat = Math.sin(t * 0.23 + f.sd * 7),
    dart = f.v * Math.max(0, beat - 0.96) * 6;
  f.q = add(f.p, f.d, dart);
}

/** Walks to a spot nearby, waits, walks again; jets away from a diver who comes too close. */
function crawl(f: Individual, sc: Scene, dt: number): void {
  const { distance: smp, gradient: grad, sand } = sc.T.field;
  f.ph += dt * 2;
  const up = f.up!,
    lift = f.F.sit * f.z,
    away = sub(f.p, sc.cam.p),
    near = len(away);
  let speed = f.sp ?? 0;
  if (near < 1.3 && speed < 0.5) {
    f.t = add(f.p, norm([away[0], 0, away[2]]), 2.5);
    f.to = 4;
    speed = 1.3;
  }
  f.to -= dt;
  if (f.to < 0) {
    // mostly a slow walk about home, now and then a short jet
    f.t = add(f.h, [rr(-2, 2), 0, rr(-2, 2)]);
    f.to = rr(8, 22);
    speed = rr(0, 1) < 0.15 ? 1.1 : 0;
  }
  const to = sub(f.t, f.p),
    far = hypot2(to[0], to[2]),
    jet = speed > 0.3;
  speed = far < 0.3 ? 0 : jet ? speed * Math.exp(-dt * 0.35) : f.v;
  if (speed > 0) {
    const dir = along(to, up),
      // jetting, it goes mantle first and its arms trail: it faces the way it came
      face = jet ? add([0, 0, 0], dir, -1) : dir;
    f.d = norm(add(f.d, along(face, up), dt * (jet ? 4 : 0.8)));
    f.p = add(f.p, dir, speed * dt);
    if (jet) f.p[1] += dt * 0.5 * Math.min(1, far - 0.3);
  }
  // back to the rock: quickly when walking, slowly while jetting
  const g = grad(f.p),
    s = smp(f.p) - lift;
  if (!jet || s < 0) f.p = add(f.p, g, -s * Math.min(1, dt * (s < 0 ? 12 : 3)));
  else f.p = add(f.p, g, -s * dt * 0.5);
  f.p[1] = Math.max(f.p[1], sand + lift);
  f.up = norm(add(up, jet ? [0, 1, 0] : g, dt * 3));
  f.d = along(f.d, f.up);
  f.sp = speed;
  f.q = f.p;
}

/** A ray: lies on the sand, now and then lifts off and swims to another patch near home, and settles again. */
function glide(f: Individual, sc: Scene, dt: number): void {
  const { distance: smp, floorHeight } = sc.T.field;
  f.ph += dt * 3;
  const away = sub(f.p, sc.cam.p);
  let speed = f.sp ?? 0;
  f.to -= dt;
  // a diver right over it sends it off
  if (speed === 0 && len(away) < 1.2) {
    f.t = add(f.p, norm([away[0], 0, away[2]]), 3);
    speed = 0.7;
    f.to = 6;
  } else if (speed === 0 && f.to < 0) {
    // the first call only sets how long it lies
    if (f.to > -1) {
      f.t = add(f.h, [rr(-3, 3), 0, rr(-3, 3)]);
      speed = f.v;
      f.to = rr(7, 14);
    } else f.to = rr(2, 25);
  }
  if (speed > 0) {
    const to = sub(f.t, f.p),
      far = hypot2(to[0], to[2]),
      dir = norm([to[0], 0, to[2] + 1e-4]);
    f.d = norm(add(f.d, dir, dt * 1.6));
    const next = add(f.p, norm([f.d[0], 0, f.d[2]]), speed * dt),
      floor = floorHeight(next[0], next[2]);
    // low over the sand, lower as it nears its patch; it stops short of anything in the way
    const high = Math.min(0.35, far * 0.35) * clamp(f.to, 0, 1) + 0.008;
    if (far < 0.25 || f.to < 0 || smp([next[0], floor + 0.5, next[2]]) < 0.2) {
      speed = 0;
      f.to = rr(12, 35);
    } else {
      next[1] = f.p[1] + (floor + high - f.p[1]) * Math.min(1, dt * 2);
      next[1] = Math.max(next[1], floor + 0.008);
      f.p = next;
    }
  }
  const [x, y, z] = f.p;
  // settling: down to the sand, and along its slope
  if (speed === 0)
    f.p = [x, y + (floorHeight(x, z) + 0.008 - y) * Math.min(1, dt * 2.5), z];
  f.up = norm(add(f.up!, floorNormal(floorHeight, x, z), dt * 3));
  f.d = along(f.d, f.up);
  f.sp = speed;
  f.q = f.p;
}

/** Hangs near its place, drifting a little, and turns to watch a diver who comes close. */
function drift(f: Individual, sc: Scene, dt: number, t: number): void {
  const { distance: smp, gradient: grad } = sc.T.field;
  f.ph += dt * 3;
  const fromDiver = sub(f.p, sc.cam.p),
    near = len(fromDiver);
  f.to -= dt;
  if (f.to < 0 || len(sub(f.t, f.p)) < 0.15) {
    f.to = rr(6, 14);
    f.t = add(f.h, [rr(-1.5, 1.5), rr(-0.4, 0.6), rr(-1.5, 1.5)]);
  }
  let move = sub(f.t, f.p);
  move = len(move) > 1 ? norm(move) : move;
  if (near < 1.6) move = add(move, norm(fromDiver), (1.6 - near) * 4);
  const s = smp(f.p),
    m = 0.3 + f.z;
  if (s < m) move = add(move, grad(f.p), ((m - s) / m) * 3);
  f.p = add(f.p, move, f.v * dt);
  // a watcher faces the diver; otherwise it faces where it is going
  const look =
    near < 4
      ? add([0, 0, 0], fromDiver, -1)
      : add(move, [Math.sin(t * 0.1 + f.sd), 0, Math.cos(t * 0.1 + f.sd)], 0.2);
  f.d = norm(add(f.d, norm(look), dt * 1.2));
  f.d[1] = clamp(f.d[1], -0.3, 0.3);
  f.sp = f.v;
  f.q = f.p;
}

export function moveAnimal(
  f: Individual,
  how: "rest" | "crawl" | "drift",
  sc: Scene,
  dt: number,
  t: number,
): void {
  if (how === "rest") rest(f, dt, t);
  else if (how === "crawl")
    if (f.F.onSand) glide(f, sc, dt);
    else crawl(f, sc, dt);
  else drift(f, sc, dt, t);
}
