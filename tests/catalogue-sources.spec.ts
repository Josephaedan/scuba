// Each source adapter on a small made-up answer, with the numbers it must give. No network: `get` serves the
// answers from memory.
import { expect, test } from "@playwright/test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { FileSchema, resolve, toSiteParts } from "../catalogue/schema";
// @ts-expect-error A plain Node script, without types.
import { fault, makeGet } from "../scripts/catalogue/cache.mjs";
// @ts-expect-error A plain Node script, without types.
import { collect } from "../scripts/catalogue/collect.mjs";
// @ts-expect-error A plain Node script, without types.
import { SOURCES, traitFacts } from "../scripts/catalogue/sources.mjs";

type Answer = string | Buffer | object;
type Fact = { group: string; section: string; fact: Record<string, any> };
const site = {
  id: "small",
  name: "Small",
  lat: 10,
  lon: 20,
  radiusKm: 1,
  match: /small/i,
};

/** `get`, answering from the first pattern the address matches, and noting every address asked for. */
function answers(table: [RegExp, Answer | ((url: string) => Answer)][]) {
  const asked: string[] = [];
  const get = async (url: string) => {
    asked.push(url);
    const found = table.find(([pattern]) => pattern.test(decodeURI(url)));
    if (!found) throw new Error(`no answer for ${url}`);
    const value =
      typeof found[1] === "function" ? found[1](decodeURI(url)) : found[1];
    const body = Buffer.isBuffer(value)
      ? value
      : Buffer.from(
          typeof value === "string" ? value : JSON.stringify(value),
          "utf8",
        );
    return {
      url,
      retrieved: "2026-12-22",
      buffer: () => body,
      text: () => body.toString("utf8"),
      json: () => JSON.parse(body.toString("utf8")),
    };
  };
  return { get, asked };
}
const run = async (
  name: keyof typeof SOURCES,
  where: object,
  get: unknown,
): Promise<Fact[]> => (SOURCES[name] as any)(where, get, new Map());
const only = (facts: Fact[], section: string) =>
  facts.filter((f) => f.section === section).map((f) => f.fact);
const year = (values: Record<number, number>) =>
  Array.from({ length: 12 }, (_, i) => values[i + 1] ?? null);

test("open lists: a matching record near the site, and no other", async () => {
  const csv = `id,name,alt_names,lat,lon,country,max_depth_m,description,sources
a,Small Reef,,10.001,20.001,X,18,"Sand, then ""rock""",osm:1
b,Small Reef,,11,20,X,99,,osm:2
c,Other,,10,20,X,99,,osm:3
`;
  const facts = await run(
    "dive-sites-open",
    site,
    answers([[/divesites/, csv]]).get,
  );
  expect(only(facts, "depth")).toEqual([
    expect.objectContaining({ kind: "max", metres: 18, licence: "ODbL-1.0" }),
  ]);
  expect(only(facts, "text")[0].text).toBe('Sand, then "rock"');

  const geo = (license: string, depth_to: number) =>
    JSON.stringify({
      properties: {
        name: "Small",
        depth_to,
        extensions: { opendivingcommons: { license, source: "s" } },
      },
      geometry: { coordinates: [20, 10] },
    });
  const tar = [geo("CC0-1.0", 12), geo("ODbL-1.0", 14), geo("other", 16)].map(
    (text, i) => {
      const block = Buffer.alloc(512 + Math.ceil(text.length / 512) * 512);
      block.write(`${i}.geojson`, 0);
      block.write(text.length.toString(8).padStart(11, "0"), 124);
      block.write("0", 156);
      block.write(text, 512);
      return block;
    },
  );
  const open = await run(
    "opendiving-commons",
    site,
    answers([
      [/tar\.gz/, gzipSync(Buffer.concat([...tar, Buffer.alloc(1024)]))],
    ]).get,
  );
  expect(
    open
      .filter((f) => f.section === "depth")
      .map((f) => [f.group, f.fact.metres]),
  ).toEqual([
    ["open", 12],
    ["odbl", 14],
  ]);
});

