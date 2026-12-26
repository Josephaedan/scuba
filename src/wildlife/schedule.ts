// Wildlife schedule and smooth transitions for month and time-of-day slot changes.
// Keeps every individual in its pre-allocated GPU buffer (no reallocations, no changes to shared R()).
// - Ground dwellers (rest, crawl, perch, benthic/armed/sitting shapes) never swim through open water:
//   they stay at home and toggle shown/hidden only while the diver cannot see them.
// - Swimmers leave/arrive beyond visibility range, never popping in or out in view and never crossing rock.
// - Nocturnal species stay sheltered near the reef by day and forage actively at night.
// - Predators patrol toward schools and make short lunging bursts in early morning; schools tighten/flee.
import { hypot3 } from "../maths/hypot";
import type { Site } from "../config/parse";
import type { Fish } from "../fish/base";
import type { TimeSlot } from "../species/schema";
import type { Individual, Population } from "./population";
import type { School } from "../fish/types";
import {
  individualRank,
  resolveActivity,
  siteSpeciesItem,
  targetFraction,
  type ResolvedActivity,
} from "./activity";
import { namedStream } from "../maths/random";
import { add, dot, len, norm, sub } from "../maths/vec";
import { beatOmega, safeStep, strideFor } from "./motion";

export type ScheduleState =
  "active" | "hunting" | "resting" | "leaving" | "arriving" | "hidden";

export interface IndividualSchedule {
  /** Index within this species group (deterministic seed key for rank & spots). */
  index: number;
  /**
   * Its place in its species' order, in [0, 1): it is out when this is below the fraction wanted. The first is
   * at 0, so a species that is found in a month always has one animal out.
   */
  rank: number;
  /** Effective activity profile (from entry or family default). */
  activity: ResolvedActivity;
  /** Current behavioural / transition state. */
  state: ScheduleState;
  /** Whether this individual is wanted in the current (month, slot). */
  wanted: boolean;
  /** Last (month, slot) applied to this individual. */
  month: number;
  slot: TimeSlot;
  /** Safe resting position on/just above the reef surface (never inside rock). */
  restPos?: number[];
  /** Departure / arrival waypoint outside visibility range. */
  farPos?: number[];
  /** 0 = active pose/location, 1 = settled resting pose/location. */
  restBlend: number;
  /** Speed multiplier for hunting / resting / sheltering. */
  speedMul: number;
  /** Tail-beat rate multiplier. */
  beatMul: number;
}

export interface SchoolSchedule {
  activity: ResolvedActivity;
  month: number;
  slot: TimeSlot;
  /** Fraction [0..1] of the school wanted in (month, slot). */
  fraction: number;
  /** True when the school is currently away/absent (label skips it). */
  absent: boolean;
  /** Whether the school is currently resting close to the reef (at night). */
  resting: boolean;
  /** Smoothed offset applied to s.at, rate-limited to swimming speed. */
  offset: [number, number, number];
  /** Chosen exit direction away from the diver and clear of rock. */
  exitDir: [number, number, number];
}

interface Field {
  distance: (p: number[]) => number;
  gradient: (p: number[]) => number[];
  sand: number;
  layered?: boolean;
}

const schoolSchedules = new WeakMap<School, SchoolSchedule>();

/** Maximum speed (m/s) a school's centre offset may move when resting or leaving. */
const MAX_SCHOOL_SPEED = 2.2;

/** Returns the schedule attached to a school, if initialized. */
export function schoolSchedule(s: School): SchoolSchedule | undefined {
  return schoolSchedules.get(s);
}

/** Deterministic fallback activity if a Fish wasn't tagged in buildZoo. */
function activityOf(f: Fish): ResolvedActivity {
  return f.activity ?? resolveActivity("damselfish", undefined);
}

/**
 * True for ground dwellers that must never swim off into open water:
 * animals that rest, crawl, or perch on rock, plus benthic/armed/sitting shapes.
 */
export function isGroundDweller(f: Individual): boolean {
  return (
    f.b === "rest" ||
    f.b === "crawl" ||
    f.b === "perch" ||
    f.F.motion === 2 ||
    f.F.motion === 3 ||
    activityOf(f.F).role === "benthic"
  );
}

