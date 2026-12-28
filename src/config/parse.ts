// Checks a site configuration and fills in what it may leave out.
import { hypot2 } from "../maths/hypot";
import { z } from "zod";
import { SiteSchema, VERSION } from "./schema";
import { createSlope } from "../terrain/slope";
import {
  compilePieces,
  isRegisteredSolidPiece,
  validateRegisteredPiece,
} from "../terrain/pieces";
import { ANNELLA, ANTHOGORGIA, DENDRONEPHTHYA } from "../growth/species";
import { REEF } from "../growth/reefspecies";

export type SiteConfig = z.infer<typeof SiteSchema>;
export type SiteSpecies = NonNullable<SiteConfig["species"]>[number];
export type Station = NonNullable<SiteSpecies["station"]>;
type Piece = SiteConfig["terrain"]["pieces"][number];
export type Pinnacle = Extract<Piece, { type: "pinnacle" }>;
export type Wreck = Extract<Piece, { type: "wreck" }>;
export type SlopeConfig = Extract<Piece, { type: "slope" }>;

/** A checked configuration, with the start point, macro rock and boundary always present. */
export type Site = SiteConfig &
  Required<Pick<SiteConfig, "start" | "macroRock" | "boundary">>;

/** The reef mesh covers 58 m each way from the centre. Rock must end inside it, with room for its roughness. */
const REACH = 55;

export const pinnacles = (site: SiteConfig): Pinnacle[] =>
  site.terrain.pieces.filter((p) => p.type === "pinnacle");
export const wrecks = (site: SiteConfig): Wreck[] =>
  site.terrain.pieces.filter((p) => p.type === "wreck");
export const slopeOf = (site: SiteConfig): SlopeConfig | undefined =>
  site.terrain.pieces.find((p) => p.type === "slope");

/** Depth of the floor at (x, z), leaving out bays and sand ripples. */
function floorAt(c: SiteConfig): (x: number, z: number) => number {
  const piece = slopeOf(c);
  if (!piece) return () => c.terrain.sand.depth;
  const slope = createSlope(piece, c.terrain.sand.depth);
  return (x, z) => -slope.height(x, z);
}

/** How far the hull reaches up and down, as it lies. */
const hullHeight = (w: Wreck) =>
  w.beam * Math.abs(Math.sin((w.lean * Math.PI) / 180)) +
  w.hullDepth * Math.abs(Math.cos((w.lean * Math.PI) / 180));

/** How far from the centre any part of a wreck may lie, m: the terrain block must still fit in a 3D texture. */
const WRECK_REACH = 150;

/** Parts that run from one place to another. */
const LONG_PARTS = ["boom", "chain", "column", "girder", "ladder", "railing"];

