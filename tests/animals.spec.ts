// Every fish and larger animal recorded at Richelieu Rock can be met: the site's list against the imported
// catalogue, then the built page. The page tests give it bundles made from the site file and species/.
import { parseSite } from "../src/config/parse";
import { expect, test, type Page } from "@playwright/test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FileSchema, resolve, toSiteParts } from "../catalogue/schema";
import { entryJson, root } from "./entries";
import { busy, guard, openDive, target } from "./helpers";

const base = target.split("?")[0];
const readJson = (path: string) =>
  JSON.parse(readFileSync(join(root, path), "utf8")) as unknown;

interface Item {
  id: string;
  records?: number;
  stream?: string;
  family?: string;
  source?: string;
}
const site = readJson("sites/richelieu-rock.json") as {
  species: Item[];
};
const hasEntry = (id: string) =>
  existsSync(join(root, "species", `${id}.json`));
const bundleOf = (species: Item[]) => ({
  site: { ...site, species },
  entries: species.flatMap((s) => (hasEntry(s.id) ? [entryJson(s.id)] : [])),
});

/**
 * What the imported list holds that the site leaves out. Corals, anemones and sponges are not animals to swim
 * about. Crustaceans and sea slugs belong to the macro tickets, whatever their size. Every fish, and every other
 * animal of 5 cm or more, is listed.
 */
const LEFT_OUT = {
  fixed: [
    "radianthus-magnifica",
    "tubastraea-micranthus",
    "annella-mollis",
    "heteractis-aurora",
    "tubastraea-violacea",
    "tubastraea-coccinea",
    "anthogorgia-caerulea",
    "xestospongia-testudinaria",
    "monanchora-clathrata",
    "acanthella-cavernosa",
  ],
  macro: [
    "phyllidia-varicosa",
    "phyllidiella-nigra",
    "odontodactylus-scyllarus",
    "hymenocera-picta",
    "phestilla-sibogae",
    "goniobranchus-annulatus",
    "rhynchocinetes-durbanensis",
    "pteraeolidia-semperi",
    "hypselodoris-pulchella",
    "phyllidia-coelestis",
    "phyllidia-exquisita",
    "goniosupradens-acutifrons",
    "stenopus-hispidus",
    "thor-amboinensis",
    "neopetrolisthes-maculatus",
    "quadrella-boopsis",
    "diversidoris-flava",
    "xenocarcinus-depressus",
    "phyllidiopsis-phiphiensis",
    "calcinus-gaimardii",
  ],
};

function imported() {
  const folder = join(root, "catalogue/richelieu-rock");
  const entries = readdirSync(folder).filter((f) => f !== "missing.json");
  const files = entries.map((f) =>
    FileSchema.parse(readJson(`catalogue/richelieu-rock/${f}`)),
  );
  return resolve(files);
}

test("every recorded fish and larger animal is in the site list, with its count, source and date", () => {
  const resolved = imported();
  const recorded = toSiteParts(resolved).species as Item[];
  const left = new Set([...LEFT_OUT.fixed, ...LEFT_OUT.macro]);
  const listed = new Map(site.species.map((s) => [s.id, s]));
  const wanted = recorded.filter((s) => !left.has(s.id));
  expect(wanted.length).toBeGreaterThan(100);
  expect(wanted.filter((s) => !listed.has(s.id)).map((s) => s.id)).toEqual([]);
  for (const s of wanted) {
    const item = listed.get(s.id)!;
    expect(item.records, s.id).toBe(s.records);
    expect(item.source, s.id).toMatch(/0\.7 km.*retrieved \d{4}-\d\d-\d\d/);
  }
  // Nothing recorded only nearby is shown as recorded at the site.
  const nearby = resolved.species.filter((s) => s.nearbyOnly);
  expect(nearby.length).toBeGreaterThan(0);
  expect(
    nearby.filter((s) => listed.get(s.id)?.records).map((s) => s.id),
  ).toEqual([]);
  expect([...left].filter((id) => listed.has(id))).toEqual([]);
});

/** Open the built page with a bundle of its own. */
async function open(page: Page, species: Item[], query = "") {
  await page.addInitScript((b) => {
    window.__bundle = b;
    const create = GPUDevice.prototype.createTexture;
    const skins: number[][] = [];
    Object.assign(window, { __skinSizes: skins });
    GPUDevice.prototype.createTexture = function (d) {
      const s = d.size as number[];
      // the painted textures are the only rgba8unorm textures with this usage
      if (d.format === "rgba8unorm" && d.usage === 12)
        skins.push([s[0], s[1], s[2], d.mipLevelCount ?? 1]);
      return create.call(this, d);
    };
    // what each buffer was first filled with: a school's fish start where its buffer says
    const write = GPUQueue.prototype.writeBuffer;
    const first = new Map<GPUBuffer, Float32Array>();
    Object.assign(window, { __first: first });
    GPUQueue.prototype.writeBuffer = function (...args) {
      const [buffer, , data] = args;
      if (data instanceof Float32Array && !first.has(buffer))
        first.set(buffer, data.slice());
      return write.apply(this, args as Parameters<typeof write>);
    };
  }, bundleOf(species));
  await openDive(page, `${base}?${query}`);
}

/** Where each animal was put: its home, which swimming does not move. */
const placed = (page: Page) =>
  page.evaluate(() =>
    window.__t.indiv.map((f) => ({
      name: f.n as string,
      own: Boolean(f.F.own),
      at: [...(f.h as number[])],
      size: f.z as number,
    })),
  );

