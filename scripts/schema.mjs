// Writes the published JSON schemas from their one definition each: `npm run schema`.
import { mkdirSync, writeFileSync } from "node:fs";
import { runnerImport } from "vite";

mkdirSync("schema", { recursive: true });
const write = (name, schema) =>
  writeFileSync(
    `schema/${name}.v1.schema.json`,
    JSON.stringify(schema, null, 2) + "\n",
  );
for (const [name, source] of [
  ["site", "/src/config/schema.ts"],
  ["species", "/src/species/schema.ts"],
  ["catalogue", "/catalogue/schema.ts"],
]) {
  const { module } = await runnerImport(source);
  write(name, module.publishedSchema());
  if (module.publishedRegionSchema)
    write(`${name}-region`, module.publishedRegionSchema());
}
