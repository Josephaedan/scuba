// The final check of every published site. Not part of `npm test`.
//
//   npm run final-check [-- --site <id>]... [--once] [--report] [--out <folder>] [--no-build]
//
// With no --site and no --once, everything is checked. --site checks the sites named (repeat it, or separate
// them with commas), --once the checks made once for all sites (switching between them, and the equivalence with
// the prototype). Each run keeps what earlier runs left in the folder and writes the report from all of it, so a
// long check can be split. --report only writes the report again.
//
// Frame rates and load times count only with nothing else using the graphics card.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { publishedSites, writeReport } from "./final-check-report.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const sites = [];
let out = join(homedir(), ".t3", "kept-test-output", "scuba", "final-check"),
  once = false,
  only = false,
  build = true;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--site") sites.push(...args[++i].split(","));
  else if (args[i] === "--out") out = resolve(args[++i]);
  else if (args[i] === "--once") once = true;
  else if (args[i] === "--report") only = true;
  else if (args[i] === "--no-build") build = false;
  else throw new Error(`Unknown option ${args[i]}`);
}
const all = publishedSites(root);
const unknown = sites.filter((s) => !all.includes(s));
if (unknown.length)
  throw new Error(`Unknown site ${unknown}. Sites: ${all.join(", ")}`);
if (!sites.length && !once) {
  sites.push(...all);
  once = true;
}
mkdirSync(out, { recursive: true });
const head = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
  cwd: root,
})
  .toString()
  .trim();

let failed = false;
if (!only) {
  const run = (command, argv, env = {}) =>
    spawnSync(command, argv, {
      cwd: root,
      stdio: "inherit",
      env: { ...process.env, ...env },
    }).status === 0;
  const node = process.execPath;
  if (
    build &&
    !run(node, [join(root, "node_modules/vite/bin/vite.js"), "build"])
  )
    process.exit(1);
  const playwright = join(root, "node_modules/@playwright/test/cli.js");
  const check = (file) =>
    run(
      node,
      [
        playwright,
        "test",
        "-c",
        "tests/final-check/playwright.config.ts",
        file,
      ],
      {
        FINAL_CHECK_SITES: sites.join(","),
        FINAL_CHECK_OUT: out,
        FINAL_CHECK_COMMIT: head,
      },
    );
  if (sites.length) failed = !check("site.check.ts") || failed;
  if (once) {
    failed = !check("once.check.ts") || failed;
    const passed = run(node, [
      join(root, "scripts/equivalence.mjs"),
      "--out",
      join(out, "equivalence"),
    ]);
    const file = join(out, "once.json");
    const kept = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
    writeFileSync(
      file,
      JSON.stringify({ ...kept, equivalence: { passed, commit: head } }),
    );
    failed = !passed || failed;
  }
}
const report = writeReport(root, out, head);
console.log(
  `\n${report.faults.length} fault(s), ${report.missing.length} site(s) not checked: ${join(out, "report.md")}`,
);
// The report holds what was found; the exit code says only whether the check itself ran through.
process.exit(failed ? 1 : 0);