function checkWreck(
  w: Wreck,
  i: number,
  c: SiteConfig,
  bad: (path: PropertyKey[], why: string) => void,
): void {
  const at = ["terrain", "pieces", i];
  const plate = w.plate ?? 1;
  if (w.bottom - hullHeight(w) < 1)
    bad(
      [...at, "bottom"],
      `the hull reaches ${hullHeight(w).toFixed(1)} m up from it, so it must be at least ${(hullHeight(w) + 1).toFixed(1)} m to stay under water`,
    );
  if (w.bottom > c.terrain.sand.depth + 3)
    bad(
      [...at, "bottom"],
      `is buried: the sand goes no deeper than ${c.terrain.sand.depth} m`,
    );
  if (w.hullDepth < 2 * plate + 2)
    bad([...at, "hullDepth"], "is too shallow for a hull with room inside");
  const reach =
    Math.max(Math.abs(w.position.x), Math.abs(w.position.z)) + w.length / 2;
  if (reach > WRECK_REACH)
    bad(
      [...at, "position"],
      `the ship must stay within ${WRECK_REACH} m of the centre`,
    );
  if (
    w.well &&
    (w.well.width > w.beam - 2 || w.well.floor > w.hullDepth - plate - 2)
  )
    bad([...at, "well"], "leaves no dock inside the hull");
  w.holes?.forEach((h, j) => {
    const { aft, starboard, above } = h.at,
      [along, across, up] = h.size;
    if (
      aft + along / 2 < 0 ||
      aft - along / 2 > w.length ||
      Math.abs(starboard) - across / 2 > w.beam / 2 ||
      above + up / 2 < 0 ||
      above - up / 2 > w.hullDepth + 4
    )
      bad([...at, "holes", j, "at"], "is off the ship, so it cuts nothing");
  });
  if (w.beam < 2 * plate + 3)
    bad([...at, "beam"], "is too narrow for a hull with room inside");
  w.breaks?.forEach((b, j) => {
    if (b.aft < 8 || b.aft > w.length - 8)
      bad(
        [...at, "breaks", j, "aft"],
        `must be at least 8 m from each end of the ${w.length} m hull`,
      );
    if (w.breaks!.findIndex((o) => Math.abs(o.aft - b.aft) < 4) < j)
      bad([...at, "breaks", j, "aft"], "is too close to another break");
  });
  w.parts?.forEach((p, j, all) => {
    const part = [...at, "parts", j];
    if (p.id === "hull" || all.findIndex((o) => o.id === p.id) < j)
      bad([...part, "id"], `"${p.id}" is listed twice`);
    if (LONG_PARTS.includes(p.kind) && !p.to)
      bad([...part, "to"], `a ${p.kind} needs the place where it ends`);
    if (p.kind === "bulkhead" && !("aft" in p.at))
      bad(
        [...part, "at"],
        "a bulkhead stands in the ship: give aft, starboard and above",
      );
    for (const [key, place] of [
      ["at", p.at],
      ["to", p.to],
    ] as const)
      if (
        place &&
        "aft" in place &&
        (place.aft < -5 || place.aft > w.length + 5)
      )
        bad(
          [...part, key, "aft"],
          `is off the ship, which is ${w.length} m long`,
        );
  });
}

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
    if (p.type === "wreck") checkWreck(p, i, c, bad);
    if (p.type === "wreck")
      p.gorgonians?.forEach((fan, k) => {
        if (!c.corals?.some((coral) => coral.id === fan.species))
          bad(
            ["terrain", "pieces", i, "gorgonians", k, "species"],
            `"${fan.species}" must be listed in the site's corals`,
          );
      });
    if (p.type === "slope" && p.shore !== undefined) {
      const knee = p.steepenAt ?? 6;
      if (p.shore <= knee)
        bad(
          ["terrain", "pieces", i, "shore"],
          `must be more than steepenAt (${knee} m)`,
        );
      if (p.depth <= knee * Math.tan((p.angle * Math.PI) / 180))
        bad(
          ["terrain", "pieces", i, "depth"],
          "is too shallow: the slope would leave the water before steepenAt",
        );
    }
    for (const msg of validateRegisteredPiece(p, c.terrain.sand.depth))
      bad(["terrain", "pieces", i], msg);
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
  const hasSolid =
    pinnacles(c).length > 0 ||
    wrecks(c).length > 0 ||
    c.terrain.pieces.some((p) =>
      isRegisteredSolidPiece(p, c.terrain.sand.depth),
    );
  if (!hasSolid)
    bad(
      ["terrain", "pieces"],
      "needs at least one pinnacle, wreck, or solid piece",
    );
  if (c.terrain.pieces.filter((p) => p.type === "slope").length > 1)
    bad(["terrain", "pieces"], "only one slope can be drawn");
  if (c.terrain.pieces.filter((p) => p.type === "bay").length > 1)
    bad(["terrain", "pieces"], "only one bay can be drawn");
  const shallowest = Math.min(...pinnacles(c).map((p) => p.crest.depth));
  if (
    !problems.length &&
    !slopeOf(c) &&
    pinnacles(c).length &&
    floorDepth(c) < shallowest + HEADROOM
  )
    bad(
      ["terrain"],
      `the floor must stay ${HEADROOM} m below the shallowest crest (${shallowest} m), including the rise of the bay`,
    );
  for (const list of ["species", "corals", "landmarks", "vegetation"] as const)
    c[list]?.forEach((entry, i, all) => {
      if (all.findIndex((e) => e.id === entry.id) < i)
        bad([list, i, "id"], `"${entry.id}" is listed twice`);
    });
  const named = new Set(c.terrain.pieces.map((p) => p.name));
  c.landmarks?.forEach(({ piece }, i) => {
    if (piece !== undefined && !named.has(piece))
      bad(["landmarks", i, "piece"], `no terrain piece is named "${piece}"`);
  });
  c.corals?.forEach(({ id, morphs }, i) => {
    const forms = [DENDRONEPHTHYA, ANNELLA, ANTHOGORGIA, ...REEF].find(
      (d) => d.id === id,
    )?.morphs;
    morphs?.forEach((m, j) => {
      if (forms && m >= forms.length)
        bad(
          ["corals", i, "morphs", j],
          `there is no colour form ${m}: "${id}" has ${forms.length}, counted from 0`,
        );
    });
  });
  return problems;
}

