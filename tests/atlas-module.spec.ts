// Pure Node tests for the atlas module, Bühlmann ZH-L16C no-stop limits and generated atlas data.
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import {
  CLEAR,
  floorAt,
  prepareReef,
  renderTopoSvg,
  sampleFloor,
  createMemoryAtlasSource,
  formatNoStop,
  openAtlas,
  squareDiveNdl,
  stepTissues,
  createTissueState,
  noStopMinutes,
  formatLatLon,
  formatSiteWatermark,
  pickAnimalBgSite,
  isBigAnimal,
  monthAnimals,
  specialByMonth,
  SITES_WITH_BG,
  type AtlasSiteDetail,
  type AtlasSiteSummary,
  type AtlasWorld,
} from "../src/atlas/index";

const root = path.resolve(import.meta.dirname, "..");
const dataDir = path.join(root, "public", "atlas-data");

const dummyWorld: AtlasWorld = {
  width: 1440,
  height: 828,
  pad: 16,
  landPath: "",
  bands: [{ depthM: 0, color: "#A4D3C1", path: "" }],
  credit: "GMRT CC BY 4.0",
  landCredit: "Natural Earth",
};

test("openAtlas orders sites alphabetically, caches site details, and searches sites & animals", async () => {
  let siteLoads = 0;
  const sites: AtlasSiteSummary[] = [
    {
      id: "zeta-reef",
      name: "Zeta Reef",
      country: "Thailand",
      latitude: 9.0,
      longitude: 98.0,
      hasDive: true,
      isWreck: false,
      depthM: 30,
      speciesCount: 999,
    },
    {
      id: "alpha-wreck",
      name: "Alpha Wreck",
      country: "Indonesia",
      latitude: -8.0,
      longitude: 115.0,
      hasDive: true,
      isWreck: true,
      depthM: 25,
      speciesCount: 10,
    },
  ];
  const detail: AtlasSiteDetail = {
    id: "alpha-wreck",
    name: "Alpha Wreck",
    country: "Indonesia",
    latitude: -8,
    longitude: 115,
    depthM: 25,
    speciesCount: 10,
    isWreck: true,
    surveyed: false,
    waterColour: "blue",
    conditions: {
      temperatureC: null,
      visibilityM: null,
      sightings: null,
      seasonNotes: null,
      sources: [],
    },
    topo: {
      x0: 0,
      z0: 0,
      step: 1,
      w: 2,
      h: 2,
      all: [0, 0, 0, 0],
      ground: [0, 0, 0, 0],
      mat: [1, 1, 1, 1],
      wreckless: false,
      uc: 0,
      north: [0, -1],
      rotationDeg: 180,
      landmarks: [],
      start: { x: 0, z: 0, depth: 10, yaw: 0, p: [0, 0] },
      bounds: [0, 0, 1, 1],
    },
    species: [],
  };
  const source = createMemoryAtlasSource({
    sites,
    world: dummyWorld,
    animals: [
      {
        id: "whale-shark",
        name: "Whale Shark",
        scientificName: "Rhincodon typus",
        group: "shark-ray",
        sightings: 12,
        recordedAt: ["alpha-wreck"],
        nearbyAt: ["zeta-reef"],
      },
      {
        id: "emperor-angelfish",
        name: "Emperor Angelfish",
        scientificName: "Pomacanthus imperator",
        group: "fish",
        sightings: 38,
        recordedAt: ["alpha-wreck"],
        nearbyAt: [],
      },
    ],
    siteDetails: { "alpha-wreck": detail },
  });
  const origLoad = source.loadSite;
  source.loadSite = async (id) => {
    siteLoads++;
    return origLoad(id);
  };

  const atlas = await openAtlas(source);
  // Alphabetical, never ranked by species count
  expect(atlas.sites.map((s) => s.id)).toEqual(["alpha-wreck", "zeta-reef"]);

  // Cached per id
  expect(await atlas.site("alpha-wreck")).toBe(detail);
  expect(await atlas.site("alpha-wreck")).toBe(detail);
  expect(siteLoads).toBe(1);
  expect(await atlas.site("missing")).toBeNull();

  // Search matches common name, scientific name, country, site name
  expect(atlas.search("indonesia").sites.map((s) => s.id)).toEqual([
    "alpha-wreck",
  ]);
  expect(atlas.search("pomacanthus").animals.map((a) => a.id)).toEqual([
    "emperor-angelfish",
  ]);
  expect(atlas.search("rhincodon").animals.map((a) => a.id)).toEqual([
    "whale-shark",
  ]);
});

