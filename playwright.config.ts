import { defineConfig, devices } from "@playwright/test";
import { constants, setPriority } from "node:os";
import { testPort } from "./scripts/test-port.mjs";

// RR_URL points the suite at any copy of the demo. Default: the built single file.
// Chrome runs every test. Edge runs the dive test only, to check the main path in a second browser.
// With NO_CARD the tests that draw are skipped, and the rest use the processor in place of the graphics card.
const launchArgs = [
  "--enable-unsafe-webgpu",
  process.env.NO_CARD
    ? "--use-webgpu-adapter=swiftshader"
    : "--force-high-performance-gpu",
];

// The programs of whoever uses this computer go first. The browsers inherit this.
if (!process.env.CI) setPriority(constants.priority.PRIORITY_BELOW_NORMAL);

export default defineConfig({
  testDir: "tests",
  outputDir: "test-output/results",
  timeout: process.env.CI ? 300_000 : 120_000,
  fullyParallel: true,
  // Few of these draw at once: tests/card.ts shares the one graphics card out.
  workers: process.env.CI ? (process.env.NO_CARD ? 3 : 2) : 8,
  // GitHub's Macs now and then take the graphics card away from a page.
  retries: process.env.CARD_ONLY ? 2 : 0,
  reporter: [["list"]],
  webServer: process.env.RR_URL
    ? undefined
    : {
        command: "node scripts/serve-dist.mjs",
        url: `http://127.0.0.1:${testPort}/dive.html`,
        reuseExistingServer: true,
      },
  projects: [
    {
      name: "chrome",
      use: {
        ...devices["Desktop Chrome"],
        channel: "chrome",
        headless: true,
        viewport: { width: 1440, height: 810 },
        deviceScaleFactor: process.env.CARD_ONLY ? 0.5 : 1,
        launchOptions: { args: launchArgs },
      },
    },
    {
      name: "edge",
      testMatch: /dive\.spec\.ts/,
      use: {
        ...devices["Desktop Edge"],
        channel: "msedge",
        headless: true,
        viewport: { width: 1440, height: 810 },
        deviceScaleFactor: process.env.CARD_ONLY ? 0.5 : 1,
        launchOptions: { args: launchArgs },
      },
    },
  ],
});
