// Identification: which species is in the crosshair, and the log of species seen.
import { FIXED, type FixedRecord } from "../site/data";
import { CORALS } from "../growth/zoo";
import { ZOO } from "../fish/zoo";
import type { SchoolEntry } from "../fish/types";
import type { Growth } from "../growth/place";
import type { Individual } from "./population";
import type { Label } from "../ui/hud";
import { clamp } from "../maths/util";
import { add, dot, len, norm, sub } from "../maths/vec";
import { smp } from "../terrain/field";
import { setLabel, setLog } from "../ui/hud";
import type { Scene } from "../app/scene";

/** Anything the eye can land on: a solitary fish, a school, or a growth shape. */
type Target = Individual | SchoolEntry | Growth;

/** Growth has a kind `k` and an up vector `u`, and no `a`. Schools have `a` (a function) so they never match. */
const isFixed = (t: Target): t is Growth =>
  "k" in t && t.k !== undefined && "u" in t && !!t.u && !("a" in t && t.a);

/** The label of a kind of growth: corals with their own data entry, else the site's fixed record. */
const growthLabel = (k: number): FixedRecord => {
  const d = CORALS[k]?.data;
  return d ? [d.name, d.sci, d.seen] : FIXED[k];
};

/** True if nothing blocks the way from the eye to a point L metres away along d. */
function clearLine(eye: number[], L: number, d: number[]): boolean {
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
  seen: Map<string, number>;
}

/** Creates the identifier. It reads the scene's individuals, schools and growth, and the visibility setting. */
export function createIdentifier(getScene: () => Scene): Identifier {
  const seenLog = new Map<string, number>();
  let cur: Label | null | undefined = null,
    curT = 0;
  const update = (F: number[], dt: number, eye: number[]): void => {
    const sc = getScene();
    let best = null as Target | null,
      bs = 0.06;
    const chk = (p: number[], r: number, inf: Target, w = 1) => {
      const d = sub(p, eye),
        L = len(d);
      if (L > sc.settings.visR * 0.75 || L < 0.2) return;
      const u = norm(d),
        a = Math.acos(clamp(dot(u, F), -1, 1)),
        lim = Math.max(0.035, r / L);
      if (a < lim && (a / lim) * w * 0.06 < bs && clearLine(eye, L, u)) {
        bs = (a / lim) * w * 0.06;
        best = inf;
      }
    };
    for (const f of sc.pop.indiv) chk(f.p, f.z * 0.6, f);
    for (const s of sc.schools) chk(s.at, s.h * 0.6, s, 1.2);
    const alone = sc.growth.corals.specimen?.o;
    if (alone) chk(add(alone.p, alone.u, alone.s * 0.36), alone.s * 0.5, alone);
    if (!best)
      for (const o of sc.growth.inst)
        if (
          o.k < 5 &&
          Math.abs(o.p[0] - sc.cam.p[0]) < 6 &&
          Math.abs(o.p[2] - sc.cam.p[2]) < 6
        )
          chk(add(o.p, o.u, o.s * 0.4), o.s * 0.35, o);
    const inf: Label | undefined = best
      ? isFixed(best)
        ? growthLabel(best.k)
        : [best.n, best.s, best.o]
      : undefined;
    if (inf?.[0] !== cur?.[0]) {
      cur = inf;
      curT = 0;
      setLabel(inf);
    }
    curT += dt;
    if (cur && curT > 0.5 && !seenLog.has(cur[0])) {
      seenLog.set(cur[0], 1);
      setLog(seenLog, ZOO.length + 5);
    }
  };
  return { update, seen: seenLog };
}
