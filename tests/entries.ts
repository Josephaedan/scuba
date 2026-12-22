// Reads the species entries from species/, for tests that check them or hand them to the page.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** An entry as raw JSON, loose enough for a test to break it. */
export interface EntryJson {
  $schema?: string;
  id: string;
  family: string;
  name: string;
  size?: number;
  stripes?: number;
  proportions: { top?: unknown };
  pattern: {
    name: string;
    colours: Record<string, unknown>;
    head: { at: unknown };
  };
  fins: { name: string };
}

export const entryJson = (id: string): EntryJson =>
  JSON.parse(
    readFileSync(join(root, "species", `${id}.json`), "utf8"),
  ) as EntryJson;

export const readEntries = (): Array<[file: string, entry: EntryJson]> =>
  readdirSync(join(root, "species"))
    .filter((f) => f.endsWith(".json"))
    .map((f) => [f, entryJson(f.replace(/\.json$/, ""))]);
