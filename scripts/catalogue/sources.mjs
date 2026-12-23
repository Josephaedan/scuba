// One adapter per source. Each asks `get` for what it needs and returns facts, so the live fetch and the offline
// build run the same code. A fact is { group, section, fact }. Nothing is invented: what a source does not say is
// left out.
import { parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { csv, dbf, untar, unzip } from "./parse.mjs";

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export const slug = (s) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const round = (v, places = 1) => Math.round(v * 10 ** places) / 10 ** places;
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const median = (v) => {
  const s = [...v].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};
const km = (lat1, lon1, lat2, lon2) =>
  Math.hypot(
    lat1 - lat2,
    (((lon1 - lon2 + 540) % 360) - 180) * Math.cos((lat1 * Math.PI) / 180),
  ) * 111.2;
/** West and east edges `half` degrees either side, on an axis starting at `base`. A request cannot run over the
 * end of the axis, so a site that close to it is refused rather than asked about the wrong place. */
const lonSpan = (lon, half, base = -180) => {
  if (lon - half < base || lon + half > base + 360)
    throw new Error(
      `longitude ${round(lon, 3)} is within ${round(half, 2)} degrees of where the data's axis ends (${base}), which is not supported`,
    );
  return [lon - half, lon + half];
};
/** A bounding box of `r` km round the site. */
const box = (site, r) => {
  const dLat = r / 111.2;
  const [west, east] = lonSpan(
    site.lon,
    dLat / Math.cos((site.lat * Math.PI) / 180),
  );
  return {
    south: round(site.lat - dLat, 4),
    north: round(site.lat + dLat, 4),
    west: round(west, 4),
    east: round(east, 4),
  };
};
/** Which wreck of a site with several a value is of; nothing where the site is one thing. */
const part = (site, name) =>
  site.wholeArea && name
    ? {
        of: name
          .normalize("NFKD")
          .replace(/\p{M}/gu, "")
          .toUpperCase()
          .replace(/^SMS /, "")
          .replace("KOLN", "COLN"),
      }
    : {};
const fact = (
  group,
  section,
  licence,
  response,
  body,
  source = response.url,
) => ({
  group,
  section,
  fact: { ...body, source, licence, retrieved: response.retrieved },
});

// --- Open site lists -------------------------------------------------------------------------------------------

const DIVE_SITES_OPEN =
  "https://raw.githubusercontent.com/AndreiC79/dive-sites-open/main/data/divesites.csv";
const OPENDIVING =
  "https://codeload.github.com/opendiving/opendiving-commons/tar.gz/refs/heads/main";
const parsed = new Map();
const once = (key, make) => parsed.get(key) ?? parsed.set(key, make()).get(key);

const near = (site, name, lat, lon) =>
  site.match.test(name) &&
  km(site.lat, site.lon, lat, lon) <= site.radiusKm + 0.5;

async function diveSitesOpen(site, get) {
  const response = await get(DIVE_SITES_OPEN);
  const rows = once(DIVE_SITES_OPEN, () => csv(response.text()));
  const facts = [];
  for (const r of rows) {
    const lat = Number(r.lat);
    const lon = Number(r.lon);
    if (!near(site, `${r.name} ${r.alt_names}`, lat, lon)) continue;
    const add = (section, body) =>
      facts.push(fact("odbl", section, "ODbL-1.0", response, body));
    const note = `record "${r.name}" (${r.sources || r.id})`;
    add("location", {
      ...(r.country && { country: r.country }),
      latitude: lat,
      longitude: lon,
      note,
      ...part(site, r.name),
    });
    if (Number(r.max_depth_m) > 0)
      add("depth", {
        kind: "max",
        metres: Number(r.max_depth_m),
        note,
        ...part(site, r.name),
      });
    if (r.description)
      add("text", { kind: "description", text: r.description, note });
  }
  return facts;
}

async function openDiving(site, get) {
  const response = await get(OPENDIVING);
  const rows = once(OPENDIVING, () =>
    [...untar(response.buffer())]
      .filter((f) => f.name.endsWith(".geojson"))
      .map((f) => JSON.parse(f.body.toString("utf8"))),
  );
  const facts = [];
  for (const { properties: p, geometry } of rows) {
    const [lon, lat] = geometry.coordinates;
    if (!near(site, p.name ?? "", lat, lon)) continue;
    const from = p.extensions?.opendivingcommons ?? {};
    const group = from.license?.startsWith("CC0") ? "open" : "odbl";
    if (group === "odbl" && !from.license?.startsWith("ODbL")) continue;
    const licence = group === "open" ? "CC0-1.0" : "ODbL-1.0";
    const add = (section, body) =>
      facts.push(fact(group, section, licence, response, body));
    const note = `record "${p.name}" (${from.source})`;
    add("location", {
      latitude: lat,
      longitude: lon,
      note,
      ...part(site, p.name),
    });
    if (p.depth_to > 0)
      add("depth", {
        kind: "max",
        metres: p.depth_to,
        note,
        ...part(site, p.name),
      });
    if (p.description)
      add("text", { kind: "description", text: p.description, note });
  }
  return facts;
}

// --- Wikipedia and Wikivoyage ----------------------------------------------------------------------------------

/** A paragraph about the page and not about the place: a disclaimer or a notice to the reader. */
const DISCLAIMER =
  /at your own risk|without prejudice|disclaimer|not guaranteed|no (warranty|liability|responsibility)|this (article|guide|page) (is|was) (intended|meant|provided|designed|written)|information (is|on this page is) provided/i;
const withoutDisclaimers = (text) =>
  text
    .split("\n")
    .filter((l) => !DISCLAIMER.test(l))
    .join("\n")
    .trim();
/** The first paragraph before any heading, cut at the end of a sentence, or of a word if no sentence ends in
 * time. */
const opening = (text) => {
  const intro = withoutDisclaimers(text.split(/^=+ /m)[0]);
  const first = intro
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.length > 40);
  if (!first || first.length <= 600) return first ?? "";
  const end = [...first.slice(0, 601).matchAll(/[.!?](?= )/g)].at(-1)?.index;
  return end === undefined
    ? `${first.slice(0, first.lastIndexOf(" ", 600))}…`
    : first.slice(0, end + 1);
};
const section = (text, name) =>
  text
    .match(
      new RegExp(
        `\\n(=+) *${name}[^=\\n]*=+\\n([\\s\\S]*?)(?=\\n=+ [^\\n]*=+\\n|$)`,
        "i",
      ),
    )?.[2]
    ?.trim();

