// The natural look (surfaces.look): growth in stands, its lighter far shapes, and that other sites have none of it.
import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSite } from "../src/config/parse";
import { REEF_STRIDE } from "../src/growth/builder";
import { plantNaturally } from "../src/growth/extras";
import { placeGrowth, type Growth } from "../src/growth/place";
import { shapesFor } from "../src/growth/render";
import { fits } from "../src/growth/wreck";
import { SPECIES, speciesOf } from "../src/growth/zoo";
import { chosen, isNatural } from "../src/materials/presets";
import { flesh } from "../src/shaders/flesh";
import { reefShader } from "../src/shaders/reef";
import { terrainLayered, terrainShader } from "../src/shaders/terrain";
import { coatOf } from "../src/terrain/coat";
import { buildTerrain } from "../src/terrain/mesh";
import { guard, openDive, target } from "./helpers";

const dir = resolve(import.meta.dirname, "../sites"),
  load = (id: string) =>
    parseSite(JSON.parse(readFileSync(resolve(dir, `${id}.json`), "utf8")));

const grown = (id: string) => {
  const site = load(id),
    T = buildTerrain(site),
    { inst } = placeGrowth(T, site);
  return { site, T, inst, out: plantNaturally(T, site, inst, []) };
};

test("only the sites that ask for it have the natural look", () => {
  const ids = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(".json", ""));
  expect(ids.filter((id) => isNatural(load(id))).sort()).toEqual([
    "fujikawa-maru",
    "richelieu-rock",
    "usat-liberty",
  ]);
  const plain = chosen(undefined);
  for (const code of [
    terrainShader(plain),
    terrainLayered(plain),
    reefShader(),
  ])
    expect(code).not.toMatch(/lookAt|blocks\(|alb0/);
  expect(flesh(true)).toContain("alb0");
});

test("a reef's corals stand in many sizes, each on the rock's nearest point", () => {
  const { T, out } = grown("richelieu-rock");
  expect(out.length).toBeGreaterThan(8000);
  const carnation = out
    .filter((o) => SPECIES[speciesOf(o)].data.id === "dendronephthya")
    .map((o) => o.s)
    .sort((a, b) => a - b);
  const at = (q: number) => carnation[Math.floor(q * (carnation.length - 1))];
  // young ones, and a few far larger
  expect(at(0.1)).toBeLessThan(0.35);
  expect(at(0.95)).toBeGreaterThan(at(0.25) * 2);
  let far = 0;
  for (const o of out) {
    const v = o.at! * 8,
      d = Math.hypot(...[0, 1, 2].map((k) => T.V[v + k] - o.p[k]));
    if (d > 0.6) far++;
  }
  expect(far).toBe(0);
});

test("a wreck's corals keep its ways through clear and are the same every time", () => {
  const { T, out } = grown("fujikawa-maru"),
    again = grown("fujikawa-maru").out;
  expect(out.length).toBeGreaterThan(80_000);
  expect(out.length).toBeLessThan(125_000);
  expect(again.length).toBe(out.length);
  expect(again[1234].p).toEqual(out[1234].p);
  const blocked = out.filter((o, i) => i % 20 === 0 && !fits(T.field.ships, o));
  expect(blocked).toHaveLength(0);
});

test("no kind of coral has a stretch of reef or wreck to itself", () => {
  for (const id of ["richelieu-rock", "fujikawa-maru"]) {
    const { out } = grown(id),
      cells = new Map<string, Map<number, number>>();
    for (const o of out) {
      const key = o.p.map((x) => Math.floor(x / 5)).join(),
        cell = cells.get(key) ?? new Map<number, number>();
      cells.set(key, cell);
      cell.set(speciesOf(o), (cell.get(speciesOf(o)) ?? 0) + 1);
    }
    const shares = [...cells.values()]
      .map((c) => [...c.values()])
      .map((c) => ({ n: c.reduce((a, x) => a + x, 0), top: Math.max(...c) }))
      .filter(({ n }) => n >= 30)
      .map(({ n, top }) => top / n)
      .sort((a, b) => a - b);
    expect(shares.length, id).toBeGreaterThan(20);
    expect(shares[Math.floor(shares.length / 2)], id).toBeLessThan(0.4);
    expect(shares[Math.floor(shares.length * 0.95)], id).toBeLessThan(0.6);
  }
});

test("the ground takes the colour of the corals on it, and no other ground does", () => {
  // a wall of points 10 cm apart, a back to it, and one red coral in the middle of its front
  const V: number[] = [];
  for (const z of [1, -1])
    for (let x = -30; x <= 30; x++)
      for (let y = -30; y <= 30; y++) V.push(x / 10, y / 10, 0, 0, 0, z, 1, 1);
  const red = [0.6, 0.02, 0.02],
    coral = {
      p: [0, 0, 0],
      u: [0, 0, 1],
      s: 1,
      own: [red, red],
    } as unknown as Growth,
    coat = coatOf(new Float32Array(V), [coral]),
    at = (x: number, y: number, back = 0) =>
      coat[back * 3721 + (x + 30) * 61 + y + 30];
  const [r, g, , cover] = [0, 8, 16, 24].map((s) => (at(0, 0) >>> s) & 255);
  expect(r).toBeGreaterThan(g * 3);
  expect(cover).toBeGreaterThan(100);
  expect(at(20, 0)).toBe(0);
  expect(at(0, 0, 1)).toBe(0);
});

test("corals seen small are drawn with few triangles and keep their size", () => {
  const shapes = shapesFor(load("richelieu-rock")),
    most: Record<string, number> = { 3: 360, 4: 75 };
  let seen = 0;
  for (const [key, s] of Object.entries(shapes)) {
    const [, sp, , level] = key.match(/^light (\d+)\/(\d+)\/([34])$/) ?? [];
    if (!level || !s.i) continue;
    seen++;
    const full = shapes[key.slice(6, -1) + "2"],
      reach = (v: Float32Array) => {
        let r = 0;
        for (let i = 0; i < v.length; i += REEF_STRIDE)
          r = Math.max(r, Math.hypot(v[i], v[i + 1], v[i + 2]));
        return r;
      };
    const { id } = SPECIES[+sp].data;
    expect(s.i.length / 3, `${id} level ${level}`).toBeLessThanOrEqual(
      most[level],
    );
    expect(reach(s.v) / reach(full.v), `${id} level ${level}`).toBeGreaterThan(
      0.6,
    );
    expect(s.v.every(Number.isFinite), id).toBe(true);
  }
  expect(seen).toBeGreaterThan(50);
});

for (const [id, view] of [
  ["fujikawa-maru", "quality=full"],
  ["fujikawa-maru", "quality=low&slot=earlyMorning"],
  ["richelieu-rock", "quality=medium"],
])
  test(`the graphics card draws the corals the page would: ${id}, ${view}`, async ({
    page,
  }) => {
    const g = guard(page);
    await openDive(page, `${target}?site=${id}&t=1&dive=0&hud=0&${view}`);
    const { card, page: own } = await page.evaluate(() =>
      window.__reef.counted!(),
    );
    const sum = (x: number[][]) => x.flat().reduce((a, b) => a + b, 0),
      total = sum(own),
      apart = sum(card.map((k, i) => k.map((n, l) => Math.abs(n - own[i][l]))));
    expect(total).toBeGreaterThan(500);
    // the two round differently, so a piece just at an edge may fall either way
    expect(apart).toBeLessThanOrEqual(Math.ceil(total * 0.001));
    expect(g.problems, "page or GPU errors").toEqual([]);
  });
