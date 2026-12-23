// Wildlife schedule and smooth transitions for month and time-of-day slot changes.
// Keeps every individual in its pre-allocated GPU buffer (no reallocations, no changes to shared R()),
// transitions animals gradually off-screen / beyond visibility when leaving or arriving, and settles
// diurnal reef fish near/on the reef surface (never inside rock) to rest at night.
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
import { add, len, norm, sub } from "../maths/vec";

export type ScheduleState =
  | "active"
  | "hunting"
  | "resting"
  | "leaving"
  | "arriving"
  | "hidden";

export interface IndividualSchedule {
  /** Index within this species group (deterministic seed key for rank & spots). */
  index: number;
  /** Deterministic rank in [0, 1) deciding whether this individual is out in a given (month, slot). */
  rank: number;
  /** Effective activity profile (from entry or family default). */
  activity: ResolvedActivity;
  /** Current behavioural / transition state. */
  state: ScheduleState;
  /** Last (month, slot) applied to this individual. */
  month: number;
  slot: TimeSlot;
  /** Safe resting position on/just above the reef surface (never inside rock). */
  restPos?: number[];
  /** Unit normal at the resting spot. */
  restUp?: number[];
  /** Departure / arrival waypoint outside visibility range. */
  farPos?: number[];
  /** 0 = active pose/location, 1 = settled resting pose/location. */
  restBlend: number;
  /** Speed multiplier for hunting / resting / cruising. */
  speedMul: number;
  /** Tail-beat rate multiplier. */
  beatMul: number;
  /** Optional saved heading for smooth resting orientation. */
  savedDir?: number[];
}

export interface SchoolSchedule {
  activity: ResolvedActivity;
  month: number;
  slot: TimeSlot;
  /** Fraction [0..1] of the school wanted in (month, slot). */
  fraction: number;
  /** Whether the school is currently resting close to the reef (at night). */
  resting: boolean;
  /** Smoothed vertical/radial offset applied to s.at so schools descend to rest or swim off gradually. */
  offset: [number, number, number];
}

interface Field {
  distance: (p: number[]) => number;
  gradient: (p: number[]) => number[];
  sand: number;
  layered?: boolean;
}

const schoolSchedules = new WeakMap<School, SchoolSchedule>();

/** Returns the schedule attached to a school, if initialized. */
export function schoolSchedule(s: School): SchoolSchedule | undefined {
  return schoolSchedules.get(s);
}

/** Deterministic fallback activity if a Fish wasn't tagged in buildZoo. */
function activityOf(f: Fish): ResolvedActivity {
  return (
    f.activity ?? resolveActivity("damselfish", undefined)
  );
}

/**
 * Picks a safe resting point near `home` on or just above the reef surface.
 * Uses gradient descent toward the rock/wreck surface and guarantees `distance >= minClear`.
 */
function findRestSpot(
  home: number[],
  size: number,
  field: Field,
  rng: () => number,
): { pos: number[]; up: number[] } {
  const lift = Math.max(0.14, size * 0.42);
  let p = [
    home[0] + (rng() - 0.5) * 1.4,
    home[1] - 0.6,
    home[2] + (rng() - 0.5) * 1.4,
  ];
  // Step gently toward the nearest solid surface until resting just outside it.
  for (let i = 0; i < 12; i++) {
    const d = field.distance(p);
    const g = field.gradient(p);
    const delta = d - lift;
    if (Math.abs(delta) < 0.04) break;
    p = add(p, g, -delta * 0.65);
  }
  // Never sink below sand or pop above the surface.
  if (p[1] < field.sand + lift) p[1] = field.sand + lift;
  if (p[1] > -1.5) p[1] = -1.5;
  // Guarantee strictly outside rock/wreck.
  const finalD = field.distance(p);
  const up = norm(field.gradient(p));
  if (finalD < lift * 0.75) {
    p = add(p, up, lift * 0.9 - finalD);
  }
  return { pos: p, up: up[1] > 0.2 ? up : norm([up[0], 0.4, up[2]]) };
}

