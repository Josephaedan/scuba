// Identification: which species is in the crosshair, and the log of species seen.
import type { Site } from "../config/parse";
import { siteCoral, SPECIES, speciesOf } from "../growth/zoo";
import type { SchoolEntry } from "../fish/types";
import type { Growth } from "../growth/place";
import { drawnAt } from "../growth/render";
import { growthFade, growthKeep } from "../app/quality";
import { REACH } from "../shaders/detail";
import type { Individual } from "./population";
import { nameRange, type MacroAnimal } from "../macro/macro";
import type { Display, Label } from "../ui/hud";
import { clamp } from "../maths/util";
import { add, dot, len, norm, sub } from "../maths/vec";
import type { Scene } from "../app/scene";

/** Anything the eye can land on: a solitary fish, a school, a small animal or a growth shape. */
type Target = Individual | SchoolEntry | MacroAnimal | Growth;

/** Growth has a kind `k` and an up vector `u`, and no `a`. Schools have `a` (a function) so they never match. */
const isFixed = (t: Target): t is Growth =>
  "k" in t && t.k !== undefined && "u" in t && !!t.u && !("a" in t && t.a);

/**
 * The label for a piece of growth, in the site's names and record counts. Turf has one only when it is shown
 * alone: it covers so much rock that it would be all the label ever said.
 */
function coralLabel(site: Site, o: Growth, alone = false): Label | undefined {
  const sp = speciesOf(o),
    c =
      siteCoral(site, sp) ??
      (alone && SPECIES[sp].data.kind === "turf"
        ? { ...SPECIES[sp].data, records: 0, approximate: true }
        : undefined);
  return c && [c.name, c.scientificName, c.records, c.approximate];
}

/** True if nothing blocks the way from the eye to a point L metres away along d. */
function clearLine(
  smp: (p: number[]) => number,
  eye: number[],
  L: number,
  d: number[],
): boolean {
  for (let t = 0.6; t < L - 0.7;) {
    const s = smp(add(eye, d, t));
    if (s < 0.04) return false;
    t += Math.max(0.25, s * 0.8);
  }
  return true;
}

export interface Identifier {
  /** Called each frame: `F` is the view direction, `dt` the time since the last update, `eye` the viewpoint. */
  update(F: number[], dt: number, eye: number[]): void;
  /** The species found, in the order they were found, by name. */
  seen: Map<string, Label>;
}

/** Creates the identifier. It reads the scene's individuals, schools and growth, and the visibility setting. */
export function createIdentifier(
  getScene: () => Scene,
  species: number,
  display: Display | null,
): Identifier {
  const seenLog = new Map<string, Label>();
  let cur: Label | null | undefined = null,
    curT = 0;
  const update = (F: number[], dt: number, eye: number[]): void => {
    const sc = getScene();
    let best = null as Target | null,
      bs = 0.06;
    const chk = (
      p: number[],
      r: number,
      inf: Target,
      w = 1,
      // nearer and farther than this it is not named, m
      [near, far] = [0.2, sc.settings.visR * 0.75],
    ) => {
      const d = sub(p, eye),
        L = len(d);
      if (L > far || L < near) return;
      const u = norm(d),
        a = Math.acos(clamp(dot(u, F), -1, 1)),
        lim = Math.max(0.035, r / L);
      if (
        a < lim &&
        (a / lim) * w * 0.06 < bs &&
        clearLine(sc.T.field.distance, eye, L, u)
      ) {
        bs = (a / lim) * w * 0.06;
        best = inf;
      }
    };
    for (const f of sc.pop.indiv) chk(f.p, f.z * 0.6, f);
    for (const s of sc.schools) chk(s.at, s.h * 0.6, s, 1.2);
    // a small animal is named only from close by, and may be looked at from closer than a fish
    for (const a of sc.macro.animals)
      if (a.fade)
        chk(a.p, a.z * 0.6, a, 0.9, [0.08, a.show ? 2 : nameRange(a.z)]);
    const alone = sc.growth.corals.specimen?.o;
    if (alone) chk(add(alone.p, alone.u, alone.s * 0.36), alone.s * 0.5, alone);
    if (!best) {
      const qs = sc.quality.state;
      const gFar =
        Math.min(sc.settings.visR * 1.25 + 2, REACH - 2) * qs.growthFar;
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
    const inf: Label | undefined = best
      ? isFixed(best)
        ? coralLabel(sc.site, best, best === alone)
        : [
            best.n,
            best.s,
            best.o,
            ("F" in best ? best.F : best.fish).approximate,
          ]
      : undefined;
    if (inf?.[0] !== cur?.[0]) {
      cur = inf;
      curT = 0;
      display?.label(inf);
    }
    curT += dt;
    if (cur && curT > 0.5 && !seenLog.has(cur[0])) {
      seenLog.set(cur[0], cur);
      const shapes = SPECIES.filter((_, sp) => siteCoral(sc.site, sp)).length;
      display?.log(seenLog, species + shapes);
    }
  };
  return { update, seen: seenLog };
}
