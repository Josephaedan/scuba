// The approved regions (docs/regions-proposal.md), and what can be summed up about each from the site files. No
// request is made. Where a region is, its season and its visibility are hand-made, in its corrections.json.

export const REGIONS = {
  "red-sea": "Red Sea",
  "caribbean-mexico": "Caribbean and Mexico",
  florida: "Florida",
  california: "California",
  "eastern-pacific": "Eastern Pacific",
  mediterranean: "Mediterranean",
  "uk-ireland": "UK and Ireland",
  maldives: "Maldives",
  "east-africa-indian-ocean": "East Africa and the Indian Ocean",
  thailand: "Thailand",
  indonesia: "Indonesia",
  philippines: "Philippines",
  micronesia: "Micronesia",
  australia: "Australia",
  "south-pacific": "South Pacific",
  iceland: "Iceland",
  malaysia: "Malaysia",
};

/** The most species a region file lists. */
const KEPT = 25;
const round = (v, places = 1) => Math.round(v * 10 ** places) / 10 ** places;
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const MONTHS = [...Array(12).keys()];
/** When sites differ this much in their yearly means, one row for the region would describe none of them. */
const TOO_DIFFERENT = {
  celsius: (low, high) => high - low > 4,
  heightM: (low, high) => high > 3 * low,
};

/** The preferred file group's facts of one section of each member site, without those a correction rejects: a
 * value excluded by its source, or replaced by one the hand check found. */
function facts(members, group, section) {
  return members.flatMap(({ site, files }) => {
    const hand = files.find((f) => f.group === "corrections");
    // A hand-made value replaces the open (satellite or model) one, which is then left out. Its own licence keeps
    // it out of these files. Divers' records stay, as they do when a site is resolved.
    if (group === "open" && hand?.[section]) return [];
    const excluded = hand?.exclude ?? [];
    return (files.find((f) => f.group === group)?.[section] ?? [])
      .filter(
        (f) =>
          !excluded.some(
            (e) =>
              (e.source !== undefined && e.source === f.source) ||
              (e.species !== undefined && e.species === f.id),
          ),
      )
      .map((fact) => ({ site: site.id, fact }));
  });
}

/** Rows by month over the sites: the mean of those that have a value, or one row for each site where they differ
 * too much for a mean. */
function monthly(found, key, places, what) {
  if (!found.length) return;
  const years = found.map((f) => mean(f.fact[key].filter((x) => x !== null)));
  const [low, high] = [Math.min(...years), Math.max(...years)];
  // The data set, without the box each site asked for.
  const data = (fact) => ({
    source: fact.source.split("?")[0],
    licence: fact.licence,
    retrieved: fact.retrieved,
  });
  if (TOO_DIFFERENT[key]?.(low, high))
    return found.map(({ site, fact }) => ({
      of: site,
      [key]: fact[key],
      note: `${what}: this site only; the listed sites differ too much for one figure`,
      ...data(fact),
    }));
  const row = MONTHS.map((m) => {
    const v = found.map((f) => f.fact[key][m]).filter((x) => x !== null);
    return v.length ? round(mean(v), places) : null;
  });
  return {
    [key]: row,
    note: `${what}: mean of ${found.length} listed site(s), ${found.map((f) => f.site).join(", ")}; their yearly means run from ${round(low, places)} to ${round(high, places)}`,
    ...data(found[0].fact),
    retrieved: found
      .map((f) => f.fact.retrieved)
      .sort()
      .at(-1),
  };
}

/** The animals seen at the most listed sites, then most often. */
function typical(found, count) {
  const byName = new Map();
  for (const { site, fact } of found) {
    if (fact.nearbyOnly || fact.group === undefined) continue;
    const s = byName.get(fact.scientificName) ?? {
      fact,
      sites: new Set(),
      total: 0,
      months: MONTHS.map(() => 0),
      retrieved: fact.retrieved,
    };
    s.sites.add(site);
    s.total += fact[count] ?? 0;
    const months =
      fact[count === "records" ? "monthly" : "monthlySurveys"] ?? [];
    months.forEach((v, m) => (s.months[m] += v));
    if (fact.retrieved > s.retrieved) s.retrieved = fact.retrieved;
    byName.set(fact.scientificName, s);
  }
  return [...byName]
    .sort(
      ([a, x], [b, y]) =>
        y.sites.size - x.sites.size || y.total - x.total || a.localeCompare(b),
    )
    .slice(0, KEPT)
    .map(([scientificName, s]) => ({
      id: s.fact.id,
      ...(s.fact.name && { name: s.fact.name }),
      scientificName,
      group: s.fact.group,
      atSites: s.sites.size,
      [count]: s.total,
      [count === "records" ? "monthly" : "monthlySurveys"]: s.months,
      source: s.fact.source.split("?")[0],
      licence: s.fact.licence,
      retrieved: s.retrieved,
    }));
}

/** Every region with a listed site built, and its derived files. */
export function regionFiles(built, format) {
  return Object.entries(REGIONS).flatMap(([id, name]) => {
    const members = built.filter((b) => b.site.region === id);
    if (!members.length) return [];
    const file = (group, extra) => ({
      $schema: "../../../schema/catalogue-region.v1.schema.json",
      schemaVersion: format.VERSION,
      id,
      name,
      group,
      ...extra,
    });
    const sections = (entries) =>
      Object.fromEntries(
        entries
          .filter(([, v]) => v && (!Array.isArray(v) || v.length))
          .map(([k, v]) => [k, [v].flat()]),
      );
    const row = (group, section, key, places, what) =>
      monthly(facts(members, group, section), key, places, what);

    const open = sections([
      [
        "temperature",
        row("open", "temperature", "celsius", 1, "sea surface temperature, °C"),
      ],
      [
        "waves",
        row("open", "waves", "heightM", 1, "significant wave height, m"),
      ],
      [
        "wind",
        row("open", "wind", "metresPerSecond", 1, "mean wind speed, m/s"),
      ],
      [
        "storms",
        row(
          "open",
          "storms",
          "daysPerYear",
          2,
          "tropical storm days within 200 km",
        ),
      ],
    ]);
    const files = [
      file("open", {
        sites: members.map((m) => m.site.id),
        countries: [...new Set(members.map((m) => m.site.country))],
        ...open,
      }),
    ];
    const surveys = sections([
      [
        "visibility",
        row(
          "cc-by",
          "visibility",
          "metres",
          1,
          "diver-recorded visibility in surveys, m",
        ),
      ],
      ["species", typical(facts(members, "cc-by", "species"), "surveys")],
    ]);
    if (Object.keys(surveys).length) files.push(file("cc-by", surveys));
    const sightings = sections([
      ["species", typical(facts(members, "cc-by-nc", "species"), "records")],
    ]);
    if (Object.keys(sightings).length) files.push(file("cc-by-nc", sightings));
    return [{ id, files }];
  });
}