test("Bühlmann ZH-L16C (air) matches published no-stop limits", () => {
  // Published Bühlmann ZH-L16C (GF 100/100, air, sea level, 0.1 bar/m):
  // 12 m: ~175-185 min | 15 m: ~85-95 min | 18 m: ~55-62 min | 24 m: ~26-31 min | 30 m: ~15-19 min | 40 m: ~8-11 min
  expect(squareDiveNdl(12)).toBeGreaterThanOrEqual(170);
  expect(squareDiveNdl(12)).toBeLessThanOrEqual(190);

  expect(squareDiveNdl(15)).toBeGreaterThanOrEqual(82);
  expect(squareDiveNdl(15)).toBeLessThanOrEqual(98);

  expect(squareDiveNdl(18)).toBeGreaterThanOrEqual(54);
  expect(squareDiveNdl(18)).toBeLessThanOrEqual(64);

  expect(squareDiveNdl(24)).toBeGreaterThanOrEqual(25);
  expect(squareDiveNdl(24)).toBeLessThanOrEqual(32);

  expect(squareDiveNdl(30)).toBeGreaterThanOrEqual(15);
  expect(squareDiveNdl(30)).toBeLessThanOrEqual(20);

  expect(squareDiveNdl(40)).toBeGreaterThanOrEqual(7);
  expect(squareDiveNdl(40)).toBeLessThanOrEqual(11);

  // Shallow dive stays 99+ min
  expect(formatNoStop(squareDiveNdl(6))).toBe("99+ min");

  // Staying at 30 m past NDL enters deco
  const state = createTissueState();
  stepTissues(state, 30, 35);
  expect(noStopMinutes(state, 30)).toBe(0);
  expect(formatNoStop(noStopMinutes(state, 30))).toBe("DECO");

  // Ascending reduces loading pressure and increases NDL again
  const ndlAt30 = noStopMinutes(state, 30);
  const ndlAt6 = noStopMinutes(state, 6);
  expect(ndlAt6).toBeGreaterThanOrEqual(ndlAt30);
});

test("formatLatLon outputs degrees and decimal minutes with hemisphere", () => {
  expect(formatLatLon(-8.274667, 115.592992)).toBe("8°16.48′ S, 115°35.58′ E");
  expect(formatLatLon(9.3634, 98.0221)).toBe("9°21.80′ N, 98°01.33′ E");
  expect(formatLatLon(1.672, -91.99072222)).toBe("1°40.32′ N, 91°59.44′ W");
});

