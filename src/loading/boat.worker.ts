// Runs the loading screen's boat away from the page, which stands still while the reef is built.
import type { DiverView } from "../app/arrival";
import type { TimeSlot } from "../species/schema";
import { createBoatScene, type BoatScene } from "./boat-scene";

export type ToBoat =
  | {
      type: "start";
      canvas: OffscreenCanvas;
      slot: TimeSlot;
      blue: boolean;
      width: number;
      height: number;
      /** Draws one picture and no more, for people who asked for less motion. */
      still: boolean;
    }
  | { type: "size"; width: number; height: number }
  | { type: "sink" }
  /** The diver to go down to, and how they are now. */
  | { type: "diver"; vertices: Float32Array }
  | { type: "pose"; view: DiverView };
/** "cannot" means there is nothing to see. "drawn" is sent once, "down" when the way down is over. */
export type FromBoat = "drawn" | "cannot" | "down";

const page = self as unknown as {
  postMessage(m: FromBoat): void;
  onmessage: ((e: MessageEvent<ToBoat>) => void) | null;
};

let scene: BoatScene | null = null;
let still = false;
let size = { width: 1, height: 1 };
/** Slow computers and phones draw fewer pixels. */
let scale = 1;
let last = 0;
let slow = 0;
let told = false;

function fit(): void {
  scene?.resize(size.width * scale, size.height * scale);
}

function frame(now: number): void {
  if (!scene) return;
  const ms = now - last;
  last = now;
  // A long stop, such as a hidden tab, must not make the boat jump.
  scene.step(Math.min(ms, 50) / 1000);
  // It goes on after the end, as the page fades to the dive.
  if (scene.done && !told) {
    told = true;
    page.postMessage("down");
  }
  slow = ms > 24 && ms < 200 ? slow + 1 : Math.max(0, slow - 1);
  if (slow > 12 && scale > 0.4) {
    slow = 0;
    scale *= 0.7;
    fit();
  }
  requestAnimationFrame(frame);
}

page.onmessage = ({ data }) => {
  if (data.type === "start") {
    ({ still } = data);
    size = data;
    try {
      scene = createBoatScene(data.canvas, data.slot, data.blue);
    } catch (e) {
      console.warn("The loading screen cannot be drawn:", e);
    }
    if (!scene) return page.postMessage("cannot");
    fit();
    scene.step(0);
    page.postMessage("drawn");
    if (still) return;
    last = performance.now();
    requestAnimationFrame(frame);
  } else if (data.type === "size") {
    size = data;
    fit();
    if (still) scene?.step(0);
  } else if (data.type === "diver") scene?.diver(data.vertices);
  else if (data.type === "pose") scene?.pose(data.view);
  else if (still || !scene) page.postMessage("down");
  else scene.sink();
};