test("Wikimedia text: disclaimers, long paragraphs and depths", async () => {
  const page = (extract: string) => ({
    query: { pages: { 1: { extract, fullurl: "https://example.org/p" } } },
  });
  const read = (extract: string) =>
    run(
      "Wikivoyage",
      { ...site, wikivoyage: "P" },
      answers([[/wikivoyage/, page(extract)]]).get,
    );
  const disclaimer =
    "This article is intended to provide the qualified diver with information. Use it at your own risk.";
  expect(
    only(
      await read(`${disclaimer}\n\n== Understand ==\nA section further down.`),
      "text",
    ),
  ).toEqual([]);
  const real = "A small reef of granite boulders with a wall on its east side.";
  const after = await read(
    `${disclaimer}\n${real}\n== Hazards ==\nUse it at your own risk.\n== Depth ==\nA maximum depth is reached after 20 minutes. The maximum depth here is 34 metres.`,
  );
  expect(only(after, "text").map((t) => [t.kind, t.text])).toEqual([
    ["description", real],
  ]);
  expect(only(after, "depth")[0].metres).toBe(34);
  const minutes = await read(
    `${real}\n== Depth ==\nThe maximum depth is reached in 20 minutes.`,
  );
  expect(only(minutes, "depth")).toEqual([]);

  const unending = "word ".repeat(200).trim();
  const cut = only(await read(unending), "text")[0].text;
  expect(cut.length).toBeGreaterThan(550);
  expect(cut.length).toBeLessThanOrEqual(601);
  expect(cut.endsWith("word…")).toBe(true);
  const sentences = `${"a".repeat(300)}. ${"b".repeat(200)}! ${"c".repeat(200)}.`;
  expect(only(await read(sentences), "text")[0].text).toMatch(/^a+\. b+!$/);
});

test("UKHO: a least depth only when it is known", async () => {
  const wreck = (depth: number, depth_qual: string) => ({
    properties: {
      name: "SMALL",
      wreck_id: 1,
      depth,
      water_dept: 31,
      depth_qual,
    },
    geometry: { coordinates: [20, 10] },
  });
  const where = { ...site, wrecks: /small/i };
  const read = async (...features: object[]) =>
    only(
      await run(
        "UKHO wrecks (EMODnet)",
        where,
        answers([[/emodnet/, { features }]]).get,
      ),
      "depth",
    ).map((d) => [d.kind, d.metres]);
  expect(
    await read(wreck(11, "least depth unknown, safe clearance at value shown")),
  ).toEqual([["charted-seabed", 31]]);
  expect(await read(wreck(12, "least depth known"))).toEqual([
    ["charted-seabed", 31],
    ["min", 12],
  ]);
  // A box that would run over the 180 degree meridian is refused, not asked for.
  const { get, asked } = answers([[/./, { features: [] }]]);
  await expect(
    run("UKHO wrecks (EMODnet)", { ...where, lon: 179.999 }, get),
  ).rejects.toThrow(/not supported/);
  expect(asked).toEqual([]);
});

const taxon = (id: number, name: string, ancestor = 47178) => ({
  count: id,
  taxon: { id, name, ancestor_ids: [ancestor, id] },
});

