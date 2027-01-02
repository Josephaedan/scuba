// The public interface: put a dive in an element, load a site, start it, listen to it and close it.
// Nothing here depends on a web framework.
import { createArrival, type DiverView, type Intro } from "./arrival";
import { parseSite, SiteError, type Site } from "../config/parse";
import { bindControls } from "../input/controls";
import { openGpu, type Gpu } from "../render/gpu";
import type { Rehearsal } from "../render/rehearse";
import { trackResources } from "../render/resources";
import { createStage, type Stage } from "../ui/stage";
import { createFrame } from "./frame";
import { claimHooks, dropHooks } from "./hooks";
import { startGroundwork } from "./groundwork";
import { buildScene, startScene, type BuildOptions } from "./run";
import type { Scene } from "./scene";
import type { DiveBundle } from "../species/bundle";
import type { Notice } from "./run";

export type { DiveBundle, Notice, Site };

import type { TimeSlot } from "../growth/zoo";
import { CLARITY } from "../lighting/sight";
import { clearestMonth, resolveVisibility } from "../lighting/slots";
import {
  checkQualityMode,
  type QualityLevel,
  type QualityMode,
} from "./quality";
export type { DiverView, Intro, QualityLevel, QualityMode, TimeSlot };

export interface DiveOptions {
  /** The built-in display. "hidden" starts hidden and H shows it; "off" never builds it. Default "shown". */
  display?: BuildOptions["display"];
  /** 1 (January) to 12. Default: the month with the clearest water at the site, or 2 if that is not known. */
  month?: number;
  /** Default "afternoon". */
  timeSlot?: TimeSlot;
  /** Rendering quality mode: "auto" (default) or a fixed level ("low", "medium", "high", "full"). */
  quality?: QualityMode;
  /** Default "third". */
  view?: "first" | "third";
  /** How far the view reaches, in metres. Default 22. */
  visibility?: number;
  /** Default true. */
  torch?: boolean;
  /** A starting camera in place of the site's start point. */
  camera?: BuildOptions["camera"];
  /** One species to show alone, or "all". Part of a name works. */
  fish?: string;
  /** One soft coral or sea fan to show alone, by name or id. */
  coral?: string;
  /** One plant, kelp, algae, or seagrass species to show alone, by name or id. */
  plant?: string;
  /** Draws the ground as ship plating, to look at that material. */
  plating?: boolean;
  /** Leaves out the wildlife's month and time of day: every animal is out and swims as by day. */
  unscheduled?: boolean;
  /** How the animals are drawn: "graphic" (default), clear strips of colour, or "natural", photographic hides. */
  animals?: BuildOptions["animals"];
  /** The daylight: "sunlit" (default), or "prototype", as the original had it. For tests. */
  light?: BuildOptions["light"];
  /** Enables or disables ocean currents and surge. Default true. */
  currents?: boolean;
  /** Where the simulation clock starts, in seconds. Default 0. */
  time?: number;
  /** Which dive number rotates the macro rock's species selection. Default 0 (deterministic). */
  dive?: number;
  /** Recording-only mode: draws only the ?fish= animal on a transparent background. */
  cutout?: boolean;
  /** Recording-only mode: draws the site background with no animals or divers. */
  noWorld?: boolean;
}

export type DiveErrorCode =
  /** The browser cannot run WebGPU. */
  | "no-webgpu"
  /** The site configuration is wrong. The message names the field. */
  | "invalid-site"
  /** load() was not given { site, entries }. */
  | "invalid-bundle"
  /** The graphics device was lost. Load again to continue. */
  | "device-lost"
  /** load() was called after close(). */
  | "closed"
  /** Anything else that stopped the dive. */
  | "failed";

