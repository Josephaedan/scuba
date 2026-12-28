// Counting frames in a page with a dive running, for `npm run fps` and `npm run final-check`.

/**
 * Counts the page's frames from `warmup` to `total` ms after now. With `view` (x, y, z, yaw, pitch) the diver is
 * held there, still, so that no current carries the view away while it is measured.
 */
export function countFrames(page, { warmup = 1500, total = 6000, view } = {}) {
  return page.evaluate(
    ([warmup, total, view]) =>
      new Promise((done) => {
        const start = performance.now(),
          times = [];
        const tick = () => {
          if (view) {
            window.__cam.p = view.slice(0, 3);
            window.__cam.v = window.__s.v = [0, 0, 0];
            window.__cam.yaw = window.__s.yaw = view[3];
            window.__cam.pit = window.__s.pit = view[4];
          }
          const now = performance.now();
          if (now - start > warmup) times.push(now);
          if (now - start < total) requestAnimationFrame(tick);
          else
            done({
              fps: (1000 * (times.length - 1)) / (times.at(-1) - times[0]),
              width: (
                document.querySelector("canvas") ??
                document
                  .querySelector("scuba-dive")
                  .shadowRoot.querySelector("canvas")
              ).width,
              at: window.__cam.p.map((x) => +x.toFixed(1)),
            });
        };
        tick();
      }),
    [warmup, total, view],
  );
}
