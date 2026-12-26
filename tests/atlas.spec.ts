// Browser tests for the dive atlas home page, routing, site page, animals page and new dive screen HUD.
import { expect, test } from "@playwright/test";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { busy, openDive, target } from "./helpers";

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

    // Site page Map and conditions + Animals tabs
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
  await openDive(
    page,
    `${target}?site=usat-liberty&month=11&slot=earlyMorning`,
  );
  await busy(page, 600);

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
  await expect(page.locator("#log b")).toContainText("0 of ");
  await expect(page.locator("#log b")).toContainText("species found");

  // Turn right with D: heading, tape transform and diver arrow rotate
  await page.keyboard.down("KeyD");
  await busy(page, 1200);
  await page.keyboard.up("KeyD");
  await busy(page, 400);

  const afterTurn = await read();
  expect(afterTurn.tape).not.toBe(before.tape);
  expect(afterTurn.me).not.toBe(before.me);
  expect(afterTurn.hdg).not.toBe(before.hdg);

  // Rise with Space: depth decreases and matches camera
  await page.keyboard.down("Space");
  await busy(page, 1800);
  await page.keyboard.up("Space");
  await busy(page, 400);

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

    // Names and pins stay on top of it.
    await page.locator('.site-pin[data-site="darwin-arch"]').click();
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
