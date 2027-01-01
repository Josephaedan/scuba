// The page is given its own bundle (a site's species list and their entries), as a host page would.
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { families, isMacroFamily } from "../src/species/schema";
import { entryJson, root } from "./entries";
import {
  busy,
  capturesDir,
  guard,
  openDive,
  openFast,
  target,
} from "./helpers";

const base = target.split("?")[0];
mkdirSync(capturesDir, { recursive: true });

/** A species that exists only here: data, with no code of its own. */
const tomato = () => ({
  ...entryJson("ocellaris-anemonefish"),
  id: "tomato-anemonefish",
  name: "Tomato Anemonefish",
  scientificName: "Amphiprion frenatus",
});

const broken = () => {
  const e = { ...entryJson("black-marlin"), id: "broken-marlin" };
  delete e.size;
  return e;
};

/** The minimal site with a species list of its own. */
const siteWith = (species: object[]): object => ({
  ...(JSON.parse(
    readFileSync(join(root, "sites/minimal.json"), "utf8"),
  ) as object),
  species,
});

const bundle = () => ({
  site: siteWith([
    { id: "ocellaris-anemonefish", records: 14, abundance: 0.5 },
    { id: "tomato-anemonefish", records: 3 },
    {
      id: "peacock-grouper",
      name: "Peacock Grouper",
      scientificName: "Cephalopholis argus",
      family: "grouper",
      records: 2,
    },
    { id: "black-marlin" },
    {
      id: "giant-oarfish",
      name: "Giant Oarfish",
      scientificName: "Regalecus glesne",
      family: "oarfish",
    },
    { id: "nameless" },
    { id: "broken-marlin" },
    // A school with no station of its own at this site.
    { id: "bigeye-trevally", abundance: 0.1 },
  ]),
  entries: [
    entryJson("ocellaris-anemonefish"),
    entryJson("black-marlin"),
    tomato(),
    broken(),
    entryJson("bigeye-trevally"),
  ],
});

async function open(page: Page, fish: string) {
  await page.addInitScript((b) => {
    window.__bundle = b;
  }, bundle());
  await openDive(page, `${base}?fish=${fish}`);
  await busy(page, 1500);
}

const shown = (page: Page) =>
  page.evaluate(() =>
    window.__t.indiv
      .filter((f) => f.b === "show")
      .map((f) => [f.n, f.F.constructor.name]),
  );

