// The magnified view: E, or setMagnified, looks closely at the patch in the crosshair.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { entryJson, root } from "./entries";
import { pass, busy, guard, openDive, openFast, target } from "./helpers";
import { held, installProbes, NOTHING } from "./probes";

/**
 * Puts the diver an arm's length off a small animal on the reef, looking straight at it.
 * Returns where it is and how long.
 */
function faceAnimal(
  page: Page,
): Promise<{ p: number[]; z: number; name: string }> {
  return page.evaluate(() => {
    const smp = window.__t.smp;
    for (const a of window.__macro.animals) {
      if (a.show || a.up[1] < 0.75 || a.species.entry.family !== "nudibranch")
        continue;
      for (const d of [
        [0.6, 0.55, 0.6],
        [-0.6, 0.55, 0.6],
        [0.6, 0.55, -0.6],
        [-0.6, 0.55, -0.6],
      ]) {
        const eye = a.p.map((x, i) => x + d[i]);
        // near enough to the reef for the hint, and not pushed off it
        let clear = smp(eye) > 0.75 && smp(eye) < 1.2;
        for (let t = 0.1; clear && t < 0.9; t += 0.1)
          clear = smp(a.p.map((x, i) => x + d[i] * t)) > 0.02;
        if (!clear) continue;
        const v = a.p.map((x, i) => x - eye[i]);
        const yaw = Math.atan2(v[0], -v[2]),
          pit = Math.asin(v[1] / Math.hypot(...v));
        window.__cam.p = eye;
        window.__cam.v = [0, 0, 0];
        window.__s.v = [0, 0, 0];
        window.__cam.yaw = window.__s.yaw = yaw;
        window.__cam.pit = pit;
        return { p: [...a.p], z: a.z, name: a.species.name };
      }
    }
    throw new Error("no animal to look at");
  });
}

/**
 * Puts the diver before a small animal that sits on a host, looking at it from a side the host leaves open: the
 * first such side, or the one after `skip` of them. Returns its place in the list of animals.
 */
function faceMounted(page: Page, name: string, skip = 0): Promise<number> {
  return page.evaluate(
    ([name, skip]) => {
      const smp = window.__t.smp;
      let left = skip as number;
      for (const a of window.__macro.animals) {
        if (a.n !== name || !a.perch.mount) continue;
        const u = a.up,
          ways = [
            [u[0], u[1] + 0.2, u[2]],
            [u[0], u[1] + 0.9, u[2]],
          ];
        for (let k = 0; k < 16; k++) {
          const turn = (k / 16) * Math.PI * 2;
          ways.push([Math.cos(turn), 0.4, Math.sin(turn)]);
        }
        for (const way of ways) {
          const d = way.map((x) => (x / Math.hypot(...way)) * 0.95),
            eye = a.p.map((x, i) => x + d[i]);
          let clear = smp(eye) > 0.8;
          for (let t = 0.1; clear && t < 0.9; t += 0.1)
            clear = smp(a.p.map((x, i) => x + d[i] * t)) > 0.02;
          if (!clear || left-- > 0) continue;
          const v = a.p.map((x, i) => x - eye[i]);
          window.__cam.p = eye;
          window.__cam.v = [0, 0, 0];
          window.__s.v = [0, 0, 0];
          window.__cam.yaw = window.__s.yaw = Math.atan2(v[0], -v[2]);
          window.__cam.pit = Math.asin(v[1] / Math.hypot(...v));
          return window.__macro.animals.indexOf(a);
        }
      }
      return -1;
    },
    [name, skip] as const,
  );
}

/** Turns the diver to face the animal at place `i` in the list, from wherever they are now. */
function turnTo(page: Page, i: number): Promise<void> {
  return page.evaluate((i) => {
    const a = window.__macro.animals[i],
      v = a.p.map((x, k) => x - window.__cam.p[k]);
    window.__cam.yaw = window.__s.yaw = Math.atan2(v[0], -v[2]);
    window.__cam.pit = Math.asin(v[1] / Math.hypot(...v));
  }, i);
}

