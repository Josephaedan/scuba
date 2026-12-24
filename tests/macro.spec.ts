// The small animals: their meshes, where they are put, when they are drawn, and what they are called.
import { expect, test, type Page } from "@playwright/test";
import { buildMacroMesh, pickMacro, ROW } from "../src/macro/macro";
import {
  MACRO_DIVER,
  placeMacro,
  selectRockSpecies,
  type Ground,
} from "../src/macro/place";
import { isHosted } from "../src/macro/hosts";
import { STRIDE, type MacroMesh } from "../src/macro/mesh";
import { mark, namedStream, R } from "../src/maths/random";
import { isMacroFamily, speciesEntry } from "../src/species/schema";
import type { Fish } from "../src/fish/base";
import type { MacroSpecies } from "../src/fish/zoo";
import { resolveActivity } from "../src/wildlife/activity";
import { entryJson } from "./entries";
import { busy, guard, openDive, target } from "./helpers";

const IDS = [
  "phyllidia-varicosa",
  "phyllidiella-nigra",
  "phyllidia-coelestis",
  "goniobranchus-annulatus",
  "hypselodoris-pulchella",
  "phestilla-sibogae",
  "pteraeolidia-semperi",
  "hymenocera-picta",
  "rhynchocinetes-durbanensis",
  "stenopus-hispidus",
  "thor-amboinensis",
  "odontodactylus-scyllarus",
  "goniosupradens-acutifrons",
  "neopetrolisthes-maculatus",
  "quadrella-boopsis",
  "xenocarcinus-depressus",
  "calcinus-gaimardii",
  "phyllidia-exquisita",
  "diversidoris-flava",
  "phyllidiopsis-phiphiensis",
  "chelidonura-punctata",
  "cuspivolva-tigris",
  "phenacovolva-rosea",
  "mauritia-arabica",
  "chicoreus-ramosus",
  "hippocampus",
];

/** Listed by genus alone, so drawn with their family's look. */
const FAMILY_LOOKS = [
  ["urocaridella", "Urocaridella Shrimp"],
  ["tenellia", "Tenellia Sea Slug"],
  ["hantazuia", "Hantazuia Sea Slug"],
  ["favartia", "Favartia Murex"],
  ["epidendrium", "Epidendrium Wentletrap"],
];

function species(id: string): MacroSpecies {
  const entry = speciesEntry.parse(entryJson(id));
  if (!isMacroFamily(entry.family)) throw new Error(`${id} is not small`);
  const e = entry as Extract<typeof entry, { family: "shrimp" }>;
  return {
    key: id,
    name: e.name,
    sci: e.scientificName,
    seen: 1,
    approximate: false,
    entry: e,
    size: e.size,
    abundance: 1,
    activity: resolveActivity(e.family, e.activity),
  };
}

function mesh(id: string, change: object = {}, hi = true): MacroMesh {
  const { entry } = species(id);
  const shape = { ...entry.shape, ...change };
  return buildMacroMesh({ ...entry, shape } as never, hi);
}

/** The mesh's vertex positions, in body lengths: x to the head, y up. */
function points(m: MacroMesh): number[][] {
  const f = new Float32Array(m.vertices),
    step = STRIDE / 4;
  return Array.from({ length: f.length / step }, (_, i) => [
    f[i * step],
    f[i * step + 1],
    f[i * step + 2],
  ]);
}
const most = (
  m: MacroMesh,
  of: (p: number[]) => number,
  where = (_: number[]) => true,
) => Math.max(...points(m).filter(where).map(of));

/** The mesh's whole surface, in body lengths squared. */
function area(m: MacroMesh): number {
  const p = points(m);
  let sum = 0;
  for (let i = 0; i < m.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => p[m.indices[i + k]]),
      u = b.map((x, k) => x - a[k]),
      v = c.map((x, k) => x - a[k]);
    sum +=
      Math.hypot(
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ) / 2;
  }
  return sum;
}

test("every small animal has a finite mesh, and a much lighter one for further off", () => {
  for (const id of IDS) {
    const near = mesh(id),
      far = mesh(id, {}, false);
    expect(points(near).flat().every(Number.isFinite), id).toBe(true);
    expect(
      near.indices.reduce((m, i) => Math.max(m, i), 0),
      id,
    ).toBeLessThan(points(near).length);
    expect(far.indices.length, id).toBeLessThan(near.indices.length * 0.4);
  }
});

