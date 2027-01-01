// Builds, then runs every test that needs no graphics card, for when something else is using it.
import { execSync } from "node:child_process";

execSync("npm run build", { stdio: "inherit" });
execSync(`npx playwright test ${process.argv.slice(2).join(" ")}`, {
  stdio: "inherit",
  env: { ...process.env, NO_CARD: "1" },
});