/**
 * Picks a safe open-water waypoint beyond `minDist` from `eye` for leaving/arriving.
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
  // Rotate slightly so each individual chooses its own exit/entry bearing.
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
  for (const f of pop.indiv) {
    const key = f.F.key || f.n;
    const index = perSpecies.get(key) ?? 0;
    perSpecies.set(key, index + 1);
    const activity = activityOf(f.F);
    const rank = individualRank(key, index);
    const item = siteSpeciesItem(site, key);
    const wanted =
      f.b === "show" ||
      f.b === "anem" ||
      rank < targetFraction(activity, item, month, slot);

    const rng = namedStream(`wildlife-rest:${key}:${index}`);
    let state: ScheduleState = "active";
    let restPos: number[] | undefined;
    let restUp: number[] | undefined;
    let restBlend = 0;
    let speedMul = 1;
    let beatMul = 1;

    if (!wanted) {
      state = "hidden";
      // Benthic resting/crawling/perching animals shelter in crevices at home rather than swimming out to open water.
      if (f.b !== "rest" && f.b !== "crawl" && f.b !== "perch") {
        const far = pickFarPoint(eye, f.h, visR, field, rng);
        f.p = far;
        f.q = far;
      }
    } else if (slot === "night" && activity.nightStyle === "rest") {
      // Diurnal reef fish start settled near/on the reef when opening at night.
      const isSwimmer =
        f.b === "near" ||
        f.b === "roam" ||
        f.b === "cruise" ||
        f.b === "drift" ||
        f.b === "hover";
      if (isSwimmer) {
        const spot = findRestSpot(f.h, f.z, field, rng);
        restPos = spot.pos;
        restUp = spot.up;
        f.p = [...spot.pos];
        f.q = [...spot.pos];
        state = "resting";
        restBlend = 1;
        speedMul = 0.08;
        beatMul = 0.35;
      } else {
        state = "resting";
        restBlend = 1;
        speedMul = 0.35;
        beatMul = 0.45;
      }
    } else if (slot === "night" && activity.nightStyle === "stay") {
      // Anemonefish stay nestled tightly in their anemone at night.
      state = "resting";
      restBlend = 1;
      speedMul = 0.42;
      beatMul = 0.55;
    } else if (slot === "earlyMorning" && activity.role === "predator") {
      state = "hunting";
      speedMul = 1.42;
      beatMul = 1.3;
    } else if (slot === "night" && activity.nightStyle === "active") {
      state = "active";
      speedMul = 1.12;
      beatMul = 1.08;
    }

    f.sched = {
      index,
      rank,
      activity,
      state,
      month,
      slot,
      restPos,
      restUp,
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
    const resting = slot === "night" && activity.nightStyle === "rest";
    const offset: [number, number, number] =
      fraction <= 0.05
        ? [Math.max(visR * 1.9, 36), 0, 0]
        : resting
          ? [0, -3.5, 0]
          : [0, 0, 0];
    schoolSchedules.set(s, {
      activity,
      month,
      slot,
      fraction,
      resting,
      offset,
    });
  }
}

/**
 * Updates an individual's schedule target when (month, slot) changes mid-dive,
 * choosing a gradual transition (never popping in or vanishing in view).
 * Returns true if the caller should run custom transition motion (leaving/arriving/resting)
 * instead of the normal behaviour step.
 */
