// The final check runs apart from the test suite (`npm run final-check`): one browser, long tests.
import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: /\.check\.ts$/,
  outputDir: "../../test-output/final-check",
  timeout: 600_000,
  workers: 1,
  projects: [base.projects![0]],
  webServer: {
    ...(base.webServer as object),
    command: "node ../../scripts/serve-dist.mjs",
  } as never,
});