/** True if a point is hidden from the diver: beyond draw range, behind view frustum with margin, or behind rock. */
export function isHiddenFromDiver(
  p: number[],
  eye: number[],
  viewFwd: number[],
  farDraw: number,
  field: Field,
): boolean {
  const d = sub(p, eye);
  const L = len(d);
  if (L > farDraw * 1.05) return true;
  if (L < 0.25) return false;
  const u = norm(d);
  // Outside the view frustum with generous margin, and not close enough to cast light/shadow into view.
  if (L > 4.0 && dot(u, viewFwd) < -0.15) return true;
  // Occluded by rock / wreck plating along line of sight.
  for (let t = 0.6; t < L - 0.6;) {
    const s = field.distance(add(eye, u, t));
    if (s < 0.06) return true;
    t += Math.max(0.3, s * 0.85);
  }
  return false;
}

/** How far above the rock a resting fish lies. */
const restLift = (size: number): number => Math.max(0.14, size * 0.42);

/**
 * Picks a resting point near `home`, just above the reef. A home may itself lie in the rock, so several
 * places around it are tried, and only one that is in open water close to the surface is taken.
 * Undefined if there is none: the fish then keeps to its usual ways.
 */
function findRestSpot(
  home: number[],
  size: number,
  field: Field,
  rng: () => number,
): number[] | undefined {
  const lift = restLift(size);
  for (let k = 0; k < 10; k++) {
    const spread = 1.4 + k * 0.4;
    let p = [
      home[0] + (rng() - 0.5) * spread,
      home[1] - 0.6 + k * 0.3,
      home[2] + (rng() - 0.5) * spread,
    ];
    for (let i = 0; i < 16; i++) {
      const off = field.distance(p) - lift;
      if (Math.abs(off) < 0.04) break;
      p = add(p, field.gradient(p), -off * 0.65);
    }
    if (p[1] < field.sand + lift || p[1] > -1.5) continue;
    const d = field.distance(p);
    if (d > lift * 0.75 && d < lift * 1.6) return p;
  }
  return undefined;
}

/**
 * Picks a safe open-water waypoint beyond visibility range from `eye` for swimmers leaving/arriving.
 * Never places the point inside rock or above water.
 */
function pickFarPoint(
  eye: number[],
  home: number[],
  visR: number,
  field: Field,
  rng: () => number,
): number[] {
  const dist = Math.max(visR * 1.95, 42);
  let dir = sub(home, eye);
  dir[1] = 0;
  if (len(dir) < 0.5) {
    const a = rng() * Math.PI * 2;
    dir = [Math.cos(a), 0, Math.sin(a)];
  } else {
    dir = norm(dir);
  }
  const spread = (rng() - 0.5) * 1.1;
  const c = Math.cos(spread),
    s = Math.sin(spread);
  const rx = dir[0] * c - dir[2] * s;
  const rz = dir[0] * s + dir[2] * c;
  let p = [
    eye[0] + rx * dist,
    Math.max(field.sand + 1.8, Math.min(-3.5, home[1] + (rng() - 0.5) * 3)),
    eye[2] + rz * dist,
  ];
  for (let i = 0; i < 6; i++) {
    const d = field.distance(p);
    if (d >= 1.2) break;
    p = add(p, field.gradient(p), 1.4 - d);
  }
  return p;
}

/** Picks a horizontal direction away from the diver that stays clear of rock for an exiting school. */
function pickSchoolExitDir(
  at: number[],
  eye: number[],
  field: Field,
): [number, number, number] {
  const base = sub(at, eye);
  base[1] = 0;
  const unit = len(base) > 0.5 ? norm(base) : [1, 0, 0];
  let bestDir: [number, number, number] = [unit[0], 0, unit[2]];
  let bestClear = -Infinity;
  // Probe a few bearings away from the diver and keep the clearest open-water escape route.
  for (const ang of [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35]) {
    const c = Math.cos(ang),
      s = Math.sin(ang);
    const dir: [number, number, number] = [
      unit[0] * c - unit[2] * s,
      0,
      unit[0] * s + unit[2] * c,
    ];
    let minClear = Infinity;
    for (const d of [6, 12, 20]) {
      const probe = add(at, dir, d);
      minClear = Math.min(minClear, field.distance(probe));
    }
    if (minClear > bestClear) {
      bestClear = minClear;
      bestDir = dir;
    }
  }
  return bestDir;
}

