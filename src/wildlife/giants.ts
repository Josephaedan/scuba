// How the big ocean animals that swim on their own live: round a loop in open water, clear of rock, wreck,
// floor, surface and diver by their whole bodies; up to the surface to breathe; turtles resting on the bottom
// and iguanas grazing on shallow rock. A rare visitor comes and goes beyond what the diver can see.
// Everything random comes from streams of each animal's own.
import { sight } from "../lighting/sight";
import type { Scene } from "../app/scene";
import type { Individual } from "./population";
import { namedStream } from "../maths/random";
import { add, dot, len, norm, sub } from "../maths/vec";
import { clamp } from "../maths/util";
import { siteSpeciesItem, targetFraction } from "./activity";
import { isHiddenFromDiver } from "./schedule";
import { beatOmega, strideFor } from "./motion";

export type GiantState =
  | "away"
  | "arriving"
  | "swimming"
  | "leaving"
  | "rising"
  | "breathing"
  | "settling"
  | "resting"
  | "grazing";

/** What each animal is like, by family. Lengths are fractions of its own. */
const HABITS: Record<
  string,
  {
    /** Half its width and half its depth, fins and all. */
    wide: number;
    deep: number;
    /** How fast it can turn, radians a second. */
    turn: number;
    /** Seconds from one breath to the next, how long it stays up, and how far under the surface its middle
     * is then, with its nose raised by so much. */
    breath?: {
      every: [number, number];
      lasts: [number, number];
      at: number;
      rise: number;
    };
  }
> = {
  "whale-shark": { wide: 0.19, deep: 0.11, turn: 0.35 },
  dolphin: {
    wide: 0.14,
    deep: 0.12,
    turn: 1.1,
    // a guess: a resting or travelling dolphin takes a breath a few times a minute to every couple of minutes
    breath: { every: [40, 90], lasts: [1.5, 2.5], at: 0.07, rise: 0.25 },
  },
  manta: { wide: 0.5, deep: 0.13, turn: 0.5 },
  turtle: {
    wide: 0.5,
    deep: 0.13,
    turn: 0.7,
    // a guess, shortened: real dives run from a few minutes to most of an hour
    breath: { every: [100, 260], lasts: [4, 9], at: 0.22, rise: 0.55 },
  },
  iguana: {
    wide: 0.12,
    deep: 0.1,
    turn: 2.2,
    // a guess: foraging dives of a few minutes
    breath: { every: [90, 200], lasts: [8, 20], at: 0.22, rise: 0.6 },
  },
  seal: {
    wide: 0.14,
    deep: 0.13,
    turn: 1.5,
    // a guess, shortened: harbor seals surface regularly to breathe while cruising kelp beds
    breath: { every: [55, 110], lasts: [2, 3.5], at: 0.08, rise: 0.35 },
  },
};

interface Giant {
  state: GiantState;
  rng: () => number;
  /** Seconds left in this state, and until the next breath. */
  left: number;
  breath: number;
  /** Where on its loop it is heading, radians, and which way round. */
  lane: number;
  height: number;
  visitor: boolean;
  /** Places on the rock to rest or graze: a point and the way out of the rock there. */
  spots: { p: number[]; n: number[] }[];
  spot?: { p: number[]; n: number[] };
  far?: number[];
}

const giants = new WeakMap<Individual, Giant>();
/** What one is doing, for the hooks and tests. */
export const giantState = (f: Individual): GiantState | undefined =>
  giants.get(f)?.state;

const between = (rng: () => number, [a, b]: [number, number]) =>
  a + (b - a) * rng();

/** Surfaces to lie on (turtles) or cling to (iguanas), found by looking down onto the rock near its loop. */
function findSpots(f: Individual, sc: Scene, rng: () => number) {
  const { distance, gradient, floorHeight } = sc.T.field;
  const iguana = f.F.family === "iguana",
    lift = f.F.sit * f.z,
    { c, r } = f.path!,
    out: { p: number[]; n: number[] }[] = [];
  const deepest = iguana ? -9 : -30;
  for (let k = 0; k < 900 && out.length < 8; k++) {
    const x = c[0] + (rng() - 0.5) * (r[0] * 2 + 8),
      z = c[2] + (rng() - 0.5) * (r[1] * 2 + 8);
    let y = iguana ? -1.5 : -4;
    const floor = Math.max(deepest, floorHeight(x, z));
    let d = distance([x, y, z]);
    if (d < lift + 0.2) continue;
    while (y > floor && d > lift + 0.02) {
      // the field can read further than the rock is, so creep, and drop a step that ended inside it
      y -= Math.max(0.02, (d - lift) * 0.5);
      d = distance([x, y, z]);
    }
    if (d > lift + 0.06 || d < lift * 0.6 || y <= deepest) continue;
    const p = [x, y, z],
      n = gradient(p, 0.3);
    // a turtle lies on something nearly level; an iguana clings to a slope as well
    if (n[1] < (iguana ? 0.35 : 0.82)) continue;
    // room above for the body
    if (distance(add(p, n, f.z * 0.4)) < lift + f.z * 0.2) continue;
    if (out.some((s) => len(sub(s.p, p)) < f.z * 2)) continue;
    out.push({ p, n });
  }
  return out;
}

