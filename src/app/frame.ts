// Frame loop: steps the diver, the buddies, the fish and the schools, then draws one frame.
import type { Sight } from "../growth/choose";
import type { Growth } from "../growth/place";
import { sight } from "../lighting/sight";
import { hypot2, hypot3 } from "../maths/hypot";
import type { Arrival } from "./arrival";
import type { MacroAnimal } from "../macro/macro";
import type { Fish } from "../fish/base";
import type { Subject } from "./magnify";
import { updateBuddies } from "../diver/buddies";
import { swimFish } from "../wildlife/behaviour";
import { schoolThreatPos, updateSchoolSchedule } from "../wildlife/schedule";
import { panicParams, shynessFor, strideFor } from "../wildlife/motion";
import { edgeFade } from "./quality";
import { DUST_COUNT, SNOW_COUNT } from "../shaders/snow";
import { clamp } from "../maths/util";
import { add, cross, dirOf, dot, len, norm, sub } from "../maths/vec";
import {
  blendLighting,
  SLOT_FADE_S,
  slotLighting,
  type LightingState,
} from "../lighting/slots";
import { REACH } from "../shaders/detail";
import { DIVER, MACRO_DIVER } from "../macro/place";
import { tightRoom } from "../diver/pose";
/** Smaller collision radius (0.84 m wide) inside wrecks so a horizontal diver passes openings that look open without clipping. */
const WRECK_DIVER = 0.42;
/** How fast the diver takes and lets go their hold while looking closely, 1/s. */
const HOLD_RATE = 5;
import { wrap } from "../swim/swim";
import { holdOffShore, shoreClear } from "../swim/shore";
import {
  diverCurrentVelocity,
  sampleCurrent,
  siteCurrent,
  wrapSnow,
  ZERO_CURRENT,
} from "../swim/current";
import { isNatural } from "../materials/presets";
import { rehearse, type Rehearsal } from "../render/rehearse";
import type { Scene } from "./scene";
import type { Vec3 } from "../maths/types";

/** Returns the per-frame function: one call steps the dive and draws it. The caller drives it with requestAnimationFrame. */
/** A small animal as the magnified view picks it out. */
function subjectOf(a: MacroAnimal): Subject {
  // a seahorse stands on its tail, so its middle is half its height up
  const horse = a.species.entry.family === "seahorse",
    middle = () =>
      add(add(a.p, a.lift ?? [0, 0, 0]), a.up, a.z * (horse ? 0.5 : 0.22));
  if (!a.perch.mount) return { p: middle(), z: a.z };
  const side = norm(cross(a.d, a.up)),
    from = (across: number, ahead: number, up: number) =>
      norm(add(add(add([0, 0, 0], side, across), a.d, ahead), a.up, up));
  // a seahorse faces away from its stalk and is best seen side on; the others stand on their host
  const open = horse
    ? [from(1, 0.4, 0.2), from(-1, 0.4, 0.2), from(0, 1, 0.2)]
    : [from(0, 0, 1), from(1, 0, 1), from(-1, 0, 1)];
  return { p: middle(), z: a.z, host: { now: middle, open } };
}

/** The keys that move the diver. */
const SWIM_KEYS = [
  "KeyW",
  "KeyS",
  "KeyA",
  "KeyD",
  "KeyC",
  "Space",
  "ControlLeft",
  "ControlRight",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
];

