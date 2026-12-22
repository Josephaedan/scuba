// Demo entry: starts the Richelieu Rock dive. Start-up and device failures appear on the page.
import { run } from "./app/run";
import { fail } from "./ui/hud";

run().catch((e: Error) => fail("Could not start: " + e.message));
