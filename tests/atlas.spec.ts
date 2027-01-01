// Browser tests for the dive atlas home page, routing, site page, animals page and new dive screen HUD.
import { expect, test, type Page } from "@playwright/test";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { pass, openFast, target } from "./helpers";

const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, "dist");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".webm": "video/webm",
  ".svg": "image/svg+xml",
};

function startStaticServer(): Promise<{ base: string; close: () => void }> {
  const server = http.createServer((req, res) => {
    const urlPath = (req.url || "/").split("?")[0];
    const filePath = path.join(dist, urlPath === "/" ? "index.html" : urlPath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
    });
    fs.createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as { port: number };
      resolve({
        base: `http://127.0.0.1:${addr.port}`,
        close: () => server.close(),
      });
    }),
  );
}

test("atlas opens without WebGPU, supports search, site tabs, and animals page", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "gpu", { get: () => undefined });
  });
  const srv = await startStaticServer();
  try {
    await page.goto(`${srv.base}/index.html`, { waitUntil: "networkidle" });
    await expect(page.locator(".atlas-legend-box h2")).toContainText(
      "dive sites",
    );
    await expect(page.locator(".atlas-nav")).not.toContainText("Dive log");
    await expect(page.locator(".atlas-depth-box")).toBeVisible();
    await expect(page.locator(".atlas-credit")).toContainText("GMRT");

    // Clicking a non-dive site shows "No dive yet"
    await page.locator('.site-pin[data-site="silfra"]').click();
    await expect(page.locator(".atlas-card")).toContainText("Silfra");
    await expect(page.locator(".atlas-card")).toContainText("No dive yet");

    // Search finds an animal and navigates to animals page
    const search = page.locator(".atlas-search input");
    await search.fill("emperor angelfish");
    await expect(page.locator(".atlas-search-results")).toContainText(
      "Pomacanthus imperator",
    );

    // What was found can be read.
    await expect(page.locator(".atlas-search-item").first()).toHaveCSS(
      "color",
      "rgb(21, 36, 74)",
    );

    // Site page Conditions + Animals tabs
    await page.goto(`${srv.base}/index.html#/site/usat-liberty`, {
      waitUntil: "networkidle",
    });
    await expect(page.locator(".site-stamp")).toHaveText("Not For Navigation");
    const startHref = await page.locator(".go-dive").getAttribute("href");
    expect(startHref).toContain("dive.html?site=usat-liberty");

    await page.getByRole("tab", { name: /Animals/ }).click();
    await expect(page.locator(".species-table")).toBeVisible();
    await expect(page.locator(".species-facts")).toContainText("18 of 24");
    // March has 0 sightings for Emperor Angelfish -> bar height must be 0px
    const marHeight = await page
      .locator(".species-mini-bar")
      .nth(2)
      .locator("i")
      .evaluate((el) => getComputedStyle(el).height);
    expect(marHeight).toBe("0px");

    // The kelp forest: every species can be reached, and its dolphin swims in front of its own picture
    await page.goto(`${srv.base}/index.html#/site/whalers-cove/animals`, {
      waitUntil: "networkidle",
    });
    await page.locator(".kind-chips button", { hasText: /^All/ }).click();
    await expect(page.locator(".species-table tbody tr")).toHaveCount(60);
    await page.locator(".species-more").click();
    await expect(page.locator(".species-more")).toHaveCount(0);
    await page
      .locator(".kind-chips button", { hasText: "Turtles and mammals" })
      .click();
    await page.locator('tr[data-species="tursiops-truncatus"]').click();
    await expect(page.locator(".species-media")).toHaveAttribute(
      "data-bg",
      "whalers-cove",
    );

    // Darwin's Arch is stamped as reconstruction (no GR68 reuse licence)
    await page.goto(`${srv.base}/index.html#/site/darwin-arch`, {
      waitUntil: "networkidle",
    });
    await expect(page.locator(".site-stamp")).toHaveText("Not For Navigation");

    // Global Animals page
    await page.goto(`${srv.base}/index.html#/animals`, {
      waitUntil: "networkidle",
    });
    await expect(page.locator(".animals-left .sub")).toHaveText(
      "species recorded",
    );
    await expect(page.locator(".animals-panel-top h1")).toHaveText(
      "Whale Shark",
    );
    // Plain-water case (Whale Shark is not directly recorded at any 3D site): no bg image and no watermark
    await expect(
      page.locator(".animals-panel-media .animal-stage-bg"),
    ).toHaveCount(0);
    await expect(
      page.locator(".animals-panel-media .animal-stage-wm"),
    ).toHaveCount(0);

    // Selecting Emperor Angelfish (if loop present) shows a recorded site bg matching its watermark
    await page.goto(`${srv.base}/index.html#/animals?id=emperor-angelfish`, {
      waitUntil: "networkidle",
    });
    const bgCount = await page
      .locator(".animals-panel-media .animal-stage-bg")
      .count();
    if (bgCount > 0) {
      const wmText = await page
        .locator(".animals-panel-media .animal-stage-wm")
        .textContent();
      const bgId = await page
        .locator(".animals-panel-media")
        .getAttribute("data-bg");
      expect(bgId).toMatch(/^(usat-liberty|richelieu-rock)$/);
      expect(wmText).toBeTruthy();
      expect(wmText).toContain(
        bgId === "usat-liberty" ? "USAT Liberty" : "Richelieu Rock",
      );
    }
  } finally {
    srv.close();
  }
});