/** The point of its loop it is making for. */
function onLoop(f: Individual, g: Giant, ahead: number) {
  const { c, r, rise } = f.path!,
    a = g.lane + ahead;
  return [
    c[0] + Math.cos(a) * r[0],
    c[1] + rise * Math.sin(a * 2 + f.sd) + g.height,
    c[2] + Math.sin(a) * r[1],
  ];
}

/** How far off the diver cannot make it out: further for a bigger animal. */
const outOfSight = (f: Individual, sc: Scene) =>
  sight(sc.settings) * 1.7 + 2 + f.z;

/** Open water, beyond what the diver can see, at the depth of its loop. */
function farPoint(f: Individual, sc: Scene, g: Giant, from: number[]) {
  const { distance } = sc.T.field,
    eye = sc.view.eye,
    // past the margin isHiddenFromDiver allows, or the biggest would never count as unseen
    out = outOfSight(f, sc) * 1.05 + 2,
    base = Math.atan2(from[2] - eye[2], from[0] - eye[0]);
  let best = [eye[0] + out, f.path!.c[1], eye[2]],
    room = -Infinity;
  for (let k = 0; k < 8; k++) {
    const a = base + (k ? ((k + 1) >> 1) * (k % 2 ? 0.7 : -0.7) : 0),
      p = [
        eye[0] + Math.cos(a) * out,
        f.path!.c[1],
        eye[2] + Math.sin(a) * out,
      ],
      d = distance(p);
    if (d > f.z) return p;
    if (d > room) [best, room] = [p, d];
  }
  return best;
}

function start(f: Individual, sc: Scene): Giant {
  const i = sc.pop.indiv.filter((o) => o.F === f.F).indexOf(f),
    rng = namedStream(`giant:${f.F.key}:${i}`),
    item = siteSpeciesItem(sc.site, f.F.key),
    habit = HABITS[f.F.family],
    iguana = f.F.family === "iguana";
  const g: Giant = {
    state: "swimming",
    rng,
    left: 0,
    breath: habit.breath ? between(rng, habit.breath.every) * rng() : 0,
    // a pod keeps together; others spread round their loop
    lane: f.F.family === "dolphin" ? -i * 0.22 : (i / f.F.life.n!) * 6.283 + 1,
    height: (rng() - 0.5) * (f.F.family === "dolphin" ? 1.6 : 1),
    visitor: !!item?.visit,
    spots: [],
  };
  if (f.F.family === "turtle" || iguana) g.spots = findSpots(f, sc, rng);
  f.sched = {
    index: i,
    rank: (rng() + i) / f.F.life.n!,
    activity: f.F.activity!,
    state: "active",
    wanted: true,
    month: sc.settings.month,
    slot: sc.settings.timeSlot,
    restBlend: 0,
    speedMul: 1,
    beatMul: 1,
  };
  f.inf = 0;
  f.up = [0, 1, 0];
  f.p = f.q = onLoop(f, g, 0);
  const next = onLoop(f, g, 0.1);
  f.d = norm(sub(next, f.p));
  if (g.visitor) {
    g.state = "away";
    g.left = between(rng, [0.3, 1]) * item!.visit!.everyMinutes * 60;
  } else if (iguana && g.spots.length) {
    settle(f, g, g.spots[i % g.spots.length]);
    g.left = between(rng, [20, 90]);
  }
  if (!wanted(f, sc, g)) g.state = "away";
  f.sched.state = g.state === "away" ? "hidden" : "active";
  giants.set(f, g);
  return g;
}