/** Clamps a school's resting target offset so its centre never enters rock, the wreck, or the sand. */
function safeRestOffset(
  baseAt: number[],
  desiredDrop: number,
  radius: number,
  field: Field,
): [number, number, number] {
  const minClear = Math.max(1.6, radius * 0.45);
  let y = Math.max(field.sand + minClear, baseAt[1] + desiredDrop);
  for (let i = 0; i < 6; i++) {
    if (field.distance([baseAt[0], y, baseAt[2]]) >= minClear) break;
    y += 0.9;
  }
  y = Math.min(y, -2.5);
  return [0, y - baseAt[1], 0];
}

/**
 * True for a predator that chases schools at first light: one that ranges over open water, as trevallies do.
 * One that lies in wait, keeps to its own patch of reef or feeds at night does not.
 */
const chases = (f: Individual, activity: ResolvedActivity): boolean =>
  activity.role === "predator" &&
  activity.pattern !== "nocturnal" &&
  (f.b === "roam" || f.b === "cruise") &&
  !isGroundDweller(f);

/** Takes a step along the fish's heading, or slides along the rock and off it where the step would go in. */
function advance(
  f: Individual,
  step: number,
  clear: number,
  field: Field,
): void {
  const here = field.distance(f.p);
  const moved = safeStep(f.p, f.d, step, Math.min(clear, here), field.distance);
  if (len(sub(moved, f.p)) > step * 0.5) {
    f.p = moved;
    return;
  }
  const out = field.gradient(f.p);
  const into = Math.min(0, dot(f.d, out));
  f.p = add(add(f.p, add(f.d, out, -into), step * 0.8), out, step * 0.5);
}

/** Computes baseline state, speed and tail-beat multipliers for an active/resting individual. */
function postureFor(
  f: Individual,
  activity: ResolvedActivity,
  slot: TimeSlot,
): { state: ScheduleState; speedMul: number; beatMul: number } {
  if (slot === "night") {
    if (activity.nightStyle === "rest") {
      return { state: "resting", speedMul: 0.08, beatMul: 0.35 };
    }
    if (activity.nightStyle === "stay") {
      return { state: "resting", speedMul: 0.42, beatMul: 0.55 };
    }
    return { state: "active", speedMul: 1.15, beatMul: 1.1 };
  }
  if (slot === "earlyMorning") {
    if (chases(f, activity)) {
      return { state: "hunting", speedMul: 1.35, beatMul: 1.25 };
    }
    return { state: "active", speedMul: 0.95, beatMul: 0.95 };
  }
  // Afternoon: diurnal species are fully active; nocturnal species stay sheltered close to rock and move little.
  if (activity.pattern === "nocturnal" && f.b !== "anem") {
    return { state: "resting", speedMul: 0.25, beatMul: 0.45 };
  }
  return { state: "active", speedMul: 1.0, beatMul: 1.0 };
}

/** Each animal's place in its species' own shuffled order, spread evenly over [0, 1). */
function speciesRanks(indiv: Individual[]): Map<Individual, number> {
  const groups = new Map<string, { f: Individual; draw: number }[]>();
  for (const f of indiv) {
    const key = f.F.key || f.n;
    const group = groups.get(key) ?? [];
    groups.set(key, group);
    group.push({ f, draw: individualRank(key, group.length) });
  }
  const ranks = new Map<Individual, number>();
  for (const group of groups.values())
    group
      .sort((a, b) => a.draw - b.draw)
      .forEach(({ f }, i) => ranks.set(f, i / group.length));
  return ranks;
}

/**
 * Initializes deterministic schedules for all solitary fish and schools at load time.
 * Uses only `namedStream(...)` so the shared random stream `R()` is never touched.
 */
