// Species entries are data: checked by one definition, published as JSON Schema. No browser is needed here.
import { expect, test } from "@playwright/test";
import Ajv2020 from "ajv/dist/2020.js";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  families,
  genericLook,
  publishedSchema,
  speciesEntry,
  type FamilyName,
} from "../src/species/schema";
import { entryJson, readEntries, root } from "./entries";

const published = () =>
  JSON.parse(
    readFileSync(join(root, "schema/species.v1.schema.json"), "utf8"),
  ) as object;

/** Whether the runtime check and the published schema accept a value. */
let validate: ReturnType<Ajv2020["compile"]> | undefined;
function verdicts(value: unknown) {
  // compiled once: it takes longer than every check together
  validate ??= new Ajv2020({ strict: false }).compile(published());
  return {
    runtime: speciesEntry.safeParse(value).success,
    json: validate(value) as boolean,
  };
}

test("every species entry passes the runtime check and the published schema", () => {
  const entries = readEntries();
  expect(entries.length).toBeGreaterThanOrEqual(22);
  for (const [file, entry] of entries) {
    expect(entry.id, file).toBe(file.replace(/\.json$/, ""));
    expect(verdicts(entry), file).toEqual({ runtime: true, json: true });
  }
});

test("every family has a generic look that passes its own check", () => {
  for (const name of Object.keys(families) as FamilyName[]) {
    const look: unknown = JSON.parse(
      readFileSync(join(root, "src/fish/looks", `${name}.json`), "utf8"),
    );
    expect(genericLook(name).safeParse(look).success, name).toBe(true);
  }
});

test("the published schema is up to date with the definitions", () => {
  expect(published(), "run `npm run schema`").toEqual(publishedSchema());
});

test("a wrong or missing trait fails validation in JSON", () => {
  const bad: Array<[string, (e: ReturnType<typeof entryJson>) => void]> = [
    ["missing size", (e) => delete e.size],
    ["missing outline", (e) => delete e.proportions.top],
    ["missing colour", (e) => delete e.pattern.colours.bar],
    ["colour of the wrong type", (e) => (e.pattern.colours.bar = "white")],
    ["another family's pattern", (e) => (e.pattern.name = "zebra")],
    ["another family's fins", (e) => (e.fins.name = "black-tips")],
    ["unknown trait", (e) => (e.stripes = 3)],
    ["unknown family", (e) => (e.family = "oarfish")],
    ["markup in a name", (e) => (e.name = "<img src=x>")],
    ["id that is not kebab-case", (e) => (e.id = "Ocellaris Anemonefish")],
    ["a number too big for a shader", (e) => (e.size = 1e39)],
    ["shader code for a number", (e) => (e.pattern.head.at = "0.);discard;(")],
  ];
  for (const [why, change] of bad) {
    const e = entryJson("ocellaris-anemonefish");
    change(e);
    expect(verdicts(e), why).toEqual({ runtime: false, json: false });
  }
});

test("an outline that cannot be built is rejected", () => {
  const outlines = [
    [
      [0, 0.1],
      [0.5, 0.2],
      [0.5, 0.2],
      [1, 0.1],
    ],
    [
      [0.2, 0.1],
      [1, 0.1],
    ],
    [
      [0, 0.1],
      [0.8, 0.1],
    ],
  ];
  for (const top of outlines) {
    const e = entryJson("ocellaris-anemonefish");
    e.proportions.top = top;
    expect(speciesEntry.safeParse(e).success, JSON.stringify(top)).toBe(false);
  }
});

test("a wrong or missing trait fails type checking in code", () => {
  const dir = join(root, "test-output/typecheck");
  mkdirSync(dir, { recursive: true });
  const e = entryJson("ocellaris-anemonefish");
  delete e.$schema;
  // Each case is one line, so a compiler error's line number names the case.
  const good = JSON.stringify(e);
  const wrongPattern = good.replace('"name":"bars"', '"name":"zebra"');
  const missingSize = good.replace(/"size":[\d.]+,/, "");
  const lines = [
    'import type { SpeciesEntry } from "../../src/species/schema";',
    'import { Jack } from "../../src/fish/families";',
    `export const ok: SpeciesEntry = ${good};`,
    `export const wrong: SpeciesEntry = ${wrongPattern};`,
    `export const missing: SpeciesEntry = ${missingSize};`,
    `new Jack().apply(ok as Extract<SpeciesEntry, { family: "clownfish" }>);`,
  ];
  writeFileSync(join(dir, "case.ts"), lines.join("\n"));
  writeFileSync(
    join(dir, "tsconfig.json"),
    JSON.stringify({ extends: "../../tsconfig.json", include: ["case.ts"] }),
  );
  let out = "";
  try {
    execFileSync(
      process.execPath,
      [
        join(root, "node_modules/typescript/bin/tsc"),
        "-p",
        dir,
        "--pretty",
        "false",
      ],
      { encoding: "utf8" },
    );
  } catch (err) {
    out = (err as { stdout: string }).stdout;
  }
  const failed = new Set(
    [...out.matchAll(/case\.ts\((\d+),/g)].map((m) => Number(m[1])),
  );
  expect([...failed].sort(), out).toEqual([4, 5, 6]);
});

// Issue #23: the most recorded species of the two sites wear looks of their own.
const DETAILED: Record<string, string[]> = {
  "whalers-cove": [
    "phanerodon-vacca",
    "sebastes-chrysomelas",
    "scorpaenichthys-marmoratus",
    "rhinogobiops-nicholsii",
    "hermissenda-opalescens",
    "hexagrammos-decagrammus",
    "pagurus-hemphilli",
    "triopha-catalinae",
    "sebastes-serranoides",
    "phidiana-hiltoni",
    "pugettia-producta",
    "cucumaria-miniata",
    "henricia-leviuscula",
    "embiotoca-jacksoni",
    "mesocentrotus-franciscanus",
    "ophioplocus-esmarki",
    "ophiothrix-spiculata",
    "ophiopteris-papillosa",
    "platyrhinoidis-triseriata",
    "caliraja-stellulata",
    "panulirus-interruptus",
    "mitrocoma-cellularia",
    "annatiara-affinis",
  ],
  "usat-liberty": [
    "polycarpa-aurata",
    "unidentia-sandramillenae",
    "goniobranchus-geometricus",
    "lysiosquilla-lisa",
    "mexichromis-multituberculata",
    "bodianus-dictynna",
    "chaetodon-kleinii",
    "neotrygon-caeruleopunctata",
    "ophiothrix-purpurea",
    "taeniura-lymma",
    "pateobatis-jenkinsii",
  ],
};

test("the most recorded species have entries of their own, with their records kept", () => {
  const entries = new Set(readEntries().map(([, e]) => e.id));
  for (const [id, listed] of Object.entries(DETAILED)) {
    const site = JSON.parse(
      readFileSync(join(root, "sites", `${id}.json`), "utf8"),
    ) as {
      species: Array<{
        id: string;
        family?: string;
        records?: number;
        source?: string;
      }>;
    };
    for (const species of listed) {
      const item = site.species.find((s) => s.id === species);
      expect(entries.has(species), species).toBe(true);
      expect(item?.records, species).toBeGreaterThan(0);
      expect(item?.source, species).toContain("iNaturalist");
      expect(item?.family, species).toBeUndefined();
    }
  }
});
