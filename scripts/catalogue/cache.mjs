// The request cache. Live, a request is made once, rate limited per host, and kept with the date it was made.
// Offline, only the cache is read, which is how a build stays repeatable.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const AGENT = "catalogue-import/1.0";
/** Least time between two requests to one host, ms. */
const GAP = { "en.wikipedia.org": 3000, "en.wikivoyage.org": 3000 };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export function makeGet({ dir, live, retryFailed = false, gap = 1100 }) {
  mkdirSync(dir, { recursive: true });
  const last = new Map();

  async function request(url) {
    const host = new URL(url).host;
    for (let attempt = 0; ; attempt++) {
      const wait = (last.get(host) ?? 0) + (GAP[host] ?? gap) - Date.now();
      if (wait > 0) await sleep(wait);
      last.set(host, Date.now());
      const response = await fetch(url, {
        headers: { "user-agent": AGENT },
        signal: AbortSignal.timeout(300_000),
      });
      // Too many requests: wait as long as asked, and try again a few times.
      if (response.status !== 429 || attempt === 3) return response;
      const after = Number(response.headers.get("retry-after")) || 15;
      await sleep(Math.min(after, 60) * 1000);
    }
  }

  /** The body of `url`, and the day it was fetched. Throws if there is none. */
  return async function get(url) {
    const key = createHash("sha256").update(url).digest("hex").slice(0, 24);
    const meta = join(dir, `${key}.json`);
    const body = join(dir, `${key}.body`);
    let info = existsSync(meta)
      ? JSON.parse(readFileSync(meta, "utf8"))
      : undefined;
    if (live && (!info || (retryFailed && info.status !== 200))) {
      // A network error is not kept, so the next run tries again.
      const response = await request(url);
      if (response.status === 200)
        writeFileSync(body, Buffer.from(await response.arrayBuffer()));
      info = {
        url,
        status: response.status,
        retrieved: new Date().toISOString().slice(0, 10),
      };
      writeFileSync(meta, JSON.stringify(info, null, 2) + "\n");
    }
    if (!info) throw new Error(`not fetched: ${url}`);
    if (info.status !== 200) throw new Error(`HTTP ${info.status}: ${url}`);
    return {
      url,
      retrieved: info.retrieved,
      buffer: () => readFileSync(body),
      text: () => readFileSync(body, "utf8"),
      json: () => JSON.parse(readFileSync(body, "utf8")),
    };
  };
}