const state = (page: Page) =>
  page.evaluate(() => ({
    magnified: window.__demo!.dive!.magnified,
    diver: [...window.__cam.p],
    eye: window.__stream.eye!(),
  }));

const apart = (a: number[], b: number[]) =>
  Math.hypot(...a.map((x, i) => x - b[i]));

const url = `${target}?view=first&schedule=off&current=off`;

declare global {
  interface Window {
    __magnified: boolean[];
  }
}

test("E magnifies the animal in the crosshair, the diver holds still, E goes back", async ({
  page,
}) => {
  const g = guard(page);
  await openFast(page, url);
  const animal = await faceAnimal(page);
  await busy(page, 800);
  const before = await state(page);
  expect(before.magnified).toBe(false);

  await page.keyboard.press("KeyE");
  await busy(page, 1500);
  await opened(page);
  const open = await state(page);
  expect(open.magnified).toBe(true);
  expect(apart(open.eye, animal.p), "the eye moves up to it").toBeLessThan(
    0.45,
  );
  // the label and the log name it
  const name = await page.locator("#label b").innerText();
  expect(name, "a label under the magnified animal").not.toBe("");
  await expect(page.locator("#log")).toContainText(name);
  await busy(page, 2000);
  const later = await state(page);
  expect(apart(later.diver, open.diver), "no drift").toBe(0);

  await page.keyboard.press("KeyE");
  await busy(page, 1500);
  const closed = await state(page);
  expect(closed.magnified).toBe(false);
  expect(apart(closed.eye, closed.diver)).toBeLessThan(0.2);
  expect(g.problems).toEqual([]);
});

/** Puts the diver in open water, high above the reef and looking up: there is nothing to look closely at. */
const faceOpenWater = (page: Page) =>
  page.evaluate(() => {
    const p = [window.__cam.p[0], -2.5, window.__cam.p[2]];
    for (let i = 0; i < 400 && window.__t.smp(p) < 3; i++) p[0] += 0.5;
    window.__cam.p = p;
    window.__cam.v = [0, 0, 0];
    window.__s.v = [0, 0, 0];
    window.__cam.pit = 1.3;
  });

/** Keeps every "magnified" event in window.__magnified. */
const listen = (page: Page) =>
  page.evaluate(() => {
    window.__magnified = [];
    window.__demo!.dive!.on("magnified", (e) =>
      window.__magnified.push(e.magnified),
    );
  });
const events = (page: Page) => page.evaluate(() => window.__magnified);
const set = (page: Page, on: boolean) =>
  page.evaluate((on) => window.__demo!.dive!.setMagnified(on), on);
const magnified = (page: Page) => state(page).then((s) => s.magnified);
/** Waits until it is open: what is before the eye is read back from the card, which the fast clock does not hurry. */
const opened = (page: Page) =>
  expect.poll(() => magnified(page), "magnified").toBe(true);

test("swimming closes it, and the module opens, closes and reports it", async ({
  page,
}) => {
  const g = guard(page);
  await openFast(page, url);
  await listen(page);
  await faceAnimal(page);
  await busy(page, 800);

  await set(page, true);
  await busy(page, 1500);
  await opened(page);
  expect(await magnified(page)).toBe(true);
  await page.keyboard.down("KeyW");
  await busy(page, 600);
  await page.keyboard.up("KeyW");
  expect(await magnified(page)).toBe(false);
  expect(await events(page)).toEqual([true, false]);

  // the last kick carries the diver on for a while, which would take them past the animal
  await busy(page, 4000);
  await faceAnimal(page);
  await busy(page, 800);
  await set(page, true);
  await opened(page);
  await busy(page, 1500);
  await set(page, false);
  await busy(page, 1500);
  expect(await events(page)).toEqual([true, false, true, false]);
  expect(g.problems).toEqual([]);
});