test("old ?site= links on index.html redirect to dive.html with all query params kept", async ({
  page,
}) => {
  const srv = await startStaticServer();
  try {
    await page.route("**/dive.html*", (route) =>
      route.fulfill({ status: 200, body: "<html>redirected</html>" }),
    );
    await page.goto(
      `${srv.base}/index.html?site=usat-liberty&month=12&slot=night`,
      { waitUntil: "commit" },
    );
    await page.waitForURL(
      `${srv.base}/dive.html?site=usat-liberty&month=12&slot=night`,
    );
  } finally {
    srv.close();
  }
});

test("dive screen compass tape, arrow, heading, coordinates and depth follow the diver", async ({
  page,
}) => {
  await openFast(
    page,
    `${target}?site=usat-liberty&month=11&slot=earlyMorning`,
  );
  await pass(page, 600);

  const read = () =>
    page.evaluate(() => {
      const sr = document.querySelector("scuba-dive")?.shadowRoot!;
      return {
        dep: sr.getElementById("dep")?.textContent ?? "",
        hdg: sr.getElementById("hdg")?.textContent ?? "",
        coords: sr.getElementById("coords")?.textContent ?? "",
        ndl: sr.getElementById("ndl")?.textContent ?? "",
        tape: sr.getElementById("tape")?.getAttribute("transform") ?? "",
        me: sr.getElementById("me")?.getAttribute("transform") ?? "",
        mePos: sr.getElementById("me-pos")?.getAttribute("transform") ?? "",
        camYaw: window.__cam.yaw,
        camDepth: -window.__cam.p[1],
      };
    });

  const before = await read();
  expect(before.coords).toMatch(/[NS], .*[EW]/);
  expect(before.hdg).toMatch(/^\d+°$/);
  expect(before.ndl).toMatch(/(min|DECO)$/);
  expect(Math.abs(parseFloat(before.dep) - before.camDepth)).toBeLessThan(0.3);
  // what is before the diver at the start may already have been named
  await expect(page.locator("#log b")).toHaveText(
    /^[0-3] of \d{2,} species found$/,
  );

  // Turn right with D: heading, tape transform and diver arrow rotate
  await page.keyboard.down("KeyD");
  await pass(page, 1200);
  await page.keyboard.up("KeyD");
  await pass(page, 400);

  const afterTurn = await read();
  expect(afterTurn.tape).not.toBe(before.tape);
  expect(afterTurn.me).not.toBe(before.me);
  expect(afterTurn.hdg).not.toBe(before.hdg);

  // Rise with Space: depth decreases and matches camera
  await page.keyboard.down("Space");
  await pass(page, 1800);
  await page.keyboard.up("Space");
  await pass(page, 400);

  const afterRise = await read();
  expect(parseFloat(afterRise.dep)).toBeLessThan(parseFloat(afterTurn.dep));
  expect(Math.abs(parseFloat(afterRise.dep) - afterRise.camDepth)).toBeLessThan(
    0.5,
  );
});

test("the world chart's sea moves slowly, rests out of sight, and stands still on request", async ({
  page,
}) => {
  const server = await startStaticServer();
  try {
    await page.goto(`${server.base}/`);
    const sea = page.locator(".world-sea.ready");
    await expect(sea).toHaveCount(1);
    const pictures = async () =>
      Number(await sea.getAttribute("data-pictures"));
    const shown = async (ms: number) => {
      const before = await pictures();
      await page.waitForTimeout(ms);
      return (await pictures()) - before;
    };
    const moving = await shown(1000);
    expect(moving, "it moves").toBeGreaterThan(5);
    expect(moving, "at no more than its own rate").toBeLessThan(40);

    // Pins and their tooltip stay on top of it.
    await page.locator('.site-pin[data-site="darwin-arch"]').hover();
    await expect(page.locator(".atlas-card h2")).toHaveText(/Darwin/);

    // Scrolled away, it rests.
    await page.addStyleTag({ content: "body{padding-bottom:4000px}" });
    await page.evaluate(() => window.scrollTo(0, 3500));
    await expect(page.locator(".world-stage")).toHaveClass(/sea-rest/);
    expect(await shown(500), "it rests out of sight").toBe(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator(".world-stage")).not.toHaveClass(/sea-rest/);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(".world-stage")).toHaveClass(/sea-rest/);
    expect(await shown(500), "it stands still on request").toBe(0);
    await expect(page.locator(".site-pulses circle").first()).toBeHidden();
  } finally {
    server.close();
  }
});