test("iNaturalist: every page, month by month, and nearby animals apart", async () => {
  const at = [
    taxon(1, "Aa bb"),
    taxon(2, "Cc dd", 196614),
    taxon(3, "Pachygrapsus ee", 47186),
  ];
  const second = [taxon(4, "Ff gg")];
  const { get, asked } = answers([
    [/histogram/, { results: { month_of_year: { 1: 5, 3: 2, 12: 7 } } }],
    [
      /obscured/,
      {
        total_results: 3,
        results: [
          taxon(4, "Ff gg"),
          taxon(5, "Hh ii", 372234),
          taxon(6, "Periophthalmus jj"),
        ],
      },
    ],
    [/month=3&page=2/, { total_results: 501, results: [taxon(4, "Ff gg")] }],
    [/month=3$/, { total_results: 501, results: [] }],
    [/month=12$/, { total_results: 1, results: [taxon(1, "Aa bb")] }],
    [/month=/, { total_results: 0, results: [] }],
    [/&page=2$/, { total_results: 501, results: second }],
    [/species_counts/, { total_results: 501, results: at }],
  ]);
  const facts = await run("iNaturalist", site, get);
  expect(only(facts, "records")[0].counts).toEqual([
    5, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 7,
  ]);
  const species = Object.fromEntries(
    only(facts, "species").map((s) => [s.scientificName, s]),
  );
  // The shore crab and the mudskipper are left out, from both searches.
  expect(Object.keys(species).sort()).toEqual([
    "Aa bb",
    "Cc dd",
    "Ff gg",
    "Hh ii",
  ]);
  expect(species["Ff gg"]).toMatchObject({ records: 4 });
  expect(species["Ff gg"].nearbyOnly).toBeUndefined();
  expect(species["Ff gg"].monthly).toEqual([
    0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]);
  expect(species["Aa bb"].monthly).toEqual([
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1,
  ]);
  expect(species["Cc dd"].group).toBe("shark-ray");
  expect(species["Hh ii"]).toMatchObject({
    nearbyOnly: true,
    group: "turtle-mammal",
  });
  expect(species["Hh ii"].records).toBeUndefined();
  expect(asked.filter((u) => u.includes("page=2"))).toHaveLength(2);
});

const surveys = `FID,latitude,longitude,survey_date,visibility
a,10,20,2020-01-05,4
b,10,20,2021-01-05,6
c,10,20,2022-01-05,20
d,10,20,2022-12-05,9
e,10.5,20,2022-03-05,30
`;
const sighting = (name: string, cls: string, id: number, month: string) =>
  `f,10,20,2022-${month}-05,${id},${name},${cls},${id * 10}`;
const m1 = [
  "FID,latitude,longitude,survey_date,survey_id,species_name,class,size_class",
  sighting("Aa bb", "Actinopterygii", 1, "02"),
  sighting("Aa bb", "Actinopterygii", 2, "02"),
  sighting("Aa bb", "Actinopterygii", 2, "02"),
  sighting("Kk ll", "Scyphozoa", 3, "11"),
  sighting("Mm nn", "Elasmobranchii", 4, "11"),
  sighting("Scarus spp.", "Actinopterygii", 5, "11"),
].join("\n");

