// Hard and cup corals, anemones, sponges, black and whip corals, hydroids and turf.
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  busy,
  capturesDir,
  expectNoExtraRequests,
  guard,
  openDive,
  openFast,
  pass,
  target,
} from "./helpers";
import { parseSite } from "../src/config/parse";
import { shapesFor } from "../src/growth/render";
import { findCoral, siteCoral, SPECIES as ALL } from "../src/growth/zoo";
import { compare, freeze, holdableClock } from "./pictures";

mkdirSync(capturesDir, { recursive: true });
const base = target.split("?")[0];
const site = JSON.parse(
  readFileSync(
    new URL("../sites/richelieu-rock.json", import.meta.url),
    "utf8",
  ),
) as { corals: { id: string; scientificName: string; records?: number }[] };
test.beforeEach(({ page }) => holdableClock(page));

/** Id, name, scientific name, what the label says about records, and whether it is a family look. */
const SPECIES = [
  [
    "radianthus-magnifica",
    "Magnificent Sea Anemone",
    "Radianthus magnifica",
    7,
  ],
  ["heteractis-aurora", "Beaded Sea Anemone", "Heteractis aurora", 2],
  ["tubastraea-micranthus", "Black Sun Coral", "Tubastraea micranthus", 4],
  ["tubastraea-coccinea", "Orange Cup Coral", "Tubastraea coccinea", 1],
  ["tubastraea-violacea", "Violet Cup Coral", "Tubastraea violacea", 2],
  ["porites", "Massive Coral", "Porites sp.", 0],
  ["dipsastraea", "Honeycomb Coral", "Dipsastraea sp.", 0],
  ["acropora-table", "Table Coral", "Acropora sp.", 0],
  ["pocillopora", "Cauliflower Coral", "Pocillopora sp.", 1],
  ["pavona-explanulata", "Leaf coral", "Pavona explanulata", 2],
  ["encrusting-coral", "Encrusting Coral", "Montipora sp.", 0],
  [
    "xestospongia-testudinaria",
    "Giant Barrel Sponge",
    "Xestospongia testudinaria",
    2,
  ],
  ["monanchora-clathrata", "Red Encrusting Sponge", "Monanchora clathrata", 1],
  ["acanthella-cavernosa", "Cavernous Sponge", "Acanthella cavernosa", 1],
  ["anthogorgia-caerulea", "Blue Sea Fan", "Anthogorgia caerulea", 1],
  ["tube-sponge", "Tube Sponge", "Haliclona sp.", 0],
  ["antipathes", "Black Coral", "Antipathes sp.", 0],
  ["junceella", "Whip Coral", "Junceella sp.", 0],
  ["hydroid", "Stinging Hydroid", "Aglaophenia sp.", 0],
  ["turf", "Turf Algae", "mixed algae", 0],
  ["entacmaea-quadricolor", "Bubble-tip Anemone", "Entacmaea quadricolor", 1],
  [
    "stichodactyla-mertensii",
    "Mertens' Carpet Anemone",
    "Stichodactyla mertensii",
    1,
  ],
  ["rhodactis-rhodostoma", "Mushroom Anemone", "Rhodactis rhodostoma", 1],
  ["parasphaerasclera", "Finger Leather Coral", "Parasphaerasclera sp.", 4],
  ["euplexaura", "Candelabra Sea Fan", "Euplexaura sp.", 4],
  ["ctenocella-pectinata", "Harp Gorgonian", "Ctenocella pectinata", 1],
  ["scleronephthya", "Orange Soft Coral", "Scleronephthya sp.", 2],
  ["melithaea-ochracea", "Knotted Fan Coral", "Melithaea ochracea", 3],
  ["acanthogorgia", "Bushy Sea Fan", "Acanthogorgia sp.", 1],
  ["pavona-maldivensis", "Knobbly Leaf Coral", "Pavona maldivensis", 1],
  ["pavona-varians", "Corrugated Coral", "Pavona varians", 2],
  ["leptastrea", "Crust Star Coral", "Leptastrea sp.", 2],
  ["hydnophora", "Horn Coral", "Hydnophora sp.", 1],
  [
    "gardineroseris-planulata",
    "Honeycomb Plate Coral",
    "Gardineroseris planulata",
    1,
  ],
] as const;
const RECORDED = new Set([
  "radianthus-magnifica",
  "heteractis-aurora",
  "tubastraea-micranthus",
  "tubastraea-coccinea",
  "tubastraea-violacea",
  "pavona-explanulata",
  "xestospongia-testudinaria",
  "monanchora-clathrata",
  "acanthella-cavernosa",
  "anthogorgia-caerulea",
  "entacmaea-quadricolor",
  "stichodactyla-mertensii",
  "rhodactis-rhodostoma",
  "ctenocella-pectinata",
]);