test("in open water E does nothing, and the hint keeps away", async ({
  page,
}) => {
  const g = guard(page);
  await openFast(page, url);
  await listen(page);
  await faceOpenWater(page);
  await busy(page, 800);
  const before = await state(page);
  await page.keyboard.press("KeyE");
  await busy(page, 1500);
  const after = await state(page);
  expect(after.magnified).toBe(false);
  expect(apart(after.eye, after.diver)).toBeLessThan(0.2);
  expect(apart(after.diver, before.diver)).toBeLessThan(1);
  expect(await events(page)).toEqual([]);
  expect(g.problems).toEqual([]);
});

test("the hint is shown the first time only", async ({ page }) => {
  await openFast(page, url);
  const hint = page.locator("#hint");
  await faceAnimal(page);
  await busy(page, 800);
  await expect(hint).toBeVisible();
  await page.keyboard.press("KeyE");
  await busy(page, 1500);
  await page.keyboard.press("KeyE");
  await busy(page, 1500);
  await expect(hint).toBeHidden();
  await faceOpenWater(page);
  await busy(page, 500);
  await faceAnimal(page);
  await busy(page, 800);
  await expect(hint).toBeHidden();
});

test("in third person it opens on the animal before the diver", async ({
  page,
}) => {
  const g = guard(page);
  await openFast(page, `${target}?view=third&schedule=off`);
  const animal = await faceAnimal(page);
  await busy(page, 1500);
  await page.keyboard.press("KeyE");
  await busy(page, 2500);
  await opened(page);
  const open = await state(page);
  expect(open.magnified).toBe(true);
  expect(
    apart(open.eye, animal.p),
    "the eye ends within reach of the animal",
  ).toBeLessThan(0.45);
  await expect(page.locator("#label b")).toHaveText(animal.name);
  await expect(page.locator("#log")).toContainText(animal.name);
  expect(g.problems).toEqual([]);
});

test("a hidden display shows no hint", async ({ page }) => {
  await openFast(page, `${url}&hud=0`);
  await faceAnimal(page);
  await busy(page, 1500);
  await expect(page.locator("#hint")).toBeHidden();
});

test("the mouse looks round the patch, no farther, and the diver stays", async ({
  page,
}) => {
  await openFast(page, url);
  await faceAnimal(page);
  await busy(page, 800);
  await page.keyboard.press("KeyE");
  await busy(page, 2500);
  const view = () =>
    page.evaluate(() => ({
      F: window.__stream.looking!(),
      eye: window.__stream.eye!(),
      diver: [...window.__cam.p],
      turned: [window.__cam.yaw, window.__cam.pit],
    }));
  const angle = (a: number[], b: number[]) =>
    Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  /** Drags the picture, which is how the mouse looks without a locked pointer. */
  const drag = async (dx: number) => {
    await page.mouse.move(640, 300);
    await page.mouse.down();
    await page.mouse.move(640 + dx, 300, { steps: 4 });
    await page.mouse.up();
    await busy(page, 500);
  };
  const before = await view();

  await drag(60);
  const looked = await view();
  expect(angle(looked.F, before.F), "the view turns").toBeGreaterThan(0.01);
  expect(apart(looked.eye, before.eye), "the eye stays").toBeLessThan(0.002);
  expect(looked.diver).toEqual(before.diver);
  expect(looked.turned).toEqual(before.turned);

  for (let i = 0; i < 6; i++) await drag(500);
  const end = await view();
  await drag(500);
  expect(angle((await view()).F, end.F), "it stops at the edge").toBeLessThan(
    0.001,
  );
  // the patch is a few centimetres across, seen from a third of a metre
  expect(angle(end.F, before.F)).toBeLessThan(0.5);
  await opened(page);
  expect(await magnified(page)).toBe(true);
});

