// Identification: which species is in the crosshair, and the log of species seen.
import { sight } from "../lighting/sight";
import type { Site } from "../config/parse";
import { siteCoral, SPECIES, speciesOf } from "../growth/zoo";
import { PLANTS } from "../growth/plant-species";
import type { SchoolEntry } from "../fish/types";
import type { Growth } from "../growth/place";
import { drawnAt } from "../growth/render";
import { growthFade, growthKeep } from "../app/quality";
import { REACH } from "../shaders/detail";
import type { Individual } from "./population";
import { nameRange, type MacroAnimal } from "../macro/macro";
import { schoolSchedule } from "./schedule";
import type { Display, Label, LandmarkLabel } from "../ui/hud";
import { clamp } from "../maths/util";
import { add, dot, len, norm, sub } from "../maths/vec";
import type { Scene } from "../app/scene";
import { createSchoolReader, type SchoolFish } from "./school-fish";
import type { Size } from "./size";

/** Anything the eye can land on: a solitary fish, a school, a small animal or a growth shape. */
type Target = Individual | SchoolEntry | SchoolFish | MacroAnimal | Growth;

/** One animal, as told apart from the others of its kind. */
const isOne = (t: Target): t is Individual | SchoolFish | MacroAnimal =>
  !isFixed(t) && ("school" in t || !("fish" in t));

/** Whether two looks landed on the same animal. A school's fish are made anew each time they are read. */
const same = (a: Target | null, b: Target): boolean =>
  a === b ||
  (!!a &&
    "school" in a &&
    "school" in b &&
    a.school === b.school &&
    a.i === b.i);

/** How much further from the crosshair the animal already looked at may stray, so that the label does not flit. */
const HOLD = 1.5;
/** How long its size stays up after the crosshair has lost it, s. */
const LINGER = 0.6;

/** Growth has a kind `k` and an up vector `u`, and no `a`. Schools have `a` (a function) so they never match. */
const isFixed = (t: Target): t is Growth =>
  "k" in t && t.k !== undefined && "u" in t && !!t.u && !("a" in t && t.a);

/**
 * The label for a piece of growth, in the site's names and record counts. Turf, and what the site does not list,
 * have one only when shown alone: turf covers so much rock that it would be all the label ever said.
 */
function coralLabel(site: Site, o: Growth, alone = false): Label | undefined {
  const sp = speciesOf(o),
    c =
      siteCoral(site, sp) ??
      (alone
        ? { ...SPECIES[sp].data, records: 0, approximate: true }
        : undefined);
  return c && [c.name, c.scientificName, c.records, c.approximate];
}

/**
 * The middle of a small animal as it is drawn, which is what the magnified view centres on: a seahorse stands on
 * its tail, and a rider is carried up its fan from where it is anchored.
 */
function middle(a: MacroAnimal): number[] {
  const up = a.z * (a.species.entry.family === "seahorse" ? 0.5 : 0.22);
  return add(a.lift ? add(a.p, a.lift) : a.p, a.up, up);
}

/** Growth this near a landmark's point stands on it, m. */
const ON_LANDMARK = 5;
/** and so does growth farther from the eye than this, which the diver is not looking at closely, m. */
const LOOKED_AT = 2;

/** How long a landmark's name holds before the growth on it is named instead, s. */
const READ_LANDMARK = 3;

/** True if nothing blocks the way from the eye to a point L metres away along d. */
function clearLine(
  smp: (p: number[]) => number,
  eye: number[],
  L: number,
  d: number[],
): boolean {
  const end = Math.max(0.6, L - 0.7);
  for (let t = 0.6; t < end;) {
    const s = smp(add(eye, d, t));
    if (s < 0.04) return false;
    t += Math.max(0.25, s * 0.8);
  }
  return true;
}

/**
 * True if a landmark at `target` is in line of sight from `eye`.
 * Landmarks placed inside a pinnacle, wall or hull self-occlude near the end of the ray;
 * allow hitting that target's own front surface as long as no separate barrier and open gap lie ahead of it.
 */
function clearLandmarkLine(
  smp: (p: number[]) => number,
  eye: number[],
  target: number[],
  L: number,
  d: number[],
): boolean {
  if (smp(target) > 0.3) return clearLine(smp, eye, L, d);
  for (let t = 0.6; t < L - 0.5;) {
    const s = smp(add(eye, d, t));
    if (s < 0.04) {
      if (L - t > 6.5) return false;
      for (let u = t + 0.5; u < L - 0.5; u += 0.5) {
        if (smp(add(eye, d, u)) > 1.0) return false;
      }
      return true;
    }
    t += Math.max(0.25, s * 0.8);
  }
  return true;
}

