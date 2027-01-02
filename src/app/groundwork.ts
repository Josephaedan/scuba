// The parts of a dive's build that take long and depend on nothing but the site and its species: the terrain's
// sampled block, the surface and the light of a wreck, the diver's mesh and the animals'. Workers make them side by
// side while the page compiles its shaders. None draws from the shared random stream, so the reef is the same reef.
import type { Site } from "../config/parse";
import { diverMesh } from "../diver/mesh";
import { speciesMeshes } from "../fish/mesh";
import { buildZoo, type AnimalLook } from "../fish/zoo";
import { growField, type Growing } from "../terrain/crust";
import {
  createField,
  planField,
  type Field,
  type FieldPlan,
} from "../terrain/field";
import {
  blockSurface,
  buildTerrain,
  cornersOf,
  grownOver,
  lightPlaces,
  placesToLight,
  plainParts,
  thinParts,
  type Corners,
  type Terrain,
  type TerrainReady,
  type ThinParts,
} from "../terrain/mesh";
import { shapesFor } from "../growth/render";
import { placeShag, type Tufts } from "../growth/shag";
import { buildMiniMap, type MiniMapInfo } from "../ui/minimap";

/** What every job is worked out from. */
export interface Subject {
  site: Site;
  entries: unknown[];
  animals: AnimalLook;
}

/** One worker's part of a job that all of them do: every `every`th piece from `first` on. */
interface Share {
  first: number;
  every: number;
}

/** For each species, its near and its far mesh. */
type Meshes = [Float32Array, Float32Array];

export interface Groundwork {
  terrain: Terrain;
  diver: ReturnType<typeof diverMesh>;
  animals: Meshes[];
  /** The shapes of the corals. */
  shapes?: Shapes;
  /** The dive screen's map, and the tufts of a wreck that has them. Null if the dive is over before. */
  map: Promise<MiniMapInfo | null>;
  tufts: Promise<Tufts | null>;
}
type Shapes = ReturnType<typeof shapesFor>;

/** The jobs, in the order a worker is asked for them. */
interface Jobs {
  /** Some of the layers of the terrain's sampled block. */
  layers: [Share, Float32Array];
  /** The field round the thin parts of the site's one ship, for one that is grown over. */
  growing: [Share, Growing];
  /** Of every species near and far, by its place in the zoo. */
  animals: [Share, Meshes[]];
  /** The surface of the terrain, whose whole block is given. */
  corners: [Share & { values: Float32Array }, Corners];
  /** The light at places on a wreck. */
  light: [{ places: Float64Array }, Float64Array];
  diver: [null, ReturnType<typeof diverMesh>];
  shapes: [null, Shapes];
  /** These two are given the whole surface. */
  map: [Surface, MiniMapInfo];
  tufts: [Surface, Tufts];
}
type Surface = Pick<Terrain, "V" | "I">;
type Kind = keyof Jobs;

export type ToWorker =
  { subject: Subject } | { [K in Kind]: { kind: K; ask: Jobs[K][0] } }[Kind];
export type FromWorker = { made: Jobs[Kind][1] } | { error: string };

/** The site's wreck that is grown over with tufts. */
const shaggy = (site: Site) =>
  site.terrain.pieces
    .filter((p) => p.type === "wreck")
    .find((w) => w.growthKind === "algae");

/** Does the jobs of one dive. */
export function workshop({ site, entries, animals }: Subject) {
  const plan = planField(site, false);
  let field: Field;
  const jobs: { [K in Kind]: (ask: Jobs[K][0]) => Jobs[K][1] } = {
    layers: plan.sampleLayers,
    growing: (share) => growField(plan.ships[0], share),
    animals: ({ first, every }) =>
      buildZoo(site, entries, animals)
        .fish.filter((_, i) => i % every === first)
        .map(speciesMeshes),
    corners: ({ values, ...share }) => {
      field = createField(site, plan, values, true);
      return cornersOf(site, field, share);
    },
    light: ({ places }) => lightPlaces(site, field, places),
    diver: diverMesh,
    shapes: () => shapesFor(site),
    map: (surface) => buildMiniMap(site, { ...surface, field: plan }),
    tufts: (surface) =>
      placeShag({ ...surface, field: plan }, shaggy(site)?.tuftLength),
  };
  return jobs;
}

/** The memory of a made thing that a worker can hand over in place of copying it. */
export function buffersOf(made: unknown): ArrayBuffer[] {
  if (ArrayBuffer.isView(made)) return [made.buffer as ArrayBuffer];
  if (typeof made !== "object" || made === null) return [];
  return Object.values(made).flatMap(buffersOf);
}

