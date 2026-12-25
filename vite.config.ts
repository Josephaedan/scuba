import { defineConfig } from "vite";
import { resolve } from "node:path";

// Two pages in dist/: index.html (the dive atlas) and dive.html (the WebGPU dive).
// Minification stays off so class names survive: ?fish= also matches families on their class name.
export default defineConfig({
  base: "./",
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