async function wikimedia(site, get, wiki) {
  const title = site[wiki];
  if (!title) return [];
  const response = await get(
    `https://en.${wiki}.org/w/api.php?action=query&prop=extracts%7Ccoordinates%7Cinfo&explaintext=1&exsectionformat=wiki&inprop=url&redirects=1&format=json&titles=${encodeURIComponent(title)}`,
  );
  const page = Object.values(response.json().query.pages)[0];
  if (!page.extract) throw new Error(`no ${wiki} page "${title}"`);
  const facts = [];
  const add = (name, body) =>
    facts.push(
      fact("cc-by-sa", name, "CC-BY-SA-4.0", response, body, page.fullurl),
    );
  const broad = site.articleOn ?? site.wholeArea;
  const about = broad ? { note: `describes ${broad}, not one dive` } : {};
  const text = opening(page.extract);
  if (text) add("text", { kind: "description", text, ...about });
  const at = page.coordinates?.[0];
  // The article on a whole reserve or bay is positioned at its middle, not at the dive.
  if (at && !broad) add("location", { latitude: at.lat, longitude: at.lon });
  if (wiki !== "wikivoyage") return facts;
  for (const [kind, heading] of [
    ["hazards", "Hazards"],
    ["visibility", "Visibility"],
    ["conditions", "Conditions"],
  ]) {
    const found = withoutDisclaimers(section(page.extract, heading) ?? "");
    if (found) add("text", { kind, text: found.slice(0, 1200), ...about });
  }
  const depths = section(page.extract, "Depth");
  const max = depths?.match(
    /maximum depth[^.]{0,60}?(\d+(?:\.\d+)?) ?(?:m|met(?:er|re)s?)\b/i,
  )?.[1];
  if (max && !broad) add("depth", { kind: "max", metres: Number(max) });
  return facts;
}