/** The most workers, and how many of the computer's cores are left for the page, the browser and the shaders. */
const MOST = 12,
  SPARE = 2,
  /** Parts per worker of the terrain's block, so that one on a slow core does fewer of them. */
  PARTS = 4,
  /**
   * With this many cores two more workers make the diver and the corals' shapes. With fewer the page makes the
   * diver, for it would only wait, and the corals as they are asked for.
   */
  AMPLE = 12;

/** One worker. It does what it is asked in turn. */
function hire(subject: Subject) {
  const worker = new Worker(
    new URL("./groundwork.worker.ts", import.meta.url),
    { type: "module" },
  );
  worker.postMessage({ subject } satisfies ToWorker);
  const waiting: {
    done: (made: Jobs[Kind][1]) => void;
    failed: (e: Error) => void;
  }[] = [];
  worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
    const { done, failed } = waiting.shift()!;
    if ("made" in data) done(data.made);
    else failed(new Error(data.error));
  };
  // such as a page whose rules allow no workers
  worker.onerror = (e) => {
    e.preventDefault();
    for (const { failed } of waiting.splice(0))
      failed(new Error(e.message || "The worker did not start."));
  };
  return {
    ask: <K extends Kind>(kind: K, ask: Jobs[K][0], give: ArrayBuffer[] = []) =>
      new Promise<Jobs[K][1]>((done, failed) => {
        waiting.push({ done: done as (made: Jobs[Kind][1]) => void, failed });
        worker.postMessage({ kind, ask }, give);
      }),
    leave: () => worker.terminate(),
  };
}

/**
 * Starts the work, and gives the plan of the terrain at once. Where workers cannot be had, or one fails, the page
 * does the work itself.
 */