export interface Identifier {
  /**
   * Called each frame: `F` is the view direction, `dt` the time since the last update, `eye` the viewpoint and
   * `zoom` how many times the magnified view enlarges, 1 without it.
   */
  update(F: number[], dt: number, eye: number[], zoom?: number): void;
  /** The species found, in the order they were found, by name. */
  seen: Map<string, Label>;
  /** The landmarks seen, in the order they were first viewed, by id. */
  seenLandmarks: Map<string, LandmarkLabel>;
  /** Where the fish of a species' schools are and how long each is, as last read. Empty while far off. */
  schoolFish(id: string): { p: number[]; length: number }[];
  /** The length of the one animal under the crosshair, and its species' usual one. */
  readonly size: Size | undefined;
  /** True while a species is currently under the crosshair being identified. */
  readonly identifying: boolean;
}

/** Creates the identifier. It reads the scene's individuals, schools, growth and landmarks, and the visibility setting. */
export function createIdentifier(
  getScene: () => Scene,
  species: number,
  display: Display | null,
  dev: GPUDevice,
): Identifier {
  const seenLog = new Map<string, Label>();
  const seenLandmarks = new Map<string, LandmarkLabel>();
  let cur: Label | null | undefined = null,
    curT = 0,
    curLm: LandmarkLabel | undefined,
    curLmT = 0;
  const reader = createSchoolReader(dev);
  // the one animal looked at, how long it is, and how long ago the crosshair last lay on it
  let held: Target | null = null,
    size: Size | undefined,
    lost = 0;
  const update = (F: number[], dt: number, eye: number[], zoom = 1): void => {
    const sc = getScene();
    reader.pass(dt);
    let best = null as Target | null,
      bs = 0.06,
      bestLength = 0;
    const chk = (
      p: number[],
      r: number,
      inf: Target,
      w = 1,
      // nearer and farther than this it is not named, m
      [near, far] = [0.2, sight(sc.settings) * 0.75],
      length = 0,
    ) => {
      const d = sub(p, eye),
        L = len(d);
      if (L > far || L < near) return;
      const u = norm(d),
        a = Math.acos(clamp(dot(u, F), -1, 1)),
        // through the lens the crosshair covers less of the reef
        kept = same(held, inf),
        lim = Math.max(0.035 / zoom, r / L) * (kept ? HOLD : 1);
      if (kept) w /= HOLD;
      if (
        a < lim &&
        (a / lim) * w * 0.06 < bs &&
        clearLine(sc.T.field.distance, eye, L, u)
      ) {
        bs = (a / lim) * w * 0.06;
        best = inf;
        bestLength = length;
      }
    };
    // the one ?fish= holds before the eye is named whatever swims behind it
    for (const f of sc.pop.indiv)
      if (f.sched?.state !== "hidden")
        chk(f.p, f.z * 0.6, f, f.b === "show" ? 0 : 1, undefined, f.z);
    const about = sc.schools.filter((s) => {
      const ss = schoolSchedule(s);
      return !(ss?.absent && Math.hypot(...ss.offset) > 6);
    });
    for (const s of about) {
      // near enough, and not behind: its fish may stray well past its spread
      const to = sub(s.at, eye),
        wide = s.h * 1.5 + 2;
      if (len(to) - wide > sight(sc.settings) * 0.75 || dot(to, F) < -wide)
        continue;
      reader.each(s, (fish, p, length) =>
        chk(p, length * 0.6, fish, 1, undefined, length),
      );
      reader.ask(s, sc.flip);
    }
    // a small animal is named only from close by, and may be looked at from closer than a fish
    for (const a of sc.macro.animals)
      if (a.fade)
        chk(
          zoom > 1 ? middle(a) : a.p,
          a.z * 0.6,
          a,
          a.show ? 0 : 0.9,
          [0.08, a.show ? 2 : nameRange(a.z) * zoom],
          a.z,
        );
    // looking into a school with no one fish under the crosshair still names it
    if (!best) for (const s of about) chk(s.at, s.h * 0.6, s, 1.2);
    const alone = sc.growth.corals.specimen?.o;
    if (alone) chk(add(alone.p, alone.u, alone.s * 0.36), alone.s * 0.5, alone);
    const alonePlant = sc.vegetation.specimen;
    let inf: Label | undefined;
    if (alonePlant) {
      const pd = PLANTS[alonePlant.inst.sp];
      const rec = sc.site.vegetation?.find((v) => v.id === pd.id)?.records ?? 0;
      inf = [pd.name, pd.scientificName, rec, false];
      best = null;
    }
    if (!best) {
      const qs = sc.quality.state;
      const gFar =
        Math.min(sight(sc.settings) * 1.25 + 2, REACH - 2) * qs.growthFar;
      for (const list of [sc.growth.inst, sc.growth.added, sc.seabed.growth()])
        for (const o of list)
          if (
            Math.abs(o.p[0] - sc.cam.p[0]) < 6 &&
            Math.abs(o.p[2] - sc.cam.p[2]) < 6 &&
            coralLabel(sc.site, o) &&
            (qs.growthDensity >= 1 ||
              growthFade(growthKeep(o.p), qs.growthDensity) > 0) &&
            len(sub(o.p, eye)) <= gFar
          )
            chk(
              add(drawnAt(o, len(sub(o.p, eye)), [0, 0, 0]), o.u, o.s * 0.4),
              o.s * 0.35,
              o,
            );
    }
    // the named landmark in view, if any: no landmark fills the lens
    let inView: LandmarkLabel | undefined,
      inViewAt = [0, 0, 0];
    if (zoom === 1 && sc.site.landmarks?.length) {
      const far = Math.min(28, sight(sc.settings) * 0.9);
      let bestScore = Infinity;
      for (const lm of sc.site.landmarks) {
        const y = -(
          lm.depth ?? Math.max(2, -sc.T.field.floorHeight(lm.x, lm.z) - 2)
        );
        const p = [lm.x, y, lm.z];
        const d = sub(p, eye),
          L = len(d);
        if (L < 1.5 || L > far) continue;
        const u = norm(d),
          a = Math.acos(clamp(dot(u, F), -1, 1));
        if (a > 0.36) continue;
        const score = a * 2 + L / far;
        if (
          score < bestScore &&
          clearLandmarkLine(sc.T.field.distance, eye, p, L, u)
        ) {
          bestScore = score;
          inViewAt = p;
          inView = {
            id: lm.id,
            name: lm.name,
            approximate: !lm.source || !!lm.guess,
          };
        }
      }
    }

    // An overgrown wreck nearly always has coral under the crosshair: what stands on a landmark gives way to its
    // name until the diver has had time to read it.
    if (
      inView &&
      best &&
      best !== alone &&
      isFixed(best) &&
      (len(sub(best.p, inViewAt)) < ON_LANDMARK ||
        len(sub(best.p, eye)) > LOOKED_AT) &&
      (!seenLandmarks.has(inView.id) ||
        (curLm?.id === inView.id && curLmT < READ_LANDMARK))
    )
      best = null;
    if (!alonePlant && best) {
      if (isFixed(best)) inf = coralLabel(sc.site, best, best === alone);
      else {
        const of = "school" in best ? best.school : best,
          F: { approximate?: boolean; nearbyOnly?: boolean } =
            "F" in of ? of.F : of.fish;
        inf = [of.n, of.s, of.o, F.approximate, !!F.nearbyOnly];
      }
    }
    if (best && isOne(best)) {
      if (!same(held, best)) {
        const usual =
          "school" in best
            ? best.school.z
            : "species" in best
              ? best.species.size
              : best.F.life.size;
        size = { length: bestLength, usual };
        display?.size(size);
      }
      held = best;
      lost = 0;
    } else if (held && ((lost += dt) > LINGER || inf?.[0] !== cur?.[0])) {
      held = null;
      size = undefined;
      display?.size(undefined);
    }
    if (inf?.[0] !== cur?.[0]) {
      cur = inf;
      curT = 0;
      display?.label(inf);
    }
    curT += dt;
    if (cur && curT > 0.5 && !seenLog.has(cur[0])) {
      seenLog.set(cur[0], cur);
      const shapes = SPECIES.filter((_, sp) => siteCoral(sc.site, sp)).length;
      const plants = sc.site.vegetation?.length ?? 0;
      display?.log(seenLog, species + shapes + plants);
    }

    // Named landmarks: calm, distinct, and never shown at the same time as a species label.
    const bestLm = cur ? undefined : inView;
    if (bestLm?.id !== curLm?.id) {
      curLm = bestLm;
      curLmT = 0;
      display?.landmark(curLm);
    }
    curLmT += dt;
    if (curLm && curLmT > 0.5 && !seenLandmarks.has(curLm.id)) {
      seenLandmarks.set(curLm.id, curLm);
    }
  };
  return {
    update,
    seen: seenLog,
    seenLandmarks,
    schoolFish(id) {
      const out: { p: number[]; length: number }[] = [];
      for (const s of getScene().schools)
        if (s.fish.key === id)
          reader.each(s, (_, p, length) => out.push({ p, length }));
      return out;
    },
    get size() {
      return size;
    },
    get identifying() {
      return Boolean(cur);
    },
  };
}