test("what tells them apart is in the mesh", () => {
  // the warts of a phyllidia stand above its back
  const back = (m: MacroMesh) =>
    most(
      m,
      (p) => p[1],
      (p) => Math.abs(p[0]) < 0.2,
    );
  expect(
    back(mesh("phyllidiella-nigra")) -
      back(mesh("phyllidiella-nigra", { warts: undefined })),
  ).toBeGreaterThan(0.02);
  // a dorid's plume of gills stands near its tail
  const tail = (m: MacroMesh) =>
    most(
      m,
      (p) => p[1],
      (p) => p[0] < -0.1,
    );
  expect(
    tail(mesh("goniobranchus-annulatus")) -
      tail(mesh("goniobranchus-annulatus", { gills: undefined })),
  ).toBeGreaterThan(0.05);
  // the banded coral shrimp's arms reach far out ahead; the harlequin's paddles are broad
  const reach = (id: string) => most(mesh(id), (p) => p[0]);
  const bare = (id: string) => {
    const claws = species(id).entry.shape as { claws: object };
    return mesh(id, { claws: { ...claws.claws, size: 0.001, length: 0.01 } });
  };
  expect(reach("stenopus-hispidus")).toBeGreaterThan(0.75);
  expect(
    area(mesh("hymenocera-picta")) - area(bare("hymenocera-picta")),
  ).toBeGreaterThan(0.1);
});

/** A flat floor of rock facing up, with a wall of the same facing sideways, 20 m down. */
const ground: Ground = {
  surface: {
    point: (r) => {
      const wall = r < 0.5,
        u = (r * 997) % 1;
      return {
        p: wall ? [5, -20 + u, u * 7] : [u * 7, -20, (r * 89) % 1],
        n: wall ? [1, 0, 0] : [0, 1, 0],
        light: 0.5,
      };
    },
    patches: (places) => places.map(() => new Float32Array()),
  },
  growth: [],
  floorY: () => -40,
  distance: () => 2,
};

/** What each vertex gives back for blue light, as stored. */
function glows(id: string): number {
  const b = new Uint8Array(mesh(id).vertices);
  let n = 0;
  for (let i = 44; i < b.length; i += STRIDE)
    if (b[i] + b[i + 1] + b[i + 2] > 0) n++;
  return n;
}

test("only the two aeolids give anything back for blue light, and only at the tips of their cerata", () => {
  for (const id of IDS) {
    const share = glows(id) / points(mesh(id)).length;
    if (id === "phestilla-sibogae" || id === "pteraeolidia-semperi") {
      expect(share, id).toBeGreaterThan(0.01);
      expect(share, id).toBeLessThan(0.3);
    } else expect(share, id).toBe(0);
  }
});

test("each species is put by its own stream, shade lovers on the sides, and nothing else moves", () => {
  const all = IDS.map(species);
  const rewind = mark();
  const shared = [R(), R(), R()];
  rewind();
  const perches = placeMacro(ground, all);
  expect([R(), R(), R()], "the shared stream keeps its place").toEqual(shared);

  for (const [i, s] of all.entries()) {
    const { habitat, behaviour } = s.entry;
    // no growth here, so nothing that lives on an anemone, a fan, a sun coral or a whip
    const count =
      habitat === "anemone" || isHosted(habitat) ? 0 : behaviour.count;
    expect(perches[i], s.key).toHaveLength(count);
    if (habitat === "shade") expect(perches[i][0].up, s.key).toEqual([1, 0, 0]);
    if (habitat === "rock") expect(perches[i][0].up, s.key).toEqual([0, 1, 0]);
  }
  // the same every time, and leaving one out moves no other
  expect(placeMacro(ground, all)).toEqual(perches);
  expect(placeMacro(ground, all.slice(1))).toEqual(perches.slice(1));
  // where no diver can come to look anywhere, they are still all put on the rock
  const shut = placeMacro({ ...ground, distance: () => 0.1 }, [all[0]]);
  expect(shut[0]).toHaveLength(all[0].entry.behaviour.count);
  expect(namedStream("macro:x")()).toBe(namedStream("macro:x")());
});

test("?fish= takes a fish first, unless the words are a small animal's whole ID", () => {
  const all = IDS.map(species),
    fish = [
      {
        key: "plectorhinchus-chaetodonoides",
        name: "Harlequin Sweetlips",
      },
    ];
  const pick = (q: string) => pickMacro(q, all, fish as unknown as Fish[])?.key;
  expect(pick("hymenocera-picta")).toBe("hymenocera-picta");
  expect(pick("harlequin")).toBeUndefined();
  expect(pick("harlequinshrimp")).toBe("hymenocera-picta");
  expect(pick("varicose")).toBe("phyllidia-varicosa");
  expect(pick("all")).toBeUndefined();
});