test("the month and time picker works by mouse, keyboard and on a phone, and the dive link follows it", async ({
  page,
}) => {
  const server = await startStaticServer();
  try {
    await page.goto(`${server.base}/index.html#/site/usat-liberty`);
    const month = (name: string) =>
      page.getByRole("radio", { name: new RegExp(`^${name}\\b`) });
    const time = (name: string) =>
      page.getByRole("radio", { name, exact: true });
    const go = page.locator(".go-dive");
    const line = page.locator(".when-line");
    await expect(
      page.getByRole("radiogroup", { name: "Month" }).getByRole("radio"),
    ).toHaveCount(12);
    await expect(month("November")).toBeChecked();
    await expect(line).toContainText("1,111 sightings");
    await expect(line).toContainText(/Big animals\s*Great Barracuda\s*5/);
    await expect(line).toContainText(/Animals\s*Green Barrel Sea Squirt/);
    await expect(page.locator("main")).not.toContainText(/fauna/i);
    await expect(page.locator("main")).not.toContainText("Conditions by month");

    // Mouse: anywhere in a month's column picks it.
    await month("May").click({ position: { x: 20, y: 90 } });
    await expect(month("May")).toBeChecked();
    await expect(month("November")).not.toBeChecked();
    await expect(line).toContainText("685 sightings");
    await expect(page.locator(".site-hero-stats")).toContainText("in May");
    await expect(go).toContainText("May, morning");
    await expect(go).toHaveAttribute("href", /month=5&slot=earlyMorning$/);

    // Keyboard: arrows move between months, wrapping round, and focus follows.
    await page.keyboard.press("ArrowRight");
    await expect(month("June")).toBeFocused();
    await expect(month("June")).toBeChecked();
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowRight");
    await expect(month("January")).toBeFocused();
    // One tab stop for the months.
    await expect(
      page.locator('[role="radio"][data-m][tabindex="0"]'),
    ).toHaveCount(1);

    // Times of day: buttons, arrows and the sun slider; the map's light follows.
    const hero = page.locator(".site-hero");
    await time("Night").click();
    await expect(go).toHaveAttribute("href", /month=1&slot=night$/);
    await expect(hero).toHaveAttribute("data-slot", "night");
    await page.keyboard.press("ArrowLeft");
    await expect(time("Afternoon")).toBeFocused();
    await expect(hero).toHaveAttribute("data-slot", "afternoon");
    await page.locator(".sun input").fill("0");
    await expect(time("Morning")).toBeChecked();
    await expect(go).toContainText("January, morning");

    // The choice survives a visit to the Animals tab.
    await page.getByRole("tab", { name: /Animals/ }).click();
    await expect(go).toHaveAttribute("href", /month=1&slot=earlyMorning$/);

    // A month without records says so.
    await page.goto(`${server.base}/index.html#/site/darwin-arch`);
    await month("January").click();
    await expect(line).toContainText("No records");
    await expect(line).not.toContainText(/\d/);
    // Nothing differs from month to month here, so no big animals row.
    await expect(page.locator(".when-labels")).not.toContainText("Big animals");
    await page.goto(`${server.base}/index.html#/site/ss-yongala`);
    await expect(page.locator(".when-labels")).toContainText("Big animals");
    await expect(month("April")).toContainText("Napoleon Wrasse");

    // Phone: no sideways scroll of the page, and the chosen month is in view.
    for (const width of [390, 360]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${server.base}/index.html#/site/usat-liberty`);
      await page.reload();
      for (const name of ["November", "January"]) {
        if (name === "January") {
          await month("November").focus();
          await page.keyboard.press("ArrowRight");
          await page.keyboard.press("ArrowRight");
        }
        await expect(month(name)).toBeChecked();
        await expect
          .poll(
            () =>
              month(name).evaluate((el) => {
                const b = el.getBoundingClientRect();
                const view = el
                  .closest(".when-scroll")!
                  .getBoundingClientRect();
                const labels = document
                  .querySelector(".when-labels")!
                  .getBoundingClientRect();
                return b.left >= labels.right - 1 && b.right <= view.right + 1;
              }),
            { message: `${name} in view at ${width}` },
          )
          .toBe(true);
      }
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
        `no sideways scroll at ${width}`,
      ).toBeLessThanOrEqual(0);
    }
  } finally {
    server.close();
  }
});