export function initSchedule(
  pop: Population,
  schools: School[],
  site: Site,
  month: number,
  slot: TimeSlot,
  visR: number,
  eye: number[],
  field: Field,
): void {
  const perSpecies = new Map<string, number>();
  const ranks = speciesRanks(pop.indiv);
  for (const f of pop.indiv) {
    // The big ocean animals keep their own (giants.ts).
    if (f.F.giant) continue;
    const key = f.F.key || f.n;
    const index = perSpecies.get(key) ?? 0;
    perSpecies.set(key, index + 1);
    const activity = activityOf(f.F);
    const rank = ranks.get(f)!;
    const item = siteSpeciesItem(site, key);
    const wanted =
      f.b === "show" ||
      f.b === "anem" ||
      rank < targetFraction(activity, item, month, slot);

    const rng = namedStream(`wildlife-rest:${key}:${index}`);
    const ground = isGroundDweller(f);
    let state: ScheduleState = "active";
    let restPos: number[] | undefined;
    let restBlend = 0;
    let speedMul = 1;
    let beatMul = 1;

    if (!wanted) {
      state = "hidden";
      // Ground dwellers always shelter at home on the rock, never out in open water.
      if (!ground) {
        const far = pickFarPoint(eye, f.h, visR, field, rng);
        f.p = far;
        f.q = far;
      }
    } else {
      const posture = postureFor(f, activity, slot);
      state = posture.state;
      speedMul = posture.speedMul;
      beatMul = posture.beatMul;
      if (state === "resting") {
        restBlend = 1;
        const isSwimmer =
          !ground &&
          (f.b === "near" ||
            f.b === "roam" ||
            f.b === "cruise" ||
            f.b === "drift" ||
            f.b === "hover");
        if (isSwimmer) {
          restPos = findRestSpot(f.h, f.z, field, rng);
          if (restPos) f.p = f.q = [...restPos];
        }
      }
    }

    f.sched = {
      index,
      rank,
      activity,
      state,
      wanted,
      month,
      slot,
      restPos,
      restBlend,
      speedMul,
      beatMul,
    };
  }

  for (const s of schools) {
    const key = s.fish.key || s.n;
    const activity = activityOf(s.fish);
    const item = siteSpeciesItem(site, key);
    const fraction = targetFraction(activity, item, month, slot);
    const absent = fraction <= 0.05;
    const resting = slot === "night" && activity.nightStyle === "rest";
    const baseAt = s.a(0);
    const exitDir = pickSchoolExitDir(baseAt, eye, field);
    const dist = Math.max(visR * 1.9, 42);
    const offset: [number, number, number] = absent
      ? [exitDir[0] * dist, 0, exitDir[2] * dist]
      : resting
        ? safeRestOffset(baseAt, -3.5, s.h, field)
        : [0, 0, 0];
    schoolSchedules.set(s, {
      activity,
      month,
      slot,
      fraction,
      absent,
      resting,
      offset,
      exitDir,
    });
  }
}

/**
 * Updates an individual's schedule target when (month, slot) changes mid-dive.
 * Returns true if the caller should use the transition/resting/hunting motion instead of the default step.
 */
