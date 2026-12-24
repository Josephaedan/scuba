// Site configuration: the schema, its messages and the generated defaults. No browser is used.
import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { parseSite } from "../src/config/parse";
import { buildTerrain } from "../src/terrain/mesh";
import { publishedSchema } from "../src/config/schema";

const read = (path: string): unknown =>
  JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));

/** A fresh, small, valid configuration to break. */
const small = () => ({
  schemaVersion: 1,
  id: "small",
  name: "Small",
  terrain: {
    sand: { depth: 20 },
    pieces: [
      {
        type: "pinnacle",
        position: { x: 0, z: 0 },
        crest: { depth: 8 },
        radius: { top: 3, base: 9 },
      },
    ],
  },
});

/** The message parseSite rejects a configuration with. */
function rejection(raw: unknown): string {
  try {
    parseSite(raw);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("the configuration was accepted");
}

test("every file in sites/ is valid and named after its id", () => {
  const files = readdirSync(new URL("../sites", import.meta.url));
  expect(files).toContain("richelieu-rock.json");
  expect(files).toContain("minimal.json");
  for (const f of files)
    expect(`${parseSite(read(`sites/${f}`)).id}.json`).toBe(f);
});

test("an unsupported version is named, whatever else the file holds", () => {
  expect(rejection({ schemaVersion: 2, shape: "new" })).toBe(
    "Unsupported site configuration version 2. This build reads version 1.",
  );
});

test("an invalid configuration names the field and the problem", () => {
  const wrongType = small();
  Object.assign(wrongType.terrain.sand, { depth: "deep" });
  expect(rejection(wrongType)).toMatch(/terrain\.sand\.depth: .*number/);

  const typo = small();
  Object.assign(typo.terrain.pieces[0].crest, { detph: 4 });
  expect(rejection(typo)).toMatch(/terrain\.pieces\[0\]\.crest: .*"detph"/);

  const noName: Partial<ReturnType<typeof small>> = small();
  delete noName.name;
  expect(rejection(noName)).toMatch(/name: /);

  const badType = small();
  badType.terrain.pieces[0].type = "volcano";
  expect(rejection(badType)).toMatch(/terrain\.pieces\[0\]\.type: /);

  const buried = small();
  buried.terrain.pieces[0].crest.depth = 25;
  expect(rejection(buried)).toMatch(
    /terrain\.pieces\[0\]\.crest\.depth: .*sand/,
  );

  const offGrid = small();
  offGrid.terrain.pieces[0].position.x = 50;
  expect(rejection(offGrid)).toMatch(/terrain\.pieces\[0\]\.position: /);

  const noRock = small();
  noRock.terrain.pieces = [];
  expect(rejection(noRock)).toMatch(/terrain\.pieces: .*pinnacle/);
});

test("values that would spoil the dive are rejected", () => {
  const bay = (rise: number) => ({
    ...small(),
    terrain: {
      ...small().terrain,
      pieces: [
        ...small().terrain.pieces,
        { type: "bay", x: 0, z: 0, radius: 60, rise },
      ],
    },
  });
  expect(rejection(bay(100))).toMatch(/terrain: the floor must stay/);
  expect(rejection(bay(11))).toMatch(/terrain: the floor must stay/);
  // The generated start is above the raised floor.
  expect(parseSite(bay(9)).start.depth).toBeLessThan(11);

  for (const radius of [0.001, 1e300])
    expect(rejection({ ...small(), boundary: { radius } })).toMatch(
      /boundary\.radius: /,
    );
  expect(rejection({ ...small(), macroRock: { x: 1e300, z: 0 } })).toMatch(
    /macroRock: is outside/,
  );
  const twice = [{ id: "moorish-idol" }, { id: "moorish-idol" }];
  expect(rejection({ ...small(), species: twice })).toMatch(
    /species\[1\]\.id: "moorish-idol" is listed twice/,
  );
  const sunk = (depth: unknown) => [
    { id: "bigeye-trevally", station: { school: { x: 0, depth, z: 0 } } },
  ];
  expect(rejection({ ...small(), species: sunk(25) })).toMatch(
    /species\[0\]\.station\.school: must stay/,
  );
  expect(rejection({ ...small(), species: sunk(-5) })).toMatch(
    /species\[0\]\.station\.school: must stay/,
  );
  const loop = { x: 5000, depth: 10, z: 0, radius: { x: 5, z: 5 }, rise: 1 };
  expect(
    rejection({
      ...small(),
      species: [{ id: "black-marlin", station: { loop } }],
    }),
  ).toMatch(/species\[0\]\.station\.loop: is outside the boundary/);
  const swinging = { middle: 18, swing: -3, wave: "sin", rate: 0.1 };
  expect(rejection({ ...small(), species: sunk(swinging) })).toMatch(
    /species\[0\]\.station\.school: must stay/,
  );
});

test("a start inside rock, or rock cut off by the grid, is rejected when the reef is built", () => {
  const built = (change: (c: ReturnType<typeof small>) => unknown) => () => {
    const c = small();
    buildTerrain(parseSite(change(c) ?? c));
  };
  expect(
    built((c) => ({
      ...c,
      start: { x: 0, z: 0, depth: 15, yaw: 0, pitch: 0 },
    })),
  ).toThrow(/start: is inside the rock or the floor/);
  expect(
    built((c) => {
      c.terrain.pieces[0].crest.depth = 3;
      c.terrain.pieces[0].radius = { top: 12, base: 20 };
    }),
  ).toThrow(/too close to the surface/);
  expect(built(() => undefined)).not.toThrow();
});

test("all terrain pieces and the other lists are accepted", () => {
  const full = small();
  Object.assign(full.terrain, {
    pieces: [
      ...full.terrain.pieces,
      {
        type: "wall",
        name: "North wall",
        position: { x: 0, z: -20 },
        length: 30,
        thickness: 8,
        crest: { depth: 6 },
        bearing: 180,
      },
    ],
  });
  Object.assign(full, {
    location: { country: "Nowhere", latitude: 1, longitude: 2, guess: true },
    timeSlots: { night: { visibilityM: 12, guess: true } },
    landmarks: [{ id: "arch", name: "Arch", x: 1, z: 2, depth: 9 }],
    species: [{ id: "moorish-idol", records: 3, abundance: 0.5 }],
    vegetation: [{ id: "turf", name: "Turf", guess: true }],
  });
  expect(parseSite(full).landmarks?.[0].name).toBe("Arch");
});

test("missing start, macro rock and boundary are generated, the same way each time", () => {
  const a = parseSite(small()),
    b = parseSite(small());
  expect(a.start).toEqual(b.start);
  expect(a.macroRock).toEqual(b.macroRock);
  expect(a.boundary).toEqual(b.boundary);
  expect(a.start.depth).toBeLessThan(20);
  expect(a.start.depth).toBeGreaterThan(1);
  expect(Math.hypot(a.start.x, a.start.z)).toBeLessThan(a.boundary.radius);
  expect(
    Math.hypot(a.macroRock.x - a.start.x, a.macroRock.z - a.start.z),
  ).toBeLessThanOrEqual(5);
});

test("Richelieu Rock marks every fact as sourced or guessed", () => {
  const r = parseSite(read("sites/richelieu-rock.json"));
  const facts: [string, { source?: string; guess?: true }][] = [
    ["location", r.location!],
    ["sand", r.terrain.sand],
    ...r.terrain.pieces.flatMap((p, i): typeof facts =>
      p.type === "pinnacle"
        ? [
            [`pieces[${i}].position`, p.position],
            [`pieces[${i}].crest`, p.crest],
            [`pieces[${i}].radius`, p.radius],
          ]
        : [[`pieces[${i}]`, p]],
    ),
    ["temperature", r.conditions!.temperature!],
    ["records", r.conditions!.records!],
    ["season", r.conditions!.season!],
    ...r.species!.map((s): (typeof facts)[0] => [s.id, s]),
    ...r.species!.flatMap((s): typeof facts =>
      s.station ? [[`${s.id} station`, s.station]] : [],
    ),
    ...r.corals!.map((c): (typeof facts)[0] => [c.id, c]),
    ["start", r.start],
    ["boundary", r.boundary],
  ];
  for (const [name, f] of facts)
    expect(!!f.source !== !!f.guess, `${name}: a source or a guess`).toBe(true);
  expect(r.species).toHaveLength(158);
});

test("the published JSON schema matches the definition (npm run schema)", () => {
  expect(read("schema/site.v1.schema.json")).toEqual(publishedSchema());
});