test("the dive site's map moves softly, rests out of sight, and stands still on request", async ({
  page,
}) => {
  const server = await startStaticServer();
  try {
    await page.goto(`${server.base}/index.html#/site/usat-liberty`);
    const water = page.locator(".site-sea.ready");
    await expect(water).toHaveCount(1);
    const pictures = async () =>
      Number(await water.getAttribute("data-pictures"));
    const shown = async (ms: number) => {
      const before = await pictures();
      await page.waitForTimeout(ms);
      return (await pictures()) - before;
    };
    const moving = await shown(1000);
    expect(moving, "it moves").toBeGreaterThan(5);
    expect(moving, "at no more than its own rate").toBeLessThan(40);

    // It lies over the seabed and under the names, pins and controls.
    expect(
      await page.evaluate(() =>
        [...document.querySelector(".site-chart")!.children].map(
          (c) => c.classList[c.classList.length - 1],
        ),
      ),
    ).toEqual([
      "site-hero-map",
      "ready",
      "site-hero-marks",
      "site-light",
      "site-hero-names",
    ]);

    // Scrolled away, it rests.
    await page.addStyleTag({ content: "body{padding-bottom:4000px}" });
    await page.evaluate(() => window.scrollTo(0, 3500));
    await expect(page.locator(".site-chart")).toHaveClass(/sea-rest/);
    expect(await shown(500), "it rests out of sight").toBe(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator(".site-chart")).not.toHaveClass(/sea-rest/);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(".site-chart")).toHaveClass(/sea-rest/);
    expect(await shown(500), "it stands still on request").toBe(0);

    // Each shadow is of an animal recorded there; a school of fish where none is big.
    for (const [site, shadow] of [
      ["usat-liberty", "turtle"],
      ["darwin-arch", "hammerhead"],
      ["ss-thistlegorm", "dolphin"],
      ["ss-yongala", "ray"],
      ["whalers-cove", "seal"],
      ["zenobia", "school"],
    ]) {
      await page.goto(`${server.base}/index.html#/site/${site}`);
      await expect(page.locator(".site-sea")).toHaveAttribute(
        "data-life",
        shadow,
      );
    }
  } finally {
    server.close();
  }
});

test("every wreck and rock is on its own chart, and a phone gets numbers and a key", async ({
  page,
}) => {
  const server = await startStaticServer();
  try {
    const sites = fs
      .readdirSync("public/atlas-data/sites")
      .map((f) => f.replace(".json", ""));
    expect(sites.length).toBeGreaterThan(9);
    for (const site of sites) {
      await page.goto(`${server.base}/index.html#/site/${site}`);
      // The scale bar tells the zoom: 40 m of it is part of a chart that shows the whole ship or rock.
      const bar = page.locator(".site-hero-marks text.sc");
      await expect(bar).toHaveCount(3);
      const [from, to] = await bar.evaluateAll((all) =>
        [all[0], all[2]].map((t) => Number(t.getAttribute("x"))),
      );
      expect(to - from, `${site}: 40 m on the chart`).toBeLessThan(500);
      expect(to - from, `${site}: 40 m on the chart`).toBeGreaterThan(
        site === "ss-president-coolidge" ? 70 : 100,
      );
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${server.base}/index.html#/site/ss-thistlegorm`);
    const key = page.locator(".chart-key li");
    await expect(key.first()).toBeVisible();
    await expect(page.locator(".badges circle")).toHaveCount(await key.count());
    await expect(page.locator(".site-hero-names .written")).toBeHidden();
    const title = (await page.locator(".site-hero-title").boundingBox())!;
    const chart = (await page.locator(".site-chart").boundingBox())!;
    expect(title.y + title.height).toBeLessThanOrEqual(chart.y + 1);
  } finally {
    server.close();
  }
});

test("opening a site from the world map zooms in without holding up input; back and direct links are plain", async ({
  page,
}) => {
  // Notes every zoom that ever appears.
  await page.addInitScript(() => {
    const w = window as unknown as { zooms: number };
    w.zooms = 0;
    new MutationObserver((changes) => {
      for (const c of changes)
        for (const n of c.addedNodes)
          if (n instanceof Element && n.classList.contains("atlas-zoom"))
            w.zooms++;
    }).observe(document, { childList: true, subtree: true });
  });
  const liberty = page.locator('.site-pin[data-site="usat-liberty"]');
  const zooms = () =>
    page.evaluate(() => (window as unknown as { zooms: number }).zooms);
  const server = await startStaticServer();
  try {
    // A direct link opens plainly.
    await page.goto(`${server.base}/index.html#/site/usat-liberty`);
    await expect(page.locator(".site-hero h1")).toHaveText("USAT Liberty");
    expect(await zooms()).toBe(0);

    await page.goto(`${server.base}/index.html#/`);
    // Once the site page is there under the zoom, a click on it lands.
    const under = await page.evaluate(async () => {
      const pin = document.querySelector(
        '.site-pin[data-site="usat-liberty"]',
      )!;
      const at = pin.getBoundingClientRect();
      pin.dispatchEvent(
        new PointerEvent("click", {
          bubbles: true,
          pointerType: "mouse",
          clientX: at.x + at.width / 2,
          clientY: at.y + at.height / 2,
        }),
      );
      let tab: HTMLElement | null = null;
      while (!(tab = document.querySelector('[data-tab="animals"]')))
        await new Promise(requestAnimationFrame);
      const box = tab.getBoundingClientRect();
      return {
        zooming: !!document.querySelector(".atlas-zoom"),
        hit: document.elementFromPoint(box.x + 5, box.y + 5) === tab,
      };
    });
    expect(under).toEqual({ zooming: true, hit: true });
    expect(await zooms()).toBe(1);
    await expect(page.locator(".atlas-zoom")).toHaveCount(0);
    await page.getByRole("tab", { name: /Animals/ }).click();
    await expect(page.locator(".species-table")).toBeVisible();

    await page.goBack();
    await page.goBack();
    await expect(page.locator(".world-stage")).toHaveCount(1);
    await expect(page.locator(".atlas-zoom")).toHaveCount(0);
    expect(await zooms(), "back does not zoom").toBe(1);
    await page.goForward();
    await expect(page.locator(".site-hero h1")).toHaveText("USAT Liberty");
    expect(await zooms(), "nor forward").toBe(1);

    // Back in the middle of the zoom clears it at once.
    await page.goBack();
    await liberty.click();
    await page.waitForURL(/#\/site\//);
    await page.evaluate(() => history.back());
    await expect(page.locator(".world-map-svg")).toHaveCount(1);
    await expect(page.locator(".atlas-zoom")).toHaveCount(0, { timeout: 300 });

    await page.emulateMedia({ reducedMotion: "reduce" });
    const before = await zooms();
    await liberty.click();
    await expect(page.locator(".site-hero h1")).toHaveText("USAT Liberty");
    expect(await zooms(), "no zoom for reduced motion").toBe(before);
  } finally {
    server.close();
  }
});

/** Counts every zoom that ever appears, and notes which page each one carries away. */
async function watchZooms(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const w = window as unknown as { zooms: string[] };
    w.zooms = [];
    new MutationObserver((changes) => {
      for (const c of changes)
        for (const n of c.addedNodes)
          if (n instanceof Element && n.classList.contains("atlas-zoom"))
            w.zooms.push(n.firstElementChild?.className ?? "");
    }).observe(document, { childList: true, subtree: true });
  });
  return () =>
    page.evaluate(() => (window as unknown as { zooms: string[] }).zooms);
}

