// Runs one part of the tests, for a machine that shares them with others: node scripts/test-part.mjs 2/5
// With CARD_ONLY only files with tests that draw are read, and the tests in them that do not draw are skipped.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const cli = "node_modules/@playwright/test/cli.js";
const [part, of] = process.argv[2].split("/").map(Number);
const draws = (line) => {
  const file = line.match(/› (\S+\.spec\.ts):/)[1];
  return /\b(openDive|takeCard)\(/.test(readFileSync(`tests/${file}`, "utf8"));
};
// one after another, so that the long tests of a file go to different machines
const mine = execFileSync(process.execPath, [cli, "test", "--list"], {
  encoding: "utf8",
  maxBuffer: 1 << 26,
})
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => /^\[\w+\] › /.test(line))
  .filter((line) => !process.env.CARD_ONLY || draws(line))
  .filter((_, i) => i % of === part - 1);
mkdirSync("test-output", { recursive: true });
writeFileSync("test-output/part.txt", mine.join("\n") + "\n");
const run = spawnSync(
  process.execPath,
  [cli, "test", "--test-list=test-output/part.txt"],
  { stdio: "inherit" },
);
process.exit(run.status ?? 1);