// --- Positions named in the site list ---------------------------------------------------------------------------

/** OpenStreetMap objects picked by hand for a site. A way or relation is taken at the middle of its points, so
 * it is the place as a whole. */
async function openStreetMap(site, get) {
  const facts = [];
  for (const { type = "node", id, of, note } of site.osm ?? []) {
    const response = await get(
      `https://api.openstreetmap.org/api/0.6/${type}/${id}${type === "node" ? "" : "/full"}.json`,
    );
    const nodes = response.json().elements.filter((e) => e.type === "node");
    facts.push(
      fact(
        "odbl",
        "location",
        "ODbL-1.0",
        response,
        {
          latitude: round(mean(nodes.map((n) => n.lat)), 6),
          longitude: round(mean(nodes.map((n) => n.lon)), 6),
          ...(of && { of }),
          note,
        },
        `https://www.openstreetmap.org/${type}/${id}`,
      ),
    );
  }
  return facts;
}

/** The coordinates of an English Wikipedia article about an area: approximate, never a particular dive. */
async function areaPoint(site, get) {
  if (!site.areaArticle) return [];
  const { title, note } = site.areaArticle;
  const response = await get(
    `https://en.wikipedia.org/w/api.php?action=query&prop=coordinates%7Cinfo&inprop=url&redirects=1&format=json&titles=${encodeURIComponent(title)}`,
  );
  const page = Object.values(response.json().query.pages)[0];
  const at = page.coordinates?.[0];
  if (!at) throw new Error(`no coordinates for "${title}"`);
  return [
    fact(
      "cc-by-sa",
      "location",
      "CC-BY-SA-4.0",
      response,
      { latitude: at.lat, longitude: at.lon, note },
      page.fullurl,
    ),
  ];
}

// --- UKHO wrecks through EMODnet -------------------------------------------------------------------------------

async function ukho(site, get) {
  if (!site.wrecks) return [];
  const b = box(site, site.radiusKm);
  const response = await get(
    `https://ows.emodnet-humanactivities.eu/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=emodnet:wwshipwrecks&outputFormat=application/json&bbox=${b.south},${b.west},${b.north},${b.east},urn:ogc:def:crs:EPSG::4326`,
  );
  const facts = [];
  for (const { properties: p, geometry } of response.json().features) {
    if (!site.wrecks.test(p.name)) continue;
    const add = (name, body) =>
      facts.push(fact("cc-by", name, "CC-BY-4.0", response, body));
    const wreck = `UKHO wreck ${p.wreck_id} "${p.name}"`;
    const [lon, lat] = geometry.coordinates;
    add("location", {
      latitude: round(lat, 6),
      longitude: round(lon, 6),
      note: wreck,
      ...part(site, p.name),
    });
    if (Number(p.water_dept) > 0)
      add("depth", {
        kind: "charted-seabed",
        metres: Number(p.water_dept),
        note: `approximate charted seabed depth, ${wreck}`,
        ...part(site, p.name),
      });
    // Otherwise the figure is, for example, only a clearance known to be safe.
    if (Number(p.depth) > 0 && p.depth_qual === "least depth known")
      add("depth", {
        kind: "min",
        metres: Number(p.depth),
        note: `charted least depth over the wreck, ${wreck}`,
        ...part(site, p.name),
      });
  }
  return facts;
}

