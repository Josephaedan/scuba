// Hard and cup corals, anemones, sponges, black and whip corals, hydroids and turf.
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  busy,
  capturesDir,
  expectNoExtraRequests,
  guard,
  openDive,
  target,
} from "./helpers";
import { compare, freeze, holdableClock } from "./pictures";

mkdirSync(capturesDir, { recursive: true });
const base = target.split("?")[0];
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
  ["pocillopora", "Cauliflower Coral", "Pocillopora sp.", 0],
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
]);

/** Sets the specimen's controls and waits for frames to be drawn with them. */
async function set(page: Page, change: Record<string, unknown>) {
  await page.evaluate((c) => Object.assign(window.__coral!, c), change);
  await busy(page, 400);
  return page.evaluate(() => window.__coral!.drawn);
}

for (const [id, name, sci, records] of SPECIES) {
  test(`?coral=${id} shows ${name} alone, labelled and logged`, async ({
    page,
  }) => {
    const g = guard(page);
    await openDive(page, `${base}?coral=${id}&torch=0`);
    await set(page, { angle: 0, still: true });
    await expect(page.locator("#label b")).toHaveText(name);
    await expect(page.locator("#label em")).toHaveText(sci);
    await expect(page.locator("#label small")).toHaveText(
      (records
        ? `${records} iNaturalist record${records === 1 ? "" : "s"} here`
        : "Not in the records for this site") +
        (RECORDED.has(id) && id !== "anthogorgia-caerulea"
          ? ""
          : " · approximate appearance"),
    );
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
  await openDive(page, `${base}?view=first`);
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
    await openDive(page, `${base}?view=first`);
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
  await openDive(page, `${base}?view=first`);
  await busy(page, 3000);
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

for (const id of ["radianthus-magnifica", "dipsastraea", "turf"]) {
  test(`${id} changes detail by distance through a dithered crossfade`, async ({
    page,
  }) => {
    const g = guard(page);
    await openDive(page, `${base}?coral=${id}&torch=0&hud=0`);
    await freeze(page, true);
    const at = async (lodDistance: number) => {
      const drawn = await set(page, { angle: 0, still: true, lodDistance });
      return { drawn, image: await page.screenshot() };
    };
    const [a, b] = [2.85, 3.15];
    const near = await at(a - 0.5),
      again = await at(a - 0.5),
      justIn = await at(a + 0.02),
      half = await at((a + b) / 2),
      middle = await at(4.5);
    expect(near.drawn).toEqual([{ level: 0, fade: 1 }]);
    expect(half.drawn.map((d) => d.level)).toEqual([0, 1]);
    expect(middle.drawn).toEqual([{ level: 1, fade: 1 }]);
    const noise = (await compare(page, near.image, again.image)).share,
      step = (await compare(page, near.image, justIn.image)).share,
      swap = (await compare(page, near.image, middle.image)).share;
    expect(swap, "the two levels do differ").toBeGreaterThan(noise + 0.005);
    expect(step).toBeLessThan(noise + (swap - noise) * 0.2);
    expect(g.problems, "page or GPU errors").toEqual([]);
  });
}

// The tube sponge has no stirring of its own: only the surge that neighbours share moves it.
for (const id of [
  "radianthus-magnifica",
  "junceella",
  "hydroid",
  "tube-sponge",
]) {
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