test("a new species entry appears with no code of its own", async ({
  page,
}) => {
  const g = guard(page);
  await open(page, "tomato");
  expect(await shown(page)).toEqual([["Tomato Anemonefish", "Clownfish"]]);
  const label = page.locator("#label");
  await expect(label).toContainText("Tomato Anemonefish");
  await expect(label).toContainText("Amphiprion frenatus");
  await expect(label).toContainText("3 iNaturalist records");
  await expect(label).not.toContainText("approximate appearance");
  // abundance 0.5 halves the entry's 14 ocellaris.
  const ocellaris = await page.evaluate(
    () =>
      window.__t.indiv.filter(
        (f) => f.n === "Ocellaris Anemonefish" && f.b !== "show",
      ).length,
  );
  expect(ocellaris).toBe(7);
  // And a tenth of the school of 190.
  expect(await page.evaluate(() => window.__t.sch.map((s) => s.k))).toEqual([
    19,
  ]);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("a species with no entry gets its family's look, labelled approximate", async ({
  page,
}) => {
  const g = guard(page);
  await open(page, "peacockgrouper");
  expect(await shown(page)).toEqual([["Peacock Grouper", "Grouper"]]);
  const label = page.locator("#label");
  await expect(label).toContainText("Peacock Grouper");
  await expect(label).toContainText("approximate appearance");
  await expect(label).toContainText("2 iNaturalist records");
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("a species with no records is labelled as not recorded here", async ({
  page,
}) => {
  await open(page, "marlin");
  await expect(page.locator("#label")).toContainText(
    "Not in the records for this site",
  );
});

test("species that cannot be shown give a clear message and the dive runs", async ({
  page,
}) => {
  const g = guard(page);
  await open(page, "oarfish");
  expect(await shown(page)).toEqual([]);
  const notice = page.locator("#notice");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("Giant Oarfish");
  await expect(notice).toContainText('no known family "oarfish"');
  await expect(notice).toContainText("nameless");
  // An invalid entry is named, with the trait that is wrong.
  await expect(notice).toContainText("broken-marlin");
  await expect(notice).toContainText("size");
  await expect(notice).toContainText(
    '"broken-marlin": its species entry is invalid',
  );
  await expect(notice).not.toContainText('"broken-marlin": there is no');
  const names = await page.evaluate(() => window.__zoo.map((f) => f.name));
  expect(names).toEqual([
    "Ocellaris Anemonefish",
    "Tomato Anemonefish",
    "Peacock Grouper",
    "Black Marlin",
    "Bigeye Trevally",
  ]);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("every family can stand in for a species with no entry", async ({
  page,
}) => {
  const g = guard(page);
  const names = Object.keys(families);
  await page.addInitScript(
    (site) => {
      window.__bundle = { site, entries: [] };
    },
    siteWith(
      names.map((id) => ({
        id,
        family: id,
        name: `Some ${id}`,
        scientificName: id,
      })),
    ),
  );
  await openDive(page, `${base}?fish=all`);
  await busy(page, 1000);
  const small = names.filter(isMacroFamily);
  expect(await shown(page)).toHaveLength(names.length - small.length);
  // the small animals are kept apart from the fish, and come after them in ?fish=all
  const approximate = await page.evaluate(() => [
    ...window.__zoo.filter((f) => f.approximate).map((f) => f.family),
    ...window.__macro.kinds
      .filter((k) => k.species.approximate)
      .map((k) => k.species.entry.family),
  ]);
  expect(approximate).toEqual(names);
  await expect(page.locator("#notice")).toBeHidden();
  // Each look in turn: a wrong pattern would break the shaders and log a GPU error.
  for (let id = 0; id < names.length; id++) {
    await page.evaluate((i) => {
      window.__show.id = i;
    }, id);
    await busy(page, 200);
    await page.screenshot({
      path: join(capturesDir, `family-${names[id]}.png`),
    });
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("a school and a cruiser use the stations the site gives them", async ({
  page,
}) => {
  const loop = { x: 3, depth: 9, z: 20, radius: { x: 4, z: 4 }, rise: 0 };
  const school = { x: -20, depth: 6, z: 12 };
  await page.addInitScript(
    (b) => {
      window.__bundle = b;
    },
    {
      site: siteWith([
        { id: "bigeye-trevally", abundance: 0.1, station: { school } },
        { id: "black-marlin", station: { loop } },
      ]),
      entries: [entryJson("bigeye-trevally"), entryJson("black-marlin")],
    },
  );
  await openFast(page, base);
  await busy(page, 500);
  const { at, path } = await page.evaluate(() => ({
    at: window.__t.sch[0].at,
    path: window.__t.indiv[0].path,
  }));
  expect(at).toEqual([-20, -6, 12]);
  expect(path).toEqual({ c: [3, -9, 20], r: [4, 4], rise: 0 });
});

test("a school with no station gathers in open water above the sand", async ({
  page,
}) => {
  await open(page, "marlin");
  const { at, sand } = await page.evaluate(() => ({
    at: window.__t.sch[0].at,
    sand: window.__site.terrain.sand.depth,
  }));
  expect(at[1]).toBeLessThan(-3);
  expect(at[1]).toBeGreaterThan(-sand + 3);
});

test("a site too deep for anemones has no anemonefish, and still dives", async ({
  page,
}) => {
  const g = guard(page);
  const site = {
    ...siteWith([
      { id: "ocellaris-anemonefish" },
      { id: "blackspotted-puffer" },
    ]),
    terrain: {
      sand: { depth: 34 },
      pieces: [
        {
          type: "pinnacle",
          position: { x: 0, z: 0 },
          crest: { depth: 30 },
          radius: { top: 4, base: 12 },
        },
      ],
    },
  };
  const entries = [
    entryJson("ocellaris-anemonefish"),
    entryJson("blackspotted-puffer"),
  ];
  await page.addInitScript(
    (b) => {
      window.__bundle = b;
    },
    { site, entries },
  );
  await openFast(page, base);
  await busy(page, 500);
  const living = await page.evaluate(() => [
    ...new Set(window.__t.indiv.map((f) => f.n)),
  ]);
  expect(living).toEqual(["Blackspotted Puffer"]);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("names from a site file are shown as text, never as HTML", async ({
  page,
}) => {
  const name = '<img src="x" onerror="window.__hacked = 1">';
  await page.addInitScript(
    (site) => {
      window.__bundle = { site, entries: [] };
    },
    siteWith([{ id: "odd", family: "grouper", name, scientificName: name }]),
  );
  await openFast(page, `${base}?fish=odd`);
  await busy(page, 1500);
  await expect(page.locator("#label b")).toHaveText(name);
  await expect(page.locator("#log")).toContainText(name);
  await expect(page.locator("#ui img")).toHaveCount(0);
  expect(await page.evaluate(() => "__hacked" in window)).toBe(false);
});

test("the demo's own bundle lists the prototype's 22 species first, with refreshed records", async ({
  page,
}) => {
  await openFast(page);
  const list = await page.evaluate(() =>
    window.__zoo.map((f) => `${f.name}:${f.seen}${f.approximate ? "~" : ""}`),
  );
  expect(list).toHaveLength(130);
  expect(list.slice(0, 22)).toEqual([
    "Giant Trevally:20",
    "Longnose Emperor:12",
    "Coral Grouper:12",
    "White-eyed Moray:10",
    "Indian Lionfish:10",
    "Ocellaris Anemonefish:12",
    "Longfin Batfish:10",
    "Yellow Boxfish:4",
    "Red Saddleback Anemonefish:7",
    "Skunk Anemonefish:8",
    "Blackspotted Puffer:7",
    "Bluering Angelfish:8",
    "Rainbow Runner:5",
    "Emperor Angelfish:5",
    "Moorish Idol:3",
    "Bigeye Snapper:2",
    "Twospot Snapper:8",
    "Regal Demoiselle:2",
    "Bigeye Trevally:2",
    "Pickhandle Barracuda:4",
    "Blacktip Reef Shark:0",
    "Black Marlin:0",
  ]);
  await expect(page.locator("#notice")).toBeHidden();
});
