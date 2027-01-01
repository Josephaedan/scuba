// Shares the one graphics card out between the tests that draw. The others need no card, and run beside them.
import { test, type Page } from "@playwright/test";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { testPort } from "../scripts/test-port.mjs";

/** How many tests may draw at once. More would slow the dive until tests that go by the clock fail. */
const PLACES = Number(process.env.CARD_TESTS ?? 3);
const held = new WeakSet<Page>();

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

/** Waits for a place on the graphics card. The page holds it until it closes. */
export async function takeCard(page: Page): Promise<void> {
  // for a run while something else has the card: `npm run test:nocard`
  test.skip(!!process.env.NO_CARD, "needs the graphics card");
  if (held.has(page)) return;
  const from = Date.now();
  for (;;) {
    for (let i = 0; i < PLACES; i++) {
      const file = join(tmpdir(), `scuba-card-${testPort}-${i}`);
      if (!take(file)) continue;
      held.add(page);
      page.once("close", () => rmSync(file, { force: true }));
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
