// The shapes that tell one animal from another, checked on the meshes the dive draws.
import { expect, test } from "@playwright/test";
import type { Fish } from "../src/fish/base";
import { buildFish } from "../src/fish/mesh";
import { FAMILY_CLASSES } from "../src/fish/registry";
import { speciesEntry, type FishFamily } from "../src/species/schema";
import { entryJson } from "./entries";
import { busy, guard, openDive, target } from "./helpers";

function fish(
  id: string,
  change: Partial<Fish> = {},
  proportions: object = {},
): Fish {
  const raw = entryJson(id);
  Object.assign(raw.proportions, proportions);
  const entry = speciesEntry.parse(raw);
  const F = new FAMILY_CLASSES[entry.family as FishFamily]();
  F.apply(entry as never);
  return Object.assign(F, change);
}
/** The mesh's vertex positions; a vertex is ten numbers, its position first. */
function points(F: Fish): number[][] {
  const mesh = F.build ? F.build(true) : buildFish(F, true);
  return Array.from({ length: mesh.length / 10 }, (_, i) => [
    ...mesh.subarray(i * 10, i * 10 + 3),
  ]);
}
const top = (F: Fish) => Math.max(...points(F).map((p) => p[1]));

test("an anglerfish carries a lure over its mouth", () => {
  const angler = fish("abantennarius-coccineus");
  expect(angler.family).toBe("anglerfish");
  const snout = (F: Fish) =>
    Math.max(
      ...points(F)
        .filter((p) => p[0] > 0.38)
        .map((p) => p[1]),
    );
  expect(
    snout(angler) - snout(fish("abantennarius-coccineus", { lure: 0 })),
  ).toBeGreaterThan(0.02);
});

test("patterned morays have jaws and stay in their holes; the white-eyed moray is as before", () => {
  for (const id of [
    "gymnothorax-javanicus",
    "gymnothorax-fimbriatus",
    "gymnomuraena-zebra",
  ]) {
    const F = fish(id);
    expect(F.gape, id).toBeGreaterThan(0.015);
    expect(F.sink, id).toBeGreaterThan(0.1);
    expect(points(F).length, id).toBeGreaterThan(
      points(fish(id, { jaws: false })).length,
    );
  }
  const old = fish("white-eyed-moray");
  expect([old.jaws, old.sink]).toEqual([false, 0]);
});

/** The vertices of the lining of the mouth: the part a vertex belongs to is its ninth number. */
function lining(F: Fish): number[][] {
  const mesh = buildFish(F, true);
  return Array.from({ length: mesh.length / 10 }, (_, i) => [
    ...mesh.subarray(i * 10, i * 10 + 10),
  ]).filter((v) => v[8] === 4);
}

test("a patterned moray's mouth opens deepest at the front and closes to a corner", () => {
  for (const id of [
    "gymnothorax-javanicus",
    "gymnothorax-fimbriatus",
    "gymnomuraena-zebra",
  ]) {
    const F = fish(id),
      inside = lining(F),
      corner = 0.5 - F.body * F.mouth.len;
    /** The lips are the lining's edges, where its normal leans furthest to the side. */
    const lips = inside.filter((v) => Math.abs(v[5]) > 0.66);
    /** The gap between the lips, so far from the corner towards the snout. */
    const gap = (from: number) => {
      const x = corner + (0.5 - corner) * from,
        y = lips.filter((v) => Math.abs(v[0] - x) < 0.008).map((v) => v[1]);
      return Math.max(...y) - Math.min(...y);
    };
    expect(gap(0.75), id).toBeGreaterThan(gap(0.15) + 0.01);
    expect(gap(0.15), id).toBeLessThan(0.01);
    // the eye is in front of the corner
    expect(F.eye.s, id).toBeLessThan(F.mouth.len);
  }
  expect(lining(fish("white-eyed-moray"))).toEqual([]);
});

test("frills, bare bands and spiny fins change the outline", () => {
  const ghost = fish("solenostomus-paradoxus");
  expect(points(ghost).length).toBeGreaterThan(
    points(fish("solenostomus-paradoxus", { frills: 0 })).length + 1000,
  );
  const urchin = fish("mespilia-globulus");
  const banded = points(urchin).length;
  Object.assign(urchin, { bands: 0 });
  expect(banded).toBeLessThan(points(urchin).length * 0.9);
  const hawk = "cirrhitichthys-oxycephalus";
  expect(top(fish(hawk))).toBeGreaterThan(
    top(fish(hawk, {}, { spiny: false })) + 0.02,
  );
});

test("the ghost pipefish hangs head down", async ({ page }) => {
  const g = guard(page);
  await openDive(page);
  await busy(page, 1000);
  const heading = await page.evaluate(() =>
    window.__t.indiv
      .filter((f) => f.n === "Ornate Ghostpipefish")
      .map((f) => f.d[1]),
  );
  expect(heading.length).toBeGreaterThan(0);
  expect(Math.max(...heading)).toBeLessThan(-0.6);
  expect(g.problems).toEqual([]);
});

test("the animals wear the graphic look, and ?animals=natural their old one", async ({
  page,
}) => {
  const g = guard(page);
  const base = target.split("?")[0];
  const look = async (query: string) => {
    await openDive(page, `${base}?fish=shark${query}`);
    return page.evaluate(() =>
      window.__zoo.map((F) => ({
        family: F.family,
        ends: F.ends,
        strips: F.strips,
      })),
    );
  };
  const of = (zoo: Awaited<ReturnType<typeof look>>, family: string) =>
    zoo.find((F) => F.family === family);
  const drawn = await look("");
  expect(of(drawn, "shark")).toMatchObject({ ends: "sharp", strips: true });
  expect(of(drawn, "angelfish")).toMatchObject({
    ends: "round",
    strips: false,
  });
  // known by its fins, so they stay
  expect(of(drawn, "lionfish")?.ends).toBeUndefined();
  const natural = await look("&animals=natural");
  expect(natural.some((F) => F.ends || F.strips)).toBe(false);
  expect(g.problems, "page or GPU errors").toEqual([]);
});
