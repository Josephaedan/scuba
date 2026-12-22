// Writes the published JSON schemas from their one definition each: `npm run schema`.
import { mkdirSync, writeFileSync } from "node:fs";
import { runnerImport } from "vite";

mkdirSync("schema", { recursive: true });
for (const [name, source] of [
  ["site", "/src/config/schema.ts"],
  ["species", "/src/species/schema.ts"],
  ["catalogue", "/catalogue/schema.ts"],
]) {
  const { module } = await runnerImport(source);
  writeFileSync(
    `schema/${name}.v1.schema.json`,
    JSON.stringify(module.publishedSchema(), null, 2) + "\n",
  );
}
