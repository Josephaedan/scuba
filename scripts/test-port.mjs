// The port the tests are served on. Each checkout has its own, so that test runs in two checkouts at once
// never load each other's build.
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path
  .resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
  .toLowerCase();
let hash = 0;
for (const c of root) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;

export const testPort = 20000 + (hash % 20000);
