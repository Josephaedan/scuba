// Demo entry: starts the dive for the bundle the host set, or Richelieu Rock. Start-up and device failures appear on the page.
import { run } from "./app/run";
import { richelieuBundle } from "./demo/richelieu";
import { fail } from "./ui/hud";

run(window.__bundle ?? richelieuBundle()).catch((e: Error) =>
  fail("Could not start: " + e.message),
);
