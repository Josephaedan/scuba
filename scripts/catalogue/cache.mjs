// The request cache. Live, a request is made once, rate limited per host, and kept with the date it was made.
// Offline, only the cache is read, which is how a build stays repeatable.
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const AGENT = "catalogue-import/1.0";
/** Least time between two requests to one host, ms. */
const GAP = { "en.wikipedia.org": 3000, "en.wikivoyage.org": 3000 };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Writes the whole file or none of it. */
export function writeAtomic(path, data) {
  writeFileSync(`${path}.part`, data);
  renameSync(`${path}.part`, path);
}

const starts = (body, bytes) =>
  body.subarray(0, bytes.length).equals(Buffer.from(bytes));

/** What is wrong with a body that came with status 200, or nothing. Some servers send their errors that way, and
 * one kept as data would read as "nothing here". */
export function fault(url, body) {
  if (
    /format=json|outputFormat=application\/json|api\.inaturalist\.org/.test(url)
  ) {
    let value;
    try {
      value = JSON.parse(body.toString("utf8"));
    } catch {
      return "not JSON";
    }
    if (value.error) return "an error reply";
    return value.query || value.features || value.results
      ? undefined
      : "JSON without the expected content";
  }
  if (url.startsWith("https://api.openstreetmap.org/")) {
    try {
      return JSON.parse(body.toString("utf8")).elements
        ? undefined
        : "JSON without the expected content";
    } catch {
      return "not JSON";
    }
  }
  if (url.endsWith(".zip")) return starts(body, "PK") ? undefined : "not a zip";
  if (url.endsWith(".parquet"))
    return starts(body, "PAR1") ? undefined : "not a parquet file";
  if (url.includes("/tar.gz/"))
    return starts(body, [0x1f, 0x8b]) ? undefined : "not a gzip file";
  const head = body.subarray(0, 2000).toString("utf8").split("\n")[0];
  const column = url.includes("outputFormat=csv")
    ? /^FID,/
    : url.includes("/erddap/")
      ? /latitude/
      : /(^|,)lat,/;
  return column.test(head) ? undefined : "not the expected CSV";
}

/** Statuses that say the server is busy or broken, not that there is no data. */
const isPassing = (status) => status >= 500 || status === 408 || status === 429;

/** A request the cache has no usable answer to, offline. */
export class NotFetched extends Error {}

export function makeGet({ dir, live, retryFailed = false, gap = 1100 }) {
  mkdirSync(dir, { recursive: true });
  const last = new Map();
  const queues = new Map();
  const asking = new Map();

  /** One request at a time to a host, so that sites can be fetched side by side within each host's limit. */
  function request(url) {
    const host = new URL(url).host;
    const turn = (queues.get(host) ?? Promise.resolve()).then(() =>
      send(url, host),
    );
    queues.set(
      host,
      turn.catch(() => {}),
    );
    return turn;
  }

  async function send(url, host) {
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
  return function get(url) {
    let answer = asking.get(url);
    if (!answer) {
      answer = read(url).finally(() => asking.delete(url));
      asking.set(url, answer);
    }
    return answer;
  };

  /** Asked for twice at once, a URL is requested once (above). */
  async function read(url) {
    const key = createHash("sha256").update(url).digest("hex").slice(0, 24);
    const meta = join(dir, `${key}.json`);
    const body = join(dir, `${key}.body`);
    let info = existsSync(meta)
      ? JSON.parse(readFileSync(meta, "utf8"))
      : undefined;
    // A bad body or a passing fault kept by an earlier version counts as not fetched.
    const bad =
      info !== undefined &&
      (isPassing(info.status) ||
        (info.status === 200 && fault(url, readFileSync(body)) !== undefined));
    if (live && (!info || bad || (retryFailed && info.status !== 200))) {
      // A network error is not kept, so the next run tries again.
      const response = await request(url);
      // Nor is a passing fault. Kept, an outage would read as "nothing here" and remove good data.
      if (isPassing(response.status))
        throw new Error(`HTTP ${response.status}, try again later: ${url}`);
      if (response.status === 200) {
        const data = Buffer.from(await response.arrayBuffer());
        const wrong = fault(url, data);
        if (wrong) throw new Error(`bad reply, ${wrong}: ${url}`);
        writeAtomic(body, data);
      }
      info = {
        url,
        status: response.status,
        retrieved: new Date().toISOString().slice(0, 10),
      };
      writeAtomic(meta, JSON.stringify(info, null, 2) + "\n");
    } else if (!info || bad) throw new NotFetched(`not fetched: ${url}`);
    if (info.status !== 200) throw new Error(`HTTP ${info.status}: ${url}`);
    return {
      url,
      retrieved: info.retrieved,
      buffer: () => readFileSync(body),
      text: () => readFileSync(body, "utf8"),
      json: () => JSON.parse(readFileSync(body, "utf8")),
    };
  }
}