test("alone, a small animal is shown close, named and logged", async ({
  page,
}) => {
  const g = guard(page);
  for (const id of ["hymenocera-picta", "thor-amboinensis"]) {
    const s = species(id);
    await openDive(page, `${target}?fish=${id}`);
    await busy(page, 2000);
    await expect(page.locator("#label b")).toHaveText(s.name);
    if (id === "thor-amboinensis")
      await expect(page.locator("#label small")).toContainText(
        "1 iNaturalist record here",
      );
    await expect(page.locator("body")).toContainText(/1 of \d+ species found/);
    const far = await page.evaluate(() => {
      const a = window.__macro.animals.find((x) => x.show)!;
      return Math.hypot(...a.p.map((x, i) => x - window.__cam.p[i]));
    });
    expect(far).toBeLessThan(s.size * 2 + 0.15);
    // in open water the solo animal throws no shade (a nearby macro rock animal may also be in range)
    expect(await shades(page)).toContain(0);
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});

/** For each small animal drawn, whether it shades what is under it. */
const shades = (page: Page) =>
  page.evaluate(
    (row) =>
      window.__macro.kinds.flatMap((k) =>
        Array.from(
          { length: k.counts[0] + k.counts[1] },
          (_, i) => k.rows[i * row + 15],
        ),
      ),
    ROW,
  );

test("on the reef they sit on the rock, cost nothing from afar, and are named up close", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page);
  await busy(page, 500);
  const reef = await page.evaluate(() => {
    const M = window.__macro;
    return {
      at: M.animals.map((a) => ({
        name: a.n,
        rim: !!a.perch.rim,
        onRock: !!a.perch.onRock,
        mounted: !!a.perch.mount,
        off: Math.abs(window.__t.smp(a.p)),
        far: Math.hypot(...a.p.map((x, i) => x - window.__cam.p[i])),
        horiz: Math.hypot(
          a.p[0] - window.__cam.p[0],
          a.p[2] - window.__cam.p[2],
        ),
      })),
      built: M.kinds.flatMap((k) => k.meshes).filter(Boolean).length,
      drawn: M.kinds.reduce((n, k) => n + k.counts[0] + k.counts[1], 0),
    };
  });
  expect(new Set(reef.at.map((a) => a.name)).size).toBe(
    IDS.length + FAMILY_LOOKS.length,
  );
  for (const a of reef.at)
    if (!a.rim && !a.mounted)
      expect(a.off, a.name).toBeLessThan(a.onRock ? 0.25 : 0.15);
  // the reef animals are away from the start; the macro rock animals sit within reach of it
  const reefAnimals = reef.at.filter((a) => !a.onRock);
  const rockAnimals = reef.at.filter((a) => a.onRock);
  expect(Math.min(...reefAnimals.map((a) => a.far))).toBeGreaterThan(7);
  expect(rockAnimals.length).toBeGreaterThan(0);
  expect(Math.max(...rockAnimals.map((a) => a.horiz))).toBeLessThan(6.5);
  expect([reef.built, reef.drawn]).toEqual([0, 0]);

  // beside one, looking at it: the diver is kept off the rock, so aim from where that leaves the eye
  await page.keyboard.press("v");
  await page.evaluate(async () => {
    const a = window.__macro.animals.find(
      (x) => x.n === "Ringed Goniobranch" && x.up[1] > 0.8,
    )!;
    window.__cam.p = a.p.map((x, i) => x + a.up[i] * 0.8);
    for (let i = 0; i < 60; i++) {
      const d = a.p.map((x, k) => x - window.__cam.p[k]);
      window.__cam.v = window.__s.v = [0, 0, 0];
      window.__cam.yaw = window.__s.yaw = Math.atan2(d[0], -d[2]);
      window.__cam.pit = Math.asin(d[1] / Math.hypot(...d));
      await new Promise((r) => setTimeout(r, 50));
    }
  });
  await expect(page.locator("#label b")).toHaveText("Ringed Goniobranch");
  await busy(page, 800);
  await expect(page.locator("body")).toContainText(/species found/);
  const drawn = await page.evaluate(() =>
    window.__macro.kinds.reduce((n, k) => n + k.counts[0] + k.counts[1], 0),
  );
  expect(drawn).toBeGreaterThan(0);
  expect(new Set(await shades(page))).toEqual(new Set([1]));
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("over enough dives the macro rock shows every small animal the site has", () => {
  const all = IDS.map(species);
  const seen = new Set(
    Array.from({ length: all.length }, (_, dive) =>
      selectRockSpecies(all, dive).map((s) => s.key),
    ).flat(),
  );
  expect([...seen].sort()).toEqual([...IDS].sort());
});

test("macro rock species rotate between dives, never inventing species for an empty site", () => {
  const all = IDS.map(species);
  expect(selectRockSpecies([], 0)).toEqual([]);
  const d0 = selectRockSpecies(all, 0).map((s) => s.key);
  const d1 = selectRockSpecies(all, 1).map((s) => s.key);
  expect(d0.length).toBeGreaterThan(0);
  expect(d1.length).toBeGreaterThan(0);
  expect(d0).not.toEqual(d1);
  for (const k of [...d0, ...d1]) expect(IDS).toContain(k);
});

test("Richelieu Rock and USAT Liberty macro rocks have animals, marker fades, and diver can get closer", async ({
  page,
}) => {
  const g = guard(page);
  for (const [siteId, expectedKind, expectedHasMesh] of [
    ["richelieu-rock", "rock", true],
    ["usat-liberty", "wreck", false],
  ] as const) {
    await openDive(page, `${target}?site=${siteId}&dive=0`);
    await busy(page, 400);
    const info0 = await page.evaluate(() => {
      const mr = window.__macroRock!;
      const root = document.querySelector("scuba-dive")?.shadowRoot ?? document;
      const marker = root.getElementById("macro-marker");
      return {
        kind: mr.rock.kind,
        hasMesh: mr.rock.hasMesh,
        part: mr.rock.part,
        tris: mr.rock.I.length / 3,
        distHoriz: Math.hypot(
          mr.rock.top[0] - window.__site.start.x,
          mr.rock.top[2] - window.__site.start.z,
        ),
        species: mr.species,
        onRock: window.__macro.animals.filter((a) => a.perch.onRock).length,
        markerOpacity: +(marker?.style.opacity || "0"),
      };
    });
    expect(info0.kind, siteId).toBe(expectedKind);
    expect(info0.hasMesh, siteId).toBe(expectedHasMesh);
    if (siteId === "usat-liberty") {
      expect(info0.part).toBe("main-mast");
      expect(info0.tris).toBe(0);
    } else {
      expect(info0.tris).toBeGreaterThan(2000);
    }
    // the growth stands on the rock or the mast, all over it, and not in a heap or on a stay beside it
    const growth = await page.evaluate(() => {
      const { rock } = window.__macroRock!,
        off = rock.growth.map((o) => window.__stream.distance([...o.p]));
      return {
        above: Math.max(...off),
        below: Math.min(...off),
        count: rock.growth.length,
        places: new Set(
          rock.growth.map((o) => o.p.map((x) => x.toFixed(2)).join()),
        ).size,
      };
    });
    expect(growth.count, siteId).toBeGreaterThan(60);
    expect(growth.above, siteId).toBeLessThan(0.12);
    // the reef is known here to about 0.1 m; the mast is drawn slimmer toward its end than the solid round it
    expect(growth.below, siteId).toBeGreaterThan(
      expectedHasMesh ? -0.15 : -0.4,
    );
    expect(growth.places, siteId).toBeGreaterThan(growth.count * 0.8);
    expect(info0.species.length, siteId).toBeGreaterThan(0);
    expect(info0.onRock, siteId).toBeGreaterThan(0);
    expect(info0.markerOpacity, siteId).toBeGreaterThan(0.5);

    // Move right up to the macro rock: camera stays closer than normal 0.75 m without clipping.
    await page.keyboard.press("v");
    const arrived = await page.evaluate(async () => {
      const mr = window.__macroRock!.rock;
      window.__cam.p = [mr.top[0], mr.top[1] + 0.25, mr.top[2]];
      window.__cam.v = window.__s.v = [0, 0, 0];
      await new Promise((r) => setTimeout(r, 400));
      const root = document.querySelector("scuba-dive")?.shadowRoot ?? document;
      const marker = root.getElementById("macro-marker");
      return {
        clear: window.__t.smp(window.__cam.p),
        markerOpacity: +(marker?.style.opacity || "1"),
      };
    });
    if (expectedHasMesh) {
      expect(arrived.clear, siteId).toBeGreaterThanOrEqual(MACRO_DIVER - 0.05);
      expect(arrived.clear, siteId).toBeLessThan(0.6);
    }
    expect(arrived.markerOpacity, siteId).toBeLessThan(0.2);

    // Different dive rotates the selection.
    await openDive(page, `${target}?site=${siteId}&dive=1`);
    await busy(page, 200);
    const sp1 = await page.evaluate(() => window.__macroRock!.species);
    expect(sp1, siteId).not.toEqual(info0.species);
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("minimal site gets a macro rock within 6 m in 3D, invents no species, and hides the marker", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(page, `${target}?site=minimal&dive=0`);
  await busy(page, 300);
  const info = await page.evaluate(() => {
    const mr = window.__macroRock!;
    const root = document.querySelector("scuba-dive")?.shadowRoot ?? document;
    const marker = root.getElementById("macro-marker");
    return {
      kind: mr.rock.kind,
      dist3: Math.hypot(
        mr.rock.top[0] - window.__site.start.x,
        mr.rock.top[1] - -window.__site.start.depth,
        mr.rock.top[2] - window.__site.start.z,
      ),
      species: mr.species,
      animals: window.__macro.animals.length,
      guess: window.__site.macroRock.guess,
      markerOpacity: +(marker?.style.opacity || "0"),
    };
  });
  expect(info.kind).toBe("rock");
  expect(info.dist3).toBeLessThanOrEqual(6);
  expect(info.species).toEqual([]);
  expect(info.animals).toBe(0);
  expect(info.guess).toBe(true);
  expect(info.markerOpacity).toBe(0);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

/** Where every animal that lives on growth is, with how far it is from the growth's foot and that growth's kind. */
const mounted = (page: Page) =>
  page.evaluate(() =>
    window.__macro.animals
      .filter((a) => a.perch.mount)
      .map((a) => {
        const o = a.perch.mount!.host;
        return {
          name: a.n,
          p: a.home.map((x) => x.toFixed(4)).join(),
          host: window.__reef.species(o),
          from: Math.hypot(...a.home.map((x, i) => x - o.p[i])),
          size: o.s,
        };
      }),
  );

test("what hides on growth is on its own kind of host, in the same place on every visit, with no marker", async ({
  page,
}) => {
  const g = guard(page);
  // the same dive both times: the macro rock's animals change from one dive to the next
  await openDive(page, `${target}?dive=0`);
  const first = await mounted(page);
  const on = (name: string) =>
    new Set(first.filter((a) => a.name === name).map((a) => a.host));
  expect(on("Tiger Egg Cowry").size).toBeGreaterThan(0);
  for (const h of on("Seahorse"))
    expect(h).toMatch(/junceella|whip|ellisella/i);
  for (const h of on("Sun Coral Guard Crab")) expect(h).toMatch(/tubastraea/);
  // within the host's own reach
  for (const a of first) expect(a.from, a.name).toBeLessThan(a.size * 0.8);
  await openDive(page, `${target}?dive=0`);
  expect(await mounted(page)).toEqual(first);
  // the only marker on the page is the macro rock's
  expect(
    await page.evaluate(
      () =>
        (
          document.querySelector("scuba-dive")?.shadowRoot ?? document
        ).querySelectorAll('[id$="marker"]').length,
    ),
  ).toBeLessThanOrEqual(1);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("the night's animals are out in greater number at night than by day", async ({
  page,
}) => {
  const nocturnal = IDS.map(species)
    .filter((s) => s.activity.pattern === "nocturnal")
    .map((s) => s.name);
  expect(nocturnal).toContain("Ramose Murex");
  const out = async (slot: string) => {
    await openDive(page, `${target}?slot=${slot}`);
    await busy(page, 300);
    return page.evaluate(
      (names) =>
        window.__macro.animals.filter(
          (a) => names.includes(a.n) && a.here !== false,
        ).length,
      nocturnal,
    );
  };
  expect(await out("night")).toBeGreaterThan(await out("afternoon"));
});

test("each new small animal can be shown alone by its ID", async ({ page }) => {
  test.setTimeout(400_000);
  const g = guard(page);
  for (const id of IDS.slice(11)) {
    await openDive(page, `${target}?fish=${id}`);
    await busy(page, 600);
    await expect(page.locator("#label b"), id).toHaveText(species(id).name);
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("one known only to genus is shown with its family's look, and says so", async ({
  page,
}) => {
  test.setTimeout(200_000);
  const g = guard(page);
  for (const [id, name] of FAMILY_LOOKS) {
    await openDive(page, `${target}?fish=${id}`);
    await busy(page, 600);
    await expect(page.locator("#label b"), id).toHaveText(name);
    await expect(page.locator("#label"), id).toContainText(
      "approximate appearance",
    );
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});
