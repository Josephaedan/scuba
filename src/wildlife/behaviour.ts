// Wildlife behaviour: each solitary fish picks targets, steers away from rock and the diver, and swims.
import { sight } from "../lighting/sight";
import { hypot2 } from "../maths/hypot";
import { clamp, rr } from "../maths/util";
import { R, drawingFrom } from "../maths/random";
import { moveAnimal } from "./animals";
import { stepIndividualSchedule } from "./schedule";
import { stepGiant } from "./giants";
import { add, cross, dot, len, norm, sub } from "../maths/vec";
import type { Scene } from "../app/scene";
import type { Individual } from "./population";
import {
  beatOmega,
  createPanicState,
  panicParams,
  safeStep,
  shynessFor,
  strideFor,
  updatePanicState,
  type PanicState,
} from "./motion";
import { packBend } from "./spine";
import { bendOf, turnOnCourse } from "./turning";

const panicStates = new WeakMap<Individual, PanicState>();
/** Current panic level (0..1) of a solitary animal, for tests and hooks. */
export const panicLevel = (f: Individual): number =>
  panicStates.get(f)?.alarm ?? 0;

/** Advances every fish by dt seconds at time t, then writes each species' buffer for the GPU. */
export function swimFish(
  sc: Scene,
  dt: number,
  t: number,
  quality?: { fishFar: number; fishHi: number },
): void {
  const fishFar = quality?.fishFar ?? 1;
  const fishHi = quality?.fishHi ?? 1;
  const { cam, pop, view, settings, dev } = sc;
  const vtx = sc.growth.vtx;
  const { distance: smp, gradient: grad, sand, layered } = sc.T.field;
  const { indiv, show, sq, groups } = pop;
  const eye = view.eye,
    VF = view.VF;
  const step = (f: (typeof indiv)[number]) => {
    const pd = f.d;
    f.act?.();
    if (f.F.puff) {
      const near =
        f.b === "show" ? show.puff : len(sub(f.p, cam.p)) < 2.3 ? 1 : 0;
      f.inf += (near - f.inf) * (1 - Math.exp(-dt * (near ? 2.2 : 0.35)));
    }
    if (f.b === "show") {
      const a = show.ang ?? t * 0.35,
        D = [Math.sin(cam.yaw), 0, -Math.cos(cam.yaw)];
      f.p = f.q =
        sq === "all" && show.id !== f.F.id
          ? [0, 60, 0]
          : add(eye, D, f.z * show.d + 0.12);
      f.ph += dt * 5 * f.F.swim.rate;
      f.d = [Math.cos(cam.yaw + a), 0, Math.sin(cam.yaw + a)];
      // an animal that stands on the rock is tipped towards the camera, to be seen from above
      if (f.F.motion === 2 || f.F.motion === 3 || f.F.motion === 11)
        f.up = f.F.sit ? [0, 1, 0] : norm([-D[0], 0.9, -D[2]]);
      if ((f.F.motion >= 5 && f.F.motion <= 8) || f.F.motion === 10) {
        const tip = show.tip ?? 0;
        f.up = [-D[0] * Math.sin(tip), Math.cos(tip), -D[2] * Math.sin(tip)];
      }
      if (sc.cutout) {
        const nm = (f.F.name ?? "").toLowerCase();
        const amp =
          nm.includes("moray") || nm.includes("eel") || nm.includes("shark")
            ? 0.28
            : 0.14;
        f.bend = amp * Math.sin(f.ph);
      }
      return;
    }
    // The big ocean animals keep their own hours and ways (giants.ts).
    if (f.F.giant) return stepGiant(f, sc, dt, t);
    if (
      stepIndividualSchedule(
        f,
        sc.site,
        settings.month,
        settings.timeSlot,
        eye,
        VF,
        sight(settings),
        sc.T.field,
        sc.schools,
        dt,
        t,
      )
    )
      return;
    if (f.b === "rest" || f.b === "crawl" || f.b === "drift") {
      moveAnimal(f, f.b, sc, dt, t);
      return;
    }
    if (f.b === "perch") {
      f.ph += dt * 1.5;
      f.q = add(f.p, f.d, (0.1 + 0.1 * Math.sin(t * 0.4 + f.z * 40)) * f.z);
      return;
    }
    if (f.b === "hover") {
      f.ph += dt * 2;
      f.q = add(f.h, [
        0.1 * Math.sin(t * 0.3 + f.z * 50),
        0.06 * Math.sin(t * 0.7 + f.z * 30),
        0.1 * Math.cos(t * 0.27 + f.z * 20),
      ]);
      // Away from its place, after a rest or an arrival, it swims back to it.
      const back = sub(f.q, f.p),
        off = len(back);
      if (off > 0.35) {
        f.d = norm(add(f.d, norm(back), dt * 2.5));
        f.p = f.q = add(f.p, back, (Math.max(0.3, f.v) * dt) / off);
        return;
      }
      const a = t * 0.05 + f.z * 90;
      const down = f.F.headDown;
      const cv = sc.openCurrentState.v;
      const csp = sc.openCurrentState.speed;
      // Face into the current while hovering, with gentle natural sway.
      const fx = csp > 0.05 ? -cv[0] / csp + 0.25 * Math.cos(a) : Math.cos(a);
      const fz = csp > 0.05 ? -cv[2] / csp + 0.25 * Math.sin(a) : Math.sin(a);
      const fL = hypot2(fx, fz) || 1;
      const hx = fx / fL;
      const hz = fz / fL;
      f.d = down ? [hx * (1 - down), -down, hz * (1 - down)] : [hx, 0.05, hz];
      f.p = f.q;
      return;
    }
    if (f.b === "cruise") {
      const P = f.path!, // every cruise fish has a path, set in populate
        q =
          Math.atan2((f.p[2] - P.c[2]) / P.r[1], (f.p[0] - P.c[0]) / P.r[0]) +
          0.55;
      f.t = [
        P.c[0] + Math.cos(q) * P.r[0],
        P.c[1] + P.rise * Math.sin(t * 0.05 + f.sd),
        P.c[2] + Math.sin(q) * P.r[1],
      ];
      f.to = 9;
    }
    f.to -= dt;
    const D0 = sub(f.t, f.p);
    if (
      f.b !== "cruise" &&
      (f.to < 0 || len(D0) < (f.b === "anem" ? 0.08 : 1))
    ) {
      f.to = f.b === "anem" ? rr(0.5, 2) : rr(8, 20);
      if (f.b === "anem") {
        const [tight, high] =
          f.sched?.state === "resting" ? [0.16, 0.14] : [0.4, 0.35];
        f.t = add(
          add(f.h, [rr(-tight, tight), rr(-0.05, high), rr(-tight, tight)]),
          [0, 0, 0],
        );
      } else
        for (let i = 0; i < 30; i++) {
          const w = vtx();
          if (w.p[1] > -6 || w.p[1] < sand + 1.5) continue;
          const c = add(w.p, w.n, f.b === "near" ? rr(0.6, 1.4) : rr(2, 4.5));
          if (
            len(sub(c, f.b === "near" ? f.h : f.p)) < (f.b === "near" ? 6 : 22)
          ) {
            f.t = c;
            break;
          }
        }
    }
    let w = norm(D0);
    const s = smp(f.p),
      m = f.b === "anem" ? 0.06 : 0.5 + f.z * (f.b === "cruise" ? 1.4 : 1);
    if (s < m) w = add(w, grad(f.p), ((m - s) / m) * 3);
    const c = sub(f.p, cam.p),
      L = len(c);
    const away = L > 1e-4 ? norm(c) : [1, 0, 0];
    const closing = dot(cam.v ?? [0, 0, 0], away);
    const shy = shynessFor(f.F.family, f.F.shyness);
    const stride = strideFor(f.F.family, f.F.swim.stride);
    let alarm = 0;
    let turnBias = 0;
    if (f.b !== "anem") {
      let ps = panicStates.get(f);
      if (!ps) {
        ps = createPanicState();
        panicStates.set(f, ps);
      }
      alarm = updatePanicState(ps, dt, L, closing, shy, f.z, f.rng ?? R);
      turnBias = ps.turnBias;
      if (alarm > 0.02) {
        const side = norm(add(cross([0, 1, 0], away), [1e-4, 0, 0]));
        w = add(w, away, alarm * 3.2);
        w = add(w, side, turnBias * alarm * 2.1);
      } else if (L < 1.8) {
        w = add(w, c, ((1.8 - L) * 1.5) / L);
      }
    }
    if (f.b === "near" && alarm <= 0.02 && sc.openCurrentState.speed > 0.08) {
      const cv = sc.openCurrentState.v;
      const csp = sc.openCurrentState.speed;
      w = add(w, [-cv[0] / csp, 0, -cv[2] / csp], Math.min(0.65, csp * 0.55));
    }
    f.d = norm(
      add(
        f.d,
        w,
        dt *
          (f.b === "anem"
            ? 5
            : alarm > 0.05
              ? 6
              : f.b === "cruise"
                ? 0.9
                : 1.6),
      ),
    );
    f.d[1] = clamp(f.d[1], -0.45, 0.45);
    {
      const speedMul = f.sched?.speedMul ?? 1;
      const pp = panicParams(shy, f.z);
      const panicMul = 1 + (pp.burstMul - 1) * alarm;
      const go =
          f.v *
          speedMul *
          panicMul *
          (0.78 + 0.38 * Math.sin(t * 0.7 + f.sd * 3)),
        tn = -(pd[2] * f.d[0] - pd[0] * f.d[2]) / Math.max(dt, 0.004);
      // Substep fast bursts so nothing tunnels through rock or thin wreck plates.
      const dist = go * dt;
      if (layered || dist > 0.12) {
        f.p = safeStep(f.p, f.d, dist, 0.15, smp, 0.12);
      } else {
        f.p = add(f.p, f.d, dist);
      }
      f.ph += dt * beatOmega(go, f.z, stride, alarm);
      f.bend +=
        (clamp(tn * 0.16, -0.24, 0.24) - f.bend) * (1 - Math.exp(-dt * 4));
      f.sp = go;
    }
    f.q = f.p;
  };
  for (const f of indiv) {
    drawingFrom(f.rng, () => step(f));
    if (f.F.supple && f.b !== "show") turnOnCourse(f, dt);
  }
  for (const q of groups) {
    const hi: number[] = [],
      lo: number[] = [];
    q.l.forEach((f, i) => {
      const p = f.q || f.p,
        v = sub(p, eye),
        L = len(v),
        // Only shapes with arms or that sit on rock are drawn by their way up; the others bend instead.
        up =
          f.F.motion === 2 ||
          f.F.motion === 3 ||
          (f.F.motion >= 5 && f.F.motion <= 8) ||
          f.F.motion === 10 ||
          f.F.motion === 11
            ? f.up || [0, 1, 0]
            : null,
        // The big swimmers: the head's angle and the tail's (wildlife/spine.ts). Those that move as fish keep them
        // where the others have a tail bend and a puff, the rest in the place of their speed.
        s = f.F.supple,
        [head, tail] = !s
          ? [0, 0]
          : f.b === "show"
            ? (show.turn ?? [0, f.bend * 4])
            : bendOf(f),
        asFish = s && !f.F.motion;
      q.d.set(
        [
          ...p,
          f.z,
          ...f.d,
          f.ph,
          f.F.layer + (s?.bank ?? 0) / 8,
          f.tint,
          up ? up[1] : asFish ? head : f.bend,
          f.sd,
          asFish ? tail : f.inf,
          up ? up[0] : 0,
          up ? up[2] : 0,
          s && f.F.motion ? packBend(head, tail) : f.sp || 0,
        ],
        i * 16,
      );
      // a later species is not drawn once it would be a speck, and takes the coarse mesh sooner
      const far =
        (f.F.own
          ? Math.min(sight(settings) * 1.7 + 2, Math.max(7, f.z * 70))
          : sight(settings) * 1.7 + 2) * fishFar;
      if (
        (!sc.cutout || f.b === "show") &&
        f.sched?.state !== "hidden" &&
        L < far &&
        (L < f.z * 1.5 || dot(v, VF) > -f.z)
      )
        (L < f.z * (f.F.own ? 8 : 13) * fishHi ? hi : lo).push(i);
    });
    q.nh = hi.length;
    q.nl = lo.length;
    if (q.nh) dev.queue.writeBuffer(q.hi, 0, new Uint32Array(hi));
    if (q.nl) dev.queue.writeBuffer(q.lo, 0, new Uint32Array(lo));
    dev.queue.writeBuffer(q.b, 0, q.d);
  }
}