/** Whether it is about in this month and time of day. */
function wanted(f: Individual, sc: Scene, g: Giant) {
  const item = siteSpeciesItem(sc.site, f.F.key),
    share = targetFraction(
      f.F.activity!,
      item,
      sc.settings.month,
      sc.settings.timeSlot,
    );
  // A visitor comes less often in a poor month (see below), so only an empty one keeps it away.
  return g.visitor ? share > 0 : f.sched!.rank < share;
}

/** Puts it on its spot. */
function settle(f: Individual, g: Giant, spot: { p: number[]; n: number[] }) {
  g.spot = spot;
  g.state = f.F.family === "iguana" ? "grazing" : "resting";
  f.p = f.q = [...spot.p];
  f.up = [...spot.n];
  // along the rock: an iguana with its head down the slope, a turtle any way
  const flat =
    f.F.family === "iguana"
      ? [spot.n[0], 0, spot.n[2]]
      : [Math.cos(f.sd), 0, Math.sin(f.sd)];
  f.d = norm(add([flat[0], -0.01, flat[2] + 1e-3], spot.n, -dot(flat, spot.n)));
  f.inf = 1;
}

/** Where its body is: points along it and to its sides, and how much room each needs. */
function body(f: Individual, p: number[], d: number[]) {
  const h = HABITS[f.F.family],
    z = f.z,
    side = norm([-d[2], 0, d[0] + 1e-6]),
    thin = z * h.deep;
  return [
    { p: add(p, d, z * 0.5), r: thin * 0.6 },
    { p: add(p, d, z * 0.25), r: thin },
    { p, r: thin },
    { p: add(p, d, -z * 0.25), r: thin },
    { p: add(p, d, -z * 0.5), r: thin * 0.6 },
    { p: add(p, side, z * h.wide * 0.85), r: thin * 0.4 },
    { p: add(p, side, -z * h.wide * 0.85), r: thin * 0.4 },
  ];
}

/** The least room any part of it has to spare, and the way out from there. */
function room(f: Individual, sc: Scene, p: number[], d: number[]) {
  let spare = Infinity,
    at = p;
  for (const part of body(f, p, d)) {
    const s = sc.T.field.distance(part.p) - part.r;
    if (s < spare) [spare, at] = [s, part.p];
  }
  return { spare, at };
}

/** How far the diver's eye is from its body, taken as a line along it. */
function fromDiver(f: Individual, p: number[], eye: number[]) {
  const along = clamp(dot(sub(eye, p), f.d), -f.z * 0.5, f.z * 0.5),
    nearest = add(p, f.d, along),
    out = sub(nearest, eye);
  return { gap: len(out), out: norm(add(out, [0, 1e-3, 0])) };
}

/** Swims towards a point, keeping clear of everything. */
function swim(
  f: Individual,
  sc: Scene,
  g: Giant,
  to: number[],
  speed: number,
  dt: number,
  pitch: number,
) {
  const h = HABITS[f.F.family],
    eye = sc.cam.p,
    { gradient } = sc.T.field;
  let want = norm(sub(to, f.p));
  // look ahead, further for a bigger animal, and turn off rock in good time
  const look = 0.6 + f.z * 0.7 + speed * 2;
  for (const reach of [look, look * 0.5, 0]) {
    const at = add(f.p, f.d, reach),
      margin = 0.4 + f.z * h.wide * 0.8,
      s = sc.T.field.distance(at);
    if (s < margin)
      want = norm(add(want, gradient(at, 0.6), ((margin - s) / margin) * 2.5));
  }
  const near = room(f, sc, f.p, f.d);
  if (near.spare < 0.3)
    want = norm(add(want, gradient(near.at, 0.6), (0.3 - near.spare) * 6));
  const keep = 0.9 + f.z * h.wide,
    diver = fromDiver(f, add(f.p, f.d, speed), eye);
  if (diver.gap < keep + 1)
    want = norm(add(want, diver.out, (keep + 1 - diver.gap) * 2));
  f.d = norm(add(f.d, want, dt * h.turn * 2.5));
  // the surface: down again unless it has come up for air
  if (g.state !== "rising" && g.state !== "breathing") {
    const roof = -(0.5 + f.z * (h.deep + 0.1));
    if (f.p[1] + f.d[1] * f.z > roof) f.d[1] = Math.min(f.d[1], -0.15);
  }
  f.d = norm([f.d[0], clamp(f.d[1], -pitch, pitch), f.d[2]]);
  let next = add(f.p, f.d, speed * dt);
  // never into rock, floor or wreck: a step that would, goes out from it instead
  const there = room(f, sc, next, f.d);
  if (there.spare < 0 && there.spare < near.spare)
    next = add(f.p, gradient(there.at, 0.4), Math.max(speed, 0.6) * dt);
  // never through the diver, even one swimming at it
  const touch = fromDiver(f, next, eye),
    least = 0.35 + f.z * Math.min(h.wide, 0.3);
  if (touch.gap < least) next = add(next, touch.out, least - touch.gap);
  next[1] = Math.min(next[1], -f.z * 0.04);
  f.p = f.q = next;
  f.up = norm(add(f.up!, [0, 1, 0], dt * 2));
  f.ph += dt * beatOmega(speed, f.z, strideFor(f.F.family, f.F.swim.stride));
  f.sp = speed;
}