// --- iNaturalist -----------------------------------------------------------------------------------------------

/** Ray-finned fish, sharks, corals, hydroids, nudibranchs, decapods, mantis shrimps, cephalopods, echinoderms,
 * sponges, sea squirts, turtles, whales, seals, sea cows and brown seaweeds. No land groups. */
const SEA_TAXA =
  "47178,196614,47533,48921,47113,47186,49796,47459,47549,48824,130868,372234,152871,372843,46306,48220";
const FRESH_TAXA = "47178";
/** Genera of the shore, the mud or the land, which the groups above still include. */
const NOT_DIVING = new Set(
  `Pachygrapsus Hemigrapsus Grapsus Geograpsus Metopograpsus Ocypode Coenobita Birgus Cardisoma Discoplax
  Gecarcoidea Gecarcinus Uca Austruca Gelasimus Tubuca Minuca Leptuca Sesarma Metasesarma Parasesarma Episesarma
  Neosarmatium Mictyris Scopimera Dotilla Clibanarius Ligia Periophthalmus Periophthalmodon Boleophthalmus
  Pelvetia Pylaiella Himanthalia Elachista Splachnidium Bifurcariopsis Leathesia Parvulastra Guinusia
  Bunodactis Actinia Carcinus Tegula Lottia Tetraclita Silvetia Fucus Pelvetiopsis Ascophyllum Postelsia Oligocottus Clinocottus`.split(
    /\s+/,
  ),
);
const INTERTIDAL = new Set([
  "Anthopleura elegantissima",
  "Anthopleura xanthogrammica",
  "Anthopleura michaelseni",
]);
const groupOf = (ancestors) =>
  ancestors.includes(47178)
    ? "fish"
    : ancestors.includes(196614)
      ? "shark-ray"
      : ancestors.includes(47533) || ancestors.includes(48921)
        ? "coral-anemone"
        : [372234, 152871, 372843, 46306].some((t) => ancestors.includes(t))
          ? "turtle-mammal"
          : "invertebrate";
/** How far to look for animals whose exact place is hidden, km. */
const HIDDEN_KM = 25;
/** The most species kept per site, those seen most often. */
const KEPT = 200;
const PAGE = 500;

const diveable = ({ taxon }) =>
  !NOT_DIVING.has(taxon.name.split(" ")[0]) && !INTERTIDAL.has(taxon.name);
const binomial = (name) => name.split(" ").slice(0, 2).join(" ");

/** Every page of a species count, one request at a time. */
async function speciesCounts(get, url) {
  const response = await get(url);
  const { total_results: total = 0, results } = response.json();
  const all = [...results];
  for (let page = 2; (page - 1) * PAGE < total; page++)
    all.push(...(await get(`${url}&page=${page}`)).json().results);
  return { response, results: all };
}

