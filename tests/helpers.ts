import { expect, test, type Page } from "@playwright/test";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { testPort } from "../scripts/test-port.mjs";
import type { Vec3 } from "../src/maths/types";
import { takeCard } from "./card";

declare global {
  interface Window {
    /** Test only: the order pointer lock and full screen were requested in. Set by an init script in dive.spec. */
    __order?: string[];
    /** Test only: starts the fast clock of openFast(). */
    fastClock?: () => void;
  }
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The page under test. Default: the built dive page served from dist/. */
export const target: string =
  process.env.RR_URL ?? `http://127.0.0.1:${testPort}/dive.html`;

/** The built atlas home page served from dist/. */
export const atlasTarget: string = `http://127.0.0.1:${testPort}/index.html`;

/** Git-ignored folder for screenshots. */
export const capturesDir = resolve(root, "test-output/captures");

/** Collects everything that should fail a run: page errors, console errors, and network requests. */
export function guard(page: Page) {
  const problems: string[] = [];
  const requests: string[] = [];
  const logs: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console.error: ${m.text()}`);
    if (m.type() === "log") logs.push(m.text());
  });
  page.on("request", (r) => requests.push(r.url()));
  return { problems, requests, logs };
}

/** Load the page and wait until the reef is built and the first frames have run. */
export async function openDive(page: Page, url = target): Promise<void> {
  await takeCard();
  await open(page, url);
}

/**
 * Stands in for the browser's pointer lock: the page sees the lock come and go, and the real mouse is left alone.
 * Even without a window, Chrome may hold the mouse of whoever is using the computer.
 */
export async function leaveMouseAlone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as Window & { mouseLeftAlone?: boolean };
    if (w.mouseLeftAlone) return;
    w.mouseLeftAlone = true;
    let held: Element | null = null;
    const hold = (el: Element | null) => {
      if (held === el) return;
      held = el;
      document.dispatchEvent(new Event("pointerlockchange"));
    };
    // As the browser does: a shadow root names its own element, and the page outside sees only the host.
    const seenFrom = (root: Document | ShadowRoot): Element | null => {
      let el = held?.isConnected ? held : null;
      while (el && el.getRootNode() !== root) {
        const inside = el.getRootNode();
        el = inside instanceof ShadowRoot ? inside.host : null;
      }
      return el;
    };
    for (const proto of [Document.prototype, ShadowRoot.prototype])
      Object.defineProperty(proto, "pointerLockElement", {
        configurable: true,
        get(this: Document | ShadowRoot) {
          return seenFrom(this);
        },
      });
    Element.prototype.requestPointerLock = async function (this: Element) {
      await Promise.resolve();
      hold(this);
    };
    Document.prototype.exitPointerLock = () => hold(null);
  });
}

async function open(page: Page, url: string): Promise<void> {
  await leaveMouseAlone(page);
  // Full quality unless the test says otherwise: a busy machine must not change what a test measures.
  const at = new URL(url);
  if (!at.searchParams.has("quality"))
    at.search += (at.search ? "&" : "?") + "quality=full";
  // The loading screen has tests of its own. The others look at the dive itself.
  if (!at.searchParams.has("loading")) at.search += "&loading=off";
  await page.goto(at.href);
  await page.waitForFunction(() => window.__ready === 1, null, {
    timeout: 90_000,
  });
}

/** Waits by the clock on the wall, for what does not follow the dive's own time, such as sound. */
export async function wallClock(page: Page, ms: number): Promise<void> {
  for (let left = ms; left > 0; left -= 200)
    await page.evaluate(
      (m) => new Promise<void>((r) => setTimeout(r, m)),
      Math.min(200, left),
    );
}

/**
 * Wait without idling the page. In headless Chrome, animation frames only run while a call from the test is
 * pending, so waits are made inside the page rather than on the Node side. After openFast() the wait is in the
 * dive's own time, so that a slow machine gets as far as a fast one.
 */
export async function busy(page: Page, ms: number): Promise<void> {
  if (await page.evaluate(() => !!window.fastClock)) return pass(page, ms);
  await wallClock(page, ms);
  // A slow machine draws few frames in that time, and a dive goes on by 0.05 s at most in each.
  if (process.env.CARD_ONLY)
    await page.evaluate(
      (frames) =>
        new Promise<void>((done) => {
          const tick = () =>
            frames-- > 0 ? requestAnimationFrame(tick) : done();
          tick();
        }),
      Math.ceil(ms / 50),
    );
}

/** For a test of how smoothly the dive runs, which only a computer with a fast graphics card can show. */
export const needsSpeed = (): void =>
  test.skip(!!process.env.CI, "measures the frame rate: run it locally");

/** One step of the fast clock, s. The dive itself takes steps of up to 0.05 s. */
const FAST_STEP = 1 / 30;

/**
 * Opens a dive for a test of how things move, not of how they look. Nothing is drawn, and once the dive is ready its
 * clock runs as fast as the page can step it: a minute of swimming takes a few seconds. Every step is the dive's own.
 *
 * The clock runs ahead only while the test is also waiting for frames (a tick of its own, or busy()). Otherwise the
 * dive goes on at its usual pace, so that nothing drifts away between two calls.
 */
export async function openFast(
  page: Page,
  url = target,
  step = FAST_STEP,
): Promise<void> {
  test.skip(!!process.env.CARD_ONLY, "needs no graphics card");
  await page.addInitScript((step) => {
    const real = window.requestAnimationFrame.bind(window),
      cancel = window.cancelAnimationFrame.bind(window),
      clock = performance.now.bind(performance),
      channel = new MessageChannel();
    // the card is given nothing to do, so that several of these can run beside the tests that draw
    GPUQueue.prototype.submit = () => undefined;
    GPUQueue.prototype.writeBuffer = () => undefined;
    // Nor are its shaders compiled, which would keep every core busy at each load. Buffers and textures are real.
    const nothing: unknown = new Proxy(() => undefined, {
      get: (_, key) =>
        key === "then"
          ? undefined
          : key === Symbol.toPrimitive
            ? () => 0
            : nothing,
      set: () => true,
      apply: () => nothing,
    });
    const none = () => nothing as never,
      later = () => Promise.resolve(nothing) as never,
      device = GPUDevice.prototype;
    device.createShaderModule = () =>
      ({
        getCompilationInfo: () => Promise.resolve({ messages: [] }),
      }) as never;
    device.createRenderPipeline = device.createComputePipeline = none;
    device.createRenderPipelineAsync = device.createComputePipelineAsync =
      later;
    device.createBindGroup = device.createBindGroupLayout = none;
    device.createPipelineLayout = none;
    // GitHub's Linux machines cannot give a page a picture to draw on, and take the whole device away
    GPUCanvasContext.prototype.configure = () => undefined;
    GPUCanvasContext.prototype.getCurrentTexture = none;
    GPUCommandEncoder.prototype.beginRenderPass = none;
    GPUCommandEncoder.prototype.beginComputePass = none;
    let fast = false,
      now = 0,
      due = false,
      next = 1e9,
      waiting = new Map<number, FrameRequestCallback>();
    const run = () => {
      due = false;
      const batch = waiting;
      waiting = new Map();
      now += step * 1000;
      for (const f of batch.values()) f(now);
    };
    channel.port1.onmessage = run;
    window.requestAnimationFrame = (f) => {
      if (!fast) return real(f);
      waiting.set(++next, f);
      // more than the dive's own frame: the test is waiting too
      if (waiting.size > 1) {
        if (!due) channel.port2.postMessage(0);
        due = true;
      } else if (!due) {
        setTimeout(() => {
          if (!due && waiting.size) run();
        }, step * 1000);
      }
      return next;
    };
    window.cancelAnimationFrame = (id) => {
      if (!waiting.delete(id)) cancel(id);
    };
    performance.now = () => (fast ? now : clock());
    window.fastClock = () => {
      now = clock();
      fast = true;
    };
  }, step);
  await open(page, url);
  await page.evaluate(() => window.fastClock!());
  // the picture is blank: a test that looks at it must use openDive()
  page.screenshot = () => {
    throw new Error("nothing is drawn after openFast()");
  };
}

/** Lets this much of the dive's own time go by. */
export async function pass(page: Page, ms: number): Promise<void> {
  await page.evaluate(
    (m) =>
      new Promise<void>((done) => {
        const end = performance.now() + m,
          tick = () =>
            performance.now() >= end ? done() : requestAnimationFrame(tick);
        tick();
      }),
    ms,
  );
}

/** Only the page and its own built assets may be fetched (no external network requests). */
export function expectNoExtraRequests(requests: string[]): void {
  const distDir = pathToFileURL(resolve(root, "dist/")).href;
  const pageOrigin = new URL(target).origin;
  const extra = requests.filter((u) => {
    if (u.startsWith("data:") || u.startsWith("blob:")) return false;
    if (u.startsWith(distDir)) return false;
    if (target.startsWith("http") && u.startsWith(pageOrigin)) return false;
    return true;
  });
  expect(extra, "external network requests").toEqual([]);
}

export interface DiveState {
  depth: number;
  position: number[];
  speciesSeen: string[];
  fps: number;
}

/**
 * Reads depth, position, species seen and frame rate.
 * Uses window.__dive() when the page has it. The original prototype does not, so
 * this falls back to its own readouts: __cam, the #dep readout, the #log list and __fps.
 */
export async function readDive(page: Page): Promise<DiveState> {
  return page.evaluate(() => {
    if (window.__dive) return window.__dive();
    const lines = (document.getElementById("log")?.innerText ?? "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      depth: -window.__cam.p[1],
      position: [...window.__cam.p],
      speciesSeen: lines.slice(1),
      fps: window.__fps(),
    };
  });
}

/** Places the diver two metres from a reef fish, facing it, and returns the fish's name. */
export function lookAtFish(page: Page): Promise<{ name: string }> {
  return page.evaluate(() => {
    const fish = window.__t.indiv.find(
      (f) =>
        f.o > 0 &&
        f.b === "near" &&
        f.z > 0.3 &&
        f.sched?.state !== "hidden" &&
        // some start inside the rock, where no one can see them
        window.__t.smp(f.p) > 0.3,
    )!;
    const p = fish.p as number[];
    const dirs = [
      [0.6, 0.1, 0.8],
      [-0.6, 0.1, 0.8],
      [0.8, 0.1, -0.6],
      [-0.8, 0.1, -0.6],
      [0, 0.1, 1],
      [1, 0.1, 0],
      [-1, 0.1, 0],
    ];
    for (const d0 of dirs) {
      const L0 = Math.hypot(d0[0], d0[1], d0[2]);
      const d = d0.map((x) => x / L0);
      const body = [p[0] - d[0] * 2.2, p[1] - d[1] * 2.2, p[2] - d[2] * 2.2];
      if (window.__t.smp(body) > 1.2) {
        const dx = p[0] - body[0],
          dy = p[1] - body[1],
          dz = p[2] - body[2];
        const yaw = Math.atan2(dx, -dz),
          pit = Math.asin(dy / Math.hypot(dx, dy, dz));
        window.__cam.p = body;
        window.__cam.v = [0, 0, 0];
        window.__s.v = [0, 0, 0];
        window.__cam.yaw = yaw;
        window.__cam.pit = pit;
        window.__s.yaw = yaw;
        return { name: fish.n as string };
      }
    }
    throw new Error("no clear spot to look from");
  });
}

/** Puts the diver at a place, still, facing the next. */
async function placeFacing(page: Page, at: Vec3, to: Vec3) {
  await page.evaluate(
    ([p, yaw]) => {
      window.__cam.p = [...p];
      window.__cam.v = [0, 0, 0];
      window.__s.v = [0, 0, 0];
      window.__cam.yaw = window.__s.yaw = yaw;
      window.__cam.pit = window.__s.pit = 0;
    },
    [at, Math.atan2(to[0] - at[0], -(to[2] - at[2]))] as const,
  );
}

/** Swims a leg: rising or sinking first where it is steeper than it is long, then kicking to the mark. */
export async function swimLeg(page: Page, from: Vec3, to: Vec3) {
  const flat = Math.hypot(to[0] - from[0], to[2] - from[2]),
    rise = to[1] - from[1];
  if (Math.abs(rise) < flat) return steer(page, "KeyW", to, 1e9);
  const first = await steer(
    page,
    rise > 0 ? "Space" : "ControlLeft",
    to,
    flat + 0.6,
  );
  if (first.left < 0.7) return first;
  const second = await steer(page, "KeyW", to, 1e9);
  return {
    left: second.left,
    closest: Math.min(first.closest, second.closest),
  };
}

/** Holds one key while looking at the mark, until there, out of time, or `stray` metres off to the side. */
async function steer(page: Page, key: string, to: Vec3, stray: number) {
  await page.keyboard.down(key);
  const result = await page.evaluate(
    ([b, stray]) =>
      new Promise<{ left: number; closest: number }>((done) => {
        const start = performance.now();
        let closest = 1e3;
        const tick = () => {
          const p = window.__cam.p,
            d = b.map((x, i) => x - p[i]),
            left = Math.hypot(...d);
          closest = Math.min(closest, window.__t.smp(p));
          if (Math.hypot(d[0], d[2]) > 0.5) {
            window.__cam.yaw = window.__s.yaw = Math.atan2(d[0], -d[2]);
            window.__cam.pit = window.__s.pit = Math.asin(d[1] / left);
          }
          if (
            left < 0.7 ||
            Math.hypot(d[0], d[2]) > stray ||
            performance.now() - start > 100_000
          )
            done({ left, closest });
          else requestAnimationFrame(tick);
        };
        tick();
      }),
    [to, stray] as const,
  );
  await page.keyboard.up(key);
  return result;
}

/** Swims every route both ways with real key presses, each leg to within 0.7 m of its mark, never inside anything. */
export async function swimRoutes(
  page: Page,
  routes: { id: string; points: Vec3[] }[],
): Promise<void> {
  for (const route of routes)
    for (const [dir, path] of [
      ["forward", route.points],
      ["reverse", [...route.points].reverse()],
    ] as const) {
      await placeFacing(page, path[0], path[1]);
      for (let i = 1; i < path.length; i++) {
        const leg = await swimLeg(page, path[i - 1], path[i]);
        const where = `${route.id} (${dir}), leg ${i} of ${path.length - 1}`;
        expect(leg.left, `${where}: metres short of the mark`).toBeLessThan(
          0.7,
        );
        expect(leg.closest, `${where}: never inside anything`).toBeGreaterThan(
          0.4,
        );
      }
    }
}
