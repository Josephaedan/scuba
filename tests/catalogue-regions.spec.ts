// The region entries, and the parts of the import that only the many-site run needs. No browser and no network.
import { expect, test } from "@playwright/test";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as format from "../catalogue/schema";
// @ts-expect-error A plain Node script, without types.
import { makeGet } from "../scripts/catalogue/cache.mjs";
// @ts-expect-error A plain Node script, without types.
import { regionFiles, REGIONS } from "../scripts/catalogue/regions.mjs";
// @ts-expect-error A plain Node script, without types.
import { report } from "../scripts/catalogue/report.mjs";
// @ts-expect-error A plain Node script, without types.
import { SITES } from "../scripts/catalogue/sites.mjs";

const { publishedRegionSchema, RegionFileSchema } = format;
const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const regions = join(root, "catalogue", "regions");
type Listed = { id: string; region?: string; country: string };

test("every listed site has an entry, and every approved region its own", () => {
  const listed = SITES as Listed[];
  for (const site of listed)
    expect(existsSync(join(root, "catalogue", site.id)), site.id).toBe(true);
  const ids = Object.keys(REGIONS as object);
  expect(ids).toHaveLength(17);
  expect(readdirSync(regions).sort()).toEqual([...ids].sort());
  for (const id of ids) {
    const files = readdirSync(join(regions, id)).map((f) => {
      const file = RegionFileSchema.parse(read(join(regions, id, f)));
      expect(`${file.id}/${file.group}.json`).toBe(`${id}/${f}`);
      return file;
    });
    const has = (section: keyof format.RegionFile) =>
      files.some((f) => f[section]);
    for (const section of [
      "area",
      "temperature",
      "visibility",
      "season",
      "species",
    ] as const)
      expect(has(section), `${id} ${section}`).toBe(true);
    expect(files.find((f) => f.sites)?.sites).toEqual(
      listed.filter((s) => s.region === id).map((s) => s.id),
    );
  }
});

test("a region fact needs provenance and its group's licence", () => {
  const file = (area: object) => ({
    schemaVersion: 1,
    id: "small",
    name: "Small",
    group: "open",
    area: [{ summary: "somewhere", ...area }],
  });
  const sourced = {
    source: "https://example.org/a",
    licence: "CC0-1.0",
    retrieved: "2026-12-22",
  };
  expect(RegionFileSchema.safeParse(file(sourced)).success).toBe(true);
  expect(RegionFileSchema.safeParse(file({})).success).toBe(false);
  expect(
    RegionFileSchema.safeParse(file({ ...sourced, licence: "CC-BY-NC-4.0" }))
      .success,
  ).toBe(false);
});

test("a region sums up its sites, leaving out what the hand check rejected", () => {
  const fact = (source: string, licence: string) => ({
    source,
    licence,
    retrieved: "2026-12-22",
  });
  const month = (v: number) => Array(12).fill(v);
  const member = (id: string, celsius: number, hand?: object) => ({
    site: { id, region: "thailand", country: "Thailand" },
    files: [
      {
        group: "open",
        temperature: [
          {
            celsius: month(celsius),
            ...fact(`https://example.org/sst?box=${id}`, "public-domain"),
          },
        ],
      },
      {
        group: "cc-by-nc",
        species: ["shark", "crab"].map((s) => ({
          id: s,
          scientificName: s,
          group: "fish",
          records: id === "a" ? 2 : 3,
          ...fact("https://example.org/obs", "CC-BY-NC-4.0"),
        })),
      },
      ...(hand ? [{ group: "corrections", ...hand }] : []),
    ],
  });
  const [region] = regionFiles(
    [
      member("a", 20),
      member("b", 22, {
        exclude: [{ species: "crab", reason: "lives ashore" }],
      }),
      member("c", 90, {
        exclude: [
          { source: "https://example.org/sst?box=c", reason: "too warm" },
        ],
      }),
    ],
    format,
  );
  const files = region.files.map((f: object) => RegionFileSchema.parse(f));
  const open = files.find((f: format.RegionFile) => f.group === "open");
  expect(open.temperature[0].celsius).toEqual(month(21));
  expect(open.temperature[0].source).toBe("https://example.org/sst");
  const seen = files.find((f: format.RegionFile) => f.group === "cc-by-nc");
  expect(
    seen.species.map((s: { id: string; atSites: number; records: number }) => [
      s.id,
      s.atSites,
      s.records,
    ]),
  ).toEqual([
    ["shark", 3, 8],
    ["crab", 2, 5],
  ]);
});