async function inaturalist(site, get, known) {
  const query =
    `lat=${site.lat}&lng=${site.lon}&radius=${site.radiusKm}&verifiable=true&captive=false` +
    `&license=cc0,cc-by,cc-by-nc&taxon_id=${site.fresh ? FRESH_TAXA : SEA_TAXA}`;
  const api = "https://api.inaturalist.org/v1/observations";
  const ranks = `hrank=species&lrank=subspecies&per_page=${PAGE}`;
  const counts = `${api}/species_counts?${query}&${ranks}`;
  const note = `within ${site.radiusKm} km, CC0, CC BY and CC BY-NC observations only`;
  const facts = [];
  const add = (name, response, body) =>
    facts.push(fact("cc-by-nc", name, "CC-BY-NC-4.0", response, body));

  const histogram = await get(
    `${api}/histogram?${query}&interval=month_of_year&date_field=observed`,
  );
  const months = histogram.json().results.month_of_year;
  const row = MONTHS.map((m) => months[m] ?? 0);
  if (row.some(Boolean))
    add("records", histogram, {
      counts: row,
      note: `observations by month, ${note}`,
    });

  const all = await speciesCounts(get, counts);
  // iNaturalist hides where threatened animals were seen, so a search this small misses turtles, mantas and
  // whale sharks. Ask for those over a wider circle, and do not count them as seen at the site.
  const wide = await speciesCounts(
    get,
    `${api}/species_counts?${query.replace(/radius=[\d.]+/, `radius=${HIDDEN_KM}`)}&taxon_geoprivacy=obscured&${ranks}`,
  );
  const hidden = new Set(wide.results.map((r) => r.taxon.id));
  const found = all.results.filter(diveable);
  // The most seen; every turtle, mammal and shark, which are rarely near the top; and every species of the wide
  // search that was also seen here, so that it is not called only nearby.
  const kept = found.filter(
    (r, i) =>
      i < KEPT ||
      hidden.has(r.taxon.id) ||
      ["turtle-mammal", "shark-ray"].includes(groupOf(r.taxon.ancestor_ids)),
  );
  const here = new Set(found.map((r) => r.taxon.id));
  for (const { taxon } of wide.results.filter(diveable)) {
    const group = groupOf(taxon.ancestor_ids);
    if (
      here.has(taxon.id) ||
      !["fish", "shark-ray", "turtle-mammal"].includes(group)
    )
      continue;
    add("species", wide.response, {
      id: known.get(taxon.name) ?? slug(taxon.name),
      name: taxon.preferred_common_name ?? taxon.name,
      scientificName: taxon.name,
      group,
      nearbyOnly: true,
      note: `seen somewhere within about ${HIDDEN_KM} km, not necessarily at this site: iNaturalist hides where this threatened species was seen`,
    });
  }
  if (!kept.length) return facts;
  const monthly = new Map(kept.map((r) => [r.taxon.id, MONTHS.map(() => 0)]));
  for (const m of MONTHS) {
    const { results } = await speciesCounts(get, `${counts}&month=${m}`);
    for (const r of results) {
      const seen = monthly.get(r.taxon.id);
      if (seen) seen[m - 1] = r.count;
    }
  }
  for (const { count, taxon } of kept) {
    const scientificName = taxon.name;
    const body = {
      id: known.get(scientificName) ?? slug(scientificName),
      name: taxon.preferred_common_name ?? scientificName,
      scientificName,
      records: count,
      monthly: monthly.get(taxon.id),
      note: `sightings, not abundance, ${note}`,
    };
    if (taxon.ancestor_ids.includes(48220)) {
      // The site format's plant entry has no monthly row.
      const { monthly: _, ...plant } = body;
      add("vegetation", all.response, plant);
    } else
      add("species", all.response, {
        ...body,
        group: groupOf(taxon.ancestor_ids),
      });
  }
  return facts;
}

// --- Reef Life Survey ------------------------------------------------------------------------------------------

/** The group of an animal a survey diver recorded, from its class. The fish method also notes jellyfish and the
 * like. */
const surveyGroup = (name) =>
  /Elasmobranchii|Chondrichthyes|Holocephali/.test(name)
    ? "shark-ray"
    : /Actinopterygii|Actinopteri|Teleostei|Myxini|Petromyzonti/.test(name)
      ? "fish"
      : /Mammalia|Reptilia/.test(name)
        ? "turtle-mammal"
        : "invertebrate";

const AODN =
  "https://geoserver-portal.aodn.org.au/geoserver/ows?service=WFS&version=1.0.0&request=GetFeature&outputFormat=csv";

