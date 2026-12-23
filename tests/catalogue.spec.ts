// The dive site catalogue: its format, its committed entries and the import. No browser and no network.
import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  FileSchema,
  publishedSchema,
  resolve,
  toSiteParts,
  type CatalogueFile,
} from "../catalogue/schema";
import { SiteSchema } from "../src/config/schema";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const catalogue = join(root, "catalogue");
const sites = readdirSync(catalogue, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== "regions")
  .map((d) => d.name);
const filesOf = (folder: string) =>
  readdirSync(folder).filter((f) => f !== "missing.json");

/** A valid file holding one fact, to break. */
const file = (group: string, licence: string, extra: object = {}) => ({
  schemaVersion: 1,
  id: "small",
  name: "Small",
  group,
  depth: [
    {
      kind: "max",
      metres: 20,
      source: "https://example.org/a",
      licence,
      retrieved: "2026-12-22",
    },
  ],
  ...extra,
});

test("every entry passes the schema and is filed by site and licence group", () => {
  expect(sites).toContain("usat-liberty");
  for (const site of sites) {
    for (const f of filesOf(join(catalogue, site))) {
      const entry = FileSchema.parse(read(join(catalogue, site, f)));
      expect(`${entry.id}/${entry.group}.json`).toBe(`${site}/${f}`);
    }
  }
});

test("a fact without provenance, or under another group's licence, is rejected", () => {
  expect(FileSchema.safeParse(file("odbl", "ODbL-1.0")).success).toBe(true);
  for (const licence of ["CC-BY-SA-4.0", "CC-BY-NC-4.0"])
    expect(FileSchema.safeParse(file("odbl", licence)).success).toBe(false);
  for (const drop of ["source", "licence", "retrieved"]) {
    const broken = file("odbl", "ODbL-1.0");
    delete (broken.depth[0] as Record<string, unknown>)[drop];
    expect(FileSchema.safeParse(broken).success, drop).toBe(false);
  }
  const both = file("odbl", "ODbL-1.0");
  Object.assign(both.depth[0], { guess: true });
  expect(FileSchema.safeParse(both).success).toBe(false);
  const exclude = { exclude: [{ species: "a", reason: "b" }] };
  expect(FileSchema.safeParse(file("odbl", "ODbL-1.0", exclude)).success).toBe(
    false,
  );
});

test("corrections win over imports, and can leave things out", () => {
  const species = (id: string, records: number) => ({
    id,
    records,
    source: "https://example.org/s",
    licence: "CC-BY-NC-4.0",
    retrieved: "2026-12-22",
  });
  const imported = FileSchema.parse(file("odbl", "ODbL-1.0")) as CatalogueFile;
  const seen = FileSchema.parse({
    ...file("cc-by-nc", "CC-BY-NC-4.0"),
    depth: undefined,
    species: [species("kept", 3), species("shore-crab", 9)],
  }) as CatalogueFile;
  const hand = FileSchema.parse({
    ...file("corrections", "facts", {
      exclude: [{ species: "shore-crab", reason: "lives on the beach" }],
    }),
    species: [
      {
        id: "kept",
        abundance: 2,
        guess: true,
      },
    ],
  }) as CatalogueFile;
  hand.depth![0].metres = 25;
  const r = resolve([imported, seen, hand]);
  expect(r.depth[0].metres).toBe(25);
  expect(r.depth).toHaveLength(2);
  expect(r.conflicts).toContain("max depth: 25 / 20 m");
  // The correction's fields win; what it does not give comes from the import.
  expect(r.species).toEqual([
    expect.objectContaining({ id: "kept", abundance: 2, records: 3 }),
  ]);
});

test("each entry's values paste into a site file", () => {
  for (const site of sites) {
    const folder = join(catalogue, site);
    if (!filesOf(folder).length) continue;
    const parts = toSiteParts(
      resolve(
        filesOf(folder).map((f) => FileSchema.parse(read(join(folder, f)))),
      ),
    );
    const parsed = SiteSchema.safeParse({
      schemaVersion: 1,
      id: site,
      name: site,
      terrain: { sand: { depth: 30, guess: true }, pieces: [] },
      ...parts,
    });
    expect(parsed.error, site).toBeUndefined();
  }
});

