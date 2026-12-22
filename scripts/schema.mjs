// Writes the published JSON schema from the one definition in src/config/schema.ts. Run: npm run schema
import { mkdirSync, writeFileSync } from "node:fs";
import { publishedSchema } from "../src/config/schema.ts";

const dir = new URL("../schema/", import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(
  new URL("site.v1.schema.json", dir),
  JSON.stringify(publishedSchema(), null, 2) + "\n",
);