/**
 * Corals and anemones recorded within 3 km of Richelieu Rock (iNaturalist species counts, retrieved
 * 2026-12-24), by the name recorded. A genus stands for its records without a species.
 */
const RECORDED_HERE = [
  "Dendronephthya",
  "Radianthus magnifica",
  "Heteractis aurora",
  "Annella mollis",
  "Tubastraea micranthus",
  "Euplexaura",
  "Parasphaerasclera",
  "Tubastraea coccinea",
  "Melithaea ochracea",
  "Pavona explanulata",
  "Pavona varians",
  "Scleronephthya",
  "Leptastrea",
  "Tubastraea violacea",
  "Pocillopora",
  "Hydnophora",
  "Gardineroseris planulata",
  "Pavona maldivensis",
  "Entacmaea quadricolor",
  "Stichodactyla mertensii",
  "Acanthogorgia",
  "Ctenocella pectinata",
  "Rhodactis rhodostoma",
  "Anthogorgia caerulea",
];

test("every coral and anemone recorded here is listed, drawn and growing", async ({
  page,
}) => {
  const g = guard(page);
  const listed = site.corals.filter((c) => c.records);
  for (const name of RECORDED_HERE)
    expect(
      listed.map((c) => c.scientificName.replace(/ sp\.$/, "")),
      `${name} is in the site's coral list`,
    ).toContain(name);
  await openFast(page, `${base}?view=first`);
  const grown = await page.evaluate(() => {
    const { added, species } = window.__reef;
    return [...new Set([...window.__t.growth, ...added].map(species))];
  });
  for (const c of listed) expect(grown, c.id).toContain(c.id);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

/** Closed by day and out at night. */
const NIGHT = [
  "tubastraea-micranthus",
  "tubastraea-coccinea",
  "tubastraea-violacea",
  "porites",
  "dipsastraea",
  "acropora-table",
  "pocillopora",
  "encrusting-coral",
  "pavona-varians",
  "pavona-maldivensis",
  "gardineroseris-planulata",
];
/** Out by day as well. */
const BY_DAY = [
  "pavona-explanulata",
  "hydnophora",
  "leptastrea",
  "radianthus-magnifica",
  "heteractis-aurora",
  "entacmaea-quadricolor",
  "stichodactyla-mertensii",
];

test("night feeders open at night and close by day", async ({ page }) => {
  const g = guard(page);
  await openFast(page, `${base}?view=first&hud=0`);
  const open = () =>
    page.evaluate(
      (ids) => ids.map((id) => [id, window.__reef.open(id)] as const),
      [...NIGHT, ...BY_DAY],
    );
  const day = new Map(await open());
  await page.evaluate(() => window.__demo!.dive!.setTimeSlot("night"));
  await pass(page, 400);
  const night = new Map(await open());
  for (const id of NIGHT) {
    expect(day.get(id), `${id} by day`).toBeLessThan(0.2);
    expect(night.get(id), `${id} at night`).toBe(1);
  }
  for (const id of BY_DAY)
    expect(day.get(id), `${id} by day`).toBeGreaterThan(0.8);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

/** Sets the specimen's controls and waits for frames to be drawn with them. */
async function set(page: Page, change: Record<string, unknown>) {
  await page.evaluate((c) => Object.assign(window.__coral!, c), change);
  await busy(page, 400);
  return page.evaluate(() => window.__coral!.drawn);
}

/** What a label says about a coral's records. */
const said = (id: string, records: number) =>
  (records
    ? `${records} iNaturalist record${records === 1 ? "" : "s"} here`
    : "Not in the records for this site") +
  (RECORDED.has(id) && id !== "anthogorgia-caerulea"
    ? ""
    : " · approximate appearance");

test("every coral is found by its id, has the site's name and records, and a shape at every level", () => {
  const richelieu = parseSite(site),
    shapes = shapesFor(richelieu);
  for (const [id, name, sci, records] of SPECIES) {
    const sp = findCoral(richelieu, id);
    expect(ALL[sp]?.data.id, id).toBe(id);
    const entry = siteCoral(richelieu, sp) ?? {
      ...ALL[sp].data,
      records: 0,
    };
    expect([entry.name, entry.scientificName], id).toEqual([name, sci]);
    expect(entry.records, id).toBe(records);
    for (let v = 0; v < ALL[sp].data.variants; v++)
      for (const level of [0, 1, 2]) {
        const shape = shapes[`${sp}/${v}/${level}`];
        expect(shape?.v.length, `${id} ${v} level ${level}`).toBeGreaterThan(0);
        expect(shape.v.every(Number.isFinite), `${id} is all numbers`).toBe(
          true,
        );
      }
  }
});

// One of each way a coral is drawn and labelled: recorded, a family's look, and turf. The rest differ in data only.
const SHOWN = ["radianthus-magnifica", "acropora-table", "turf"];
for (const [id, name, sci, records] of SPECIES.filter(([id]) =>
  SHOWN.includes(id),
)) {
  test(`?coral=${id} shows ${name} alone, labelled and logged`, async ({
    page,
  }) => {
    const g = guard(page);
    await openDive(page, `${base}?coral=${id}&torch=0`);
    await set(page, { angle: 0, still: true });
    await expect(page.locator("#label b")).toHaveText(name);
    await expect(page.locator("#label em")).toHaveText(sci);
    await expect(page.locator("#label small")).toHaveText(said(id, records));
    await expect(page.locator("#log")).toContainText(name);

    await openDive(page, `${base}?coral=${id}&torch=0&hud=0`);
    await freeze(page, true);
    await set(page, { angle: 0, still: true });
    const whole = await page.screenshot({
      path: join(capturesDir, `reef-${id}.png`),
    });
    await page.evaluate(() => (window.__coral!.o.s = 0));
    await busy(page, 400);
    const change = await compare(page, await page.screenshot(), whole);
    expect(change.share, "share of the view it covers").toBeGreaterThan(0.03);
    expect(g.problems, "page or GPU errors").toEqual([]);
    expectNoExtraRequests(g.requests);
  });
}

test("every species grows on the reef, and the added ones leave the anemones room", async ({
  page,
}) => {
  const g = guard(page);
  await openFast(page, `${base}?view=first`);
  const found = await page.evaluate(() => {
    const { added, species } = window.__reef,
      all = [...window.__t.growth, ...added],
      anemones = window.__t.growth.filter((o) => o.k === 2);
    return {
      species: [...new Set(all.map(species))],
      // a vertex that is not a number makes its mesh's measured size one too
      broken: [
        ...new Set(
          all
            .filter((o) => {
              const { top, radius } = window.__reef.reach(o);
              return !Number.isFinite(top + radius);
            })
            .map(species),
        ),
      ],
      crowded: added.filter((o) =>
        anemones.some(
          (a) => Math.hypot(...o.p.map((x, i) => x - a.p[i])) < a.s * 0.6,
        ),
      ).length,
    };
  });
  for (const [id] of SPECIES) expect(found.species).toContain(id);
  expect(found.species).toContain("dendronephthya");
  expect(found.broken, "species whose mesh is not all numbers").toEqual([]);
  expect(found.crowded).toBe(0);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("added pieces are placed the same every time, clear of anemones and resting animals", async ({
  page,
}) => {
  const g = guard(page);
  const build = async () => {
    await openFast(page, `${base}?view=first`);
    return page.evaluate(() => {
      const { added, species } = window.__reef,
        anemones = window.__t.growth.filter((o) => o.k === 2),
        animals = window.__t.indiv.filter(
          (f) => f.b === "rest" || f.b === "crawl",
        ),
        apart = (a: ArrayLike<number>, b: ArrayLike<number>) =>
          Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      return {
        pieces: added.map((o) => [
          species(o),
          Array.from(o.p),
          Array.from(o.u),
          o.s,
          o.y,
        ]),
        animals: animals.length,
        nearAnemone: added.filter((o) =>
          anemones.some((a) => apart(o.p, a.p) < a.s * 0.6 + o.r),
        ).length,
        onAnimal: added.filter((o) =>
          animals.some((f) => apart(o.p, f.h) <= o.r + 0.4),
        ).length,
      };
    });
  };
  const first = await build(),
    second = await build();
  expect(first.pieces.length).toBeGreaterThan(400);
  expect(first.animals).toBeGreaterThan(0);
  expect(second.pieces).toEqual(first.pieces);
  expect(first.nearAnemone).toBe(0);
  expect(first.onAnimal).toBe(0);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("anemonefish sit among their anemone's tentacles", async ({ page }) => {
  const g = guard(page);
  await openFast(page, `${base}?view=first`);
  await pass(page, 3000);
  const fish = await page.evaluate(() =>
    window.__t.indiv
      .filter((f) => f.b === "anem")
      .map((f) => {
        const a = f.A!,
          reach = window.__reef.reach(a),
          d = f.p.map((x, i) => x - a.p[i]),
          up = d[0] * a.u[0] + d[1] * a.u[1] + d[2] * a.u[2],
          out = Math.hypot(...d.map((x, i) => x - a.u[i] * up));
        return {
          // the home the fish returns to, and where it is now, both against the tentacles
          homeBelowTips: reach.top - 0.45,
          aboveTips: up - reach.top * a.s,
          beyondTips: out - reach.radius * a.s,
          species: window.__reef.species(a),
        };
      }),
  );
  expect(fish.length).toBeGreaterThan(5);
  for (const f of fish) {
    expect(
      f.homeBelowTips,
      `${f.species}: tentacles reach over home`,
    ).toBeGreaterThan(0);
    // a fish wanders up to 0.35 m above its home, and a little further while it turns
    expect(f.aboveTips, "no higher than it wanders").toBeLessThan(0.45);
    expect(f.beyondTips, "no further out than the fish strays").toBeLessThan(
      0.25,
    );
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("polyps open at night: sun corals are mostly closed by day", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page, `${base}?coral=tubastraea-coccinea&torch=0&hud=0`);
  await freeze(page, true);
  await set(page, { angle: 0, still: true });
  const open = () =>
    page.evaluate(() =>
      [
        "tubastraea-coccinea",
        "porites",
        "antipathes",
        "radianthus-magnifica",
      ].map((id) => window.__reef.open(id)),
    );
  const day = await open(),
    shut = await page.screenshot();
  await page.evaluate(() => window.__demo!.dive!.setTimeSlot("night"));
  await busy(page, 400);
  const night = await open(),
    out = await page.screenshot();
  await page.evaluate(() => window.__demo!.dive!.setTimeSlot("afternoon"));
  await busy(page, 400);
  expect(day[0]).toBeLessThan(0.3);
  expect(day[1]).toBeLessThan(0.3);
  expect(day[3]).toBe(1);
  expect(night.slice(0, 3)).toEqual([1, 1, 1]);
  expect((await compare(page, shut, out)).share).toBeGreaterThan(0.02);
  expect(
    (await compare(page, shut, await page.screenshot())).share,
  ).toBeLessThan(0.005);

  // The address chooses the slot from the start.
  await openDive(page, `${base}?coral=tubastraea-coccinea&slot=night&hud=0`);
  expect(await page.evaluate(() => window.__reef.open("porites"))).toBe(1);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

// On a site with the painted look, and one whose lobes the natural look shapes, which keeps its near shape for longer.
for (const [id, site, a, b] of [
  ["dipsastraea", "uss-spiegel-grove", 2.85, 3.15],
  ["dipsastraea", "richelieu-rock", 4, 4.5],
] as const) {
  test(`${id} at ${site} changes detail by distance through a dithered crossfade`, async ({
    page,
  }) => {
    const g = guard(page);
    await openDive(page, `${base}?site=${site}&coral=${id}&torch=0&hud=0`);
    await freeze(page, true);
    const at = async (lodDistance: number) => {
      const drawn = await set(page, { angle: 0, still: true, lodDistance });
      return { drawn, image: await page.screenshot() };
    };
    const near = await at(a - 0.5),
      again = await at(a - 0.5),
      justIn = await at(a + 0.02),
      half = await at((a + b) / 2),
      middle = await at(b + 1.35);
    expect(near.drawn).toEqual([{ level: 0, fade: 1 }]);
    expect(half.drawn.map((d) => d.level)).toEqual([0, 1]);
    expect(middle.drawn).toEqual([{ level: 1, fade: 1 }]);
    const noise = (await compare(page, near.image, again.image)).share,
      step = (await compare(page, near.image, justIn.image)).share,
      swap = (await compare(page, near.image, middle.image)).share;
    // the lobes of the natural look hardly change between the two
    expect(swap, "the two levels do differ").toBeGreaterThan(
      noise + (site === "richelieu-rock" ? 0.002 : 0.005),
    );
    expect(step).toBeLessThan(noise + (swap - noise) * 0.2);
    expect(g.problems, "page or GPU errors").toEqual([]);
  });
}

// The tube sponge has no stirring of its own: only the surge that neighbours share moves it.
for (const id of ["junceella", "tube-sponge"]) {
  test(`${id} sways`, async ({ page }) => {
    const g = guard(page);
    await openDive(page, `${base}?coral=${id}&torch=0&hud=0&t=2`);
    await busy(page, 1500);
    await freeze(page, true);
    await set(page, { angle: 0, still: true });
    const rigid = await page.screenshot();
    await set(page, { angle: 0, still: false });
    const bent = await page.screenshot();
    // a sponge is stiff: it moves far less than a whip or a tentacle
    expect((await compare(page, rigid, bent)).share).toBeGreaterThan(
      id === "tube-sponge" ? 0.0003 : 0.01,
    );
    expect(g.problems, "page or GPU errors").toEqual([]);
  });
}
