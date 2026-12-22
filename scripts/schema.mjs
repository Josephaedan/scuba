// Writes schema/species.v1.schema.json from the species definitions: `npm run schema`.
import { mkdirSync, writeFileSync } from "node:fs";
import { runnerImport } from "vite";

const { module } = await runnerImport("/src/species/schema.ts");
mkdirSync("schema", { recursive: true });
writeFileSync(
  "schema/species.v1.schema.json",
  JSON.stringify(module.publishedSchema(), null, 2) + "\n",
);