async function reefLifeSurvey(site, get, known) {
  if (site.fresh) return [];
  const radius = Math.max(site.radiusKm, 2);
  const b = box(site, radius);
  const layer = async (name) => {
    const response = await get(
      `${AODN}&typeName=imos:${name}&CQL_FILTER=${encodeURIComponent(`BBOX(geom,${b.west},${b.south},${b.east},${b.north})`)}`,
    );
    const rows = csv(response.text()).filter(
      (r) => km(site.lat, site.lon, +r.latitude, +r.longitude) <= radius,
    );
    return { response, rows };
  };
  const facts = [];
  const add = (name, response, body) =>
    facts.push(fact("cc-by", name, "CC-BY-4.0", response, body));

  const surveys = await layer("ep_survey_list_public_data");
  if (!surveys.rows.length) return facts;
  const seen = surveys.rows.filter((r) => Number(r.visibility) > 0);
  if (seen.length)
    add("visibility", surveys.response, {
      metres: MONTHS.map((m) => {
        const v = seen
          .filter((r) => Number(r.survey_date.slice(5, 7)) === m)
          .map((r) => Number(r.visibility));
        return v.length ? round(median(v)) : null;
      }),
      note: `median diver-recorded visibility of ${seen.length} surveys within ${radius} km`,
    });

  const fish = await layer("ep_m1_public_data");
  const bySpecies = new Map();
  for (const r of fish.rows) {
    // Only names of species; "Scarus spp." and the like are left out.
    if (!/^[A-Z][a-z]+ [a-z-]+$/.test(r.species_name)) continue;
    const s = bySpecies.get(r.species_name) ?? {
      surveys: new Map(),
      max: 0,
      group: surveyGroup(r.class),
    };
    s.surveys.set(r.survey_id, Number(r.survey_date.slice(5, 7)));
    s.max = Math.max(s.max, Number(r.size_class) || 0);
    bySpecies.set(r.species_name, s);
  }
  // All of them: any one can show that an animal another source only places nearby was seen at the site.
  const ranked = [...bySpecies].sort(
    (a, b) => b[1].surveys.size - a[1].surveys.size || a[0].localeCompare(b[0]),
  );
  for (const [scientificName, s] of ranked)
    add("species", fish.response, {
      id: known.get(scientificName) ?? slug(scientificName),
      scientificName,
      group: s.group,
      surveys: s.surveys.size,
      monthlySurveys: MONTHS.map(
        (m) => [...s.surveys.values()].filter((v) => v === m).length,
      ),
      ...(s.max && { maxSeenCm: s.max }),
      note: `surveys that saw it, of ${surveys.rows.length} within ${radius} km`,
    });
  return facts;
}

// --- Satellite and model grids ---------------------------------------------------------------------------------

/** Rows of an ERDDAP grid table, grouped by cell, with the cell nearest the site that has the most data. */
async function erddap(site, get, host, id, query) {
  const response = await get(
    `https://${host}/erddap/griddap/${id}.csv?${encodeURI(query)}`,
  );
  const lines = response.text().trim().split("\n");
  const head = lines[0].split(",");
  const lat = head.indexOf("latitude");
  const lon = head.indexOf("longitude");
  const cells = new Map();
  for (const line of lines.slice(2)) {
    const v = line.split(",");
    const value = Number(v.at(-1));
    if (!Number.isFinite(value)) continue;
    const key = `${v[lat]},${v[lon]}`;
    cells.get(key)?.push([v[0], value]) ?? cells.set(key, [[v[0], value]]);
  }
  const away = (key) => km(site.lat, site.lon, ...key.split(",").map(Number));
  const best = [...cells.keys()].sort(
    (a, b) =>
      Math.round(cells.get(b).length / 10) -
        Math.round(cells.get(a).length / 10) || away(a) - away(b),
  )[0];
  if (!best) return;
  const rows = cells.get(best);
  return {
    response,
    km: Math.round(away(best)),
    months: MONTHS.map((m) =>
      rows.filter(([t]) => Number(t.slice(5, 7)) === m).map(([, v]) => v),
    ),
  };
}
const span = (lo, hi, stride = 1) =>
  `[(${round(lo, 3)}):${stride}:(${round(hi, 3)})]`;
/** Longitude on the 0 to 360 axis some grids use. */
const east = (lon) => (lon + 360) % 360;
const eastSpan = (lon, half) => span(...lonSpan(east(lon), half, 0));
const monthly = (months, make, places = 1) =>
  months.map((v) => (v.length ? round(make(v), places) : null));