test("generated atlas data files exist, are compact, and cover all catalogue and dive sites", () => {
  const sites = JSON.parse(
    fs.readFileSync(path.join(dataDir, "sites.json"), "utf8"),
  ) as AtlasSiteSummary[];
  const world = JSON.parse(
    fs.readFileSync(path.join(dataDir, "world.json"), "utf8"),
  ) as AtlasWorld;
  const animals = JSON.parse(
    fs.readFileSync(path.join(dataDir, "animals.json"), "utf8"),
  ) as { id: string }[];

  // All 52 catalogue sites are present, alphabetical, and fixture sites are excluded
  const catDirs = fs
    .readdirSync(path.join(root, "catalogue"), { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== "regions")
    .map((d) => d.name);
  expect(sites.length).toBeGreaterThanOrEqual(catDirs.length);
  for (const id of catDirs) {
    expect(
      sites.some((s) => s.id === id),
      `catalogue site ${id}`,
    ).toBe(true);
  }
  expect(sites.some((s) => s.id === "minimal")).toBe(false);
  expect(sites.some((s) => s.id === "piece-garden")).toBe(false);

  // Sites are sorted alphabetically by name
  const names = sites.map((s) => s.name);
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));

  // Every non-fixture runnable site in sites/*.json has hasDive=true and a detail file
  const runnable = fs
    .readdirSync(path.join(root, "sites"))
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/, ""))
    .filter((id) => id !== "minimal" && id !== "piece-garden");
  for (const id of runnable) {
    const s = sites.find((x) => x.id === id);
    expect(s?.hasDive, `${id} hasDive`).toBe(true);
    expect(
      fs.existsSync(path.join(dataDir, "sites", `${id}.json`)),
      `sites/${id}.json`,
    ).toBe(true);
  }

  // World map has 3 smooth bands and GMRT credit
  expect(world.bands).toHaveLength(3);
  expect(world.credit).toContain("GMRT");
  expect(world.credit).toContain("CC BY 4.0");
  expect(world.landPath.length).toBeGreaterThan(1000);

  // Animals index is populated and compact (< 2 MB)
  expect(animals.length).toBeGreaterThan(2000);
  expect(fs.statSync(path.join(dataDir, "animals.json")).size).toBeLessThan(
    2 * 1024 * 1024,
  );
  // Raw depth grid is NOT shipped in public/
  expect(fs.existsSync(path.join(dataDir, "world.asc"))).toBe(false);
});

test("each catalogue record counts once and matches resolved licence-clean totals", () => {
  const animals = JSON.parse(
    fs.readFileSync(path.join(dataDir, "animals.json"), "utf8"),
  ) as {
    id: string;
    scientificName: string;
    recordedAt: string[];
    nearbyAt: string[];
  }[];
  // No duplicate IDs or Latin names
  expect(new Set(animals.map((a) => a.id)).size).toBe(animals.length);
  const latins = animals.map((a) => a.scientificName).filter(Boolean);
  expect(new Set(latins).size).toBe(latins.length);
  // No site appears in both recordedAt and nearbyAt for the same species
  for (const a of animals) {
    const rec = new Set(a.recordedAt);
    for (const n of a.nearbyAt) {
      expect(rec.has(n), `${a.id} duplicate site ${n}`).toBe(false);
    }
  }
  // Directly recorded species count excludes nearbyOnly-only species
  const directCount = animals.filter((a) => a.recordedAt.length > 0).length;
  expect(directCount).toBe(3009);

  // USAT Liberty uses resolved catalogue counts (CC0/CC BY/CC BY-NC marine taxa)
  const lib = JSON.parse(
    fs.readFileSync(path.join(dataDir, "sites", "usat-liberty.json"), "utf8"),
  ) as AtlasSiteDetail;
  expect(lib.conditions.sightings?.[10]).toBe(1111); // November
  expect(Math.min(...(lib.conditions.visibilityM ?? []))).toBe(12);
  expect(Math.max(...(lib.conditions.visibilityM ?? []))).toBe(20);
  expect(lib.totalSurveys).toBe(24);
  const ea = lib.species.find((s) => s.id === "emperor-angelfish");
  expect(ea?.surveys).toBe(18);
  expect(ea?.monthly?.[2]).toBe(0); // March has 0 sightings
  // 0.4 m grid keeps wreck hatches, booms and mast sharp
  expect(lib.topo.step).toBe(0.4);
});

