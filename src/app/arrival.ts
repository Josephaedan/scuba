// The start of a dive that something else leads up to, such as the loading screen. The diver waits at the start,
// unseen, and is told of frame by frame, so that what is shown until then can end at the very same picture.

/** One frame of the waiting diver, in the site's metres. */
export interface DiverView {
  /** The diver's sixteen matrices, as the diver's shader takes them. Reused from frame to frame. */
  bones: Float32Array;
  /** Where the diver is. */
  at: readonly number[];
  /** The view the dive starts with: the eye, the way it looks, and half the height it sees at one metre. */
  eye: readonly number[];
  ahead: readonly number[];
  span: number;
}

export interface Intro {
  /** The dive is taken to be on show once this settles. */
  until: Promise<unknown>;
  /** Called once, with the diver's mesh: 15 numbers a vertex, as pipelines.ts lays them out. */
  mesh(vertices: Float32Array): void;
  frame(view: DiverView): void;
}

export interface Arrival {
  /** True while the diver waits. */
  readonly active: boolean;
  frame(view: DiverView): void;
}

/** `box` is the dive's part of the page. Its display comes in when the diver no longer waits. */
export function createArrival(
  intro: Intro,
  box: HTMLElement,
  mesh: { v: Float32Array; fpViewAt: number },
): Arrival {
  let active = true;
  const end = () => {
    active = false;
    box.classList.remove("arriving");
  };
  box.classList.add("arriving");
  intro.until.then(end, end);
  // The vertices after these are the hand of the first person view.
  intro.mesh(mesh.v.slice(0, mesh.fpViewAt * 15));
  return {
    get active() {
      return active;
    },
    frame: (view) => intro.frame(view),
  };
}
