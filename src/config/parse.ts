// Checks a site configuration and fills in what it may leave out.
import { z } from "zod";
import { SiteSchema, VERSION } from "./schema";

export type SiteConfig = z.infer<typeof SiteSchema>;
export type SiteSpecies = NonNullable<SiteConfig["species"]>[number];
export type Station = NonNullable<SiteSpecies["station"]>;
export type Pinnacle = Extract<
  SiteConfig["terrain"]["pieces"][number],
  { type: "pinnacle" }
>;

/** A checked configuration, with the start point, macro rock and boundary always present. */
export type Site = SiteConfig &
  Required<Pick<SiteConfig, "start" | "macroRock" | "boundary">>;

/** The reef mesh covers 58 m each way from the centre. Rock must end inside it, with room for its roughness. */
const REACH = 55;

export const pinnacles = (site: SiteConfig): Pinnacle[] =>
  site.terrain.pieces.filter((p) => p.type === "pinnacle");

/** "terrain.pieces[0].crest.depth" */
const field = (path: PropertyKey[]): string =>
  path
    .map((k, i) =>
      typeof k === "number" ? `[${k}]` : (i ? "." : "") + String(k),
    )
    .join("") || "(the whole configuration)";

/** A site configuration that cannot be dived. The message names the problem. */
export class SiteError extends Error {}

/** Stops the load with every problem found. */
export const reject = (problems: string[]): never => {
  throw new SiteError("Invalid site configuration. " + problems.join("; "));
};

/** Open water needed between the shallowest crest and the highest floor, so there is room to swim and to start. */
const HEADROOM = 2;

/** Depth of the highest point of the floor: the middle of the bay, or the sand. */
const floorDepth = (c: SiteConfig): number =>
  c.terrain.sand.depth -
  Math.max(0, ...c.terrain.pieces.map((p) => (p.type === "bay" ? p.rise : 0)));

/** The rules that compare one field with another, which the schema alone cannot state. */
function crossCheck(c: SiteConfig): string[] {
  const problems: string[] = [];
  const bad = (path: PropertyKey[], why: string) =>
    problems.push(`${field(path)}: ${why}`);
  c.terrain.pieces.forEach((p, i) => {
    if (p.type !== "pinnacle") return;
    const at = ["terrain", "pieces", i];
    if (p.crest.depth >= c.terrain.sand.depth)
      bad(
        [...at, "crest", "depth"],
        `must be shallower than the sand (${c.terrain.sand.depth} m)`,
      );
    if (p.radius.base < p.radius.top)
      bad([...at, "radius", "base"], "must be at least the top radius");
    const { x, z } = p.position;
    if (Math.max(Math.abs(x), Math.abs(z)) + p.radius.base > REACH)
      bad(
        [...at, "position"],
        `the rock must stay within ${REACH} m of the centre`,
      );
  });
  if (!pinnacles(c).length)
    bad(["terrain", "pieces"], "needs at least one pinnacle");
  if (c.terrain.pieces.filter((p) => p.type === "bay").length > 1)
    bad(["terrain", "pieces"], "only one bay can be drawn");
  const shallowest = Math.min(...pinnacles(c).map((p) => p.crest.depth));
  if (!problems.length && floorDepth(c) < shallowest + HEADROOM)
    bad(
      ["terrain"],
      `the floor must stay ${HEADROOM} m below the shallowest crest (${shallowest} m), including the rise of the bay`,
    );
  for (const list of ["species", "corals", "landmarks", "vegetation"] as const)
    c[list]?.forEach((entry, i, all) => {
      if (all.findIndex((e) => e.id === entry.id) < i)
        bad([list, i, "id"], `"${entry.id}" is listed twice`);
    });
  return problems;
}

/**
 * Where to begin when the configuration does not say: due south of the shallowest pinnacle, clear of all
 * rock, facing north. It uses no random numbers, so it is the same on every visit.
 */