test("a site opened from the search or the animals page gets the same zoom as from its pin", async ({
  page,
}) => {
  const zooms = await watchZooms(page);
  const server = await startStaticServer();
  const title = page.locator(".site-hero h1");
  const overlay = page.locator(".atlas-zoom");
  const search = page.getByPlaceholder("Search sites and animals");
  const pick = async (name: string) => {
    await search.fill(name);
    await page
      .locator(".atlas-search-item")
      .filter({ hasText: name })
      .first()
      .click();
    // The page left behind is in the document until the zoom ends.
    await expect(overlay).toHaveCount(0);
    await expect(title).toHaveText(name);
  };
  try {
    await page.goto(`${server.base}/index.html#/`);
    await pick("USAT Liberty");
    expect(await zooms(), "search on the map").toEqual(["world-stage"]);

    await pick("SS Yongala");
    expect(await zooms(), "search on a site").toHaveLength(2);
    expect((await zooms())[1]).toBe("site-page");

    // The site already on screen is only shown, on its first tab.
    await page.getByRole("tab", { name: /Animals/ }).click();
    await pick("SS Yongala");
    expect(await zooms(), "the same site").toHaveLength(2);

    const animal = `${server.base}/index.html#/animals?id=zalophus-californianus`;
    await page.goto(animal);
    const link = page.locator('.animals-rec[href^="#/site/"]').first();
    const name = await link.locator(".animals-rec-name").innerText();
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(overlay).toHaveCount(0);
    await expect(title).toHaveText(name);
    expect((await zooms()).at(-1), "animals page").toBe("animals-page");

    await page.emulateMedia({ reducedMotion: "reduce" });
    const before = (await zooms()).length;
    await pick("MS Zenobia");
    await page.goto(animal);
    await link.click();
    await expect(title).toBeVisible();
    expect(await zooms(), "no zoom for reduced motion").toHaveLength(before);
  } finally {
    server.close();
  }
});

