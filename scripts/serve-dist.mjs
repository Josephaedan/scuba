// Minimal static HTTP server for dist/ (needed because ES modules and fetch() are blocked over file:// in Chrome).
// Can be imported ({ startDistServer }) or run directly as a CLI for Playwright webServer.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { testPort } from "./test-port.mjs";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
};

export function startDistServer(
  distDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "dist",
  ),
  port = 0,
) {
  const server = http.createServer((req, res) => {
    const urlPath = (req.url || "/").split("?")[0];
    const filePath = path.join(
      distDir,
      urlPath === "/" ? "index.html" : urlPath,
    );
    if (
      !filePath.startsWith(distDir) ||
      !fs.existsSync(filePath) ||
      fs.statSync(filePath).isDirectory()
    ) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
    });
    fs.createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve) =>
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => server.close(),
      });
    }),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || testPort);
  const srv = await startDistServer(undefined, port);
  console.log(`Serving dist/ at ${srv.url}`);
}