const PACIOOS = "pae-paha.pacioos.hawaii.edu";
const OCEANWATCH = "oceanwatch.pifsc.noaa.gov";
const YEARS = "[(2021-01-01T00:00:00Z):";

async function temperature(site, get) {
  if (site.fresh) return [];
  const g = await erddap(
    site,
    get,
    PACIOOS,
    "dhw_5km",
    `CRW_SST[(2021-01-01T12:00:00Z):10:(2025-12-31T12:00:00Z)]${span(site.lat + 0.1, site.lat - 0.1, 2)}${span(...lonSpan(site.lon, 0.1), 2)}`,
  );
  if (!g) return [];
  return [
    fact("open", "temperature", "public-domain", g.response, {
      celsius: monthly(g.months, mean),
      note: `NOAA Coral Reef Watch satellite sea surface temperature 2021-2025, cell ${g.km} km away; water at depth may be colder`,
    }),
  ];
}

async function visibility(site, get) {
  if (site.fresh) return [];
  const g = await erddap(
    site,
    get,
    OCEANWATCH,
    "esa-cci-kd-monthly-v6-0",
    `kd_490[(2016-01-01T00:00:00Z):1:(2025-12-31T00:00:00Z)]${span(site.lat + 0.1, site.lat - 0.1)}${eastSpan(site.lon, 0.1)}`,
  );
  if (!g) return [];
  return [
    fact("open", "visibility", "ESA-CCI-free-and-open", g.response, {
      metres: monthly(g.months, (v) => 1.7 / median(v)),
      note: `estimate from satellite water clarity (1.7 / Kd490), 2016-2025, cell ${g.km} km away; unreliable near shore`,
    }),
  ];
}

async function waves(site, get) {
  if (site.fresh) return [];
  const g = await erddap(
    site,
    get,
    PACIOOS,
    "ww3_global",
    `Thgt${YEARS}73:(2025-12-31T00:00:00Z)][(0.0):1:(0.0)]${span(site.lat - 0.5, site.lat + 0.5)}${eastSpan(site.lon, 0.5)}`,
  );
  if (!g) return [];
  return [
    fact("open", "waves", "PacIOOS-free", g.response, {
      heightM: monthly(g.months, mean),
      note: `WaveWatch III mean significant wave height 2021-2025, regional, cell ${g.km} km away`,
    }),
  ];
}

async function wind(site, get) {
  if (site.fresh) return [];
  const g = await erddap(
    site,
    get,
    OCEANWATCH,
    "ccmp-monthly-v2-0",
    `wspd[(2009-01-01T00:00:00Z):1:(2018-12-31T00:00:00Z)]${span(site.lat - 0.25, site.lat + 0.25)}${eastSpan(site.lon, 0.25)}`,
  );
  if (!g) return [];
  return [
    fact("open", "wind", "CCMP-public-use", g.response, {
      metresPerSecond: monthly(g.months, mean),
      note: `CCMP mean wind speed 2009-2018, regional, cell ${g.km} km away`,
    }),
  ];
}

const IBTRACS =
  "https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/shapefile/IBTrACS.since1980.list.v04r01.points.zip";

