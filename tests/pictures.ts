// Helpers for tests that compare pictures of growth: a held clock and a share of changed pixels.
import type { Page } from "@playwright/test";
import { busy } from "./helpers";

declare global {
  interface Window {
    /** Test only: set by `holdableClock` to hold the frame timestamp. */
    __freeze?: boolean;
  }
}

/** Lets the dive's clock be held, so nothing but what a test changes differs between pictures. */
export async function holdableClock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    let held: number | undefined;
    window.requestAnimationFrame = (frame) =>
      raf((t) =>
        frame(window.__freeze ? (held ??= t) : ((held = undefined), t)),
      );
  });
}

export async function freeze(page: Page, on: boolean): Promise<void> {
  await page.evaluate((v) => (window.__freeze = v), on);
  await busy(page, 200);
}

export interface Change {
  /** Share of the middle of the picture that differs. */
  share: number;
  /** How often, on average, a row of the middle flips between changed and unchanged: high for a fine net. */
  flips: number;
}

/** Compares the middle of two screenshots, in the browser, so no image library is needed. */
export async function compare(
  page: Page,
  a: Buffer,
  b: Buffer,
): Promise<Change> {
  return page.evaluate(
    async (urls) => {
      const [da, db] = await Promise.all(
        urls.map(async (u) => {
          const image = await createImageBitmap(await (await fetch(u)).blob());
          const c = new OffscreenCanvas(image.width, image.height).getContext(
            "2d",
          )!;
          c.drawImage(image, 0, 0);
          return c.getImageData(360, 140, 720, 500);
        }),
      );
      let changed = 0,
        flips = 0;
      for (let y = 0; y < da.height; y++) {
        let last = false;
        for (let x = 0; x < da.width; x++) {
          const i = (y * da.width + x) * 4;
          const is =
            Math.max(
              Math.abs(da.data[i] - db.data[i]),
              Math.abs(da.data[i + 1] - db.data[i + 1]),
              Math.abs(da.data[i + 2] - db.data[i + 2]),
            ) > 24;
          if (is) changed++;
          if (is !== last) flips++;
          last = is;
        }
      }
      return {
        share: changed / (da.width * da.height),
        flips: flips / da.height,
      };
    },
    [a, b].map((x) => "data:image/png;base64," + x.toString("base64")),
  );
}
