// Demo entry: starts the dive for the bundle the host set, or the site chosen by ?site=. Start-up and device
// failures appear on the page.
import { run } from "./app/run";
import { DEFAULT_SITE, demoBundle } from "./demo/sites";
import { fail } from "./ui/hud";

const site = new URLSearchParams(location.search).get("site") || DEFAULT_SITE;
const start = async () => run(window.__bundle ?? demoBundle(site));
start().catch((e: Error) => fail("Could not start: " + e.message));
