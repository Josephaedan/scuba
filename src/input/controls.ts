// Controls: keys, mouse and touch look, pointer lock and full screen, and the sea sound.
import { clamp } from "../maths/util";
import type { Settings } from "../ui/hud";
import type { Stage } from "../ui/stage";

export interface Camera {
  p: number[];
  yaw: number;
  pit: number;
  v: number[];
}

export type Keys = Record<string, number>;

export interface ControlBinding {
  cam: Camera;
  K: Keys;
  tap: Record<string, number>;
  ob: number[];
  settings: Settings;
  setView: (v: boolean) => void;
  /** Hides or shows the display. */
  toggleDisplay: () => void;
  /** Opens or closes the magnified view. */
  magnify: () => void;
  /** Turns the mouse's movement into a look round the magnified patch. False when it is not magnified. */
  magnifiedLook: (x: number, y: number) => boolean;
  stage: Stage;
  /** Aborting it removes every listener, closes the sound and leaves pointer lock and full screen. */
  signal: AbortSignal;
  /** Set true while two fingers are down, so the swimmer kicks. */
  input: { two: boolean };
  /** The frame clock: `t` stamps key taps. */
  clock: { t: number };
}

const LOCKED_KEYS = [
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyT",
  "KeyR",
  "KeyV",
  "KeyM",
  "KeyH",
  "KeyE",
  "Space",
  "ControlLeft",
  "ControlRight",
];

/** The dive the keyboard drives: the one started or clicked most recently. A page can hold several. */
let keyOwner: AbortSignal | null = null;

/** True if the target takes typing, so the keys are not the diver's. */
const takesText = (t: HTMLElement): boolean =>
  t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName);