/** Where each school's fish started, by species. */
const flocks = (page: Page) =>
  page.evaluate(() => {
    const { __first } = window as unknown as {
      __first: Map<GPUBuffer, Float32Array>;
    };
    return Object.fromEntries(
      window.__t.sch.map((s) => [
        s.n,
        Array.from(__first.get(s.bufs[0])!).filter((_, i) => i % 16 < 3),
      ]),
    );
  });

test("the whole list loads with no error, and leaves the first species where they were", async ({
  page,
  context,
}) => {
  const g = guard(page);
  const first = site.species.filter((s) => s.stream !== "own");
  await open(page, site.species);
  const all = await placed(page);
  const other = await context.newPage();
  await open(other, first);
  const few = await placed(other);
  expect(all.filter((f) => !f.own)).toEqual(few);
  expect(all.length).toBeGreaterThan(few.length + 100);
  const schools = await flocks(page);
  const firstSchools = await flocks(other);
  expect(Object.keys(firstSchools).length).toBeGreaterThan(3);
  for (const [name, at] of Object.entries(firstSchools))
    expect(schools[name], name).toEqual(at);
  await expect(page.locator("#msg")).toHaveClass(/off/);
  expect(g.problems).toEqual([]);

  // Leaving out one later species moves no other one.
  const without = await context.newPage();
  const gone = site.species.find((s) => s.id === "octopus-cyanea")!;
  await open(
    without,
    site.species.filter((s) => s !== gone),
  );
  const name = entryJson(gone.id).name;
  expect(await placed(without)).toEqual(all.filter((f) => f.name !== name));

  // Nor does leaving out a later school.
  const fewer = await context.newPage();
  const school = entryJson("siganus-javus").name;
  await open(
    fewer,
    site.species.filter((s) => s.id !== "siganus-javus"),
  );
  const rest = Object.fromEntries(
    Object.entries(schools).filter(([n]) => n !== school),
  );
  expect(Object.keys(rest).length).toBeLessThan(Object.keys(schools).length);
  expect(await flocks(fewer)).toEqual(rest);
});

test("later species are painted into smaller textures, within the memory budget", async ({
  page,
}) => {
  await open(page, site.species);
  const sizes = await page.evaluate(
    () => (window as unknown as { __skinSizes: number[][] }).__skinSizes,
  );
  const species = await page.evaluate(() => window.__zoo.length);
  // body colour, body relief and fins for each of three sizes
  expect(sizes).toHaveLength(9);
  expect(sizes.reduce((n, s) => n + s[2], 0)).toBe(species * 3);
  const bytes = sizes.reduce((sum, [w, h, n, levels]) => {
    for (let m = 0; m < levels; m++)
      sum += Math.max(1, w >> m) * Math.max(1, h >> m) * n * 4;
    return sum;
  }, 0);
  // All at full size would be more than 600 MB.
  expect(bytes / 1048576).toBeLessThan(200);
});

test("a depth range that is upside down is refused by name", () => {
  const list = site.species.map((s, i) =>
    i === 3 ? { ...s, depth: { shallow: 30, deep: 5 } } : s,
  );
  expect(() => parseSite({ ...site, species: list })).toThrow(
    /species\[3\]\.depth/,
  );
});

test("animals that rest or crawl stay on the rock, and only the crawlers move", async ({
  page,
}) => {
  const g = guard(page);
  await open(page, site.species);
  const sample = () =>
    page.evaluate(() =>
      window.__t.indiv
        .filter((f) => f.b === "rest" || f.b === "crawl")
        .map((f) => ({
          name: f.n as string,
          b: f.b as string,
          p: [...(f.p as number[])],
          from: window.__t.smp(f.p as number[]) as number,
          size: f.z as number,
          motion: (f.F as { motion: number }).motion,
        })),
    );
  const before = await sample();
  await busy(page, 6000);
  const after = await sample();
  expect(before.filter((f) => f.b === "rest").length).toBeGreaterThan(5);
  expect(before.filter((f) => f.b === "crawl").length).toBeGreaterThan(1);
  for (const f of after)
    expect(Math.abs(f.from), `${f.name} off the rock`).toBeLessThan(
      0.35 + f.size,
    );
  // Only shapes that have an underside can sit; 2 has arms and 3 sits on rock.
  for (const f of after)
    expect([2, 3], `${f.name} can sit`).toContain(f.motion);
  const moved = after.map((f, i) => ({
    b: f.b,
    d: Math.hypot(...f.p.map((x, k) => x - before[i].p[k])),
  }));
  expect(Math.max(...moved.filter((m) => m.b === "rest").map((m) => m.d))).toBe(
    0,
  );
  expect(
    Math.max(...moved.filter((m) => m.b === "crawl").map((m) => m.d)),
  ).toBeGreaterThan(0.01);
  expect(g.problems).toEqual([]);
});

test("every species the site lists has an entry of its own", () => {
  expect(site.species.filter((s) => s.family || !hasEntry(s.id))).toEqual([]);
});

test("a species with no entry of its own says its appearance is approximate", async ({
  page,
}) => {
  // the site has none left, so one is listed here the way a new record would be
  const unentered = {
    ...site.species.find((s) => s.id === "lutjanus-indicus")!,
    id: "lutjanus-unentered",
    family: "snapper",
    name: "Unentered Snapper",
    scientificName: "Lutjanus sp.",
  };
  await open(page, [...site.species, unentered], "fish=lutjanus-unentered");
  await busy(page, 1500);
  await expect(page.locator("#label")).toContainText("approximate appearance");
});