test("all twelve months of a site's animals show without sideways scrolling", async ({
  page,
}) => {
  const server = await startStaticServer();
  try {
    await page.goto(`${server.base}/index.html#/site/usat-liberty/animals`);
    await expect(page.locator(".species-table")).toBeVisible();
    for (const width of [1440, 1024, 961, 768, 390]) {
      await page.setViewportSize({ width, height: 800 });
      // Every month of every row, and of the header, inside the list; nothing to scroll sideways.
      const cut = await page.evaluate(() => {
        const list = document.querySelector(".site-animals-list")!;
        const area = list.getBoundingClientRect();
        const right = Math.min(area.right, document.body.clientWidth) + 0.5;
        const months = [...list.querySelectorAll(".mm-grid span")];
        return {
          months: months.length >= 24 && months.length % 12 === 0,
          outside: months.filter((m) => {
            const box = m.getBoundingClientRect();
            return box.left < area.left || box.right > right || !box.width;
          }).length,
          list: list.scrollWidth - list.clientWidth,
          page:
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        };
      });
      expect(cut, `${width} px`).toEqual({
        months: true,
        outside: 0,
        list: 0,
        page: 0,
      });
    }
  } finally {
    server.close();
  }
});

test("at laptop and tablet widths nothing lies on a chart's names, and nothing runs off the page", async ({
  page,
}) => {
  const server = await startStaticServer();
  try {
    for (const width of [1024, 768]) {
      await page.setViewportSize({ width, height: 800 });
      // The charts whose names were once under the time of day, the figures or the Start button.
      for (const id of [
        "fujikawa-maru",
        "james-eagan-layne",
        "ss-thistlegorm",
        "whalers-cove",
      ]) {
        await page.goto(`${server.base}/index.html#/site/${id}`);
        await expect(page.locator(".go-dive")).toBeVisible();
        const covered = await page.evaluate(() => {
          const over = [
            ...document.querySelectorAll(".sun, .site-hero-stats, .site-stamp"),
          ].map((el) => el.getBoundingClientRect());
          const meet = (a: DOMRect, b: DOMRect) =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
          const names = [
            ...document.querySelectorAll(".site-hero-names .written text"),
          ].filter((t) => over.some((b) => meet(t.getBoundingClientRect(), b)));
          const stacked = over.filter((a, i) =>
            over.slice(i + 1).some((b) => meet(a, b)),
          );
          return {
            names: names.map((t) => t.textContent),
            stacked: stacked.length,
          };
        });
        expect(covered, `${id} at ${width} px`).toEqual({
          names: [],
          stacked: 0,
        });
        // Start dive lives in a fixed bottom banner, never inside the hero chart.
        await expect(page.locator(".site-hero .go-dive")).toHaveCount(0);
        const barStyle = await page.locator(".site-dive-bar").evaluate((el) => {
          const s = getComputedStyle(el);
          return { position: s.position, bottom: s.bottom };
        });
        expect(barStyle).toEqual({ position: "fixed", bottom: "0px" });
      }
      await page.goto(`${server.base}/index.html#/animals`);
      await expect(page.locator(".animals-near span").first()).toBeVisible();
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
        `animals page at ${width} px`,
      ).toBe(0);
    }
    // The boxes that hide their input's own ring show one around themselves.
    for (const name of ["Search sites and animals", "Name or Latin name"]) {
      await page.getByPlaceholder(name).focus();
      const ring = await page
        .getByPlaceholder(name)
        .evaluate((el) => getComputedStyle(el.closest("label")!).outlineStyle);
      expect(ring, name).toBe("solid");
    }
  } finally {
    server.close();
  }
});

const catalogue = JSON.parse(
  fs.readFileSync(path.join(root, "public/atlas-data/sites.json"), "utf8"),
) as { id: string; name: string; hasDive: boolean }[];

/** The middle of a site's pin, in the window. */
async function pinAt(page: Page, id: string): Promise<[number, number]> {
  const box = (await page
    .locator(`.site-pin[data-site="${id}"]`)
    .boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
}

async function expectInWindow(page: Page, what: string): Promise<void> {
  const box = (await page.locator(".atlas-card").boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.x, what).toBeGreaterThanOrEqual(0);
  expect(box.y, what).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, what).toBeLessThanOrEqual(width);
  expect(box.y + box.height, what).toBeLessThanOrEqual(height);
}

