// Asks every source about one site. A source that fails is reported as missing, never filled in.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SOURCES, traits } from "./sources.mjs";

export const ROOT = join(import.meta.dirname, "..", "..");

/** Scientific name to id, for the species that have a drawn entry in species/. */
const known = new Map(
  readdirSync(join(ROOT, "species")).map((f) => {
    const s = JSON.parse(readFileSync(join(ROOT, "species", f), "utf8"));
    return [s.scientificName, s.id];
  }),
);

export async function collect(site, get) {
  const facts = [];
  const missing = [];
  const fail = (source, error) =>
    missing.push({ source, reason: `failed: ${error.message.split("\n")[0]}` });
  for (const [source, adapter] of Object.entries(SOURCES)) {
    try {
      const found = await adapter(site, get, known);
      if (found.length) facts.push(...found);
      else missing.push({ source, reason: "nothing for this site" });
    } catch (error) {
      fail(source, error);
    }
  }
  const animals = new Map(
    facts
      .filter((f) => f.section === "species")
      .map((f) => [f.fact.scientificName, f.fact.id]),
  );
  try {
    const found = await traits(site, get, animals);
    facts.push(...found.facts);
    return {
      facts: facts.filter(
        (f) => f.section !== "species" || !found.freshOnly.has(f.fact.id),
      ),
      missing,
    };
  } catch (error) {
    fail("FishBase and SeaLifeBase", error);
    return { facts, missing };
  }
}

/** `--name value` and `--flag` from the command line. */
export function options() {
  const args = process.argv.slice(2);
  const value = (name) =>
    args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
  return {
    only: value("--site")?.split(","),
    cache: value("--cache") ?? join(ROOT, ".catalogue-cache"),
    out: value("--out") ?? join(ROOT, "catalogue"),
    retryFailed: args.includes("--retry-failed"),
  };
}