test("Reef Life Survey: median visibility, surveys apart from observations, and groups", async () => {
  const facts = await run(
    "Reef Life Survey",
    site,
    answers([
      [/survey_list/, surveys],
      [/ep_m1/, m1],
    ]).get,
  );
  expect(only(facts, "visibility")[0].metres).toEqual(year({ 1: 6, 12: 9 }));
  const [first, ...rest] = only(facts, "species");
  expect(first).toMatchObject({
    scientificName: "Aa bb",
    surveys: 2,
    maxSeenCm: 20,
    monthlySurveys: [0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  });
  expect(first.records ?? first.monthly).toBeUndefined();
  expect(rest.map((s) => [s.scientificName, s.group])).toEqual([
    ["Kk ll", "invertebrate"],
    ["Mm nn", "shark-ray"],
  ]);
});

/** An ERDDAP table: a near cell with these values by month, and a farther one with less data. */
const grid = (rows: [number, number][]) =>
  [
    "time,latitude,longitude,value",
    "UTC,degrees_north,degrees_east,x",
    ...rows.map(([m, v], i) => {
      const month = String(m).padStart(2, "0");
      return `${2016 + i}-${month}-16T00:00:00Z,10.02,20.02,${v}`;
    }),
    "2016-01-16T00:00:00Z,10.09,20.09,999",
    "2016-05-16T00:00:00Z,10.02,20.02,NaN",
  ].join("\n");
const values: [number, number][] = [
  [1, 0.1],
  [1, 0.2],
  [1, 0.9],
  [12, 0.17],
];

test("grids: the mean, or the clarity estimate from the median, in the right month", async () => {
  const get = answers([[/erddap/, grid(values)]]).get;
  const row = async (name: keyof typeof SOURCES, key: string) =>
    (await run(name, site, get))[0].fact[key];
  expect(await row("NOAA Coral Reef Watch", "celsius")).toEqual(
    year({ 1: 0.4, 12: 0.2 }),
  );
  // 1.7 / median of 0.1, 0.2, 0.9; and 1.7 / 0.17.
  expect(await row("ESA OC-CCI", "metres")).toEqual(year({ 1: 8.5, 12: 10 }));
  expect(await row("WaveWatch III", "heightM")).toEqual(
    year({ 1: 0.4, 12: 0.2 }),
  );
  expect(await row("CCMP", "metresPerSecond")).toEqual(
    year({ 1: 0.4, 12: 0.2 }),
  );
});

/** A .zip holding one stored .dbf with these rows. */
function stormZip(rows: Record<string, string>[]) {
  const names = Object.keys(rows[0]);
  const width = 24;
  const head = 32 + 32 * names.length + 1;
  const dbf = Buffer.alloc(head + rows.length * (1 + names.length * width), 32);
  dbf.fill(0, 0, head);
  dbf.writeUInt32LE(rows.length, 4);
  dbf.writeUInt16LE(head, 8);
  dbf.writeUInt16LE(1 + names.length * width, 10);
  names.forEach((n, i) => {
    dbf.write(n, 32 + 32 * i, "latin1");
    dbf[32 + 32 * i + 16] = width;
  });
  dbf[head - 1] = 0x0d;
  rows.forEach((r, i) =>
    names.forEach((n, j) =>
      dbf.write(r[n], head + i * (1 + names.length * width) + 1 + j * width),
    ),
  );
  const name = Buffer.from("p.dbf");
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(name.length, 26);
  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt32LE(dbf.length, 20);
  entry.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(local.length + name.length + dbf.length, 16);
  return Buffer.concat([local, name, dbf, entry, name, end]);
}

test("storms: days a year of tropical storms nearby, across the 180 degree meridian", async () => {
  const point = (
    date: string,
    extra: Partial<Record<string, string>> = {},
  ) => ({
    SEASON: date.slice(0, 4),
    ISO_TIME: `${date} 00:00:00`,
    LAT: "10",
    LON: "-179.9",
    USA_WIND: "50",
    WMO_WIND: "",
    NATURE: "TS",
    ...extra,
  });
  const zip = stormZip([
    // Twelve more days, so that a wrong number of years shows in the rounding.
    ...Array.from({ length: 12 }, (_, i) => point(`2010-02-${i + 10}`)),
    point("2000-02-01"),
    point("2000-02-01"),
    point("2001-02-01"),
    point("2002-02-01", { USA_WIND: "", WMO_WIND: "40", NATURE: "NR" }),
    point("2003-02-01", { NATURE: "ET" }),
    point("2004-02-01", { NATURE: "SS" }),
    point("2005-02-01", { USA_WIND: "30" }),
    point("2006-02-01", { LON: "170" }),
    point("1990-02-01"),
  ]);
  const facts = await run(
    "IBTrACS",
    { ...site, lon: 179.9 },
    answers([[/IBTrACS/, zip]]).get,
  );
  // Fifteen days in thirty years.
  expect(facts[0].fact.daysPerYear).toEqual([
    0, 0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]);
});

test("traits: a fish of fresh water only is dropped at a sea site", () => {
  const row = (Saltwater: number, Brack: number) => ({
    Saltwater,
    Brack,
    Length: 30,
    DepthRangeDeep: "NA",
  });
  const tables = [
    {
      response: { url: "https://example.org/t", retrieved: "2026-12-22" },
      rows: new Map([
        ["River fish", row(0, 0)],
        ["Estuary fish", row(0, 1)],
        ["Reef fish", row(1, 0)],
      ]),
    },
  ];
  const animals = new Map([
    ["River fish", "river"],
    ["Estuary fish", "estuary"],
    ["Reef fish alba", "reef"],
  ]);
  const sea = traitFacts(site, tables, animals);
  expect([...sea.freshOnly]).toEqual(["river"]);
  expect(sea.facts.map((f: Fact) => [f.fact.id, f.fact.lengthCm])).toEqual([
    ["estuary", 30],
    ["reef", 30],
  ]);
  expect(
    traitFacts({ ...site, fresh: true }, tables, animals).facts,
  ).toHaveLength(3);
});

test("an animal seen at the site by any source is not only nearby", async () => {
  const facts = (
    await collect(
      site,
      answers([
        [/histogram/, { results: { month_of_year: {} } }],
        [/obscured/, { total_results: 1, results: [taxon(9, "Aa bb")] }],
        [/species_counts/, { total_results: 0, results: [] }],
        [/survey_list/, surveys],
        [/ep_m1/, m1],
      ]).get,
    )
  ).facts as Fact[];
  const seen = only(facts, "species").filter(
    (s) => s.scientificName === "Aa bb",
  );
  expect(seen).toEqual([expect.objectContaining({ surveys: 2 })]);
  expect(seen[0].nearbyOnly).toBeUndefined();
});

const from = { source: "https://example.org/s", retrieved: "2026-12-22" };
const file = (group: string, body: object) =>
  FileSchema.parse({
    schemaVersion: 1,
    id: "small",
    name: "Small",
    group,
    ...body,
  });
const flat = (v: number) => Array(12).fill(v);

test("read together: species merge, and what copies into a site file", () => {
  const cc = { ...from, licence: "CC-BY-NC-4.0" };
  const by = { ...from, licence: "CC-BY-4.0" };
  const open = { ...from, licence: "ESA-CCI-free-and-open" };
  const inat = file("cc-by-nc", {
    species: [
      { id: "both", name: "Both", records: 3, ...cc },
      { id: "near", nearbyOnly: true, ...cc },
    ],
  });
  const rls = file("cc-by", {
    species: [
      { id: "both", name: "Other name", surveys: 7, maxSeenCm: 40, ...by },
      { id: "diver", surveys: 2, ...by },
    ],
  });
  const satellite = file("open", {
    visibility: [{ metres: flat(30), ...open }],
  });
  const r = resolve([rls, satellite, inat]);
  expect(r.species.find((s) => s.id === "both")).toMatchObject({
    name: "Both",
    records: 3,
    surveys: 7,
    maxSeenCm: 40,
  });
  const parts = toSiteParts(r);
  expect(parts.species.map((s) => s.id)).toEqual(["both", "diver"]);
  expect(parts.conditions.visibility).toBeUndefined();
});

test("read together: measured visibility months beat a guess, which fills gaps", () => {
  const measured = file("cc-by", {
    visibility: [
      { metres: year({ 9: 20, 10: 15 }), ...from, licence: "CC-BY-4.0" },
    ],
  });
  const guess = file("corrections", {
    visibility: [{ metres: flat(12), guess: true }],
  });
  const r = resolve([measured, guess]);
  expect(toSiteParts(r).conditions.visibility).toMatchObject({
    metres: [12, 12, 12, 12, 12, 12, 12, 12, 20, 15, 12, 12],
    guess: true,
  });
  expect(r.visibility[0].note).toContain("months 9, 10:");
});

test("read together: positions either side of the 180 degree meridian are close", () => {
  const at = (longitude: number) => ({
    latitude: 0,
    longitude,
    ...from,
    licence: "ODbL-1.0",
  });
  const two = (a: number, b: number) =>
    resolve([file("odbl", { location: [at(a), at(b)] })]).conflicts;
  expect(two(179.9999, -179.9999)).toEqual([]);
  expect(two(179.99, -179.99)).toEqual([
    "position: sources are up to 2224 m away",
  ]);
});

test("an error sent as a success is refused and not kept", async () => {
  const xml = Buffer.from("<?xml version='1.0'?><ServiceExceptionReport/>");
  const csvUrl = "https://example.org/ows?outputFormat=csv";
  const apiUrl = "https://example.org/w/api.php?format=json";
  expect(fault(csvUrl, xml)).toBeDefined();
  expect(fault(csvUrl, Buffer.from("FID,a\n"))).toBeUndefined();
  expect(fault(apiUrl, Buffer.from('{"error":{"code":"x"}}'))).toBeDefined();
  expect(fault(apiUrl, Buffer.from("<html>"))).toBeDefined();
  expect(fault(apiUrl, Buffer.from('{"query":{}}'))).toBeUndefined();

  const dir = mkdtempSync(join(tmpdir(), "catalogue-cache-"));
  const real = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(xml);
    await expect(makeGet({ dir, live: true })(csvUrl)).rejects.toThrow(
      /bad reply/,
    );
    expect(readdirSync(dir)).toEqual([]);
  } finally {
    globalThis.fetch = real;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an outage is not kept as missing data, but a definite refusal is", async () => {
  const dir = mkdtempSync(join(tmpdir(), "catalogue-cache-"));
  const real = globalThis.fetch;
  const url = "https://example.org/ows?outputFormat=csv";
  try {
    globalThis.fetch = async () => new Response("", { status: 503 });
    await expect(makeGet({ dir, live: true })(url)).rejects.toThrow(
      /503, try again later/,
    );
    expect(readdirSync(dir)).toEqual([]);
    globalThis.fetch = async () => new Response("", { status: 404 });
    await expect(makeGet({ dir, live: true })(url)).rejects.toThrow(/HTTP 404/);
    await expect(makeGet({ dir, live: false })(url)).rejects.toThrow(
      /HTTP 404/,
    );
  } finally {
    globalThis.fetch = real;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an article on more than the site gives neither position nor depth", async () => {
  const article = {
    query: {
      pages: {
        1: {
          extract:
            "A reef system off a long coast, with many places to dive.\n== Depth ==\nThe maximum depth is 30 metres.",
          coordinates: [{ lat: 1, lon: 2 }],
          fullurl: "https://en.wikivoyage.org/wiki/P",
        },
      },
    },
  };
  const facts = await run(
    "Wikivoyage",
    { ...site, wikivoyage: "P", articleOn: "the whole reef" },
    answers([[/wikivoyage/, article]]).get,
  );
  expect(facts.map((f: Fact) => f.section)).toEqual(["text"]);
  expect(facts[0].fact.note).toContain("the whole reef");
});

test("a picked map object or area article gives only a position", async () => {
  const way = {
    elements: [
      { type: "way", id: 7 },
      { type: "node", lat: 10, lon: 20 },
      { type: "node", lat: 12, lon: 22 },
    ],
  };
  const osm = await run(
    "OpenStreetMap",
    { ...site, osm: [{ type: "way", id: 7, note: "approximate: middle" }] },
    answers([[/way\/7\/full/, way]]).get,
  );
  expect(osm).toEqual([
    {
      group: "odbl",
      section: "location",
      fact: expect.objectContaining({
        latitude: 11,
        longitude: 21,
        note: "approximate: middle",
        source: "https://www.openstreetmap.org/way/7",
      }),
    },
  ]);
  const article = {
    query: {
      pages: {
        1: {
          coordinates: [{ lat: 1, lon: 2 }],
          fullurl: "https://en.wikipedia.org/wiki/A",
        },
      },
    },
  };
  const area = await run(
    "Wikipedia area point",
    { ...site, areaArticle: { title: "A", note: "approximate: an area" } },
    answers([[/titles=A/, article]]).get,
  );
  expect(area.map((f: Fact) => [f.group, f.section, f.fact.latitude])).toEqual([
    ["cc-by-sa", "location", 1],
  ]);
});