test("the world map names no site; a pin shows its tooltip on hover or focus and a click opens it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const server = await startStaticServer();
  try {
    await page.goto(`${server.base}/index.html`);
    await expect(page.locator(".site-pin")).toHaveCount(catalogue.length);
    // Only ocean names and degrees are written on the chart.
    const written = await page
      .locator(".world-map-svg text:not(.deg):not(.sea)")
      .allTextContents();
    expect(written.filter((t) => t.trim().length > 1)).toEqual([]);
    const card = page.locator(".atlas-card");
    await expect(card).toHaveCount(0);

    await page.mouse.move(...(await pinAt(page, "silfra")));
    await expect(card.locator("h2")).toHaveText("Silfra");
    await expect(card).toContainText("Iceland");
    await expect(card).toContainText("No dive yet");
    await expect(card.locator(".atlas-card-preview")).toHaveCount(0);
    await expect(page.locator('.site-pin[data-site="silfra"]')).toHaveClass(
      /\bon\b/,
    );
    // The pointer can cross to the tooltip and rest there.
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
      steps: 8,
    });
    await page.waitForTimeout(600);
    await expect(card).toHaveCount(1);
    await page.mouse.move(700, 800);
    await expect(card).toHaveCount(0);

    // Hovering a dive-ready pin shows its site map preview; clicking it expands that map into the site page.
    await page.addInitScript(() => {
      const w = window as unknown as { morphs: number };
      w.morphs = 0;
      new MutationObserver((changes) => {
        for (const c of changes)
          for (const n of c.addedNodes)
            if (n instanceof Element && n.classList.contains("atlas-map-morph"))
              w.morphs++;
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto(`${server.base}/index.html`);
    await page.mouse.move(...(await pinAt(page, "usat-liberty")));
    await expect(card).toHaveClass(/\bdive\b/);
    await expect(card.locator("h2")).toHaveText("USAT Liberty");
    await expect(card.locator(".atlas-card-preview")).toBeVisible();
    await card.locator(".atlas-card-preview").click();
    await expect(page).toHaveURL(/#\/site\/usat-liberty$/);
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { morphs: number }).morphs),
      )
      .toBe(1);
    await expect(page.locator(".atlas-map-morph")).toHaveCount(0);
    await expect(page.locator(".site-hero.atlas-morphing")).toHaveCount(0);
    await page.goto(`${server.base}/index.html`);
    await expect(page.locator(".site-pin")).toHaveCount(catalogue.length);

    // Keyboard focus shows it too.
    await page.locator('.site-pin[data-site="silfra"]').focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(card.locator("h2")).toHaveText("Silfra");
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);

    // Every site can be reached from its own pin, if only as a neighbour of the nearest one.
    for (const site of catalogue) {
      await page.mouse.move(2, 880);
      await expect(card).toHaveCount(0);
      await page.mouse.move(...(await pinAt(page, site.id)));
      await expect(card.getByText(site.name, { exact: true })).toHaveCount(1);
      await expectInWindow(page, site.name);
    }

    await page.mouse.click(...(await pinAt(page, "usat-liberty")));
    // USAT Liberty shares its spot with a neighbour: the dive site nearest the pointer opens.
    await expect(page).toHaveURL(/#\/site\/usat-liberty$/);

    await page.goto(`${server.base}/index.html#/?select=silfra`);
    await expect(card.locator("h2")).toHaveText("Silfra");
  } finally {
    server.close();
  }
});

test.describe("touch", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("the first tap on a pin opens its tooltip and the second the site", async ({
    page,
  }) => {
    const server = await startStaticServer();
    try {
      await page.goto(`${server.base}/index.html`);
      const card = page.locator(".atlas-card");
      await expect(card).toHaveCount(0);
      const tap = async (id: string) =>
        page.touchscreen.tap(...(await pinAt(page, id)));

      await tap("poor-knights");
      await expect(card.locator("h2")).toHaveText("Poor Knights Islands");
      await expectInWindow(page, "poor-knights");
      // Another pin moves it; bare sea closes it.
      await tap("silfra");
      await expect(card.locator("h2")).toHaveText("Silfra");
      const mapBox = (await page.locator(".world-map-svg").boundingBox())!;
      await page.touchscreen.tap(mapBox.x + 12, mapBox.y + mapBox.height - 20);
      await expect(card).toHaveCount(0);

      await tap("darwin-arch");
      await expect(card.locator("h2")).toContainText("Darwin");
      expect(new URL(page.url()).hash).toBe("");
      await tap("darwin-arch");
      await expect(page).toHaveURL(/#\/site\/darwin-arch$/);

      // A tap on the tooltip opens it too.
      await page.goto(`${server.base}/index.html#/`);
      await tap("darwin-arch");
      await card.locator("h2").tap();
      await expect(page).toHaveURL(/#\/site\/darwin-arch$/);
    } finally {
      server.close();
    }
  });
});

test("the site's map stays put while the tabs under it change what follows", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const server = await startStaticServer();
  try {
    await page.goto(`${server.base}/index.html#/site/usat-liberty`);
    const tab = (name: RegExp) => page.getByRole("tab", { name });
    const conditions = tab(/^Conditions$/);
    const animals = tab(/^Animals/);
    await expect(conditions).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toHaveCount(1);
    for (const t of [conditions, animals]) {
      const id = (await t.getAttribute("aria-controls"))!;
      await expect(page.locator(`#${id}[role="tabpanel"]`)).toHaveCount(1);
    }
    // The tabs lie right under the map, with the top of what they hold in view.
    const hero = (await page.locator(".site-hero").boundingBox())!;
    const bar = (await page.getByRole("tablist").boundingBox())!;
    expect(Math.abs(bar.y - (hero.y + hero.height))).toBeLessThanOrEqual(1);
    const panel = (await page.getByRole("tabpanel").boundingBox())!;
    expect(panel.y).toBeLessThan(860);

    await page.getByRole("radio", { name: /^May\b/ }).click();
    await page.evaluate(() => {
      window.scrollTo(0, 120);
      (window as unknown as { map: Element }).map =
        document.querySelector(".site-hero")!;
    });
    const same = () =>
      page.evaluate(
        () =>
          document.querySelector(".site-hero") ===
          (window as unknown as { map: Element }).map,
      );
    const scrolled = () => page.evaluate(() => window.scrollY);

    await animals.click();
    await expect(page).toHaveURL(/#\/site\/usat-liberty\/animals$/);
    await expect(page.locator(".species-table")).toBeVisible();
    await expect(page.locator(".site-hero")).toBeVisible();
    await expect(page.locator(".go-dive")).toHaveAttribute("href", /month=5&/);
    await expect(page.locator(".when-table")).toBeHidden();
    await expect(page.locator(".species-detail svg")).toHaveCount(0);
    expect(await same()).toBe(true);
    expect(await scrolled()).toBe(120);

    // Arrow keys move between the tabs.
    await animals.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(conditions).toBeFocused();
    await expect(conditions).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("radio", { name: /^May\b/ })).toBeChecked();
    expect(await same()).toBe(true);
    expect(await scrolled()).toBe(120);

    await page.goBack();
    await expect(animals).toHaveAttribute("aria-selected", "true");
    expect(await same(), "back keeps the map too").toBe(true);

    // A deep link opens on its tab, under the same map.
    await page.goto(`${server.base}/index.html#/site/zenobia/animals`);
    await page.reload();
    await expect(animals).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(".site-hero")).toBeVisible();
  } finally {
    server.close();
  }
});