export function stepIndividualSchedule(
  f: Individual,
  site: Site,
  month: number,
  slot: TimeSlot,
  eye: number[],
  viewFwd: number[],
  visR: number,
  field: Field,
  schools: School[],
  dt: number,
  t: number,
): boolean {
  const sc = f.sched;
  if (!sc || f.b === "show") return false;

  const farDraw = f.F.own
    ? Math.min(visR * 1.7 + 2, Math.max(7, f.z * 70))
    : visR * 1.7 + 2;
  const hideMargin = Math.max(farDraw, 40);
  const ground = isGroundDweller(f);

  // Detect mid-dive month or slot change for this individual.
  if (sc.month !== month || sc.slot !== slot) {
    sc.month = month;
    sc.slot = slot;
    const key = f.F.key || f.n;
    const item = siteSpeciesItem(site, key);
    sc.wanted =
      f.b === "anem" ||
      sc.rank < targetFraction(sc.activity, item, month, slot);
    const rng = namedStream(
      `wildlife-move:${key}:${sc.index}:${month}:${slot}`,
    );

    if (ground) {
      // Ground dwellers never swim away or teleport: toggle only when out of view.
      const outOfView = isHiddenFromDiver(f.p, eye, viewFwd, farDraw, field);
      if (!sc.wanted) {
        if (outOfView) sc.state = "hidden";
      } else {
        const posture = postureFor(f, sc.activity, slot);
        if (sc.state === "hidden") {
          if (outOfView) {
            sc.state = posture.state;
            sc.speedMul = posture.speedMul;
            sc.beatMul = posture.beatMul;
          }
        } else {
          sc.state = posture.state;
          sc.speedMul = posture.speedMul;
          sc.beatMul = posture.beatMul;
        }
      }
    } else if (!sc.wanted) {
      if (sc.state !== "hidden") {
        if (len(sub(f.p, eye)) >= hideMargin * 0.98) {
          sc.state = "hidden";
          sc.restBlend = 0;
        } else {
          sc.state = "leaving";
          sc.farPos = pickFarPoint(eye, f.h, visR, field, rng);
          sc.speedMul = 1.25;
          sc.beatMul = 1.2;
        }
      }
    } else {
      const posture = postureFor(f, sc.activity, slot);
      if (sc.state === "hidden") {
        const entry = pickFarPoint(eye, f.h, visR, field, rng);
        f.p = entry;
        f.q = entry;
        f.d = norm(sub(f.h, entry));
        sc.farPos = entry;
        sc.state = "arriving";
        sc.restBlend = 0;
        sc.speedMul = 1.15;
        sc.beatMul = 1.1;
      } else {
        if (
          posture.state === "resting" &&
          !sc.restPos &&
          (f.b === "near" ||
            f.b === "roam" ||
            f.b === "cruise" ||
            f.b === "drift" ||
            f.b === "hover")
        ) {
          sc.restPos = findRestSpot(f.h, f.z, field, rng);
        }
        sc.state = posture.state;
        sc.speedMul = posture.speedMul;
        sc.beatMul = posture.beatMul;
      }
    }
  }

  // Deferred hide/show for ground dwellers waiting until the diver cannot see them.
  if (ground) {
    if (!sc.wanted && sc.state !== "hidden") {
      if (isHiddenFromDiver(f.p, eye, viewFwd, farDraw, field)) {
        sc.state = "hidden";
      }
      return false;
    }
    if (sc.wanted && sc.state === "hidden") {
      if (isHiddenFromDiver(f.p, eye, viewFwd, farDraw, field)) {
        const posture = postureFor(f, sc.activity, slot);
        sc.state = posture.state;
        sc.speedMul = posture.speedMul;
        sc.beatMul = posture.beatMul;
      }
      return true;
    }
    return sc.state === "hidden";
  }

  // Smoothly blend resting factor.
  const wantRest = sc.state === "resting" ? 1 : 0;
  sc.restBlend += (wantRest - sc.restBlend) * Math.min(1, dt * 1.4);

  if (sc.state === "hidden") return true;

  // Leaving: swimmers swim gradually away beyond visibility range, avoiding rock/wreck.
  if (sc.state === "leaving") {
    const target = sc.farPos ?? pickFarPoint(eye, f.h, visR, field, () => 0.5);
    sc.farPos = target;
    let steer = norm(sub(target, f.p));
    const s = field.distance(f.p);
    const clearance = 0.55 + f.z * 0.9;
    if (s < clearance) {
      steer = norm(
        add(steer, field.gradient(f.p), ((clearance - s) / clearance) * 3.5),
      );
    }
    f.d = norm(add(f.d, steer, dt * 2.2));
    f.d[1] = Math.max(-0.45, Math.min(0.45, f.d[1]));
    const speed = Math.max(0.8, f.v * 1.25);
    advance(f, speed * dt, 0.15, field);
    f.ph += dt * beatOmega(speed, f.z, strideFor(f.F.family, f.F.swim.stride));
    f.q = f.p;
    f.sp = speed;
    if (len(sub(f.p, eye)) >= hideMargin * 1.04) {
      sc.state = "hidden";
    }
    return true;
  }

  // Arriving: swimmers swim smoothly from beyond visibility toward home, avoiding rock/wreck.
  if (sc.state === "arriving") {
    const posture = postureFor(f, sc.activity, slot);
    const dest = posture.state === "resting" && sc.restPos ? sc.restPos : f.h;
    const toDest = sub(dest, f.p);
    const dLen = len(toDest);
    let steer = dLen > 1e-4 ? norm(toDest) : f.d;
    const s = field.distance(f.p);
    const clearance = 0.55 + f.z * 0.9;
    if (s < clearance) {
      steer = norm(
        add(steer, field.gradient(f.p), ((clearance - s) / clearance) * 3.5),
      );
    }
    f.d = norm(add(f.d, steer, dt * 2.2));
    f.d[1] = Math.max(-0.45, Math.min(0.45, f.d[1]));
    const speed = Math.max(0.75, f.v * 1.15);
    advance(f, speed * dt, 0.15, field);
    f.ph += dt * beatOmega(speed, f.z, strideFor(f.F.family, f.F.swim.stride));
    f.q = f.p;
    f.sp = speed;
    if (dLen < 2.2) {
      sc.state = posture.state;
      sc.speedMul = posture.speedMul;
      sc.beatMul = posture.beatMul;
    }
    return true;
  }

  // Hunting in early morning: patrol toward the nearest school and make short attack bursts,
  // steering strictly clear of rock and wreck plating.
  if (sc.state === "hunting") {
    let targetSchool: School | undefined;
    let bestD = 32;
    for (const s of schools) {
      if (schoolSchedules.get(s)?.absent) continue;
      // a school whose middle is in the rock cannot be swum through
      if (field.distance(s.at) < 1.5) continue;
      const d = len(sub(s.at, f.p));
      if (d < bestD) {
        bestD = d;
        targetSchool = s;
      }
    }
    if (targetSchool) {
      // Periodic lunge cycle: steady patrol approach, then a brief high-speed burst past the school edge.
      const cycle = (t * 0.22 + f.sd * 1.7) % 1;
      const lunging = cycle > 0.68 && cycle < 0.88 && bestD < 14;
      const edgeOffset = Math.max(1.2, targetSchool.h * 0.45);
      const orbitAng = t * 0.35 + f.sd * 6;
      const aim = lunging
        ? targetSchool.at
        : [
            targetSchool.at[0] + Math.cos(orbitAng) * edgeOffset,
            targetSchool.at[1] + 0.4 * Math.sin(t * 0.5 + f.sd),
            targetSchool.at[2] + Math.sin(orbitAng) * edgeOffset,
          ];
      let steer = norm(sub(aim, f.p));
      const s = field.distance(f.p);
      const clearance = 0.65 + f.z * 1.1;
      if (s < clearance) {
        steer = norm(
          add(steer, field.gradient(f.p), ((clearance - s) / clearance) * 4.0),
        );
      }
      f.d = norm(add(f.d, steer, dt * (lunging ? 3.2 : 1.9)));
      f.d[1] = Math.max(-0.45, Math.min(0.45, f.d[1]));
      const speedMul = lunging ? 1.95 : 1.3;
      const beatMul = lunging ? 1.75 : 1.25;
      sc.speedMul = speedMul;
      sc.beatMul = beatMul;
      const speed = f.v * speedMul;
      advance(f, speed * dt, 0.35, field);
      f.ph +=
        dt * beatOmega(speed, f.z, strideFor(f.F.family, f.F.swim.stride));
      f.sp = speed;
      f.q = f.p;
      return true;
    }
  }

  // Resting (at night for diurnal swimmers, or by day for nocturnal swimmers):
  // settle gently onto/near their reef spot (never inside rock).
  if (
    sc.state === "resting" &&
    sc.restPos &&
    (f.b === "near" ||
      f.b === "roam" ||
      f.b === "cruise" ||
      f.b === "drift" ||
      f.b === "hover")
  ) {
    const toRest = sub(sc.restPos, f.p);
    const dLen = len(toRest);
    if (dLen > 0.12) {
      let steer = norm(toRest);
      const s = field.distance(f.p);
      const clearance = Math.max(0.18, f.z * 0.42);
      if (s < clearance) {
        steer = norm(add(steer, field.gradient(f.p), 3.0));
      }
      f.d = norm(add(f.d, steer, dt * 1.8));
      const speed = Math.min(dLen * 1.2, Math.max(0.25, f.v * 0.65));
      const next = add(f.p, steer, speed * dt);
      if (
        !field.layered ||
        field.distance(next) > 0.1 ||
        field.distance(next) > s
      ) {
        f.p = next;
      }
      f.ph += dt * 1.8 * f.F.swim.rate;
      f.sp = speed;
    } else {
      const sway = 0.025 * Math.sin(t * 0.9 + f.sd * 5);
      f.p = [
        sc.restPos[0] + sway * 0.5,
        sc.restPos[1] + sway,
        sc.restPos[2] - sway * 0.4,
      ];
      f.ph += dt * 0.95 * f.F.swim.rate;
      f.sp = 0;
      f.d = norm([f.d[0], 0.08, f.d[2]]);
    }
    const lift = Math.max(0.14, f.z * 0.35);
    const finalS = field.distance(f.p);
    if (finalS < lift) {
      f.p = add(f.p, field.gradient(f.p), Math.min(lift - finalS, dt * 0.8));
    }
    f.q = f.p;
    f.bend *= Math.exp(-dt * 4);
    return true;
  }

  return false;
}

