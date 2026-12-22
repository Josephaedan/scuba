import { expect, test } from "@playwright/test";
import { expectNoExtraRequests, guard, openDive, target } from "./helpers";

const base = target.split("?")[0];

test("?fish= aliases each show one species alone", async ({ page }) => {
  const g = guard(page);
  // Alias, and the class it must resolve to.
  const cases: Array<[string, string]> = [
    ["clown", "Ocellaris"],
    ["puffer", "BlackspottedPuffer"],
    ["marlin", "BlackMarlin"],
    ["shark", "BlacktipReefShark"],
  ];
  for (const [alias, cls] of cases) {
    await openDive(page, `${base}?fish=${alias}`);
    const shown = await page.evaluate(() =>
      window.__t.indiv
        .filter((f) => f.b === "show")
        .map((f) => f.F.constructor.name),
    );
    expect(shown, `?fish=${alias}`).toEqual([cls]);
    // With a species chosen, the view starts first person.
    await expect(page.locator("#bv")).toHaveText("First person");
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
  expectNoExtraRequests(g.requests);
});

test("?hud=0, ?month=, ?vis=, ?view=first and ?cam= take effect", async ({
  page,
}) => {
  const g = guard(page);
  await openDive(
    page,
    `${base}?hud=0&month=3&vis=10&view=first&cam=-1,-21,3,-0.35,0.24&t=5&torch=0`,
  );
  await expect(page.locator("#ui")).toHaveClass(/off/);
  // month=3 means March, the third bar.
  await expect(page.locator('#bars button[data-m="2"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("#vis")).toHaveValue("10");
  await expect(page.locator("#viso")).toHaveText("10 m");
  await expect(page.locator("#bv")).toHaveText("First person");
  // The start yaw comes from cam=.
  const yaw = await page.evaluate(() => window.__cam.yaw);
  expect(Math.abs(yaw + 0.35)).toBeLessThan(0.1);
  expect(g.problems, "page or GPU errors").toEqual([]);
  expectNoExtraRequests(g.requests);
});