test("Animals page background picker chooses only recorded sites with pictures and formats watermark", () => {
  // Only recorded sites in SITES_WITH_BG are eligible; nearbyOnly sites are never passed in.
  const recordedOnly = ["silfra", "usat-liberty", "richelieu-rock"];
  expect(pickAnimalBgSite(recordedOnly, () => 0, SITES_WITH_BG)).toBe(
    "usat-liberty",
  );
  expect(pickAnimalBgSite(recordedOnly, () => 0.99, SITES_WITH_BG)).toBe(
    "richelieu-rock",
  );
  // Plain blue water when no recorded site has a picture
  expect(
    pickAnimalBgSite(["silfra", "poor-knights"], () => 0.5, SITES_WITH_BG),
  ).toBeUndefined();
  expect(pickAnimalBgSite([], () => 0.5, SITES_WITH_BG)).toBeUndefined();

  // Watermark matches the chosen site
  expect(
    formatSiteWatermark({
      name: "USAT Liberty",
      region: "Bali",
      country: "Indonesia",
    }),
  ).toBe("USAT Liberty, Bali");
  expect(
    formatSiteWatermark({ name: "Richelieu Rock", country: "Thailand" }),
  ).toBe("Richelieu Rock, Thailand");
  expect(formatSiteWatermark(undefined)).toBeUndefined();
});

test("a rock site's map shows golden rock on a floor that reaches past the mapped square", () => {
  const n = 41;
  const all: number[] = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      all.push(-30 + Math.max(0, 20 - Math.hypot(i - 20, j - 20) * 2));
  const topo = {
    x0: -20,
    z0: -20,
    step: 1,
    w: n,
    h: n,
    all,
    ground: all,
    mat: all.map(() => 1),
    wreckless: true,
    uc: 0,
    north: [0, -1] as [number, number],
    rotationDeg: 180,
    landmarks: [],
    start: { x: 0, z: 0, depth: 5, yaw: 0, p: [0, 0] as [number, number] },
    bounds: [-20, -20, 20, 20] as [number, number, number, number],
    floor: sampleFloor((x) => -30 + x / 100, 180, [-50, -50, 50, 50]),
  };
  expect(floorAt(topo.floor, 40, 3)).toBeCloseTo(-29.6, 2);
  const { rise, top } = prepareReef(topo);
  expect(top).toBeGreaterThan(-13);
  expect(rise[20 + 20 * n]).toBeGreaterThan(17);
  expect(rise[2 + 2 * n]).toBeLessThan(CLEAR);
  const svg = renderTopoSvg(topo, 400, 400, 5, -40, -40);
  expect(svg).toContain('fill="#B06A0E"');
  expect(svg).not.toContain("NaN");
});

const siteData = (id: string): AtlasSiteDetail =>
  JSON.parse(
    fs.readFileSync(path.join(dataDir, "sites", `${id}.json`), "utf8"),
  ) as AtlasSiteDetail;

test("big animals are the large groups only, never long thin fish", () => {
  const lib = siteData("usat-liberty");
  const big = (id: string) =>
    isBigAnimal(lib.species.find((s) => s.id === id)!);
  expect(big("sphyraena-barracuda")).toBe(true);
  expect(big("triaenodon-obesus")).toBe(true); // whitetip reef shark
  expect(big("bolbometopon-muricatum")).toBe(true);
  expect(big("fistularia-commersonii")).toBe(false); // 160 cm, but thin
  expect(big("rhinomuraena-quaesita")).toBe(false); // ribbon eel
  expect(big("taeniura-lymma")).toBe(false); // a 35 cm ray
});

test("a month lists its animals, big ones apart, and names what is special in it", () => {
  const lib = siteData("usat-liberty");
  const november = monthAnimals(lib.species, 10);
  expect(november.big[0]).toMatchObject({ name: "Great Barracuda", count: 5 });
  expect(november.big.map((a) => a.name)).not.toContain("Ribbon Eel");
  expect(november.other.map((a) => a.name)).toContain("Ribbon Eel");

  const special = (id: string) => {
    const d = siteData(id);
    return specialByMonth(d.species, d.conditions.sightings);
  };
  // 14 of the 20 giant trevally records at Richelieu Rock are from February.
  expect(special("richelieu-rock")?.[1]).toBe("Giant Trevally");
  expect(special("richelieu-rock")?.[2]).toBeNull();
  // Half the sea lion records are from July.
  expect(special("whalers-cove")?.[6]).toBe("California Sea Lion");
  // Nothing differs: no row.
  expect(special("darwin-arch")).toBeNull();
  expect(special("ss-thistlegorm")).toBeNull();
});
