import { expect, type Page } from "@playwright/test";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

declare global {
  interface Window {
    /** Test only: the order pointer lock and full screen were requested in. Set by an init script in dive.spec. */
    __order?: string[];
  }
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The page under test. Default: the built single file in dist/. */
export const target: string =
  process.env.RR_URL ?? pathToFileURL(resolve(root, "dist/index.html")).href;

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
  await page.goto(url);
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

/** Only the page itself may be fetched. The build is one inline script, so nothing else should be. */
export function expectNoExtraRequests(requests: string[]): void {
  const page = target.split("?")[0];
  const extra = requests.filter(
    (u) =>
      u.split("?")[0] !== page &&
      !u.startsWith("data:") &&
      !u.startsWith("blob:"),
  );
  expect(extra, "network requests other than the page itself").toEqual([]);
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
