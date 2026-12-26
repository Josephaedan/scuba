import { expect, type Page } from "@playwright/test";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { testPort } from "../scripts/test-port.mjs";

declare global {
  interface Window {
    /** Test only: the order pointer lock and full screen were requested in. Set by an init script in dive.spec. */
    __order?: string[];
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

/**
 * Wait without idling the page. In headless Chrome, animation frames only run while a call from the test is
 * pending, so waits are made inside the page rather than on the Node side.
 */
export async function busy(page: Page, ms: number): Promise<void> {
  for (let left = ms; left > 0; left -= 200) {
    await page.evaluate(
      (m) => new Promise<void>((r) => setTimeout(r, m)),
      Math.min(200, left),
    );
  }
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