/** Advances one of them by dt seconds. */
export function stepGiant(
  f: Individual,
  sc: Scene,
  dt: number,
  t: number,
): void {
  const g = giants.get(f) ?? start(f, sc),
    habit = HABITS[f.F.family],
    item = siteSpeciesItem(sc.site, f.F.key),
    { eye, VF } = sc.view;
  const unseen = (p: number[]) =>
    isHiddenFromDiver(p, eye, VF, outOfSight(f, sc), sc.T.field);
  const go = (state: GiantState, left = 0) => {
    g.state = state;
    g.left = left;
    f.sched!.state =
      state === "away"
        ? "hidden"
        : state === "arriving" || state === "leaving"
          ? state
          : "active";
  };
  const about = wanted(f, sc, g);
  g.left -= dt;
  g.breath -= dt;
  // It is eased off the rock or up from the bottom as it sets off.
  if (g.state !== "resting" && g.state !== "grazing" && g.state !== "settling")
    f.inf = Math.max(0, f.inf - dt * 1.5);

  if (g.state === "away") {
    if (!about || (g.visitor && g.left > 0)) return;
    // Somewhere the diver cannot see it: far off for a swimmer, on its own loop for one that lives here.
    const from = g.visitor ? farPoint(f, sc, g, f.path!.c) : onLoop(f, g, 0);
    if (!unseen(from)) return;
    f.p = f.q = from;
    f.d = norm(sub(onLoop(f, g, 0), from));
    f.d = norm([f.d[0], 0, f.d[2] + 1e-6]);
    if (g.visitor)
      go(
        "arriving",
        between(g.rng, [0.7, 1.3]) * item!.visit!.staysMinutes * 60,
      );
    else go("swimming", between(g.rng, [30, 90]));
    return;
  }
  if (g.state === "leaving") {
    swim(f, sc, g, g.far!, f.v * 1.15, dt, 0.35);
    if (unseen(f.p)) {
      const months = item?.monthlyRecords?.counts,
        weight = months
          ? Math.max(0.1, months[sc.settings.month] / Math.max(1, ...months))
          : 1;
      go(
        "away",
        g.visitor
          ? (between(g.rng, [0.6, 1.4]) * item!.visit!.everyMinutes * 60) /
              weight
          : 0,
      );
    }
    return;
  }
  if (!about) {
    // gone where nobody sees, or swum off
    if (unseen(f.p)) go("away");
    else {
      g.far = farPoint(f, sc, g, f.p);
      go("leaving");
    }
    return;
  }
  const breathe = () => {
    if (!habit.breath || g.breath > 0) return false;
    go("rising", 60);
    return true;
  };
  if (g.state === "resting" || g.state === "grazing") {
    f.sp = 0;
    f.q = f.p;
    f.ph += dt * (g.state === "grazing" ? 3 : 0.6);
    const near = fromDiver(f, f.p, sc.cam.p).gap;
    // it makes off if the diver comes right up to it
    if (near < 0.45 + f.z * 0.3)
      return go("swimming", between(g.rng, [15, 30]));
    if (breathe()) return;
    if (g.left <= 0) go("swimming", between(g.rng, [8, 25]));
    return;
  }
  if (g.state === "rising") {
    const up = habit.breath!,
      flat = norm([f.d[0], 0, f.d[2] + 1e-6]),
      ahead = add(f.p, flat, 1 + -f.p[1] * 1.2);
    swim(
      f,
      sc,
      g,
      [ahead[0], -f.z * up.at, ahead[2]],
      Math.max(f.v, 0.5),
      dt,
      0.8,
    );
    if (f.p[1] > -f.z * up.at - 0.25) go("breathing", between(g.rng, up.lasts));
    else if (g.left <= 0) go("swimming", 30);
    return;
  }
  if (g.state === "breathing") {
    const up = habit.breath!;
    const flat = norm([f.d[0], 0, f.d[2] + 1e-6]),
      nose = f.F.family === "dolphin" ? 0 : up.rise;
    f.d = norm(add(f.d, norm([flat[0], nose, flat[2]]), dt * 3));
    f.p = f.q = [
      f.p[0] + flat[0] * dt * 0.25,
      f.p[1] + (-f.z * up.at - f.p[1]) * Math.min(1, dt * 2),
      f.p[2] + flat[2] * dt * 0.25,
    ];
    f.ph += dt * 1.2;
    if (g.left <= 0) {
      g.breath = between(g.rng, up.every);
      go("swimming", between(g.rng, [20, 60]));
    }
    return;
  }
  if (g.state === "settling") {
    const spot = g.spot!,
      gap = sub(spot.p, f.p),
      far = len(gap);
    if (far > f.z * 1.2 + 0.4) {
      // over it first, then down to it
      const over = add(spot.p, spot.n, Math.min(1.5, far * 0.4));
      swim(f, sc, g, over, f.v, dt, 0.8);
      if (g.left <= 0) go("swimming", 20);
      return;
    }
    const step = Math.min(far, Math.max(0.15, f.v * 0.5) * dt),
      share = Math.min(1, step / Math.max(far, 1e-3) + dt * 0.5);
    let next = add(f.p, norm(add(gap, [1e-6, 0, 0])), step);
    // round a bulge of the rock, not through it
    const lift = f.F.sit * f.z,
      d = sc.T.field.distance(next);
    if (d < lift * 0.8)
      next = add(next, sc.T.field.gradient(next, 0.1), lift - d);
    f.p = f.q = next;
    f.up = norm(add(f.up!, sub(spot.n, f.up!), share));
    f.d = norm(add(f.d, spot.n, -dot(f.d, spot.n) * share));
    f.inf = Math.min(1, f.inf + dt * 0.6);
    f.ph += dt * 2;
    f.sp = step / Math.max(dt, 1e-3);
    if (far < 0.05) {
      go(
        f.F.family === "iguana" ? "grazing" : "resting",
        between(g.rng, f.F.family === "iguana" ? [40, 120] : [30, 90]),
      );
      f.inf = 1;
    }
    return;
  }
  // swimming, or arriving from far off
  if (g.state === "arriving") {
    const to = onLoop(f, g, 0);
    swim(f, sc, g, to, f.v * 1.15, dt, 0.35);
    if (len(sub(to, f.p)) < 3 + f.z) go("swimming", g.left);
    return;
  }
  if (breathe()) return;
  if (g.left <= 0) {
    if (g.visitor) {
      g.far = farPoint(f, sc, g, f.p);
      return go("leaving");
    }
    const spot = g.spots[Math.floor(g.rng() * g.spots.length)];
    if (spot) {
      g.spot = spot;
      return go("settling", 60);
    }
    g.left = between(g.rng, [20, 60]);
  }
  // Ahead of where it is on its loop, so that it never has to turn back.
  const { c, r } = f.path!,
    here = Math.atan2((f.p[2] - c[2]) / r[1], (f.p[0] - c[0]) / r[0]);
  const lead = Math.min(1.2, (3 + f.z) / Math.min(r[0], r[1]));
  let away = g.lane - here;
  away -= Math.round(away / 6.283) * 6.283;
  g.lane = here + clamp(away, lead * 0.3, lead);
  // the tail of a pod hurries to keep up
  const speed = f.v * (0.85 + 0.25 * Math.sin(t * 0.21 + f.sd * 3));
  swim(f, sc, g, onLoop(f, g, lead * 0.5), speed, dt, 0.35);
}

/** For the tests: brings a visitor in now, or sends one up to breathe or down to rest or graze. */
export function directGiant(
  f: Individual,
  order: "visit" | "breathe" | "settle",
): void {
  const g = giants.get(f);
  if (!g) return;
  if (order === "visit") g.left = 0;
  if (order === "breathe") g.breath = 0;
  if (order === "settle" && g.spots.length) {
    g.spot = g.spots.reduce((a, b) =>
      len(sub(a.p, f.p)) < len(sub(b.p, f.p)) ? a : b,
    );
    g.state = "settling";
    g.left = 120;
    // or one still due for air would leave again as soon as it lay down
    const breath = HABITS[f.F.family].breath;
    if (breath && g.breath <= 0) g.breath = breath.every[0];
  }
}
