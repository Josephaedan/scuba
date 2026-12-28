// The fish of the schools one by one. The graphics card moves them, so where each is has to be read back from it:
// only the schools the diver looks towards, and a moment late, which their speed makes up for.
import type { School } from "../fish/types";

/** Numbers in one fish's row (shaders/fish.ts, struct F). */
const ROW = 16;

export interface SchoolFish {
  school: School;
  /** Which of the school it is. It keeps its number for the whole dive. */
  i: number;
}

interface Copy {
  to: GPUBuffer;
  rows?: Float32Array;
  /** When the rows were copied, by the reader's clock. */
  at: number;
  busy: boolean;
}

export function createSchoolReader(dev: GPUDevice) {
  const copies = new Map<School, Copy>();
  // the dive's own time, s: it slows with the fish when frames are slow, as the wall clock does not
  let clock = 0;
  return {
    /** Moves the reader's clock on. */
    pass(dt: number): void {
      clock += dt;
    },
    /** Asks for where the fish of a school are now. `flip` is which of its two buffers is the newest. */
    ask(s: School, flip: number): void {
      let c = copies.get(s);
      if (!c) {
        const to = dev.createBuffer({
          label: "school copy",
          size: s.k * ROW * 4,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        });
        copies.set(s, (c = { to, at: 0, busy: false }));
      }
      if (c.busy) return;
      const copy = c,
        at = clock,
        en = dev.createCommandEncoder();
      copy.busy = true;
      en.copyBufferToBuffer(s.bufs[flip], 0, copy.to, 0, copy.to.size);
      dev.queue.submit([en.finish()]);
      copy.to.mapAsync(GPUMapMode.READ).then(
        () => {
          copy.rows = new Float32Array(copy.to.getMappedRange().slice(0));
          copy.at = at;
          copy.to.unmap();
          copy.busy = false;
        },
        // the dive was closed meanwhile
        () => {},
      );
    },
    /** Calls `f` with each fish, where it should be by now, and its length. Nothing for a school long not read. */
    each(
      s: School,
      f: (fish: SchoolFish, p: number[], length: number) => void,
    ): void {
      const c = copies.get(s),
        age = c ? clock - c.at : Infinity;
      if (!c?.rows || age > 1) return;
      const d = c.rows;
      for (let i = 0; i < s.k; i++) {
        const o = i * ROW,
          on = d[o + 15] * age;
        f(
          { school: s, i },
          [
            d[o] + d[o + 4] * on,
            d[o + 1] + d[o + 5] * on,
            d[o + 2] + d[o + 6] * on,
          ],
          d[o + 3],
        );
      }
    },
  };
}
