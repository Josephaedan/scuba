// Shimmer and popping of the painted surfaces while swimming. The clock is held, so that only the camera moves and
// every picture can be taken again exactly.
import { expect, test, type Page } from "@playwright/test";
import { busy, guard, openDive, target } from "./helpers";
import { freeze, holdableClock } from "./pictures";

const base = target.split("?")[0];
const SIZE = { width: 960, height: 540 };
/** Looking closely at rock, sand and a wreck's hull. */
const VIEWS = [
  // name, site, camera, most shimmer as a share of the picture's own change from the motion
  ["rock", "richelieu-rock", "1.32,-20.06,-9.01,0.62,-0.49", 0.72],
  ["sand", "richelieu-rock", "-1,-32.5,9,0,-0.6", 0.35],
  ["wreck", "usat-liberty", "24,-3.35,28,2.50,-1.12", 0.72],
] as const;
/** Open water in front of a pinnacle and of the ship, to swim straight at them. */
const APPROACHES = [
  ["rock", "richelieu-rock", "-31.05,-13.25,-4.96,1.73,-0.15"],
  ["wreck", "usat-liberty", "17.44,-3.53,1.54,-1.57,-0.15"],
] as const;

/** Holds the dive on this view, and gives a way to take a picture from anywhere. */
async function hold(page: Page, site: string, cam: string) {
  await page.setViewportSize(SIZE);
  await openDive(
    page,
    `${base}?site=${site}&hud=0&view=first&t=20&schedule=off&cam=${cam}`,
  );
  await busy(page, 600);
  await freeze(page, true);
  return async (p: number[]) => {
    await page.evaluate(
      (at) =>
        new Promise<void>((done) => {
          window.__cam.p = at;
          window.__cam.v = [0, 0, 0];
          requestAnimationFrame(() => requestAnimationFrame(() => done()));
        }),
      p,
    );
    return (await page.screenshot()).toString("base64");
  };
}

/** Brightness of each picture, averaged down to 960 by 540. */
const LUMA = `async (png) => {
  const im = await createImageBitmap(await (await fetch("data:image/png;base64," + png)).blob());
  const c = new OffscreenCanvas(im.width, im.height).getContext("2d");
  c.drawImage(im, 0, 0);
  const d = c.getImageData(0, 0, im.width, im.height).data, step = im.width / 960, out = new Float32Array(960 * 540);
  for (let y = 0; y < im.height; y++)
    for (let x = 0; x < im.width; x++) {
      const i = (y * im.width + x) * 4;
      out[Math.floor(y / step) * 960 + Math.floor(x / step)] += (0.3 * d[i] + 0.55 * d[i + 1] + 0.15 * d[i + 2]) / (step * step);
    }
  return out;
}`;

// A slow sideways swim, 6 mm a frame. Each picture is compared with one of the same place drawn at twice the size
// and averaged down, which is close to free of aliasing. What differs between the two and changes from one frame to
// the next is shimmer. With the mipmaps off the rock view measures about 1.1 and the sand 0.45.
// Mind that a calmer picture has a larger share: the sunlit look's rock flickers a third less than before it, and
// moves less still. Its clearer water shows more of the wreck, which flickers about a tenth more.
test("the ground and a wreck do not shimmer on a slow swim", async ({
  page,
}) => {
  const g = guard(page);
  await holdableClock(page);
  for (const [name, site, cam, most] of VIEWS) {
    const shoot = await hold(page, site, cam);
    const [x, y, z, yaw] = cam.split(",").map(Number);
    const swim = async () => {
      const shots: string[] = [];
      for (let k = 0; k < 6; k++)
        shots.push(
          await shoot([
            x + Math.cos(yaw) * 0.006 * k,
            y,
            z + Math.sin(yaw) * 0.006 * k,
          ]),
        );
      return shots;
    };
    const normal = await swim();
    await page.setViewportSize({ width: 1920, height: 1080 });
    await busy(page, 300);
    const fine = await swim();
    await freeze(page, false);
    const share = await page.evaluate(
      async ([normal, fine, code]) => {
        const luma = new Function("return " + code)() as (
          png: string,
        ) => Promise<Float32Array>;
        const n = await Promise.all((normal as string[]).map(luma)),
          f = await Promise.all((fine as string[]).map(luma));
        let flicker = 0,
          moved = 0;
        for (let t = 1; t < n.length; t++)
          for (let i = 0; i < n[t].length; i++) {
            flicker += Math.abs(
              n[t][i] - f[t][i] - (n[t - 1][i] - f[t - 1][i]),
            );
            moved += Math.abs(f[t][i] - f[t - 1][i]);
          }
        return flicker / moved;
      },
      [normal, fine, LUMA] as const,
    );
    console.log(`shimmer, ${name}: ${share.toFixed(2)}`);
    expect(share, `${name}: shimmer as a share of the motion`).toBeLessThan(
      most,
    );
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});

// Something that pops in or changes its detail all at once makes one step of the swim change far more than the
// steps either side of it.
test("nothing pops on a swim up to rock and a wreck", async ({ page }) => {
  const g = guard(page);
  await holdableClock(page);
  for (const [name, site, cam] of APPROACHES) {
    const shoot = await hold(page, site, cam);
    const [x, y, z, yaw, pitch] = cam.split(",").map(Number);
    const shots: string[] = [];
    for (let k = 0; k < 30; k++) {
      const d = k * 0.1;
      shots.push(
        await shoot([
          x + Math.sin(yaw) * Math.cos(pitch) * d,
          y + Math.sin(pitch) * d,
          z - Math.cos(yaw) * Math.cos(pitch) * d,
        ]),
      );
    }
    await freeze(page, false);
    const worst = await page.evaluate(
      async ([shots, code]) => {
        const luma = new Function("return " + code)() as (
          png: string,
        ) => Promise<Float32Array>;
        const f = await Promise.all((shots as string[]).map(luma));
        const change = f.slice(1).map((now, t) => {
          let sum = 0;
          for (let i = 0; i < now.length; i++)
            sum += Math.abs(now[i] - f[t][i]);
          return sum;
        });
        return Math.max(
          ...change
            .slice(1, -1)
            .map((c, t) => c / ((change[t] + change[t + 2]) / 2)),
        );
      },
      [shots, LUMA] as const,
    );
    console.log(`largest step, ${name}: ${worst.toFixed(2)}`);
    expect(
      worst,
      `${name}: the largest step against its neighbours`,
    ).toBeLessThan(1.3);
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});