test("a site left before its data has come does not draw over what followed", async ({
  page,
}) => {
  const server = await startStaticServer();
  try {
    let send!: () => void;
    const held = new Promise<void>((r) => (send = r));
    await page.route("**/atlas-data/sites/darwin-arch.json", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`${server.base}/index.html`);
    const asked = page.waitForRequest("**/atlas-data/sites/darwin-arch.json");
    await page.evaluate(() => (location.hash = "#/site/darwin-arch"));
    await asked;
    await page.evaluate(() => (location.hash = "#/"));
    await expect(page.locator(".world-stage")).toBeVisible();
    const arrived = page.waitForResponse(
      "**/atlas-data/sites/darwin-arch.json",
    );
    send();
    await (await arrived).finished();
    await page.waitForTimeout(500);
    await expect(page.locator(".world-stage")).toBeVisible();
    await expect(page.locator(".site-page")).toHaveCount(0);
  } finally {
    server.close();
  }
});

test("the card view below the atlas filters, sorts, opens dive sites with map expansion, and fits mobile", async ({
  page,
}) => {
  const server = await startStaticServer();
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${server.base}/index.html`, { waitUntil: "networkidle" });
    const cards = page.locator(".atlas-cards .site-card");
    const liveCount = catalogue.filter((s) => s.hasDive).length;
    await expect(cards).toHaveCount(catalogue.length);

    // Default sort puts dive-ready sites first.
    await expect(cards.first()).toHaveClass(/\blive\b/);
    await expect(page.locator(".atlas-cards-count")).toHaveText(
      `Showing all ${catalogue.length}`,
    );

    // Filter chips narrow the grid.
    await page.locator('.atlas-cards-chips button[data-filter="live"]').click();
    await expect(cards).toHaveCount(liveCount);
    await page.locator(".atlas-cards-find").fill("liberty");
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText("USAT Liberty");

    // Clear restores the full list.
    await page.locator(".atlas-cards-clear").click();
    await expect(cards).toHaveCount(catalogue.length);

    // Sorting deepest first moves the deepest site to the front.
    await page.locator(".atlas-cards-sort").selectOption("deepest");
    await expect(cards.first()).toContainText("Great Blue Hole");
    await page.locator(".atlas-cards-sort").selectOption("name");
    await expect(cards.first()).toContainText("1000 Steps");

    // Clicking a "No dive yet" card selects its tooltip on the map.
    await page.locator('.site-card[data-site="silfra"]').click();
    await expect(page.locator(".atlas-card h2")).toHaveText("Silfra");

    // Clicking a dive-ready card expands its map thumbnail into the site page.
    await page.locator('.site-card[data-site="usat-liberty"]').click();
    await expect(page).toHaveURL(/#\/site\/usat-liberty$/);
    await expect(page.locator(".site-hero h1")).toHaveText("USAT Liberty");
    await expect(page.locator(".atlas-map-morph")).toHaveCount(0);

    // Mobile (390px): Option A thumbnails visible, jump button visible, zero sideways scroll.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${server.base}/index.html`, { waitUntil: "networkidle" });
    await expect(page.locator(".atlas-jump-sites")).toBeVisible();
    await expect(
      page.locator('.site-card[data-site="usat-liberty"] .site-card-pv'),
    ).toBeVisible();
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  } finally {
    server.close();
  }
});
