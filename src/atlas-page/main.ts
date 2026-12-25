// Placeholder shell for Step 2 multi-page build verification.
import "./atlas.css";
import { createHttpAtlasSource, openAtlas } from "../atlas/index";

const root = document.getElementById("atlas") as HTMLElement;
root.textContent = "Loading dive atlas…";
openAtlas(createHttpAtlasSource("./atlas-data"))
  .then((atlas) => {
    root.textContent = `Dive atlas ready (${atlas.sites.length} sites, ${atlas.animals.length} species).`;
  })
  .catch((err) => {
    root.textContent = `Could not load atlas: ${err instanceof Error ? err.message : String(err)}`;
  });