/** `arrival` is what leads up to the dive, if anything does. */
export function createFrame(
  sc: Scene,
  arrival: Arrival | null = null,
): (now: number) => Rehearsal | undefined {
  const {
    dev,
    cam,
    K,
    tap,
    ob,
    input,
    settings,
    clock: clk,
    view,
    swim: me,
    growth,
    pipes,
    diver,
    dvb,
    dm,
    dbn,
    fpbn,
    ventBuf,
    buddies,
    bind,
  } = sc;
  const { gu, gd, T, tv, ti, th, coat, reef, seabed, identify, calm } = sc;
  const mag = sc.magnify;
  const { groups, FB } = sc.pop;
  const {
    distance: smp,
    baseDistance: baseSmp,
    gradient: grad,
    sand,
  } = T.field;
  const reach = sc.site.boundary.radius;
  const { inst, added, corals } = growth;
  // the added pieces are drawn after the prototype's, which keeps their order
  const pieces = [...inst, ...added];
  // Where each group's pieces stand and how far off each is last drawn, side by side. Read from the pieces themselves, which lie all over memory,
  // this was most of a frame's script on a crowded wreck. No piece moves once placed.
  const spots = new WeakMap<object, Float64Array>();
  const natural = isNatural(sc.site);
  const spotsOf = (group: readonly Growth[]): Float64Array => {
    let at = spots.get(group);
    if (at?.length !== group.length * 4) {
      at = new Float64Array(group.length * 4);
      for (let i = 0; i < group.length; i++) {
        const { p, k, within } = group[i];
        at.set(p, i * 4);
        at[i * 4 + 3] = within ?? (k === 5 ? 17 : Infinity);
      }
      spots.set(group, at);
    }
    return at;
  };
  const nobody: Growth[] = [];
  /** The placed pieces that the magnified view rests on, and a small animal's host too near for the card to draw. */
  const byThePatch = (
    patch: readonly number[] | null,
    hosts: ReadonlySet<Growth>,
    from: readonly number[],
  ): Growth[] => {
    if (!patch) return nobody;
    const at = spotsOf(pieces),
      [x, y, z] = patch,
      near: Growth[] = [];
    for (let i = 0; i < pieces.length; i++) {
      const o = pieces[i],
        d = hypot3(at[i * 4] - x, at[i * 4 + 1] - y, at[i * 4 + 2] - z);
      if (
        d < 0.25 + o.s ||
        (d < 3 && hosts.has(o) && len(sub(o.p, from)) < 0.2 + o.s * 0.15)
      )
        near.push(o);
    }
    return near;
  };
  const schools = sc.schools;
  const { pT, pSea, pDepth, pF, pS, pN, pP, pB, pK, pD, pA, pBig, pSupple } =
    pipes;
  const targets = sc.targets;
  let labT = 0,
    outside = false,
    // where the shore last held the diver, while they are still being told of it
    shore: Vec3 | null = null,
    hasGpuTiming = false,
    idEase = 1,
    grip = 0,
    bubbleInit = false;
  // Smooth lighting blend when switching time slot mid-dive.
  let shownSlot = settings.timeSlot;
  let lightFrom: LightingState = slotLighting(sc.site, shownSlot);
  let lightTo: LightingState = lightFrom;
  let lightNow: LightingState = lightFrom;
  let lightFade = 1;

  /** Tells the diver of the magnified view the first time the reef is near enough for it. */
  let hintUntil = 0,
    wasMagnified = false;
  function hint(): void {
    const { hud, magnifyHint } = sc;
    if (!hud) return;
    if (!magnifyHint.shown) {
      if (clk.fr > 2 && smp(cam.p) < 1.3 && hud.hint(true)) {
        magnifyHint.shown = true;
        hintUntil = clk.t + 9;
      }
    } else if (hintUntil) {
      // gone in time, on swimming away, or when the view it tells of is closed
      if (clk.t > hintUntil || smp(cam.p) > 2 || (wasMagnified && !mag.open)) {
        hud.hint(false);
        hintUntil = 0;
      }
    }
    wasMagnified = mag.open;
  }

  /** The way the diver faces while they wait. */
  const first: [number, number] = [cam.yaw, cam.pit];

  function frame(now: number): Rehearsal | undefined {
    const raw = Math.max(0, now - clk.last), // the first frame can be stamped before the build finished
      dt = Math.min(0.05, raw / 1000);
    clk.last = now;
    clk.t += dt;
    if (!arrival?.active) clk.start += dt; // the dive time begins with the dive
    clk.fr++;
    clk.ema += (raw - clk.ema) * 0.05;
    const qState = sc.quality.state;
    const gpuMs = sc.gpuTimer.takeMs();
    if (gpuMs !== null) hasGpuTiming = true;
    sc.quality.update({
      ms: gpuMs !== null ? gpuMs : hasGpuTiming ? 0 : raw,
      source: hasGpuTiming ? "gpu" : "frame",
      frameMs: raw,
      hidden: document.hidden,
      loading: clk.fr < 2 || arrival?.active,
      dt,
    });
    // looking closely costs more a pixel, and most of that picture is soft, so fewer are drawn
    clk.scale = qState.resScale * (mag.open ? 0.72 : 1);
    targets.resize(clk.scale);
    const t = clk.t;
    // A kick, a turn or two fingers leave the magnified view; a key already held when it opened does not.
    if (mag.asked && (input.two || SWIM_KEYS.some((k) => tap[k] > mag.since)))
      mag.set(false, t);
    const held = mag.open;
    // From when the view is asked for, the diver holds their place against the water, as with their fins or a hand
    // on the rock. The hold is taken and let go softly: 0 is free, 1 holds still.
    const holding = mag.asked;
    grip += ((holding ? 1 : 0) - grip) * (1 - Math.exp(-dt * HOLD_RATE));
    if (Math.abs(grip - (holding ? 1 : 0)) < 0.002) grip = holding ? 1 : 0;
    const still = grip === 1;
    // A quick tap still earns a whole kick.
    const dn = (...c: string[]) => c.some((k) => K[k]),
      kk = (...c: string[]) =>
        dn(...c) || c.some((k) => t - tap[k] < 0.45) ? 1 : 0;
    me.v = cam.v;
    const I = {
      f: kk("KeyW", "ArrowUp") || (input.two ? 1 : 0),
      s: kk("KeyS", "ArrowDown"),
      t: kk("KeyD", "ArrowRight") - kk("KeyA", "ArrowLeft"),
      z:
        (dn("Space") ? 1 : 0) -
        (dn("ControlLeft", "ControlRight", "KeyC") ? 1 : 0),
      look: [cam.yaw, cam.pit],
    };
    const waiting = arrival?.active ?? false,
      // where the step starts from, to hold it off the shore at its end
      was: Vec3 = [...(cam.p as Vec3)];
    if (waiting) [cam.yaw, cam.pit] = first;
    if (holding || waiting) {
      // no lift, no turn and no new kick, and what glide there was dies away
      const glide = waiting || still ? 0 : Math.exp(-dt * HOLD_RATE);
      me.v = cam.v = [me.v[0] * glide, me.v[1] * glide, me.v[2] * glide];
      cam.p = add(cam.p, cam.v, dt);
      me.w = me.b = 0;
      me.kick = null;
    } else {
      cam.yaw += me.step(dt, I);
      cam.v = me.v;
      cam.p = add(cam.p, cam.v, dt);
      cam.yaw = me.yaw + clamp(cam.yaw - me.yaw, -1.15, 1.15); // the neck only turns so far
    }
    // Sample shared ocean current once per frame:
    // - openCur (open-water at diver depth, no shelter): drives plants, corals, schools, fish and snow drift.
    // - localCur (sheltered at diver position): drives diver drift, bubbles (smoothed) and the dive computer.
    const curCfg = settings.currents ? siteCurrent(sc.site) : undefined;
    const openCur = curCfg
      ? sampleCurrent(curCfg, [0, cam.p[1], 0], t)
      : ZERO_CURRENT;
    const localCur = curCfg
      ? sampleCurrent(curCfg, cam.p, t, T.field)
      : ZERO_CURRENT;
    sc.openCurrentState = openCur;
    sc.currentState = localCur;
    // Ease diver drift while a species is under the crosshair so visitors can hold steady to identify it.
    const wantEase = identify.identifying ? 0.15 : 1;
    idEase += (wantEase - idEase) * (1 - Math.exp(-dt * 4));
    if (curCfg && !still && !waiting && localCur.speed > 0) {
      const drift = diverCurrentVelocity(localCur.v);
      cam.p = add(cam.p, drift, dt * idEase * (1 - grip));
    }
    // Accumulate marine snow displacement wrapped mod SNOW_BOX (never multiply a varying current by t).
    if (curCfg) {
      sc.snowDrift[0] = wrapSnow(sc.snowDrift[0] + openCur.v[0] * dt);
      sc.snowDrift[1] = wrapSnow(sc.snowDrift[1] + openCur.v[1] * dt);
      sc.snowDrift[2] = wrapSnow(sc.snowDrift[2] + openCur.v[2] * dt);
      const bk = bubbleInit ? 1 - Math.exp(-dt * 1.4) : 1;
      bubbleInit = true;
      sc.bubbleCurrent[0] += (localCur.v[0] - sc.bubbleCurrent[0]) * bk;
      sc.bubbleCurrent[1] += (localCur.v[1] - sc.bubbleCurrent[1]) * bk;
      sc.bubbleCurrent[2] += (localCur.v[2] - sc.bubbleCurrent[2]) * bk;
    } else if (bubbleInit) {
      const bk = 1 - Math.exp(-dt * 2);
      sc.bubbleCurrent[0] *= 1 - bk;
      sc.bubbleCurrent[1] *= 1 - bk;
      sc.bubbleCurrent[2] *= 1 - bk;
    }
    const bSp = hypot2(sc.bubbleCurrent[0], sc.bubbleCurrent[2]);
    const cd = sc.curData;
    const nextEnabled = curCfg ? 1 : 0;
    if (
      cd[0] !== openCur.v[0] ||
      cd[1] !== openCur.v[1] ||
      cd[2] !== openCur.v[2] ||
      cd[3] !== openCur.speed ||
      cd[4] !== sc.bubbleCurrent[0] ||
      cd[5] !== sc.bubbleCurrent[1] ||
      cd[6] !== sc.bubbleCurrent[2] ||
      cd[7] !== bSp ||
      cd[8] !== sc.snowDrift[0] ||
      cd[9] !== sc.snowDrift[1] ||
      cd[10] !== sc.snowDrift[2] ||
      cd[11] !== nextEnabled
    ) {
      cd[0] = openCur.v[0];
      cd[1] = openCur.v[1];
      cd[2] = openCur.v[2];
      cd[3] = openCur.speed;
      cd[4] = sc.bubbleCurrent[0];
      cd[5] = sc.bubbleCurrent[1];
      cd[6] = sc.bubbleCurrent[2];
      cd[7] = bSp;
      cd[8] = sc.snowDrift[0];
      cd[9] = sc.snowDrift[1];
      cd[10] = sc.snowDrift[2];
      cd[11] = nextEnabled;
      dev.queue.writeBuffer(sc.curBuf, 0, cd);
    }
    const orb = K.KeyR && settings.third && !held;
    if (waiting) ob[0] = ob[1] = 0;
    else if (!orb && !held) {
      const e = Math.exp(-dt * 5);
      ob[0] = wrap(ob[0]) * e;
      ob[1] *= e;
    }
    const SF = dirOf(cam.yaw, cam.pit),
      vy = cam.yaw + ob[0],
      own = dirOf(vy, clamp(cam.pit + ob[1], -1.45, 1.45));
    for (let i = 0; i < 3 && !still; i++) {
      const s = smp(cam.p);
      // Let the diver come much closer to the macro rock without clipping than to other rock.
      const mr = sc.macroRock?.rock;
      const nearMacro =
        mr &&
        len(sub(cam.p, mr.centre)) < mr.radius + 1.5 &&
        mr.distance(cam.p) <= baseSmp(cam.p) + 0.05;
      const inWreck = T.field.ships.length > 0;
      const minClear = shoreClear(
        nearMacro ? MACRO_DIVER : inWreck && diver.tight ? WRECK_DIVER : DIVER,
        T.field.floorHeight(cam.p[0], cam.p[2]),
      );
      if (s < minClear) {
        const n = grad(cam.p, nearMacro ? 0.12 : inWreck ? 0.25 : 0.45);
        cam.p = add(cam.p, n, minClear - s);
        const vn_ = dot(cam.v, n);
        if (vn_ < 0) cam.v = add(cam.v, n, -vn_);
      }
    }
    if (T.field.ships.length > 0 && diver.bodyPoints.length && !still) {
      for (const bp of diver.bodyPoints) {
        const s = smp(bp);
        if (s < 0.1) cam.p = add(cam.p, grad(bp, 0.2), (0.1 - s) * 0.5);
      }
    }
    if (diver.feet && settings.third && !still) {
      const s = smp(diver.feet);
      const footMin = diver.flutter > 0.3 ? 0.25 : 0.4;
      if (s < footMin)
        cam.p = add(cam.p, grad(diver.feet), (footMin - s) * 0.35); // keep the legs out of the rock
    }
    cam.p[1] = clamp(cam.p[1], sand + 0.4, -0.8);
    // A beach comes up to meet the surface: the diver is stopped while there is still water to swim in.
    if (!still) {
      const room = holdOffShore(
        T.field.floorHeight,
        was,
        cam.p as Vec3,
        cam.v,
        dt,
      );
      // the message stays until they have swum clear of where they were held
      if (room < 0.1) shore = [...(cam.p as Vec3)];
      else if (shore && len(sub(cam.p, shore)) > 3) shore = null;
    }
    // Nothing stops the diver at the site's boundary: beyond it they are asked to turn back.
    const rad = hypot2(cam.p[0], cam.p[2]);
    if (rad > reach) outside = true;
    else if (rad < reach - 2) outside = false;
    // no surge sways a diver who is looking closely
    const body = calm
      ? cam.p
      : add(
          cam.p,
          [
            0.05 * Math.sin(t * 0.5),
            0.05 * Math.sin(t * 1.256),
            0.04 * Math.cos(t * 0.43),
          ],
          1 - grip,
        );
    let e = body;
    view.fol =
      len(sub(view.fol, body)) > 4
        ? [...body]
        : add(view.fol, sub(body, view.fol), 1 - Math.exp(-dt * 4.5));
    view.bv = add(view.bv, sub(cam.v, view.bv), 1 - Math.exp(-dt * 1.5));
    if (settings.third) {
      const piv = add(
        add(view.fol, [0, 0.62, 0]),
        [Math.cos(vy), 0, Math.sin(vy)],
        0.55,
      );
      let L = 0;
      while (L < 3.1 && smp(add(piv, own, -L - 0.18)) > 0.22) L += 0.12;
      // In open water stay at least 0.9 m back; in tight spaces pull right up to the pivot instead of pushing into walls/coral.
      L = diver.tight ? Math.max(L, 0.0) : Math.max(L, 0.9);
      view.dist +=
        (L - view.dist) * (1 - Math.exp(-dt * (L < view.dist ? 14 : 2)));
      e = add(piv, own, -view.dist);
      e[1] = Math.min(e[1], -0.35);
    }
    const aim = len(ob) > 0.05 ? add(body, SF, 12) : add(e, own, 13);
    const room = tightRoom(smp, body, me.yaw, me.pit);
    diver.pose(body, me, SF, aim, dt, t, room);
    dev.queue.writeBuffer(dbn, 0, diver.out);
    updateBuddies(dev, buddies, T.field, {
      cam,
      me,
      diverYaw: diver.yaw,
      dt,
      t,
    });

    const W = targets.W,
      H = targets.H;
    const asp = W / H,
      tn0 = (asp < 1 ? 0.95 : 0.66) * (window.__zoom || 1),
      // the eye as it would be, and as it is: the two are the same unless the view is magnified
      from = e,
      shown = mag.camera({ eye: from, F: own, tn: tn0 }, asp, dt),
      zoomed = mag.amount,
      F = shown.F,
      tn = shown.tn,
      // how many times larger things are drawn than from here without the lens
      zoom = tn0 / tn,
      yaw = zoomed ? Math.atan2(F[0], -F[2]) : vy,
      Rt = [Math.cos(yaw), 0, Math.sin(yaw)],
      U = cross(Rt, F);
    e = shown.eye;
    view.eye = e;
    view.VF = F;
    if (waiting)
      arrival!.frame({
        bones: diver.out,
        at: body,
        eye: e,
        ahead: F,
        span: tn,
      });
    let lp = settings.third ? diver.lamp : add(add(body, Rt, 0.35), U, -0.3),
      ld = settings.third ? diver.ldir! : norm(sub(aim, lp)); // diver.pose sets ldir earlier in each frame
    const mo = settings.third
      ? diver.mouth
      : add(add(body, F, 0.35), [0, -0.45, 0]);
    if (zoomed && mag.point) {
      // the torch comes up beside the lens, as a strobe does, and lights the patch from a little above
      const strobe = add(add(add(e, Rt, 0.2), U, 0.16), F, -0.2);
      lp = add(lp, sub(strobe, lp), zoomed) as typeof lp;
      ld = norm(add(ld, sub(norm(sub(mag.point, strobe)), ld), zoomed));
    }
    // where the growth shaders clear the way to
    const [wx, wy, wz, open] = mag.clearing;
    const n = 0.1,
      f = 200,
      X = 1 / (tn * asp),
      Y = 1 / tn,
      A = f / (n - f),
      C = (n * f) / (n - f),
      d = (v: number[]) => -dot(v, e);
    if (settings.timeSlot !== shownSlot) {
      shownSlot = settings.timeSlot;
      lightFrom = lightNow;
      lightTo = slotLighting(sc.site, shownSlot);
      lightFade = 0;
    }
    if (lightFade < 1) {
      lightFade = Math.min(1, lightFade + dt / SLOT_FADE_S);
      lightNow = blendLighting(lightFrom, lightTo, lightFade);
    } else lightNow = lightTo;
    gd.set([
      Rt[0] * X,
      U[0] * Y,
      -F[0] * A,
      F[0],
      Rt[1] * X,
      U[1] * Y,
      -F[1] * A,
      F[1],
      Rt[2] * X,
      U[2] * Y,
      -F[2] * A,
      F[2],
      d(Rt) * X,
      d(U) * Y,
      -d(F) * A + C,
      d(F),
      Rt[0] * tn * asp,
      Rt[1] * tn * asp,
      Rt[2] * tn * asp,
      wx,
      U[0] * tn,
      U[1] * tn,
      U[2] * tn,
      wy,
      ...e,
      t,
      ...F,
      sight(settings),
      sc.cutout ? 0 : settings.torch,
      // exposed for the subject, as a close photograph is, or its pale parts would bleach
      sc.cutout
        ? 1.95
        : 1.62 *
          Math.exp(-cam.p[1] * 0.021) *
          (1 - (settings.torch ? 0.42 : 0) * zoomed),
      W,
      H,
      ...(sc.cutout ? [0.32, 0.86, 0.39] : lightNow.sunDir),
      1,
      ...lp,
      settings.third ? 1 - 0.7 * zoomed : 0.3,
      ...ld,
      1,
      ...mo,
      wz,
      ...view.bv,
      open,
      // Cancel water depth absorption down(p.y) in cut-out mode so every animal renders in neutral white daylight
      ...(sc.cutout
        ? (() => {
            const dy = Math.max(0, -e[1]);
            return [
              Math.exp(0.068 * dy),
              Math.exp(0.031 * dy),
              Math.exp(0.036 * dy),
            ];
          })()
        : lightNow.sunCol),
      sc.cutout ? 0 : lightNow.shafts,
      ...(sc.cutout
        ? (() => {
            const dy = Math.max(0, -e[1]);
            return [
              Math.exp(0.068 * dy) * 0.95,
              Math.exp(0.031 * dy) * 0.97,
              Math.exp(0.036 * dy) * 1.0,
            ];
          })()
        : lightNow.ambCol),
      sc.cutout ? 0 : lightNow.caustics,
      ...lightNow.watCol,
      lightNow.sky,
      ...lightNow.rayCol,
      lightNow.torchPower,
    ]);
    dev.queue.writeBuffer(gu, 0, gd);
    seabed.update(e, sight(settings), undefined, qState.seabedMinLevel);
    reef?.select(e, F, Math.atan(tn * hypot2(asp, 1)), qState.reefMinSplit);

    // no further than there is ground for it to stand on
    const far =
      Math.min(sight(settings) * 1.25 + 2, REACH - 2) * qState.growthFar;
    corals.begin(settings.timeSlot, lightNow.sunDir, {
      immediate: clk.fr === 1,
      dt,
      density: qState.growthDensity,
      lodBias: qState.growthLodBias,
      view: { eye: e, F, Rt, U, tn, asp },
    });
    // While the view is magnified, or on its way in or out, what it looks at stays, however near the diver: the
    // growth of the patch, and the host of any small animal in it.
    const patch = zoomed || mag.open ? mag.point : null,
      hosts = new Set(
        patch &&
          sc.macro.animals.flatMap((a) =>
            a.perch.mount && len(sub(a.p, patch)) < 0.3
              ? [a.perch.mount.host]
              : [],
          ),
      );
    // The reef's growth, then that of the seabed tiles held now.
    // Which pieces are drawn is settled from the eye without the lens, so that none goes as it moves up.
    // Hundreds of thousands of pieces are gone through every frame, so this makes nothing for one it passes over.
    const cone = asp > 2 ? 0.3 : 0.42,
      // a little over, so that the squares never turn away what the lengths would keep
      beyond = far * far * 1.000001;
    const sighted: Sight = {
      from,
      look: own,
      cone,
      far,
      growthFar: qState.growthFar,
      density: qState.growthDensity,
      lodBias: qState.growthLodBias,
      eye: e,
      F,
      Rt,
      U,
      tn,
      asp,
      zoom,
      zoomed: zoomed > 0,
      patch,
    };
    // Where the graphics card goes through the placed pieces, only those the magnified view looks at are left.
    const left = corals.choose ? byThePatch(patch, hosts, from) : pieces;
    for (const group of [left, seabed.growth()]) {
      const at = spotsOf(group);
      for (let i = 0; i < group.length; i++) {
        const x = at[i * 4] - from[0],
          y = at[i * 4 + 1] - from[1],
          z = at[i * 4 + 2] - from[2];
        if (x * x + y * y + z * z > beyond) continue;
        const L = hypot3(x, y, z),
          own_ = at[i * 4 + 3] * qState.growthFar,
          end = Math.min(far, own_);
        if (
          L > end ||
          (L > 3 && (x * own[0] + y * own[1] + z * own[2]) / L < cone)
        )
          continue;
        const o = group[i],
          // what the lens rests on takes its finest shape
          looked = !!patch && len(sub(o.p, patch)) < 0.25 + o.s;
        if (
          // growth is meant to be seen at arm's length
          L < 0.2 + o.s * 0.15 &&
          !looked &&
          !hosts.has(o)
        )
          continue;
        const near = zoomed ? len(sub(o.p, e)) : L;
        corals.add(
          o,
          near,
          edgeFade(L, end, qState.growthFar),
          near / zoom,
          looked,
          // it grows out of its colour on the ground, slowly and from nothing, so that none springs up
          natural && own_ < Infinity ? Math.min(1, (1 - L / own_) / 0.45) : 1,
        );
      }
    }
    corals.end(e, F, t);
    if (sc.vegetation.count > 0 || sc.vegetation.specimen) {
      const pushers: [number[], number][] = [[body, 1.05]];
      for (const b of buddies) pushers.push([b.p as number[], 0.95]);
      for (const f of sc.pop.indiv) {
        if (pushers.length >= 8) break;
        if (f.sched?.state !== "hidden")
          pushers.push([f.p, Math.max(0.55, f.z * 0.65)]);
      }
      sc.vegetation.update(
        e,
        F,
        asp,
        sight(settings),
        t,
        pushers,
        qState.growthLodBias,
      );
    }
    swimFish(sc, dt, t, {
      fishFar: qState.fishFar * zoom,
      fishHi: qState.fishHi * zoom,
    });
    sc.macro.update(dt, t, e as Vec3, F, cam.yaw, sc.pop.show, {
      far: qState.fishFar * zoom,
      hi: qState.fishHi * zoom,
    });

    const en = dev.createCommandEncoder(),
      cpz = en.beginComputePass();
    corals.choose?.(cpz, sighted);
    cpz.setPipeline(pB);
    for (const s of schools) {
      const baseAt = s.a(t);
      const ss = updateSchoolSchedule(
        s,
        baseAt,
        sc.site,
        settings.month,
        settings.timeSlot,
        view.eye,
        sight(settings),
        T.field,
        dt,
      );
      s.at = [
        baseAt[0] + ss.offset[0],
        baseAt[1] + ss.offset[1],
        baseAt[2] + ss.offset[2],
      ];
      const threat =
        settings.timeSlot === "earlyMorning"
          ? schoolThreatPos(s.at, sc.pop.indiv, cam.p)
          : cam.p;
      const stride = strideFor(s.fish.family, s.fish.swim.stride);
      const shy = shynessFor(s.fish.family, s.fish.shyness);
      const pp = panicParams(shy, s.z);
      dev.queue.writeBuffer(
        s.u,
        0,
        new Float32Array([
          ...s.at,
          s.h,
          s.k,
          dt,
          s.v[0] * ss.speedMul,
          s.v[1] * ss.speedMul,
          ...s.b,
          ...threat,
          t,
          ...T.field.texelFrame,
          stride,
          pp.shyness,
          pp.burstMul,
          pp.panicRadius,
          cam.v[0],
          cam.v[1],
          cam.v[2],
          s.fish.id * 13.37,
        ]),
      );
      cpz.setPipeline(s.fish.giant ? pBig! : pB);
      cpz.setBindGroup(0, s.cg[sc.flip]);
      cpz.dispatchWorkgroups(Math.ceil(s.k / 64));
    }
    sc.flip = 1 - sc.flip;
    cpz.setPipeline(pK);
    for (const s of schools) {
      s.a0[0] = FB[s.fish.id][qState.schoolLoOnly ? 1 : 0].n;
      dev.queue.writeBuffer(s.ar, 0, s.a0);
      cpz.setBindGroup(0, s.kg[sc.flip]);
      cpz.dispatchWorkgroups(Math.ceil(s.k / 64));
    }
    cpz.end();
    const views = targets.views;
    const isCutout = !!sc.cutout;
    const isBgOnly = !!sc.noWorld;
    const tsWrites = sc.gpuTimer.begin();
    const real = en.beginRenderPass({
      ...(tsWrites ? { timestampWrites: tsWrites.first } : {}),
      colorAttachments: [
        {
          view: views.ms,
          resolveTarget: views.hdr,
          loadOp: "clear",
          storeOp: "discard",
          clearValue: isCutout ? [0, 0, 0, 0] : [0, 0, 0, 1],
        },
      ],
      depthStencilAttachment: {
        view: views.dep,
        depthLoadOp: "clear",
        depthStoreOp: "store",
        depthClearValue: 1,
      },
    });
    // The first frame is behind the loading message. What it would draw is shown to the card bit by bit instead.
    const rehearsal =
      clk.fr === 1 && !isCutout && !isBgOnly ? rehearse(dev) : undefined;
    const p = rehearsal?.pass ?? real;
    const fpShow = clamp(Math.max(diver.inf, diver.def), 0, 1);
    let ventPos = diver.vent;
    const drawFP = !settings.third && zoomed < 0.35 && fpShow > 0.05;
    if (drawFP) {
      // Unified first-person grip model: placed low, left of the middle, in camera space (+x right, +y up, +z forward).
      // Inflate holds low (thumb on coral side button); deflate rises clearly higher and closer
      // while the thumb pivots up onto the top white deflate button and bubbles vent from the nozzle.
      const lift = -0.155 + (1 - fpShow) * -0.35 + diver.def * 0.085;
      const rightOff = -0.1 + diver.def * 0.01; // just right of the map on the screen
      const fwdOff = 0.365 - diver.def * 0.01;
      const fpOrigin = add(add(add(e, Rt, rightOff), U, lift), F, fwdOff);
      // Strictly orthonormal camera-relative basis (zero skew) showing thumb side, 4 curled fingers,
      // both smooth buttons, cuff + per-pixel coral stripe, and ribbed hose exiting below the fist.
      const tiltX = -0.18 - diver.def * 0.12;
      const fY = norm(add(add(U, Rt, tiltX), F, 0.28 + diver.def * 0.1));
      const fZ = norm(add(F, fY, -dot(F, fY)));
      const fX = norm(cross(fY, fZ));
      const fpOut = new Float32Array(16 * 16);
      fpOut.set([...fX, 0, ...fY, 0, ...fZ, 0, ...fpOrigin, 1], 16);
      // Copy player's colour slots (slot 14), force closed-fist visible (z=1), pass deflate (w=diver.def).
      fpOut.set(diver.out.subarray(14 * 16, 15 * 16), 14 * 16);
      fpOut[14 * 16 + 6] = 1;
      fpOut[14 * 16 + 7] = diver.def;
      dev.queue.writeBuffer(fpbn, 0, fpOut);
      // Emit deflate bubbles directly from the raised top white exhaust nozzle.
      ventPos = add(add(fpOrigin, fY, 0.078), fZ, 0.008);
    }
    const speed = hypot3(me.v[0], me.v[1], me.v[2]);
    const effort = held ? 0 : clamp((me.kick ? 0.85 : 0) + speed * 0.65, 0, 1);
    const breath = sc.sound.step(dt, effort, diver.inf, diver.def);
    const b0m = buddies[0]?.d.mouth ?? [0, -100, 0];
    const b1m = buddies[1]?.d.mouth ?? [0, -100, 0];
    const b0Age = (t + 1.3) % 5.0;
    const b1Age = (t + 3.7) % 5.0;
    dev.queue.writeBuffer(
      ventBuf,
      0,
      new Float32Array([
        ventPos[0],
        ventPos[1],
        ventPos[2],
        clamp(diver.def, 0, 1),
        breath.ages[0],
        breath.ages[1],
        0,
        0,
        b0m[0],
        b0m[1],
        b0m[2],
        b0Age,
        b1m[0],
        b1m[1],
        b1m[2],
        b1Age,
      ]),
    );
    // A wreck or slope site's ground is drawn whole, but for the far sheet, which the seabed tiles replace.
    const drawGround = () => {
      p.setVertexBuffer(0, tv);
      p.setIndexBuffer(ti, "uint32");
      p.drawIndexed(T.sheet.first);
      const after = T.sheet.first + T.sheet.count;
      p.drawIndexed(T.I.length - after, 1, after);
    };
    if (!isCutout) {
      // Its depth goes down before anything, so that what it hides, of the growth and of itself, is not shaded.
      if (pDepth) {
        p.setPipeline(pDepth);
        p.setBindGroup(0, bind.bDepth!);
        drawGround();
      }
      corals.draw(p);
      sc.vegetation.draw(p);
      sc.shag?.draw(p, e, F, sight(settings), qState.growthFar);
      if (!isBgOnly) {
        // the diver is behind the lens, and must not stand in its way
        if (settings.third && zoomed < 0.35) {
          p.setPipeline(pD);
          p.setBindGroup(0, bind.bD);
          p.setVertexBuffer(0, dvb);
          p.draw(dm.fpViewAt);
        } else if (drawFP) {
          // First-person view: dedicated lower-left gloved hand, slim inflator and small ribbed hose.
          p.setPipeline(pD);
          p.setBindGroup(0, bind.bFP);
          p.setVertexBuffer(0, dvb);
          p.draw(dm.fpViewEnd - dm.fpViewAt, 1, dm.fpViewAt);
        }
        p.setPipeline(pD);
        p.setVertexBuffer(0, dvb);
        for (const [i, x] of bind.bX.entries()) {
          if (len(sub(buddies[i].p as number[], from)) < 2.1) continue;
          p.setBindGroup(0, x);
          p.draw(dm.torchAt);
        }
      }
    }
    // Fish, then the animals that move in other ways.
    let drawing: GPURenderPipeline | undefined;
    const use = ({ motion, supple }: Fish) => {
      const next = motion ? pA! : supple ? pSupple! : pF;
      if (next !== drawing) p.setPipeline((drawing = next));
    };
    if (!isBgOnly) {
      for (const q of groups) {
        if (isCutout && !q.l.some((f) => f.b === "show")) continue;
        const passes: [number, GPUBindGroup, number][] = [
          [q.nh, q.gh!, 0],
          [q.nl, q.gl!, 1],
        ];
        for (const [n, g, k] of passes)
          if (n) {
            use(q.F);
            p.setBindGroup(0, g);
            p.setVertexBuffer(0, FB[q.F.id][k].b);
            p.draw(FB[q.F.id][k].n, n);
          }
      }
      if (!isCutout) {
        for (const s of schools)
          for (const k of [0, 1]) {
            const vk = qState.schoolLoOnly ? 1 : k;
            use(s.fish);
            p.setBindGroup(0, s.rg[sc.flip][k]);
            p.setVertexBuffer(0, FB[s.fish.id][vk].b);
            p.drawIndirect(s.ar, k * 16);
          }
        sc.macro.draw(p);
      }
    }
    if (!isCutout) {
      // The rock is drawn after everything that stands in front of it: its pixels are by far the dearest to shade,
      // and those already covered fail the depth test first.
      p.setPipeline(pT);
      p.setBindGroup(0, bind.bT);
      if (reef) reef.draw(p);
      else {
        p.setVertexBuffer(1, th!);
        if (coat) p.setVertexBuffer(2, coat);
        drawGround();
        p.setPipeline(pSea!);
      }
      seabed.draw(p);
      if (
        sc.macroRock?.rock.hasMesh &&
        sc.macroRock.pipe &&
        sc.macroRock.bind &&
        sc.macroRock.v &&
        sc.macroRock.i
      ) {
        const mr = sc.macroRock;
        p.setPipeline(mr.pipe!);
        p.setBindGroup(0, mr.bind!);
        p.setVertexBuffer(0, mr.v!);
        if (mr.h) p.setVertexBuffer(1, mr.h);
        if (mr.coat) p.setVertexBuffer(2, mr.coat);
        p.setIndexBuffer(mr.i!, "uint32");
        p.drawIndexed(mr.rock.I.length);
      }
      sc.macro.drawShade(p);
      p.setPipeline(pS);
      p.setBindGroup(0, bind.bS);
      p.draw(3);
      if (!isBgOnly) {
        p.setPipeline(pN);
        p.setBindGroup(0, bind.bN);
        // no bubbles across the lens: 90 are two alternating diver breaths (45 each), 30 are the BCD deflate vent
        // and the marine snow goes with them: so near the lens it would break up into dots
        p.draw(
          4,
          zoomed
            ? Math.round(2600 * (1 - zoomed))
            : SNOW_COUNT + (sc.finish ? DUST_COUNT : 0),
        );
      }
    }
    real.end();
    if (!isCutout) {
      mag.probe(en, {
        depth: views.dep,
        W,
        H,
        camera: { eye: [...e], F, tn },
        asp,
        diver: cam.p,
        sight: SF,
        third: settings.third,
        subjects: () =>
          // every one that is here: seen from behind the diver, the smallest are too far off to be drawn yet
          sc.macro.animals
            .filter((a) => a.here !== false && !a.show)
            .map(subjectOf),
        distance: smp,
        now: t,
      });
    }
    const soft = isCutout
      ? views.hdr
      : mag.lens(en, views.hdr, views.dep, W, H);
    if (sc.finish)
      sc.finish.encode(
        en,
        soft,
        views.dep,
        W,
        H,
        sc.ctx.getCurrentTexture().createView(),
        tsWrites?.last,
      );
    else {
      const o = en.beginRenderPass({
        ...(tsWrites ? { timestampWrites: tsWrites.last } : {}),
        colorAttachments: [
          {
            view: sc.ctx.getCurrentTexture().createView(),
            loadOp: "clear",
            storeOp: "store",
            ...(isCutout ? { clearValue: [0, 0, 0, 0] } : {}),
          },
        ],
      });
      o.setPipeline(isCutout && sc.pCutout ? sc.pCutout : pP);
      o.setBindGroup(
        0,
        isCutout && sc.pCutout
          ? sc.post(views.hdr, views.dep)
          : soft === views.hdr
            ? targets.bP
            : sc.post(soft, views.dep),
      );
      o.draw(3);
      o.end();
    }
    sc.gpuTimer.resolve(en);
    dev.queue.submit([en.finish()]);
    mag.submitted();

    if (sc.hud && sc.macroRock) {
      const hide =
        sc.macroRock.species.length === 0 ||
        sc.pop.sq !== "" ||
        !!sc.growth.corals.specimen ||
        !!sc.vegetation.specimen ||
        sc.macro.animals.some((a) => a.show);
      const mp = sc.macroRock.rock.marker;
      const dist = len(sub(mp, e));
      // Easy to notice from the start, fading smoothly as the diver arrives (3.2 m -> 1.3 m).
      const fade = hide ? 0 : clamp((dist - 1.3) / 1.9, 0, 1) * (1 - zoomed);
      // Clip-space projection using the same VP matrix uploaded to gd.
      const cx = gd[0] * mp[0] + gd[4] * mp[1] + gd[8] * mp[2] + gd[12];
      const cy = gd[1] * mp[0] + gd[5] * mp[1] + gd[9] * mp[2] + gd[13];
      const cw = gd[3] * mp[0] + gd[7] * mp[1] + gd[11] * mp[2] + gd[15];
      if (fade > 0.005) {
        const boxW = sc.stage.canvas.clientWidth || W,
          boxH = sc.stage.canvas.clientHeight || H;
        // If behind the camera, push the marker gently to the bottom edge so it stays easy to find.
        let nx = cw > 0.1 ? cx / cw : cx >= 0 ? 0.5 : -0.5;
        let ny = cw > 0.1 ? cy / cw : -1;
        // Keep softly inside the viewport edges with a small margin.
        const edge = 0.88;
        nx = clamp(nx, -edge, edge);
        ny = clamp(ny, -edge, edge);
        sc.hud.macroMarker(
          (nx * 0.5 + 0.5) * boxW,
          (0.5 - ny * 0.5) * boxH,
          fade,
        );
      } else sc.hud.macroMarker(0, 0, 0);
    }

    if (!waiting && (labT += dt) > 0.12) {
      identify.update(F, labT, view.eye, zoom);
      sc.hud?.magnified(mag.open);
      hint();
      sc.hud?.turnBack(shore ? "shallows" : outside ? "edge" : null);
      labT = 0;
      sc.hud?.readouts(
        -cam.p[1],
        clk.start,
        cam.yaw,
        cam.p[0],
        cam.p[2],
        sc.currentState,
      );
    }
    if (clk.fr === 2) {
      sc.stage.hideMessage();
      window.__ready = 1;
    }
    return rehearsal;
  }
  return frame;
}