/** Wires every control. Keys, look and clicks update the shared objects it was given. */
export function bindControls(o: ControlBinding): void {
  const { cam, K, tap, ob, settings, input, clock, signal } = o;
  const { canvas: cv, outer, root } = o.stage;
  const opts = { signal };
  const release = () => {
    for (const k in K) K[k] = 0;
  };
  keyOwner = signal;
  // Until the diver has clicked or focused this dive, the keys are still the host page's too.
  let engaged = root.activeElement !== null;
  /** True for an element the dive sits in, such as a focusable wrapper that a click on the dive focuses. */
  const holdsDive = (t: EventTarget): boolean => {
    for (
      let n: Node | null = outer;
      n;
      n = n instanceof ShadowRoot ? n.host : n.parentNode
    )
      if (n === t) return true;
    return false;
  };
  const follow = (e: Event): void => {
    const path = e.composedPath();
    if (path.includes(outer)) {
      keyOwner = signal;
      engaged = true;
    } else if (e.type === "pointerdown" || !holdsDive(path[0])) {
      engaged = false;
      if (keyOwner === signal) {
        keyOwner = null;
        release();
      }
    }
  };
  for (const n of ["pointerdown", "focusin"] as const)
    document.addEventListener(n, follow, { capture: true, signal });
  // A closed shadow tree hides the dive from the document, so it is told here too, after the document.
  for (const n of ["pointerdown", "focusin"] as const)
    outer.addEventListener(
      n,
      () => {
        keyOwner = signal;
        engaged = true;
      },
      { signal },
    );
  const keydown = (e: KeyboardEvent): void => {
    if (keyOwner !== signal) return;
    // Events from inside the shadow tree are retargeted at the window, so ask for the real target.
    const path = e.composedPath(),
      target = path[0] as HTMLElement;
    const tag = target.tagName;
    // Before then, only keys pressed with nothing focused drive the dive, and the page keeps what they do.
    if (
      !engaged &&
      target !== document.body &&
      target !== document.documentElement
    )
      return;
    if (!path.includes(outer) && takesText(target)) return; // typing in the host page
    if (tag === "INPUT" && e.code.startsWith("Arrow")) return;
    if (engaged && e.code === "Space" && tag !== "BUTTON") e.preventDefault();
    if (
      e.ctrlKey &&
      (root.pointerLockElement === cv || outer.matches(":fullscreen"))
    )
      e.preventDefault();
    if (e.repeat) return;
    K[e.code] = 1;
    tap[e.code] = clock.t;
    if (e.code === "KeyT") settings.torch = 1 - settings.torch;
    if (e.code === "KeyV") o.setView(!settings.third);
    if (e.code === "KeyH") o.toggleDisplay();
    if (e.code === "KeyM") sound();
    if (e.code === "KeyE") o.magnify();
  };
  addEventListener("keydown", keydown, opts);
  addEventListener("keyup", (e) => (K[e.code] = 0), opts);
  addEventListener("blur", release, opts);

  // Ctrl is "descend", and a browser closes the tab on Ctrl+W. Full screen with the keyboard captured prevents that.
  const look = (x: number, y: number): void => {
    if (o.magnifiedLook(x, y)) return;
    if (K.KeyR && settings.third) {
      ob[0] += x * 0.0035;
      ob[1] = clamp(ob[1] - y * 0.0035, -1.2, 1.2);
    } else {
      cam.yaw += x * 0.0016;
      cam.pit = clamp(cam.pit - y * 0.0016, -1, 1);
    }
  };
  const pts = new Map<number, PointerEvent>();
  cv.addEventListener(
    "pointerdown",
    (e) => {
      pts.set(e.pointerId, e);
      cv.setPointerCapture(e.pointerId);
      input.two = pts.size > 1;
      // A focused control would take the next Space or arrow key.
      for (const a of [root.activeElement, document.activeElement])
        if (a instanceof HTMLElement) a.blur();
    },
    opts,
  );
  cv.addEventListener(
    "click",
    (e) => {
      if (e.pointerType === "mouse" && !root.pointerLockElement) dive();
    },
    opts,
  );
  // Pointer lock is requested first, then full screen.
  async function dive(): Promise<void> {
    const lk = () => Promise.resolve(cv.requestPointerLock()).catch(() => {});
    lk();
    try {
      if (!outer.matches(":fullscreen")) await outer.requestFullscreen();
      if (!signal.aborted) await navigator.keyboard?.lock?.(LOCKED_KEYS);
    } catch {
      // Full screen or keyboard lock may be refused. The dive still works without them.
    }
    if (signal.aborted) leave();
    else if (!root.pointerLockElement) lk();
  }
  /** Leaves full screen and lets go of the mouse and keyboard, if this dive holds them. */
  function leave(): void {
    if (root.pointerLockElement === cv) document.exitPointerLock();
    if (outer.matches(":fullscreen")) {
      navigator.keyboard?.unlock?.();
      document.exitFullscreen().catch(() => {});
    }
  }
  addEventListener(
    "beforeunload",
    (e) => {
      if (K.ControlLeft || K.ControlRight) {
        e.preventDefault();
        e.returnValue = "";
        release();
      }
    },
    opts,
  );
  for (const n of ["pointerup", "pointercancel"] as const)
    cv.addEventListener(
      n,
      (e) => {
        pts.delete(e.pointerId);
        input.two = pts.size > 1;
      },
      opts,
    );
  cv.addEventListener(
    "pointermove",
    (e) => {
      if (root.pointerLockElement === cv) look(e.movementX, e.movementY);
      else if (pts.has(e.pointerId)) {
        const p0 = pts.get(e.pointerId) as PointerEvent;
        look((e.clientX - p0.clientX) * 1.6, (e.clientY - p0.clientY) * 1.6);
        pts.set(e.pointerId, e);
      }
    },
    opts,
  );

  // Sea sound: filtered noise, breathing in and out, with a rush of exhaled bubbles. M toggles it.
  let ac: AudioContext | undefined;
  signal.addEventListener("abort", () => {
    leave();
    ac?.close();
    if (keyOwner === signal) keyOwner = null;
  });
  function sound(): void {
    if (ac) {
      ac.state === "running" ? ac.suspend() : ac.resume();
      return;
    }
    ac = new AudioContext();
    const n = ac.createBuffer(1, ac.sampleRate * 5, ac.sampleRate),
      d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      const t = i / ac.sampleRate,
        inh = t < 1.5 ? Math.sin((t / 1.5) * Math.PI) * 0.5 : 0,
        ex =
          t > 2 && t < 4.6
            ? Math.sin(((t - 2) / 2.6) * Math.PI) *
              (0.5 + 0.5 * Math.sin(t * 70 + 3 * Math.sin(t * 23)))
            : 0;
      d[i] = (Math.random() * 2 - 1) * (inh + ex);
    }
    const s = ac.createBufferSource(),
      f = ac.createBiquadFilter(),
      q = ac.createGain();
    s.buffer = n;
    s.loop = true;
    f.type = "bandpass";
    f.frequency.value = 650;
    f.Q.value = 0.7;
    q.gain.value = 0.16;
    s.connect(f).connect(q).connect(ac.destination);
    s.start();
  }
}