test("month, time and quality change under it, and closing leaves nothing held", async ({
  page,
}) => {
  const g = guard(page);
  await installProbes(page);
  await openFast(page, url);
  await listen(page);
  await faceAnimal(page);
  await busy(page, 800);
  await page.keyboard.press("KeyE");
  await busy(page, 1500);
  await page.evaluate(() => {
    const dive = window.__demo!.dive!;
    dive.setMonth(11);
    dive.setTimeSlot("night");
    dive.setQuality("low");
  });
  await busy(page, 1500);
  await opened(page);
  expect(await magnified(page)).toBe(true);
  await page.evaluate(() => window.__demo!.dive!.close());
  await busy(page, 500);
  expect(await events(page)).toEqual([true, false]);
  expect(await held(page)).toEqual(NOTHING);
  expect(g.problems).toEqual([]);
});

// Whips stand all round a seahorse: what is between it and the eye must not be what is seen.
for (const [name, side] of [
  ["Seahorse", 0],
  ["Seahorse", 2],
  ["Tiger Egg Cowry", 0],
] as const)
  test(`in third person the ${name} is what is drawn where it is, from side ${side}`, async ({
    page,
  }) => {
    const g = guard(page);
    await openDive(page, `${target}?view=third&schedule=off&dive=0`);
    const found = await faceMounted(page, name, side);
    // the diver is pushed clear of the rock at these places, and then turns back to the animal
    await busy(page, 1200);
    await turnTo(page, found);
    await busy(page, 300);
    await page.keyboard.press("KeyE");
    await busy(page, 3000);
    await opened(page);
    expect(await magnified(page)).toBe(true);
    // a curled or humped body bends a little off its own middle, so look close about it too
    const seen = await page.evaluate(async (i) => {
      const a = window.__macro.animals[i],
        // its middle: a seahorse stands on its tail
        up = a.z * (a.n === "Seahorse" ? 0.5 : 0.22),
        middle = a.p.map((x, k) => x + (a.lift?.[k] ?? 0) + a.up[k] * up);
      let best = { off: Infinity, along: 0, z: a.z };
      for (const [axis, way] of [
        [0, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [2, 1],
        [2, -1],
      ]) {
        const at = [...middle];
        at[axis] += way * a.z * 0.15;
        const d = await window.__stream.depthAt!(at),
          off = Math.abs(d.drawn - d.along);
        if (off < best.off) best = { off, along: d.along, z: a.z };
      }
      return best;
    }, found);
    expect(seen.along, "the eye is at arm's length or nearer").toBeLessThan(
      0.6,
    );
    expect(seen.off).toBeLessThan(Math.max(seen.z * 0.35, 0.02));
    await expect(page.locator("#label b")).toHaveText(name);
    expect(g.problems).toEqual([]);
  });

// a cowry is drawn a little up its fan from where it is anchored, and it is still the cowry that is named
test("magnified in first person the Tiger Egg Cowry it opened on is named", async ({
  page,
}) => {
  const g = guard(page);
  await openFast(page, `${url}&dive=0`);
  const found = await faceMounted(page, "Tiger Egg Cowry");
  await busy(page, 1200);
  await turnTo(page, found);
  await busy(page, 300);
  await page.keyboard.press("KeyE");
  await busy(page, 3000);
  await opened(page);
  expect(await magnified(page)).toBe(true);
  await expect(page.locator("#label b")).toHaveText("Tiger Egg Cowry");
  expect(g.problems).toEqual([]);
});

// The rule that hides growth nearer than arm's length would take the fan or whip from under its rider.
for (const [name, host] of [
  ["Tiger Egg Cowry", "fan"],
  ["Seahorse", "whip"],
] as const)
  test(`magnified, the ${host} a ${name} sits on is drawn however near its foot is`, async ({
    page,
  }) => {
    const g = guard(page);
    await openFast(page, `${url}&dive=0`);
    const found = await faceMounted(page, name);
    expect(found, `a ${name} with open water before it`).toBeGreaterThanOrEqual(
      0,
    );
    await busy(page, 1500);
    await page.keyboard.press("KeyE");
    await busy(page, 2000);
    await opened(page);
    expect((await state(page)).magnified).toBe(true);
    // the diver, who holds still, is put at the host's foot: the eye stays where the view has it
    const near = await page.evaluate((i) => {
      const o = window.__macro.animals[i].perch.mount!.host;
      window.__cam.p = [o.p[0], o.p[1] + 0.05, o.p[2]];
      return 0.2 + o.s * 0.15;
    }, found);
    expect(near).toBeGreaterThan(0.05);
    await busy(page, 600);
    await opened(page);
    expect((await state(page)).magnified).toBe(true);
    expect(
      await page.evaluate(
        (i) =>
          window.__stream.drawn!(window.__macro.animals[i].perch.mount!.host),
        found,
      ),
      "the host is drawn",
    ).toBe(true);
    expect(g.problems).toEqual([]);
  });

/** Richelieu Rock's nudibranchs, in a current far stronger than a diver can drift with. */
function inStrongCurrent() {
  const site = JSON.parse(
    readFileSync(resolve(root, "sites/richelieu-rock.json"), "utf8"),
  ) as {
    species: { id: string }[];
    conditions: { current: unknown };
  };
  site.species = site.species.filter(
    (s) => entryJson(s.id)?.family === "nudibranch",
  );
  site.conditions.current = { speed: 2.5, bearing: 90, guess: true };
  return { site, entries: site.species.map((s) => entryJson(s.id)) };
}

/** Opens or closes the view and reports the diver's speed, m/s, in each frame of the next `ms`. */
const speeds = (page: Page, on: boolean, ms: number) =>
  page.evaluate(
    ([on, ms]) =>
      new Promise<{ speed: number[]; nearest: number; moved: number }>(
        (done) => {
          const from = [...window.__cam.p],
            speed: number[] = [];
          let was = from,
            at = performance.now(),
            nearest = Infinity;
          const t0 = at;
          window.__demo!.dive!.setMagnified(on as boolean);
          const step = (now: number) => {
            const p = [...window.__cam.p],
              dt = Math.min(0.05, (now - at) / 1000);
            if (dt > 0.004)
              speed.push(Math.hypot(...p.map((x, i) => x - was[i])) / dt);
            nearest = Math.min(nearest, window.__t.smp(p));
            was = p;
            at = now;
            if (now - t0 < (ms as number)) requestAnimationFrame(step);
            else
              done({
                speed,
                nearest,
                moved: Math.hypot(...p.map((x, i) => x - from[i])),
              });
          };
          requestAnimationFrame(step);
        },
      ),
    [on, ms] as const,
  );

test("in a strong current the diver holds position while magnified, easing in and out", async ({
  page,
}) => {
  const g = guard(page);
  await page.addInitScript((b) => {
    window.__bundle = b as never;
  }, inStrongCurrent());
  await openFast(page, `${target}?view=first&schedule=off`, 1 / 60);
  const animal = await faceAnimal(page);
  const taking = await speeds(page, true, 2000);
  await opened(page);
  const open = await state(page);
  expect(open.magnified).toBe(true);
  expect(apart(open.eye, animal.p), "the animal is in view").toBeLessThan(0.45);
  expect(taking.moved, "carried no farther once asked").toBeLessThan(0.2);
  expect(taking.nearest, "not pushed into the rock").toBeGreaterThan(0.55);
  // part speeds on the way: neither a dead stop nor a sudden start
  const part = (v: number) => v > 0.06 && v < 0.25;
  expect(taking.speed.filter(part).length, "eases in").toBeGreaterThan(3);
  await pass(page, 1500);
  expect(apart((await state(page)).diver, open.diver), "holds").toBeLessThan(
    0.005,
  );
  const leaving = await speeds(page, false, 1500);
  expect(
    leaving.speed.slice(0, 2).every((v) => v < 0.12),
    "no jerk",
  ).toBe(true);
  expect(leaving.speed.filter(part).length, "eases out").toBeGreaterThan(3);
  expect(Math.max(...leaving.speed), "lets go").toBeGreaterThan(0.25);
  expect(leaving.nearest).toBeGreaterThan(0.55);
  expect(g.problems).toEqual([]);
});