async function storms(site, get) {
  if (site.fresh) return [];
  const response = await get(IBTRACS);
  const points = once(IBTRACS, () =>
    [
      ...dbf(unzip(response.buffer(), ".dbf"), [
        "SEASON",
        "ISO_TIME",
        "LAT",
        "LON",
        "USA_WIND",
        "WMO_WIND",
        "NATURE",
      ]),
    ].filter(
      (r) =>
        r.SEASON >= 1996 &&
        r.SEASON <= 2025 &&
        Number(r.USA_WIND || r.WMO_WIND) >= 34 &&
        // Not extratropical, subtropical or a mere disturbance. NR (not reported) and MX (the agencies differ)
        // are kept, or tropical storms of some basins would be lost.
        !["ET", "SS", "DS"].includes(r.NATURE),
    ),
  );
  const days = new Set(
    points
      .filter((p) => km(site.lat, site.lon, +p.LAT, +p.LON) <= 200)
      .map((p) => p.ISO_TIME.slice(0, 10)),
  );
  return [
    fact("open", "storms", "IBTrACS-no-formal-licence", response, {
      daysPerYear: MONTHS.map((m) =>
        round(
          [...days].filter((d) => Number(d.slice(5, 7)) === m).length / 30,
          2,
        ),
      ),
      note: "days a year with a tropical storm of 34 kt or more within 200 km, 1996-2025",
    }),
  ];
}

// --- FishBase and SeaLifeBase ----------------------------------------------------------------------------------

const HF =
  "https://huggingface.co/datasets/cboettig/fishbase/resolve/main/data";
const TABLES = [
  `${HF}/fb/v23.05/parquet/species.parquet`,
  `${HF}/slb/v23.05/parquet/species.parquet`,
];

async function traitTable(get, url) {
  const response = await get(url);
  const rows = await once(url, async () => {
    const b = response.buffer();
    const found = await parquetReadObjects({
      file: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
      columns: [
        "Genus",
        "Species",
        "Length",
        "DepthRangeShallow",
        "DepthRangeDeep",
        "BodyShapeI",
        "DemersPelag",
        "Saltwater",
        "Brack",
      ],
      compressors,
    });
    return new Map(found.map((r) => [`${r.Genus} ${r.Species}`, r]));
  });
  return { response, rows };
}

const number = (v) => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== "NA" && Number.isFinite(n)
    ? n
    : undefined;
};
const text = (v) => (v && v !== "NA" ? String(v) : undefined);

/** Sizes and depth ranges of the animals the other sources found. A freshwater-only fish at a sea site is a
 * record of something else, and is listed to be removed. */
export async function traits(site, get, animals) {
  const tables = [];
  for (const url of TABLES) tables.push(await traitTable(get, url));
  return traitFacts(site, tables, animals);
}

export function traitFacts(site, tables, animals) {
  const facts = [];
  const freshOnly = new Set();
  for (const [scientificName, id] of animals) {
    const name = binomial(scientificName);
    const table = tables.find((t) => t.rows.has(name));
    if (!table) continue;
    const r = table.rows.get(name);
    if (!site.fresh && number(r.Saltwater) === 0 && number(r.Brack) === 0) {
      freshOnly.add(id);
      continue;
    }
    const body = {
      lengthCm: number(r.Length) > 0 ? number(r.Length) : undefined,
      depthShallowM: number(r.DepthRangeShallow),
      depthDeepM: number(r.DepthRangeDeep),
      bodyShape: text(r.BodyShapeI),
      position: text(r.DemersPelag),
    };
    if (Object.values(body).every((v) => v === undefined)) continue;
    facts.push(
      fact("cc-by-nc", "traits", "CC-BY-NC-4.0", table.response, {
        id,
        scientificName,
        ...body,
      }),
    );
  }
  return { facts, freshOnly };
}

export const SOURCES = {
  "dive-sites-open": diveSitesOpen,
  "opendiving-commons": openDiving,
  Wikipedia: (site, get) => wikimedia(site, get, "wikipedia"),
  Wikivoyage: (site, get) => wikimedia(site, get, "wikivoyage"),
  OpenStreetMap: openStreetMap,
  "Wikipedia area point": areaPoint,
  "UKHO wrecks (EMODnet)": ukho,
  iNaturalist: inaturalist,
  "Reef Life Survey": reefLifeSurvey,
  "NOAA Coral Reef Watch": temperature,
  "ESA OC-CCI": visibility,
  "WaveWatch III": waves,
  CCMP: wind,
  IBTrACS: storms,
};
