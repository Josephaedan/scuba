// Does the jobs of groundwork.ts away from the page.
import {
  buffersOf,
  workshop,
  type FromWorker,
  type ToWorker,
} from "./groundwork";

type Made = Extract<FromWorker, { made: unknown }>["made"];

let jobs: ReturnType<typeof workshop>;
self.onmessage = ({ data }: MessageEvent<ToWorker>) => {
  const answer = (a: FromWorker, move: Transferable[] = []) =>
    self.postMessage(a, { transfer: move });
  try {
    if ("subject" in data) {
      jobs = workshop(data.subject);
      return;
    }
    // each kind of job takes its own kind of question, which the two together do not tell the compiler
    const made = (jobs[data.kind] as (ask: unknown) => Made)(data.ask);
    answer({ made }, buffersOf(made));
  } catch (e) {
    answer({ error: e instanceof Error ? e.message : String(e) });
  }
};