/**
 * Where to begin when the configuration does not say: due south of the shallowest pinnacle, clear of all
 * rock, facing north. It uses no random numbers, so it is the same on every visit.
 */
function defaultStart(c: SiteConfig): NonNullable<SiteConfig["start"]> {
  const all = pinnacles(c);
  // Beside a wreck, off the side its deck faces, looking at it.
  if (!all.length) {
    const w = wrecks(c)[0];
    if (!w) {
      const solid = compilePieces(c.terrain.pieces, c.terrain.sand.depth).find(
        (p) => p.solid,
      )!;
      const cx = (solid.bounds.lo[0] + solid.bounds.hi[0]) / 2;
      const cz = solid.bounds.hi[2] + 8;
      return {
        x: cx,
        z: cz,
        depth: Math.min(12, floorAt(c)(cx, cz) - 2),
        yaw: 0,
        pitch: 0,
        guess: true,
      };
    }
    const side = w.lean < 0 ? -90 : 90,
      to = ((w.heading + side) * Math.PI) / 180,
      out = w.beam + 10,
      x = w.position.x + out * Math.sin(to),
      z = w.position.z - out * Math.cos(to);
    return {
      x,
      z,
      depth: Math.min(w.bottom / 2, floorAt(c)(x, z) - 2),
      yaw: ((((w.heading - side + 540) % 360) - 180) * Math.PI) / 180,
      pitch: 0,
      guess: true,
    };
  }
  const main = all.reduce((a, b) => (b.crest.depth < a.crest.depth ? b : a)),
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
  const problems: string[] = [],
    floor = floorAt(c);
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
      // On a slope the floor differs from place to place: try the corners of the ground it covers.
      const sunk = reach(x).some((px) =>
        reach(z).some((pz) => bottom >= floor(px, pz)),
      );
      if (top < 1 || sunk)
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
  const registered = compilePieces(c.terrain.pieces, c.terrain.sand.depth);
  const boundary = c.boundary ?? {
    radius: Math.ceil(
      12 +
        Math.max(
          hypot2(start.x, start.z),
          ...pinnacles(c).map(
            (p) => hypot2(p.position.x, p.position.z) + p.radius.base,
          ),
          ...wrecks(c).map(
            (w) => hypot2(w.position.x, w.position.z) + w.length / 2,
          ),
          ...registered.map((p) =>
            Math.max(
              hypot2(p.bounds.lo[0], p.bounds.lo[2]),
              hypot2(p.bounds.hi[0], p.bounds.hi[2]),
            ),
          ),
        ),
    ),
    guess: true,
  };
  if (hypot2(start.x, start.z) > boundary.radius)
    reject(["start: is outside the boundary"]);
  if (start.depth >= floorAt(c)(start.x, start.z))
    reject(["start.depth: must be above the sand"]);
  // The macro rock is a few metres ahead of the start.
  const macroRock = c.macroRock ?? {
    x: start.x + 4 * Math.sin(start.yaw),
    z: start.z - 4 * Math.cos(start.yaw),
    guess: true,
  };
  if (hypot2(macroRock.x, macroRock.z) > boundary.radius)
    reject(["macroRock: is outside the boundary"]);
  const adrift = checkStations(c, boundary.radius);
  if (adrift.length) reject(adrift);
  return { ...c, start, boundary, macroRock };
}
