// Shares the one graphics card out between the tests that draw. The others need no card, and run beside them.
import { test } from "@playwright/test";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { testPort } from "../scripts/test-port.mjs";

/** How many tests may draw at once. More would slow the dive until tests that go by the clock fail. */
const PLACES = Number(process.env.CARD_TESTS ?? 3);
/** The test of this worker that has a place. A worker runs one test at a time. */
let holder: string | undefined;

/** The test that is running now, if any. */
const current = (): string | undefined => {
  try {
    const { testId, retry, repeatEachIndex } = test.info();
    return `${testId} ${retry} ${repeatEachIndex}`;
  } catch {
    return undefined;
  }
};

/** Gives the place back once its test is over. A page does not always say that it has closed. */
function giveBack(file: string): void {
  const timer = setInterval(() => {
    if (current() === holder) return;
    clearInterval(timer);
    holder = undefined;
    rmSync(file, { force: true });
  }, 50);
  timer.unref();
}

const running = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** Takes one of the places, unless it is held by a test that is still running. */
function take(file: string): boolean {
  try {
    writeFileSync(file, String(process.pid), { flag: "wx" });
    return true;
  } catch {
    try {
      // left behind by a run that was stopped
      const pid = Number(readFileSync(file, "utf8"));
      if (pid && !running(pid)) rmSync(file, { force: true });
    } catch {
      // given back in the meantime
    }
    return false;
  }
}

/** Waits for a place on the graphics card. The test holds it until it ends. */
export async function takeCard(): Promise<void> {
  // for a run while something else has the card: `npm run test:nocard`
  test.skip(!!process.env.NO_CARD, "needs the graphics card");
  if (holder && holder === current()) return;
  // the last test's place is about to be given back
  while (holder) await new Promise((r) => setTimeout(r, 20));
  const from = Date.now();
  for (;;) {
    for (let i = 0; i < PLACES; i++) {
      const file = join(tmpdir(), `scuba-card-${testPort}-${i}`);
      if (!take(file)) continue;
      holder = current();
      giveBack(file);
      // the wait is not the test's own time
      const info = test.info();
      if (info.timeout) info.setTimeout(info.timeout + Date.now() - from);
      return;
    }
    // no test waits for ever, however many are before it
    test.info().setTimeout(Date.now() - from + 600_000);
    await new Promise((r) => setTimeout(r, 200));
  }
}