export function stepIndividualSchedule(
  f: Individual,
  site: Site,
  month: number,
  slot: TimeSlot,
  eye: number[],
  visR: number,
  field: Field,
  dt: number,
  t: number,
): boolean {
  const sc = f.sched;
  if (!sc || f.b === "show") return false;

  const farDraw = f.F.own
    ? Math.min(visR * 1.7 + 2, Math.max(7, f.z * 70))
    : visR * 1.7 + 2;
  const distToEye = len(sub(f.p, eye));
  const inViewRange = distToEye < Math.max(farDraw, 40) * 0.98;

  // Detect mid-dive month or slot change for this individual.
  if (sc.month !== month || sc.slot !== slot) {
    sc.month = month;
    sc.slot = slot;
    const key = f.F.key || f.n;
    const item = siteSpeciesItem(site, key);
    const wanted =
      f.b === "anem" || sc.rank < targetFraction(sc.activity, item, month, slot);
    const rng = namedStream(
      `wildlife-move:${key}:${sc.index}:${month}:${slot}`,
    );

    if (!wanted) {
      if (sc.state !== "hidden") {
        if (!inViewRange) {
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
      // Wanted in the new month/slot.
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
      } else if (slot === "night" && sc.activity.nightStyle === "rest") {
        const isSwimmer =
          f.b === "near" ||
          f.b === "roam" ||
          f.b === "cruise" ||
          f.b === "drift" ||
          f.b === "hover";
        if (isSwimmer && !sc.restPos) {
          const spot = findRestSpot(f.h, f.z, field, rng);
          sc.restPos = spot.pos;
          sc.restUp = spot.up;
        }
        sc.state = "resting";
        sc.speedMul = 0.08;
        sc.beatMul = 0.35;
      } else if (slot === "night" && sc.activity.nightStyle === "stay") {
        sc.state = "resting";
        sc.speedMul = 0.42;
        sc.beatMul = 0.55;
      } else if (slot === "earlyMorning" && sc.activity.role === "predator") {
        sc.state = "hunting";
        sc.speedMul = 1.42;
        sc.beatMul = 1.3;
      } else if (slot === "night" && sc.activity.nightStyle === "active") {
        sc.state = "active";
        sc.speedMul = 1.12;
        sc.beatMul = 1.08;
      } else {
        sc.state = "active";
        sc.speedMul = 1.0;
        sc.beatMul = 1.0;
      }
    }
  }

  // Smoothly blend resting factor.
  const wantRest = sc.state === "resting" ? 1 : 0;
  sc.restBlend += (wantRest - sc.restBlend) * Math.min(1, dt * 1.4);

  if (sc.state === "hidden") return true;

  // Leaving: swim gradually away beyond visibility range, avoiding rock/wreck.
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
    const next = add(f.p, f.d, speed * dt);
    if (!field.layered || field.distance(next) > 0.15 || field.distance(next) > s) {
      f.p = next;
    }
    f.ph += dt * (2.4 + (speed * 3.2) / Math.max(f.z, 0.3)) * f.F.swim.rate;
    f.q = f.p;
    f.sp = speed;
    if (len(sub(f.p, eye)) >= Math.max(farDraw, 40) * 1.04) {
      sc.state = "hidden";
    }
    return true;
  }

  // Arriving: swim smoothly from beyond visibility toward home, avoiding rock/wreck.
  if (sc.state === "arriving") {
    const dest =
      slot === "night" && sc.activity.nightStyle === "rest" && sc.restPos
        ? sc.restPos
        : f.h;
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
    const next = add(f.p, f.d, speed * dt);
    if (!field.layered || field.distance(next) > 0.15 || field.distance(next) > s) {
      f.p = next;
    }
    f.ph += dt * (2.2 + (speed * 3.0) / Math.max(f.z, 0.3)) * f.F.swim.rate;
    f.q = f.p;
    f.sp = speed;
    if (dLen < 2.2) {
      if (slot === "night" && sc.activity.nightStyle === "rest") {
        sc.state = "resting";
        sc.speedMul = 0.08;
        sc.beatMul = 0.35;
      } else if (slot === "earlyMorning" && sc.activity.role === "predator") {
        sc.state = "hunting";
        sc.speedMul = 1.42;
        sc.beatMul = 1.3;
      } else {
        sc.state = "active";
        sc.speedMul = slot === "night" ? 1.12 : 1.0;
        sc.beatMul = slot === "night" ? 1.08 : 1.0;
      }
    }
    return true;
  }

  // Resting: diurnal swimmers settle gently onto/near their reef spot (never inside rock).
  if (
    sc.state === "resting" &&
    sc.restPos &&
    (f.b === "near" || f.b === "roam" || f.b === "cruise" || f.b === "drift" || f.b === "hover")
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
      if (!field.layered || field.distance(next) > 0.1 || field.distance(next) > s) {
        f.p = next;
      }
      f.ph += dt * 1.8 * f.F.swim.rate;
      f.sp = speed;
    } else {
      // Gently hovering/resting just above the coral/rock with subtle breathing sway.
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
    // Always enforce rock clearance while resting.
    const lift = Math.max(0.14, f.z * 0.35);
    const finalS = field.distance(f.p);
    if (finalS < lift) {
      f.p = add(f.p, field.gradient(f.p), lift - finalS);
    }
    f.q = f.p;
    f.bend *= Math.exp(-dt * 4);
    return true;
  }

  return false;
}

/**
 * Updates a school's offset & speed multiplier for the current (month, slot).
 * Smoothly shifts schools downward to rest near the reef at night, or outward beyond visibility when absent.
 */
export function updateSchoolSchedule(
  s: School,
  site: Site,
  month: number,
  slot: TimeSlot,
  visR: number,
  dt: number,
): { offset: [number, number, number]; speedMul: number; resting: boolean } {
  const sc = schoolSchedules.get(s);
  if (!sc) {
    return { offset: [0, 0, 0], speedMul: 1, resting: false };
  }
  if (sc.month !== month || sc.slot !== slot) {
    sc.month = month;
    sc.slot = slot;
    const key = s.fish.key || s.n;
    sc.fraction = targetFraction(sc.activity, siteSpeciesItem(site, key), month, slot);
    sc.resting = slot === "night" && sc.activity.nightStyle === "rest";
  }
  const target: [number, number, number] =
    sc.fraction <= 0.05
      ? [Math.max(visR * 1.9, 36), 0, 0]
      : sc.resting
        ? [0, -3.5, 0]
        : [0, 0, 0];
  const k = Math.min(1, dt * 0.55);
  sc.offset[0] += (target[0] - sc.offset[0]) * k;
  sc.offset[1] += (target[1] - sc.offset[1]) * k;
  sc.offset[2] += (target[2] - sc.offset[2]) * k;
  const speedMul = sc.resting
    ? 0.35
    : slot === "earlyMorning" && sc.activity.role === "predator"
      ? 1.38
      : slot === "night" && sc.activity.nightStyle === "active"
        ? 1.12
        : 1;
  return { offset: sc.offset, speedMul, resting: sc.resting };
}
