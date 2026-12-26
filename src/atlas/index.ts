// Deep module for the dive atlas. Pages read all site, world and animal facts through openAtlas(source).
import type {
  Atlas,
  AtlasAnimal,
  AtlasSearchResults,
  AtlasSiteDetail,
  AtlasSiteSummary,
  AtlasSource,
  AtlasWorld,
} from "./types";

export type {
  AnimalGroup,
  Atlas,
  AtlasAnimal,
  AtlasSearchResults,
  AtlasSiteConditions,
  AtlasSiteDetail,
  AtlasSiteSummary,
  AtlasSource,
  AtlasWorld,
  SiteLandmark,
  SiteSpeciesEntry,
  SiteTopo,
} from "./types";
export {
  createTissueState,
  formatNoStop,
  noStopMinutes,
  squareDiveNdl,
  stepTissues,
  ZHL16C,
  type TissueState,
} from "./buhlmann";
export { CLEAR, floorAt, prepareReef, sampleFloor } from "./reef-map";
export {
  isBigAnimal,
  monthAnimals,
  specialByMonth,
  type MonthAnimal,
} from "./when";
export {
  boxBlur,
  DEPTH_RAMP,
  depthTint,
  formatLatLon,
  mixHex,
  PALETTE,
  edgeDepth,
  prepareTopo,
  renderChartFrame,
  renderCompass,
  renderCrossSectionSvg,
  renderReadyMarker,
  renderTopoSvg,
  traceOutline,
  worldToTopoUV,
  yawToMapAngleDeg,
} from "./topo";

export interface MemoryAtlasData {
  sites: AtlasSiteSummary[];
  world: AtlasWorld;
  animals: AtlasAnimal[];
  siteDetails: Record<string, AtlasSiteDetail>;
}

/** In-memory adapter for AtlasSource, used by tests. */
export function createMemoryAtlasSource(data: MemoryAtlasData): AtlasSource {
  return {
    async loadSites() {
      return data.sites;
    },
    async loadWorld() {
      return data.world;
    },
    async loadAnimals() {
      return data.animals;
    },
    async loadSite(id: string) {
      return data.siteDetails[id] ?? null;
    },
  };
}

/** HTTP adapter for AtlasSource. Fetches compact generated JSON from `baseUrl` (default `./atlas-data`). */
export function createHttpAtlasSource(baseUrl = "./atlas-data"): AtlasSource {
  const base = baseUrl.replace(/\/+$/, "");
  async function getJson<T>(path: string): Promise<T> {
    const res = await fetch(`${base}/${path}`);
    if (!res.ok) {
      throw new Error(`Atlas fetch failed (${res.status}): ${path}`);
    }
    return (await res.json()) as T;
  }
  return {
    loadSites: () => getJson<AtlasSiteSummary[]>("sites.json"),
    loadWorld: () => getJson<AtlasWorld>("world.json"),
    loadAnimals: () => getJson<AtlasAnimal[]>("animals.json"),
    async loadSite(id: string) {
      const safe = encodeURIComponent(id);
      const res = await fetch(`${base}/sites/${safe}.json`);
      if (res.status === 404) return null;
      if (!res.ok) {
        throw new Error(
          `Atlas fetch failed (${res.status}): sites/${safe}.json`,
        );
      }
      return (await res.json()) as AtlasSiteDetail;
    },
  };
}

export const SITES_WITH_BG: ReadonlySet<string> = new Set([
  "usat-liberty",
  "ss-thistlegorm",
  "um-el-faroud",
  "uss-spiegel-grove",
  "james-eagan-layne",
  "fujikawa-maru",
  "zenobia",
  "richelieu-rock",
  "darwin-arch",
  "whalers-cove",
]);

/**
 * Picks a background dive site at random from sites where the animal is directly recorded
 * (never nearbyOnly) and that have a background picture. Returns undefined for plain blue water.
 */
export function pickAnimalBgSite(
  recordedAt: readonly string[],
  rng: () => number = Math.random,
  withBg: ReadonlySet<string> = SITES_WITH_BG,
): string | undefined {
  const candidates = recordedAt.filter((id) => withBg.has(id));
  if (candidates.length === 0) return undefined;
  const idx = Math.floor(rng() * candidates.length);
  return candidates[
    ((idx % candidates.length) + candidates.length) % candidates.length
  ];
}

/** Formats the small bottom watermark label for a background site picture (e.g. "USAT Liberty, Bali"). */
export function formatSiteWatermark(
  site: { name: string; region?: string; country?: string } | undefined,
): string | undefined {
  if (!site) return undefined;
  const place = site.region || site.country;
  return place && place !== site.name ? `${site.name}, ${place}` : site.name;
}

/**
 * Opens the atlas from an AtlasSource. Sites are ordered alphabetically by name (never ranked by species count).
 * Site details are loaded on demand and cached for the lifetime of the returned Atlas instance.
 */
export async function openAtlas(source: AtlasSource): Promise<Atlas> {
  const [rawSites, world, rawAnimals] = await Promise.all([
    source.loadSites(),
    source.loadWorld(),
    source.loadAnimals(),
  ]);

  // Alphabetical order: sites are never ranked by species count.
  const sites: readonly AtlasSiteSummary[] = [...rawSites].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const animals: readonly AtlasAnimal[] = [...rawAnimals];
  const siteCache = new Map<string, Promise<AtlasSiteDetail | null>>();

  function site(id: string): Promise<AtlasSiteDetail | null> {
    let cached = siteCache.get(id);
    if (!cached) {
      cached = source.loadSite(id);
      siteCache.set(id, cached);
    }
    return cached;
  }

  function search(query: string): AtlasSearchResults {
    const q = query.trim().toLowerCase();
    if (!q) return { sites: [...sites], animals: [...animals] };
    return {
      sites: sites.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.country?.toLowerCase().includes(q) ?? false) ||
          (s.region?.toLowerCase().includes(q) ?? false),
      ),
      animals: animals.filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          a.scientificName.toLowerCase().includes(q),
      ),
    };
  }

  return { sites, world, animals, site, search };
}
