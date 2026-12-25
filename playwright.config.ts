import { defineConfig, devices } from "@playwright/test";
import { testPort } from "./scripts/test-port.mjs";

// RR_URL points the suite at any copy of the demo. Default: the built single file.
// Chrome runs every test. Edge runs the dive test only, to check the main path in a second browser.
const launchArgs = ["--enable-unsafe-webgpu", "--force-high-performance-gpu"];

export default defineConfig({
  testDir: "tests",
  outputDir: "test-output/results",
  timeout: 120_000,
  fullyParallel: false,
  // One GPU: never more than two browsers at once.
  workers: 2,
  retries: 0,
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
        deviceScaleFactor: 1,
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
        deviceScaleFactor: 1,
        launchOptions: { args: launchArgs },
      },
    },
  ],
});
