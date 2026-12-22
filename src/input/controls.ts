// Controls: keys, mouse and touch look, pointer lock and full screen, and the sea sound.
import { clamp } from "../maths/util";
import { toggleInterface, type Settings } from "../ui/hud";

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
  cv: HTMLCanvasElement;
  /** Set true while two fingers are down, so the swimmer kicks. */
  input: { two: boolean };
  /** The frame clock: `t` stamps key taps. */
  clock: { t: number };
}

/** Wires every control. Keys, look and clicks update the shared objects it was given. */
export function bindControls(o: ControlBinding): void {
  const { cam, K, tap, ob, settings, cv, input, clock } = o;
  addEventListener("keydown", (e) => {
    if (
      (e.target as HTMLElement).tagName === "INPUT" &&
      e.code.startsWith("Arrow")
    )
      return;
    if (e.code === "Space" && (e.target as HTMLElement).tagName !== "BUTTON")
      e.preventDefault();
    if (
      e.ctrlKey &&
      (document.pointerLockElement || document.fullscreenElement)
    )
      e.preventDefault();
    if (e.repeat) return;
    K[e.code] = 1;
    tap[e.code] = clock.t;
    if (e.code === "KeyT") settings.torch = 1 - settings.torch;
    if (e.code === "KeyV") o.setView(!settings.third);
    if (e.code === "KeyH") toggleInterface();
    if (e.code === "KeyM") sound();
  });
  addEventListener("keyup", (e) => (K[e.code] = 0));
  addEventListener("blur", () => {
    for (const k in K) K[k] = 0;
  });

  // Ctrl is "descend", and a browser closes the tab on Ctrl+W. Full screen with the keyboard captured prevents that.
  const look = (x: number, y: number): void => {
    if (K.KeyR && settings.third) {
      ob[0] += x * 0.0035;
      ob[1] = clamp(ob[1] - y * 0.0035, -1.2, 1.2);
    } else {
      cam.yaw += x * 0.0016;
      cam.pit = clamp(cam.pit - y * 0.0016, -1, 1);
    }
  };
  const pts = new Map<number, PointerEvent>();
  cv.addEventListener("pointerdown", (e) => {
    pts.set(e.pointerId, e);
    cv.setPointerCapture(e.pointerId);
    input.two = pts.size > 1;
    (document.activeElement as HTMLElement | null)?.blur();
  });
  cv.addEventListener("click", (e) => {
    if (e.pointerType === "mouse" && !document.pointerLockElement) dive();
  });
  // Pointer lock is requested first, then full screen.
  async function dive(): Promise<void> {
    const lk = () => Promise.resolve(cv.requestPointerLock()).catch(() => {});
    lk();
    try {
      if (!document.fullscreenElement)
        await document.documentElement.requestFullscreen();
      await navigator.keyboard?.lock?.([
        "KeyW",
        "KeyA",
        "KeyS",
        "KeyD",
        "KeyT",
        "KeyR",
        "KeyV",
        "KeyM",
        "KeyH",
        "Space",
        "ControlLeft",
        "ControlRight",
      ]);
    } catch {
      // Full screen or keyboard lock may be refused. The dive still works without them.
    }
    if (!document.pointerLockElement) lk();
  }
  addEventListener("beforeunload", (e) => {
    if (K.ControlLeft || K.ControlRight) {
      e.preventDefault();
      e.returnValue = "";
      for (const k in K) K[k] = 0;
    }
  });
  for (const n of ["pointerup", "pointercancel"])
    cv.addEventListener(n, (e) => {
      pts.delete((e as PointerEvent).pointerId);
      input.two = pts.size > 1;
    });
  cv.addEventListener("pointermove", (e) => {
    if (document.pointerLockElement === cv) look(e.movementX, e.movementY);
    else if (pts.has(e.pointerId)) {
      const p0 = pts.get(e.pointerId) as PointerEvent;
      look((e.clientX - p0.clientX) * 1.6, (e.clientY - p0.clientY) * 1.6);
      pts.set(e.pointerId, e);
    }
  });

  // Sea sound: filtered noise, breathing in and out, with a rush of exhaled bubbles. M toggles it.
  let ac: AudioContext | undefined;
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
