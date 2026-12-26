import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import type { LoadingSite } from "./src/loading/loading.ts";
import { atlasLoading } from "./src/atlas-page/loading-map.ts";

/** The water colours of a site file that look green. The others are blues. */
const GREEN_WATER = ["channel", "kelp"];

/** Each bundled site's name and place, for the loading screen, which shows before the sites are loaded. */
function siteNames(): Record<string, LoadingSite> {
  const dir = resolve(import.meta.dirname, "sites");
  return Object.fromEntries(
    readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => {
        const site = JSON.parse(readFileSync(resolve(dir, f), "utf8")) as {
          name: string;
          waterColour?: string;
          location?: { region?: string; country?: string };
        };
        const { region, country } = site.location ?? {};
        return [
          f.replace(/\.json$/, ""),
          {
            name: site.name,
            place: [region, country].filter(Boolean).join(", "),
            blue: !GREEN_WATER.includes(site.waterColour ?? ""),
          },
        ];
      }),
  );
}

// Two pages in dist/: index.html (the dive atlas) and dive.html (the WebGPU dive).
// Minification stays off so class names survive: ?fish= also matches families on their class name.
export default defineConfig({
  base: "./",
  define: { __SITE_NAMES__: JSON.stringify(siteNames()) },
  plugins: [atlasLoading()],
  worker: { format: "es" },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    minify: false,
    modulePreload: false,
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, "index.html"),
        dive: resolve(import.meta.dirname, "dive.html"),
      },
    },
  },
});