export class DiveError extends Error {
  override name = "DiveError";
  constructor(
    readonly code: DiveErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export interface DiveEvents {
  /** A species identified for the first time in this dive. */
  species: { name: string; scientificName: string };
  /** A landmark seen for the first time in this dive. */
  landmark: { id: string; name: string; approximate: boolean };
  /** Metres below the surface, to 0.1. Sent when it changes, at most twice a second. */
  depth: { depth: number };
  timeSlot: { timeSlot: TimeSlot };
  /** Sent when the magnified view opens or closes. */
  magnified: { magnified: boolean };
  /** Sent when the quality mode or active quality level changes. */
  quality: { mode: QualityMode; level: QualityLevel };
  /**
   * Something in the bundle the dive could not use as listed, such as an invalid species entry. Sent by load(),
   * once for each, before it resolves, whether or not the display is on. The dive runs without it.
   */
  notice: Notice;
  /** The loaded dive is over. "replaced" means load() was called again. */
  ended: { reason: "closed" | "replaced" | "device-lost" | "failed" };
  /** Why a loaded dive failed, sent after its "ended". Failures during load() reject it instead. */
  error: { error: DiveError };
}

export interface Dive {
  /**
   * Checks a bundle (a site and the species entries it lists) and builds it, in place of any site loaded before.
   * Resolves to the site with its defaults filled in, or to null if a later load() or close() took over.
   * Rejects with a DiveError, after showing the reason in the element.
   */
  load(bundle: DiveBundle): Promise<Site | null>;
  /**
   * Starts the dive that load() built. Throws if none is loaded. With `intro`, the diver waits at the
   * start until the intro is over, and the intro is told how they look, so that it can lead up to that view.
   */
  start(options?: { intro?: Intro }): void;
  /** 1 (January) to 12. The setters do nothing after close(). */
  setMonth(month: number): void;
  setTimeSlot(timeSlot: TimeSlot): void;
  setQuality(mode: QualityMode): void;
  /**
   * Opens or closes the magnified view, as E does. It opens a few frames later, and only when the dive is running
   * and there is something near enough to look at: listen for "magnified".
   */
  setMagnified(on: boolean): void;
  readonly magnified: boolean;
  readonly month: number;
  readonly timeSlot: TimeSlot;
  readonly quality: QualityMode;
  readonly qualityLevel: QualityLevel;
  /** Listens for one kind of event. Returns a function that stops listening. */
  on<K extends keyof DiveEvents>(
    type: K,
    listener: (event: DiveEvents[K]) => void,
  ): () => void;
  /** Ends the dive and releases everything it holds. It cannot be used again. Safe to call twice. */
  close(): void;
}

const DEPTH_INTERVAL_MS = 500;
const NO_WEBGPU =
  "This dive needs WebGPU. Open it in a current version of Chrome or Edge.";
const LOST = "The graphics device was lost. Reload to continue.";

function checkMonth(month: number): number {
  if (!Number.isInteger(month) || month < 1 || month > 12)
    throw new RangeError(`month must be 1 to 12, not ${month}`);
  return month;
}

const TIME_SLOTS: readonly TimeSlot[] = ["earlyMorning", "afternoon", "night"];

function checkTimeSlot(slot: TimeSlot): TimeSlot {
  if (!TIME_SLOTS.includes(slot))
    throw new RangeError(
      `timeSlot must be one of ${TIME_SLOTS.join(", ")}, not ${slot}`,
    );
  return slot;
}

/** A host that is not type checked may pass anything, such as a site on its own. */
function checkBundle(bundle: unknown): void {
  if (
    typeof bundle !== "object" ||
    bundle === null ||
    !("site" in bundle) ||
    !("entries" in bundle) ||
    !Array.isArray(bundle.entries)
  )
    throw new DiveError(
      "invalid-bundle",
      "A dive is loaded with { site, entries }, where entries is a list.",
    );
}

/** One load of one site, and everything it holds: its part of the page, listeners, device and frame loop. */
class Session {
  readonly stage: Stage;
  scene: Scene | null = null;
  released = false;
  lost = false;
  /** Ends the work being done for this load away from the page. */
  stopWork = () => {};
  private readonly abort = new AbortController();
  private raf = 0;
  private running = false;
  private freeGpu = () => {};

  constructor(element: HTMLElement) {
    this.stage = createStage(element);
    this.stage.showMessage("Building the reef…");
  }

  /** Takes ownership of the device, so that release() can give back all its memory. */
  own({ dev, ctx }: Gpu, onLost: () => void): void {
    const destroyAll = trackResources(dev);
    this.freeGpu = () => {
      destroyAll();
      ctx.unconfigure();
      dev.destroy();
    };
    // Any loss that release() did not cause, whatever reason the browser gives.
    dev.lost.then(() => {
      if (this.released) return;
      this.lost = true;
      onLost();
    });
  }

  /** Runs the frame loop. A frame that throws ends it, and is given to onFault. */
  start(
    afterFrame: (scene: Scene) => void,
    onFault: (e: unknown) => void,
    intro?: Intro,
  ): void {
    const scene = this.scene;
    if (!scene || this.running) return;
    this.running = true;
    bindControls({
      cam: scene.cam,
      K: scene.K,
      tap: scene.tap,
      ob: scene.ob,
      settings: scene.settings,
      input: scene.input,
      clock: scene.clock,
      stage: this.stage,
      signal: this.abort.signal,
      sound: scene.sound,
      onMute: () => scene.hud?.syncSound?.(),
      setView: (third) => {
        if (scene.hud) scene.hud.setView(third);
        else scene.settings.third = third;
      },
      toggleDisplay: () => scene.hud?.toggle(),
      magnify: () => scene.magnify.toggle(scene.clock.t),
      magnifiedLook: (x, y) => scene.magnify.open && scene.magnify.look(x, y),
    });
    const arrival =
      intro && scene.settings.third
        ? createArrival(intro, this.stage.box, scene.dm)
        : null;
    const frame = createFrame(scene, arrival);
    const tick = (now: number): void => {
      if (this.released) return;
      let rehearsal: Rehearsal | undefined;
      try {
        rehearsal = frame(now);
      } catch (e) {
        onFault(e);
        return;
      }
      if (rehearsal) {
        const next = () => {
          if (this.released) return;
          // the wait was no slow frame
          scene.clock.last = performance.now();
          this.raf = requestAnimationFrame(tick);
        };
        // a card that is lost meanwhile ends the dive by itself
        rehearsal.run(() => this.released).then(next, next);
        return;
      }
      // Asked for before the events, so that a listener that closes the dive cancels it.
      this.raf = requestAnimationFrame(tick);
      afterFrame(scene);
    };
    scene.clock.last = performance.now();
    this.raf = requestAnimationFrame(tick);
  }

  /** Gives back everything but the part of the page, which may still show why the dive stopped. */
  release(): void {
    if (this.released) return;
    this.released = true;
    this.stopWork();
    cancelAnimationFrame(this.raf);
    this.abort.abort();
    dropHooks(this);
    this.scene = null;
    this.freeGpu();
    this.freeGpu = () => {};
  }
}

/** Puts a dive in an element. The dive fills it, so the element needs a size. */
export function createDive(
  element: HTMLElement,
  options: DiveOptions = {},
): Dive {
  let month = checkMonth(options.month ?? 2);
  let monthChosen = options.month !== undefined;
  let timeSlot = checkTimeSlot(options.timeSlot ?? "afternoon");
  let qualityMode: QualityMode = checkQualityMode(options.quality ?? "auto");
  let qualityLevel: QualityLevel =
    qualityMode === "auto" ? "full" : qualityMode;
  // the diver is told of the magnified view once, however many sites are loaded
  const magnifyHint = { shown: false };
  let session: Session | null = null;
  let closed = false;
  let loads = 0;
  const listeners: {
    [K in keyof DiveEvents]: Set<(event: DiveEvents[K]) => void>;
  } = {
    species: new Set(),
    landmark: new Set(),
    depth: new Set(),
    timeSlot: new Set(),
    magnified: new Set(),
    quality: new Set(),
    notice: new Set(),
    ended: new Set(),
    error: new Set(),
  };

  /**
   * Calls each listener in turn. One removed by an earlier listener, as close() removes them all, is skipped, and
   * so is every one left once `current` says the event is out of date.
   */
  function emit<K extends keyof DiveEvents>(
    type: K,
    event: DiveEvents[K],
    current = () => true,
  ): void {
    for (const listener of [...listeners[type]]) {
      // The end of a dive is still told to everyone when one of them answers it by closing.
      const removed =
        !listeners[type].has(listener) && !(type === "ended" && closed);
      if (removed || !current()) continue;
      try {
        listener(event);
      } catch (e) {
        reportError(e); // a fault in the host's listener must not stop the dive
      }
    }
  }

  /** Takes the current load off the page. */
  function discard(reason: "closed" | "replaced"): void {
    const old = session;
    if (!old) return;
    session = null;
    const wasDiving = old.scene !== null;
    const wasMagnified = old.scene?.magnify.open;
    old.release();
    old.stage.remove();
    if (wasMagnified) emit("magnified", { magnified: false });
    if (wasDiving) emit("ended", { reason });
  }

  /** Ends a loaded dive that cannot go on, leaving the reason on the screen. */
  function fail(
    s: Session,
    reason: "device-lost" | "failed",
    error: DiveError,
  ): void {
    s.stage.showMessage(error.message);
    console.error(error.message);
    const wasMagnified = s.scene?.magnify.open;
    s.release();
    if (wasMagnified) emit("magnified", { magnified: false });
    // "ended" first: a listener to "error" may load again or close.
    emit("ended", { reason });
    emit("error", { error });
  }

  function lost(s: Session, error: DiveError): void {
    // A loss during loading is reported by load() itself.
    if (s.scene) fail(s, "device-lost", error);
  }

  function faulted(s: Session, e: unknown): void {
    const why = e instanceof Error ? e.message : String(e);
    fail(
      s,
      "failed",
      new DiveError("failed", "The dive stopped: " + why, { cause: e }),
    );
  }

  function toDiveError(e: unknown): DiveError {
    if (e instanceof DiveError) return e;
    const message = e instanceof Error ? e.message : String(e);
    return new DiveError(
      e instanceof SiteError ? "invalid-site" : "failed",
      message,
      { cause: e },
    );
  }

  /** Sends the events a frame produced. */
  function reporter(s: Session): (scene: Scene) => void {
    let species = 0,
      landmarks = 0,
      depthAt = -Infinity,
      depth = NaN,
      magnified = false;
    return (scene) => {
      // Timed when it is sent: a frame's own time is older by however long the frame took.
      const now = performance.now();
      const found = [...scene.identify.seen.values()].slice(species);
      species += found.length;
      const foundLandmarks = [...scene.identify.seenLandmarks.values()].slice(
        landmarks,
      );
      landmarks += foundLandmarks.length;
      const d = Math.round(-scene.cam.p[1] * 10) / 10;
      const due = now - depthAt >= DEPTH_INTERVAL_MS && d !== depth;
      if (due) {
        depth = d;
        depthAt = now;
      }
      const open = scene.magnify.open,
        turned = open !== magnified;
      magnified = open;
      // A listener may close the dive or load again, and then nothing more of this one is sent.
      const current = () => !s.released;
      if (turned) emit("magnified", { magnified: open }, current);
      for (const [name, scientificName] of found)
        emit("species", { name, scientificName }, current);
      for (const lm of foundLandmarks) emit("landmark", lm, current);
      if (due) emit("depth", { depth: d }, current);
    };
  }

  return {
    async load(bundle) {
      if (closed) throw new DiveError("closed", "This dive has been closed.");
      const mine = ++loads;
      discard("replaced");
      // A listener to "ended" may have loaded or closed in the meantime.
      if (mine !== loads || closed) return null;
      // Made before there is a dive: an error holds all that the functions it was made in can reach, for its stack,
      // and a page that keeps this one would keep the closed dive.
      const onLoss = new DiveError("device-lost", LOST);
      const s = new Session(element);
      if (options.cutout) {
        element.style.background = "transparent";
        s.stage.box.style.background = "transparent";
        s.stage.outer.style.background = "transparent";
      }
      session = s;
      const superseded = () => session !== s;
      try {
        if (!navigator.gpu) throw new DiveError("no-webgpu", NO_WEBGPU);
        checkBundle(bundle);
        const site = parseSite(bundle.site);
        if (!monthChosen) month = clearestMonth(site) + 1;
        const groundwork = startGroundwork({
          site,
          entries: bundle.entries,
          animals: options.animals ?? "graphic",
        });
        s.stopWork = groundwork.stop;
        const gpu = await openGpu(
          s.stage.canvas,
          options.cutout ? "premultiplied" : "opaque",
        );
        if (superseded()) {
          gpu?.dev.destroy();
          return null;
        }
        if (!gpu)
          throw new DiveError(
            "no-webgpu",
            "No WebGPU graphics adapter is available in this browser.",
          );
        s.own(gpu, () => lost(s, onLoss));
        // Lets the message paint before the build blocks the page.
        await new Promise((r) => setTimeout(r, 40));
        if (superseded()) return null;
        if (s.lost) throw new DiveError("device-lost", LOST);
        claimHooks(s);
        const visPinned = options.visibility !== undefined;
        const initialVis = visPinned
          ? options.visibility!
          : resolveVisibility(site, month - 1, timeSlot);
        // Pictures for the atlas are lit by a neutral light of their own.
        const light = options.cutout
          ? "prototype"
          : (options.light ?? "sunlit");
        const build: BuildOptions = {
          light,
          site,
          entries: bundle.entries,
          gpu,
          stage: s.stage,
          settings: {
            torch: options.torch === false ? 0 : 1,
            visR: initialVis,
            clarity: light === "sunlit" ? CLARITY : 1,
            visPinned,
            month: month - 1,
            timeSlot,
            quality: qualityMode,
            currents: options.currents !== false,
            third: options.view !== "first" && !options.fish,
          },
          display: options.display ?? "shown",
          camera: options.camera,
          fish: options.fish ?? "",
          coral: options.coral ?? "",
          plant: options.plant ?? "",
          plating: options.plating ?? false,
          unscheduled: options.unscheduled ?? false,
          animals: options.animals ?? "graphic",
          currentsEnabled: options.currents !== false,
          time: options.time ?? 0,
          dive: options.dive ?? 0,
          cutout: options.cutout ?? false,
          noWorld: options.noWorld ?? false,
          magnifyHint,
          onMonth: (m) => {
            month = m + 1;
            monthChosen = true;
          },
          onTimeSlot: (next) => {
            if (closed || next === timeSlot) return;
            timeSlot = next;
            emit("timeSlot", { timeSlot }, () => timeSlot === next);
          },
          onQuality: (nextMode, nextLevel) => {
            if (closed) return;
            if (nextMode === qualityMode && nextLevel === qualityLevel) return;
            qualityMode = nextMode;
            qualityLevel = nextLevel;
            emit(
              "quality",
              { mode: qualityMode, level: qualityLevel },
              () => qualityMode === nextMode && qualityLevel === nextLevel,
            );
          },
        };
        // Painting takes a while. A later load or a close ends it.
        const over = () => s.released || superseded(),
          started = startScene(build, groundwork.plan, over),
          ready = await groundwork.finish();
        if (!ready || superseded()) return null;
        if (s.lost) throw new DiveError("device-lost", LOST);
        const built = buildScene(build, started, ready);
        await built.finish(over);
        if (superseded()) return null;
        if (s.lost) throw new DiveError("device-lost", LOST);
        s.scene = built.scene;
        // The host may have chosen another month or slot while the materials were painted.
        const { hud, settings } = built.scene;
        if (settings.timeSlot !== timeSlot) {
          if (hud) hud.setTimeSlot(timeSlot);
          else settings.timeSlot = timeSlot;
        }
        if (settings.month !== month - 1) {
          if (hud) hud.setMonth(month - 1);
          else settings.month = month - 1;
        }
        if (settings.quality !== qualityMode) {
          if (hud) hud.setQuality(qualityMode);
          else settings.quality = qualityMode;
          built.scene.quality.setMode(qualityMode, true);
        }
        // A host that waits to start is told the reef is ready.
        setTimeout(() => {
          if (s.scene && s.scene.clock.last === 0)
            s.stage.showMessage("Ready to dive.");
        }, 100);
        const messages = built.notices.map((n) => n.message);
        for (const message of messages) console.warn(message);
        if (options.display !== "off") s.stage.showNotices(messages);
        // A listener may load or close, which ends this load.
        for (const notice of built.notices) {
          if (superseded()) return null;
          emit("notice", notice, () => !superseded());
        }
        return superseded() ? null : site;
      } catch (e) {
        if (superseded()) return null;
        // Whatever failed first, a lost device is the reason.
        const error = s.lost
          ? new DiveError("device-lost", LOST, { cause: e })
          : toDiveError(e);
        s.release();
        const text =
          error.code === "no-webgpu" || error.code === "device-lost"
            ? error.message
            : "Could not start: " + error.message;
        s.stage.showMessage(text);
        console.error(text);
        throw error;
      }
    },
    start({ intro } = {}) {
      if (!session?.scene) throw new Error("No site is loaded.");
      const s = session;
      s.start(reporter(s), (e) => faulted(s, e), intro);
    },
    setMonth(m) {
      if (closed) return;
      month = checkMonth(m);
      monthChosen = true;
      const scene = session?.scene;
      if (!scene) return;
      if (scene.hud) scene.hud.setMonth(month - 1);
      else scene.settings.month = month - 1;
    },
    setTimeSlot(next) {
      if (closed || checkTimeSlot(next) === timeSlot) return;
      timeSlot = next;
      const scene = session?.scene;
      if (scene) {
        if (scene.hud) scene.hud.setTimeSlot(next);
        else {
          scene.settings.timeSlot = next;
          if (!scene.settings.visPinned)
            scene.settings.visR = resolveVisibility(
              scene.site,
              scene.settings.month,
              next,
            );
        }
      }
      // A listener may set another slot, and then this one is out of date.
      emit("timeSlot", { timeSlot }, () => timeSlot === next);
    },
    setQuality(next) {
      if (closed) return;
      checkQualityMode(next);
      const scene = session?.scene;
      if (scene) {
        if (scene.hud) scene.hud.setQuality(next);
        else scene.settings.quality = next;
        scene.quality.setMode(next, false);
        qualityMode = scene.quality.mode;
        qualityLevel = scene.quality.level;
      } else {
        qualityMode = next;
        qualityLevel = next === "auto" ? "full" : next;
      }
    },
    setMagnified(on) {
      const scene = session?.scene;
      // before start there is no frame to find the patch with
      if (scene && scene.clock.last) scene.magnify.set(on, scene.clock.t);
    },
    get magnified() {
      return session?.scene?.magnify.open ?? false;
    },
    get month() {
      return month;
    },
    get timeSlot() {
      return timeSlot;
    },
    get quality() {
      return qualityMode;
    },
    get qualityLevel() {
      return qualityLevel;
    },
    on(type, listener) {
      listeners[type].add(listener);
      return () => {
        listeners[type].delete(listener);
      };
    },
    close() {
      if (closed) return;
      closed = true;
      discard("closed");
      for (const set of Object.values(listeners)) set.clear();
    },
  };
}
