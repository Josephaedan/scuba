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

/** Stops the load with every problem found. */
export const reject = (problems: string[]): never => {
  throw new Error("Invalid site configuration. " + problems.join("; "));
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
  c.species?.forEach(({ station }, i) => {
    const at = station?.school?.depth,
      lowest =
        typeof at === "object"
          ? at.middle + Math.abs(at.swing)
          : (at ?? station?.loop?.depth ?? 0);
    if (lowest >= c.terrain.sand.depth)
      bad(["species", i, "station"], "must be above the sand");
  });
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

/** Parses a configuration. Throws an Error whose message names each field and problem. */
export function parseSite(raw: unknown): Site {
  const version = z.object({ schemaVersion: z.number() }).safeParse(raw);
  if (version.success && version.data.schemaVersion !== VERSION)
    throw new Error(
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
  return { ...c, start, boundary, macroRock };
}