function defaultStart(c: SiteConfig): NonNullable<SiteConfig["start"]> {
  const all = pinnacles(c),
    main = all.reduce((a, b) => (b.crest.depth < a.crest.depth ? b : a)),
    south = Math.max(...all.map((p) => p.position.z + p.radius.base));
  return {
    x: main.position.x,
    z: south + 6,
    depth: (main.crest.depth + floorDepth(c)) / 2,
    yaw: 0,
    pitch: 0,
    guess: true,
  };
}

type Axis = NonNullable<Station["school"]>["x"];
/** The lowest and highest value an axis reaches. */
const reach = (a: Axis): [number, number] =>
  typeof a === "number"
    ? [a, a]
    : [a.middle - Math.abs(a.swing), a.middle + Math.abs(a.swing)];

/** Stations must stay in the water: below the surface, above the sand and inside the boundary. */
function checkStations(c: SiteConfig, boundary: number): string[] {
  const problems: string[] = [];
  c.species?.forEach(({ station }, i) => {
    const { school, loop } = station ?? {};
    const places: [string, Axis, Axis, Axis][] = [];
    if (school) places.push(["school", school.x, school.depth, school.z]);
    if (loop) {
      const about = (middle: number, swing: number): Axis => ({
        middle,
        swing,
        wave: "sin",
        rate: 0,
      });
      places.push([
        "loop",
        about(loop.x, loop.radius.x),
        about(loop.depth, loop.rise),
        about(loop.z, loop.radius.z),
      ]);
    }
    for (const [kind, x, depth, z] of places) {
      const at = field(["species", i, "station", kind]);
      const [top, bottom] = reach(depth);
      if (top < 1 || bottom >= c.terrain.sand.depth)
        problems.push(
          `${at}: must stay at least 1 m below the surface and above the sand`,
        );
      const far = (a: Axis) => Math.max(...reach(a).map(Math.abs));
      if (Math.max(far(x), far(z)) > boundary)
        problems.push(`${at}: is outside the boundary`);
    }
  });
  return problems;
}

/** Parses a configuration. Throws an Error whose message names each field and problem. */
export function parseSite(raw: unknown): Site {
  const version = z.object({ schemaVersion: z.number() }).safeParse(raw);
  if (version.success && version.data.schemaVersion !== VERSION)
    throw new SiteError(
      `Unsupported site configuration version ${version.data.schemaVersion}. This build reads version ${VERSION}.`,
    );

  const parsed = SiteSchema.safeParse(raw);
  if (!parsed.success)
    return reject(
      parsed.error.issues.map((i) => `${field(i.path)}: ${i.message}`),
    );
  const c = parsed.data;
  const problems = crossCheck(c);
  if (problems.length) reject(problems);

  const start = c.start ?? defaultStart(c);
  // Far enough out to hold the start point and every rock, with some open water beyond.
  const boundary = c.boundary ?? {
    radius: Math.ceil(
      12 +
        Math.max(
          Math.hypot(start.x, start.z),
          ...pinnacles(c).map(
            (p) => Math.hypot(p.position.x, p.position.z) + p.radius.base,
          ),
        ),
    ),
    guess: true,
  };
  if (Math.hypot(start.x, start.z) > boundary.radius)
    reject(["start: is outside the boundary"]);
  if (start.depth >= c.terrain.sand.depth)
    reject(["start.depth: must be above the sand"]);
  // The macro rock is a few metres ahead of the start.
  const macroRock = c.macroRock ?? {
    x: start.x + 4 * Math.sin(start.yaw),
    z: start.z - 4 * Math.cos(start.yaw),
    guess: true,
  };
  if (Math.hypot(macroRock.x, macroRock.z) > boundary.radius)
    reject(["macroRock: is outside the boundary"]);
  const adrift = checkStations(c, boundary.radius);
  if (adrift.length) reject(adrift);
  return { ...c, start, boundary, macroRock };
}