test("one host is asked one thing at a time, and the same thing once", async () => {
  const dir = mkdtempSync(join(tmpdir(), "catalogue-queue-"));
  const real = globalThis.fetch;
  const asked: string[] = [];
  let open = 0;
  let most = 0;
  try {
    globalThis.fetch = async (url) => {
      asked.push(String(url));
      most = Math.max(most, ++open);
      await new Promise((done) => setTimeout(done, 30));
      open--;
      return new Response("", { status: 404 });
    };
    const get = makeGet({ dir, live: true, gap: 0 });
    const one = "https://example.org/1";
    await Promise.allSettled([
      get(one),
      get(one),
      get("https://example.org/2"),
      get("https://example.org/3"),
    ]);
    expect(asked).toHaveLength(3);
    expect(most).toBe(1);
  } finally {
    globalThis.fetch = real;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the published region schema matches the definition (npm run schema)", () => {
  expect(read(join(root, "schema/catalogue-region.v1.schema.json"))).toEqual(
    publishedRegionSchema(),
  );
});

/** Every listed site as the build reads it. */
const built = () =>
  (SITES as Listed[]).map((site) => {
    const folder = join(root, "catalogue", site.id);
    return {
      site,
      files: readdirSync(folder)
        .filter((f) => f !== "missing.json")
        .map((f) => format.FileSchema.parse(read(join(folder, f)))),
    };
  });

test("the committed region files are what the site files give", () => {
  for (const { id, files } of regionFiles(built(), format) as {
    id: string;
    files: format.RegionFile[];
  }[]) {
    const committed = readdirSync(join(regions, id))
      .filter((f) => f !== "corrections.json")
      .sort();
    expect(committed, id).toEqual(files.map((f) => `${f.group}.json`).sort());
    for (const f of files)
      expect(read(join(regions, id, `${f.group}.json`)), id).toEqual(
        JSON.parse(JSON.stringify(RegionFileSchema.parse(f))),
      );
  }
});

test("a hand-made value replaces the open one, and divers' records stay", () => {
  const fact = (licence: string) => ({
    source: "https://example.org/a",
    licence,
    retrieved: "2026-12-22",
  });
  const month = (v: number) => Array(12).fill(v);
  const member = (id: string, hand?: object) => ({
    site: { id, region: "thailand", country: "Thailand" },
    files: [
      {
        group: "open",
        visibility: [{ metres: month(40), ...fact("ESA-CCI-free-and-open") }],
        temperature: [{ celsius: month(28), ...fact("public-domain") }],
      },
      {
        group: "cc-by",
        visibility: [{ metres: month(12), ...fact("CC-BY-4.0") }],
      },
      ...(hand ? [{ group: "corrections", ...hand }] : []),
    ],
  });
  const [region] = regionFiles(
    [
      member("a"),
      member("b", {
        temperature: [{ celsius: month(20), ...fact("facts") }],
        visibility: [{ metres: month(10), guess: true }],
      }),
    ],
    format,
  );
  const of = (group: string) =>
    region.files.find((f: format.RegionFile) => f.group === group);
  // Only site a's satellite temperature is left, and the hand-made 20 is not copied into an open file.
  expect(of("open").temperature[0].celsius).toEqual(month(28));
  expect(of("open").temperature[0].note).toContain("1 listed site(s), a;");
  expect(of("cc-by").visibility[0].note).toContain("2 listed site(s), a, b;");
});

test("sites too different for one figure are kept apart", () => {
  const month = (v: number) => Array(12).fill(v);
  const member = (id: string, celsius: number, heightM: number) => ({
    site: { id, region: "thailand", country: "Thailand" },
    files: [
      {
        group: "open",
        temperature: [
          {
            celsius: month(celsius),
            source: "https://a.example/?x",
            licence: "public-domain",
            retrieved: "2026-12-22",
          },
        ],
        waves: [
          {
            heightM: month(heightM),
            source: "https://a.example/?y",
            licence: "PacIOOS-free",
            retrieved: "2026-12-22",
          },
        ],
      },
    ],
  });
  const open = (a: number, b: number, c: number, d: number) =>
    regionFiles([member("a", a, c), member("b", b, d)], format)[0].files[0];
  const close = open(20, 24, 0.5, 1.5);
  expect(close.temperature).toHaveLength(1);
  expect(close.waves).toHaveLength(1);
  const apart = open(20, 24.5, 0.5, 1.6);
  expect(apart.temperature.map((t: { of: string }) => t.of)).toEqual([
    "a",
    "b",
  ]);
  expect(apart.waves.map((t: { of: string }) => t.of)).toEqual(["a", "b"]);
  expect(RegionFileSchema.safeParse(apart).success).toBe(true);
});

test("sea figures are not reported missing for a fresh-water region", () => {
  const month = Array(12).fill(3);
  const region = (fresh: boolean) =>
    report(
      [
        {
          site: { id: "a", name: "A", fresh },
          resolved: undefined,
          missing: [],
        },
      ],
      [
        {
          id: "iceland",
          files: [
            {
              name: "Iceland",
              group: "open",
              sites: ["a"],
              temperature: [{ celsius: month, guess: true }],
            },
          ],
        },
      ],
    ).split("## Region: Iceland")[1];
  expect(region(true)).toContain(
    "**Does not apply (fresh water):** waves by month, tropical storms by month.",
  );
  expect(region(true)).not.toMatch(/Missing:\*\*.*(waves|storm)/);
  expect(region(true)).toContain(
    "| temperature by month | the same every month, 3.0 °C | guess |",
  );
  expect(region(false)).not.toContain("Does not apply");
  expect(region(false)).toMatch(/Missing:\*\*.*waves by month/);
});

test("the report marks an approximate position", () => {
  const position = (note?: string) =>
    report([
      {
        site: { id: "a", name: "A" },
        resolved: {
          location: [{ latitude: 1, longitude: 2, note, guess: true }],
          depth: [],
          text: [],
          temperature: [],
          visibility: [],
          season: [],
          records: [],
          species: [],
          vegetation: [],
          traits: [],
          waves: [],
          wind: [],
          storms: [],
          conflicts: [],
        },
        missing: [],
      },
    ]);
  expect(position("approximate: the harbour as a whole")).toContain(
    "| position | 1.0000, 2.0000 (approximate) |",
  );
  expect(position()).toContain("| position | 1.0000, 2.0000 |");
});