test("every source used by an entry is credited", () => {
  const credits = readFileSync(join(catalogue, "CREDITS.md"), "utf8");
  for (const site of sites)
    for (const f of filesOf(join(catalogue, site))) {
      if (f === "corrections.json") continue;
      const hosts = JSON.stringify(read(join(catalogue, site, f))).matchAll(
        /"source":"https:\/\/([^/"]+)/g,
      );
      for (const [, host] of hosts) expect(credits).toContain(host);
    }
});

test("an import from the cache is repeatable and keeps corrections", () => {
  test.setTimeout(120_000);
  const work = mkdtempSync(join(tmpdir(), "catalogue-"));
  const run = (script: string, ...args: string[]) =>
    execFileSync(
      process.execPath,
      [
        "--import",
        pathToFileURL(join(root, "tests/fixtures/catalogue-fetch.mjs")).href,
        join(root, "scripts/catalogue", script),
        "--site",
        "usat-liberty",
        "--cache",
        join(work, "cache"),
        "--out",
        join(work, "out"),
        ...args,
      ],
      { cwd: root, encoding: "utf8" },
    );
  const folder = join(work, "out", "usat-liberty");
  const snapshot = () =>
    Object.fromEntries(
      [
        ...readdirSync(folder).map((f) => join(folder, f)),
        join(work, "out", "REPORT.md"),
      ].map((f) => [f, readFileSync(f, "utf8")]),
    );
  try {
    run("fetch.mjs");
    run("build.mjs");
    const hand = JSON.stringify(file("corrections", "facts")).replace(
      /small|Small/g,
      "usat-liberty",
    );
    writeFileSync(join(folder, "corrections.json"), hand);
    // A region entry already there: a build of one site cannot redo it, but its report still has it.
    const region = join(work, "out", "regions", "indonesia");
    mkdirSync(region, { recursive: true });
    const entry_ = JSON.stringify({
      schemaVersion: 1,
      id: "indonesia",
      name: "Indonesia",
      group: "open",
      sites: ["usat-liberty"],
    });
    writeFileSync(join(region, "open.json"), entry_);
    run("build.mjs");
    const first = snapshot();
    run("build.mjs");
    expect(snapshot()).toEqual(first);
    expect(readFileSync(join(folder, "corrections.json"), "utf8")).toBe(hand);
    expect(first[join(folder, "odbl.json")]).toContain('"latitude": -8.2739');
    expect(first[join(work, "out", "REPORT.md")]).toContain(
      "## Region: Indonesia",
    );
    expect(readFileSync(join(region, "open.json"), "utf8")).toBe(entry_);
    expect(first[join(work, "out", "REPORT.md")]).toContain(
      "| maximum depth | 20 m | correction |",
    );
    expect(first[join(work, "out", "REPORT.md")]).toContain(
      "checked by hand** (docs/catalogue-handcheck.md): \n- description:",
    );
    // A source that answers with an error is missing, not invented.
    expect(first[join(folder, "missing.json")]).toContain("HTTP 404");
    // With a request missing from the cache nothing is written: not one file is deleted or changed.
    const entry = readdirSync(join(work, "cache")).find((f) =>
      readFileSync(join(work, "cache", f), "utf8").includes("divesites.csv"),
    )!;
    rmSync(join(work, "cache", entry));
    expect(() => run("build.mjs")).toThrow(
      /Nothing written[\s\S]*divesites\.csv/,
    );
    expect(snapshot()).toEqual(first);
    rmSync(join(work, "cache"), { recursive: true });
    expect(() => run("build.mjs")).toThrow(/Nothing written/);
    expect(snapshot()).toEqual(first);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("the published JSON schema matches the definition (npm run schema)", () => {
  expect(read(join(root, "schema/catalogue.v1.schema.json"))).toEqual(
    publishedSchema(),
  );
});
