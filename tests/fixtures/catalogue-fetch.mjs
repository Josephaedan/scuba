// Stands in for the network when a test runs the import: one open-list record, and nothing else anywhere.
const CSV = `id,name,alt_names,lat,lon,country,max_depth_m,description,sources
osm:1,USAT Liberty Wreck,,-8.2739,115.5926,Indonesia,,"A wreck, ""beached""",osm:node/1
`;
globalThis.fetch = async (url) =>
  String(url).endsWith("divesites.csv")
    ? new Response(CSV)
    : new Response("", { status: 404 });