export function startGroundwork(subject: Subject): {
  plan: FieldPlan;
  /** Does the page's own part and waits for the rest. Null once stopped. */
  finish: () => Promise<Groundwork | null>;
  stop: () => void;
} {
  const { site } = subject,
    every = Math.max(
      1,
      Math.min(MOST, (navigator.hardwareConcurrency || 4) - SPARE),
    ),
    staff: ReturnType<typeof hire>[] = [];
  const dismiss = () => {
    for (const w of [...staff.splice(0), ...extra.splice(0)]) w.leave();
  };
  // They load while the page works out the plan.
  let layers: Promise<Float32Array[]> | undefined,
    growing: Promise<Growing[]> | undefined,
    animals: Promise<Meshes[][]> | undefined,
    apart: Promise<Groundwork["diver"]> | undefined,
    shapes: Promise<Shapes | undefined> | undefined,
    plan: FieldPlan;
  const extra: typeof staff = [],
    /** At work on what the page does not wait for before it builds on. */
    late: typeof staff = [];
  /**
   * The same job for every worker, each with its share, and each when what it waits for is done. Whoever waits for
   * it hears of a failure.
   */
  const all = <K extends "growing" | "animals">(
    kind: K,
    after: Promise<unknown>[] = [],
  ) => {
    const made = Promise.all(
      staff.map(async (w, i) => {
        await after[i];
        return w.ask(kind, { first: i, every });
      }),
    );
    made.catch(() => {});
    return made;
  };
  /**
   * The layers of the block, in more parts than there are workers, each taken by the worker that is free first. With
   * them, when each worker found none left.
   */
  const dealLayers = () => {
    const parts: Float32Array[] = new Array(staff.length * PARTS);
    let next = 0;
    const free = staff.map(async (w) => {
      while (next < parts.length) {
        const first = next++;
        parts[first] = await w.ask("layers", { first, every: parts.length });
      }
    });
    const made = Promise.all(free).then(() => parts);
    for (const p of [made, ...free]) p.catch(() => {});
    return { made, free };
  };
  const wrecks = site.terrain.pieces.filter((p) => p.type === "wreck"),
    one = wrecks.length === 1;
  try {
    for (let i = 0; i < every; i++) staff.push(hire(subject));
    const { made, free } = dealLayers();
    layers = made;
    if (one && grownOver({ overgrowth: wrecks[0].overgrowth ?? 0 }))
      growing = all("growing", free);
    // The surface of a lone wreck comes first: more waits for it.
    if (!one) animals = all("animals", free);
    if (navigator.hardwareConcurrency >= AMPLE) {
      extra.push(hire(subject), hire(subject));
      apart = extra[0].ask("diver", null);
      apart.catch(() => {});
      shapes = extra[1].ask("shapes", null).catch(() => undefined);
    }
  } catch {
    dismiss();
  }
  try {
    plan = planField(site);
  } catch (e) {
    dismiss();
    throw e;
  }

  let stopped = false,
    halt = () => {};
  const halted = new Promise<null>((r) => (halt = () => r(null)));

  /** The terrain from its layers. What is worked out on a lone wreck is the most work, and is shared out too. */
  const terrain = async (
    shares: Float32Array[],
    plain?: ThinParts["plain"],
  ): Promise<TerrainReady> => {
    const [nx, ny, nz] = plan.size,
      layer = nx * ny,
      values = new Float32Array(layer * nz);
    for (let k = 0; k < nz; k++) {
      const from = Math.floor(k / shares.length) * layer;
      values.set(
        shares[k % shares.length].subarray(from, from + layer),
        k * layer,
      );
    }
    const field = createField(site, plan, values);
    if (!one) return { field };
    const cw = Math.min(6, staff.length),
      corners = Promise.all(
        staff.slice(0, cw).map((w, i) => {
          const copy = values.slice();
          return w.ask("corners", { first: i, every: cw, values: copy }, [
            copy.buffer,
          ]);
        }),
      );
    corners.catch(() => {});
    /** The page's own part, once the corners are in. */
    const surface = async () => blockSurface(site, field, await corners);
    if (!growing) {
      animals = all("animals");
      return { field, surface: await surface() };
    }
    const thin = thinParts(plan.ships[0], field, await growing, plain),
      { keys, places } = placesToLight(thin),
      each = Math.ceil(keys.length / cw),
      lit = Promise.all(
        staff.slice(0, cw).map((w, i) =>
          w.ask("light", {
            places: places.slice(i * each * 6, (i + 1) * each * 6),
          }),
        ),
      );
    lit.catch(() => {});
    // Asked for after the light: the page builds the terrain while the workers make these.
    animals = all("animals");
    const made = await surface(),
      found = await lit,
      lights = new Map<number, number[]>();
    found.forEach((l, i) => {
      for (let k = 0; k < l.length / 2; k++)
        lights.set(keys[i * each + k], [l[k * 2], l[k * 2 + 1]]);
    });
    return { field, surface: made, thin, lights };
  };

  /**
   * Has something made from the finished surface while the page places the corals. Where it cannot be, the page makes
   * it.
   */
  const apartFrom = <K extends "map" | "tufts">(kind: K, { V, I }: Surface) => {
    const here = () =>
        stopped ? null : (workshop(subject)[kind]({ V, I }) as Jobs[K][1]),
      worker = staff.pop();
    if (worker) late.push(worker);
    return Promise.race([
      halted,
      worker
        ? (worker.ask(kind, { V, I }) as Promise<Jobs[K][1]>)
            .catch(here)
            .finally(worker.leave)
        : Promise.resolve().then(here),
    ]);
  };

  const work = async (): Promise<Groundwork | null> => {
    // Without a worker of its own the page makes this one, for it would only wait.
    let diver = apart ? undefined : diverMesh(),
      ready: TerrainReady | undefined,
      shares: Meshes[][] | undefined,
      failed = false;
    const plain = growing && plainParts(plan.ships[0]);
    const fail = (e: unknown) => {
      console.warn("The dive is built without its workers:", e);
      failed = true;
      dismiss();
    };
    try {
      if (layers) ready = await terrain(await layers, plain);
    } catch (e) {
      if (stopped) return null;
      fail(e);
    }
    if (stopped) return null;
    // Before the rest is waited for: the workers make it meanwhile. buildTerrain() makes what is not there.
    const T = buildTerrain(
      site,
      false,
      ready ?? { field: createField(site, plan) },
    );
    // those sent away answer nothing
    if (!failed)
      try {
        shares = await animals;
        diver ??= await apart;
      } catch (e) {
        if (stopped) return null;
        fail(e);
      }
    if (stopped) return null;
    shares ??= [workshop(subject).animals({ first: 0, every: 1 })];
    const meshes: Meshes[] = [];
    shares.forEach((share, i) =>
      share.forEach((m, k) => {
        meshes[i + k * shares.length] = m;
      }),
    );
    const found = {
      terrain: T,
      diver: diver ?? diverMesh(),
      animals: meshes,
      tufts: shaggy(site) ? apartFrom("tufts", T) : Promise.resolve(null),
      map: apartFrom("map", T),
      shapes: await shapes,
    };
    dismiss();
    return found;
  };
  return {
    plan,
    finish: () => Promise.race([work(), halted]),
    stop: () => {
      stopped = true;
      dismiss();
      for (const w of late) w.leave();
      halt();
    },
  };
}