/**
 * Updates a school's offset & speed multiplier for the current (month, slot).
 * Moves at no more than MAX_SCHOOL_SPEED, chooses a rock-clear escape direction away from the diver,
 * and clamps resting depth so the school centre never enters rock, wreck plating, or sand.
 */
export function updateSchoolSchedule(
  s: School,
  baseAt: number[],
  site: Site,
  month: number,
  slot: TimeSlot,
  eye: number[],
  visR: number,
  field: Field,
  dt: number,
): {
  offset: [number, number, number];
  speedMul: number;
  resting: boolean;
  absent: boolean;
} {
  const sc = schoolSchedules.get(s);
  if (!sc) {
    return { offset: [0, 0, 0], speedMul: 1, resting: false, absent: false };
  }
  if (sc.month !== month || sc.slot !== slot) {
    sc.month = month;
    sc.slot = slot;
    const key = s.fish.key || s.n;
    sc.fraction = targetFraction(
      sc.activity,
      siteSpeciesItem(site, key),
      month,
      slot,
    );
    sc.absent = sc.fraction <= 0.05;
    sc.resting = slot === "night" && sc.activity.nightStyle === "rest";
    if (sc.absent) {
      sc.exitDir = pickSchoolExitDir(baseAt, eye, field);
    }
  }
  const dist = Math.max(visR * 1.9, 42);
  const target: [number, number, number] = sc.absent
    ? [sc.exitDir[0] * dist, 0, sc.exitDir[2] * dist]
    : sc.resting
      ? safeRestOffset(baseAt, -3.5, s.h, field)
      : [0, 0, 0];

  // Rate-limit centre motion to realistic swimming speed (never 20 m/s exponential snap).
  const dx = target[0] - sc.offset[0];
  const dy = target[1] - sc.offset[1];
  const dz = target[2] - sc.offset[2];
  const rem = hypot3(dx, dy, dz);
  const step = Math.min(rem, MAX_SCHOOL_SPEED * Math.max(dt, 0));
  if (rem > 1e-4) {
    const k = step / rem;
    sc.offset[0] += dx * k;
    sc.offset[1] += dy * k;
    sc.offset[2] += dz * k;
  }

  const speedMul = sc.resting
    ? 0.35
    : slot === "earlyMorning" && sc.activity.role === "predator"
      ? 1.38
      : slot === "night" && sc.activity.nightStyle === "active"
        ? 1.12
        : 1;
  return {
    offset: sc.offset,
    speedMul,
    resting: sc.resting,
    absent: sc.absent,
  };
}

/**
 * Returns the position of the threat a school should react to (the nearest hunting predator
 * in early morning if closer than 12 m to the school, otherwise the diver camera position).
 * Uses the existing boid threat uniform with zero new pipelines.
 */
export function schoolThreatPos(
  schoolAt: number[],
  indiv: Individual[],
  camPos: number[],
): number[] {
  let threat = camPos;
  let bestD = 12;
  for (const f of indiv) {
    if (f.sched?.state !== "hunting") continue;
    const d = len(sub(f.p, schoolAt));
    if (d < bestD) {
      bestD = d;
      threat = f.p;
    }
  }
  return threat;
}
