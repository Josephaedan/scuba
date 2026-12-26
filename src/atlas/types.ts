// Public types for the dive atlas module. Every page reads facts only through openAtlas(source).

export type AnimalGroup =
  "fish" | "shark-ray" | "coral-anemone" | "invertebrate" | "turtle-mammal";

export interface AtlasSiteSummary {
  id: string;
  name: string;
  country?: string;
  region?: string;
  latitude: number;
  longitude: number;
  /** True when this site has a runnable 3D dive in sites/*.json. */
  hasDive: boolean;
  /** True when the site is a wreck. */
  isWreck: boolean;
  /** Maximum depth in metres, or null when unknown. */
  depthM: number | null;
  /** Total species recorded at the site (not nearbyOnly), or null when unknown. */
  speciesCount: number | null;
  /** True if speciesCount is a lower bound (e.g. "443+"). */
  speciesMore?: boolean;
  /** Tiny preview topo grid for the atlas hover/selection card (only for dive-ready sites). */
  previewSvg?: string;
  /** Water colour hint for the site. */
  waterColour?: "green" | "blue" | "turquoise";
  /** True when the site has a published survey chart we may display. */
  surveyed?: boolean;
}

export interface SiteLandmark {
  id: string;
  name: string;
  x: number;
  z: number;
  depth: number | null;
  /** Projected onto the map's rotated u,v plane (metres). */
  p: [number, number];
  /** Optional [dx, dy] pixel offset for the landmark's chart label. */
  labelOffset?: [number, number];
}

export interface FloorGrid {
  x0: number;
  z0: number;
  step: number;
  w: number;
  h: number;
  y: number[];
}

export interface SiteTopo {
  x0: number;
  z0: number;
  step: number;
  w: number;
  h: number;
  /** Quantized heights (metres, negative underwater), length w * h. */
  all: number[];
  /** Ground-only heights (excluding wreck hull), length w * h. */
  ground: number[];
  /** Material code per cell (0 empty, 1 rock, 2 sand, 3 wreck, 4 edge). */
  mat: number[];
  /** The sea floor alone, without the rock on it, on a coarse grid that reaches past the mapped square (rock sites). */
  floor?: FloorGrid;
  /** True for non-wreck sites. */
  wreckless: boolean;
  /** True when the site has a sloping shore (controls the "Shore" label on the depth profile). */
  hasSlope?: boolean;
  /** Deepest the depth drawings go, m, where a site goes past their usual limit. */
  maxDepth?: number;
  /** Rotation u-coordinate of the cross-section cut. */
  uc: number;
  /** Side view of the wreck at the cross-section, as an SVG path in metres: across the map, then depth. */
  hull?: string;
  /** North direction vector in rotated (u, v) map space. */
  north: [number, number];
  /** Map rotation angle in degrees (matching slope bearing or 180 for north-up). */
  rotationDeg: number;
  landmarks: SiteLandmark[];
  start: {
    x: number;
    z: number;
    depth: number;
    yaw: number;
    p: [number, number];
  };
  /** Default view bounds in rotated (u, v) metres. */
  bounds: [number, number, number, number];
}

export interface SiteSpeciesEntry {
  id: string;
  name: string;
  scientificName: string;
  group: AnimalGroup;
  /** Sightings at this site (null if unknown). */
  records: number | null;
  /** Monthly sightings (length 12, Jan first), if known. */
  monthly: number[] | null;
  /** Reef Life Survey diver surveys that saw it, if known. */
  surveys: number | null;
  /** Maximum total length in cm (FishBase/SeaLifeBase), if known. */
  lengthCm: number | null;
  /** Shallowest recorded depth in m, if known. */
  depthShallowM: number | null;
  /** Deepest recorded depth in m, if known. */
  depthDeepM: number | null;
  /** True when only seen within ~25 km, never at the site itself. */
  nearbyOnly?: boolean;
  /** True when this species has a 3D model in the dive. */
  hasModel?: boolean;
  /** Relative URL to a pre-recorded animated WebP cut-out loop of the 3D model, if present. */
  loopUrl?: string;
  /** Relative URL to a still first-frame WebP for prefers-reduced-motion, if present. */
  stillUrl?: string;
}

export interface AtlasSiteConditions {
  temperatureC: number[] | null;
  visibilityM: number[] | null;
  sightings: number[] | null;
  seasonNotes: string[] | null;
  sources: string[];
}

export interface AtlasSiteDetail {
  id: string;
  name: string;
  country?: string;
  region?: string;
  latitude: number | null;
  longitude: number | null;
  disclaimer?: string;
  depthM: number | null;
  speciesCount: number | null;
  speciesMore?: boolean;
  isWreck: boolean;
  surveyed: boolean;
  waterColour: "green" | "blue" | "turquoise";
  conditions: AtlasSiteConditions;
  topo: SiteTopo;
  species: SiteSpeciesEntry[];
  /** Total Reef Life Survey surveys nearby, if known. */
  totalSurveys?: number | null;
}

export interface AtlasAnimal {
  id: string;
  name: string;
  scientificName: string;
  group: AnimalGroup;
  /** Total sightings summed across catalogue sites (null if none recorded). */
  sightings: number | null;
  /** Site IDs where this animal was recorded directly. */
  recordedAt: string[];
  /** Site IDs where this animal was seen only within ~25 km. */
  nearbyAt: string[];
  /** Relative URL to a pre-recorded animated WebP cut-out loop of the 3D model, if present. */
  loopUrl?: string;
  /** Relative URL to a still first-frame WebP for prefers-reduced-motion, if present. */
  stillUrl?: string;
}

export interface AtlasWorld {
  /** Mercator SVG path of coastlines (normalized to 1440x828 chart box, offset 16px). */
  landPath: string;
  /** ViewBox width and height for the world chart. */
  width: number;
  height: number;
  /** Outer map frame padding. */
  pad: number;
  /** Three heavily smoothed ocean depth bands, deepest first. */
  bands: { depthM: number; color: string; path: string }[];
  /** Credit text for the GMRT bathymetry. */
  credit: string;
  /** Natural-earth/land source credit. */
  landCredit: string;
}

/** The seam: how the atlas reads its data. HTTP in production, in-memory in tests. */
export interface AtlasSource {
  loadSites(): Promise<AtlasSiteSummary[]>;
  loadWorld(): Promise<AtlasWorld>;
  loadAnimals(): Promise<AtlasAnimal[]>;
  loadSite(id: string): Promise<AtlasSiteDetail | null>;
}

export interface AtlasSearchResults {
  sites: AtlasSiteSummary[];
  animals: AtlasAnimal[];
}

export interface Atlas {
  readonly sites: readonly AtlasSiteSummary[];
  readonly world: AtlasWorld;
  readonly animals: readonly AtlasAnimal[];
  site(id: string): Promise<AtlasSiteDetail | null>;
  search(query: string): AtlasSearchResults;
}
