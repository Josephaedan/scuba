// Demo entry: starts the dive chosen by ?site=. Start-up and device failures appear on the page.
import { run } from "./app/run";
import { fail } from "./ui/hud";

run().catch((e: Error) => fail("Could not start: " + e.message));
