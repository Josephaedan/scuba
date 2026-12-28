// The optional soundtrack. No real track is needed: the built list is replaced with short generated tones,
// served from the page's own origin.
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import {
  MUSIC_TARGET_LUFS,
  MUSIC_TRACKS,
  trackGain,
  type MusicTrack,
} from "../src/sound/tracks";
import { busy, guard, openDive, target } from "./helpers";

const KEPT = "C:/Users/josep/.t3/kept-test-output/scuba/soundtrack";
const SR = 8000;
/** Seconds of each test tone. The breathing recording is far longer, so the two are told apart by length. */
const SECS = { a: 5, b: 6 };

function tone(secs: number, hz: number): Buffer {
  const n = SR * secs;
  const wav = Buffer.alloc(44 + n * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + n * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SR, 24);
  wav.writeUInt32LE(SR * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++)
    wav.writeInt16LE(
      Math.round(Math.sin((2 * Math.PI * hz * i) / SR) * 8000),
      44 + i * 2,
    );
  return wav;
}

const track = (id: "a" | "b"): MusicTrack => ({
  id,
  title: `Tone ${id.toUpperCase()}`,
  artist: `Player ${id.toUpperCase()}`,
  url: `./test-music/${id}.wav`,
  sourceUrl: `https://example.org/${id}`,
  licence: "CC BY-SA 4.0",
  licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  checkedDate: "2026-12-27",
  loudness: -14,
  changes: "Re-encoded.",
});

/** Puts two tones in the built track list. `missing` answers 404. */
async function withTracks(page: Page, missing: string[] = []): Promise<void> {
  await page.route("**/assets/*.js", async (route) => {
    const res = await route.fetch();
    const body = await res.text();
    await route.fulfill({
      response: res,
      body: body.replace(
        "var MUSIC_TRACKS = [];",
        `var MUSIC_TRACKS = ${JSON.stringify([track("a"), track("b")])};`,
      ),
    });
  });
  await page.route("**/test-music/*.wav", (route) => {
    const id = route.request().url().endsWith("a.wav") ? "a" : "b";
    return missing.includes(id)
      ? route.fulfill({ status: 404, body: "" })
      : route.fulfill({
          contentType: "audio/wav",
          body: tone(SECS[id], id === "a" ? 220 : 330),
        });
  });
  // Notes every track that is scheduled, on the audio clock.
  await page.addInitScript(() => {
    const starts: { secs: number; when: number }[] = [];
    Object.assign(window, { __starts: starts, __contexts: [] });
    const Orig = window.AudioContext;
    window.AudioContext = class extends Orig {
      constructor(o?: AudioContextOptions) {
        super(o);
        (window as unknown as { __contexts: AudioContext[] }).__contexts.push(
          this,
        );
      }
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const secs = Math.round(this.buffer?.duration ?? 0);
      if (!this.loop && (secs === 5 || secs === 6))
        starts.push({ secs, when: args[0] ?? this.context.currentTime });
      return start.apply(this, args);
    };
  });
}

const starts = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __starts: { secs: number; when: number }[] })
        .__starts,
  );
const audioState = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __contexts: AudioContext[] }).__contexts[0]
        ?.state,
  );
const stored = (page: Page) =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("scuba.sound.v1") ?? "{}"),
  );
const asked = (requests: string[]) =>
  requests.filter((u) => u.includes("/test-music/"));

async function slide(page: Page, id: string, value: string): Promise<void> {
  await page.locator(id).fill(value);
  await page.locator(id).dispatchEvent("input");
}

test("every listed track is licensed for use and all are brought to one loudness", () => {
  for (const t of [...MUSIC_TRACKS, track("a")]) {
    expect(t.licence).toMatch(/^CC/);
    expect(t.licence).not.toContain("ND");
    expect(t.checkedDate).toMatch(/^\d{4}-\d\d-\d\d$/);
  }
  const at = (loudness: number) => {
    const gain = trackGain({ ...track("a"), loudness });
    return loudness + 20 * Math.log10(gain);
  };
  expect(at(-12.7)).toBeCloseTo(MUSIC_TARGET_LUFS, 6);
  expect(at(-13.8)).toBeCloseTo(MUSIC_TARGET_LUFS, 6);
});

test("off by default, nothing fetched until turned on, settings remembered, credits shown", async ({
  page,
}) => {
  await withTracks(page);
  const g = guard(page);
  await openDive(page, target);
  // A click on the dive starts the sound, but not the music.
  await page.mouse.click(720, 405);
  await busy(page, 400);
  expect(asked(g.requests), "music off").toEqual([]);

  // The click took the mouse, so start afresh to use the panel.
  await openDive(page, target);
  await page.click("#menu-btn");
  await expect(page.locator("#music-toggle")).toHaveText("Off");
  const credit = page.locator("#music-credits li").first();
  await expect(credit).toContainText("Tone A");
  await expect(credit).toContainText("Player A");
  await expect(credit).toContainText("Re-encoded.");
  await expect(credit.getByRole("link", { name: "Tone A" })).toHaveAttribute(
    "href",
    "https://example.org/a",
  );
  await expect(
    credit.getByRole("link", { name: "CC BY-SA 4.0" }),
  ).toHaveAttribute("href", "https://creativecommons.org/licenses/by-sa/4.0/");

  await slide(page, "#vol-music", "30");
  await slide(page, "#vol-dive", "60");
  await busy(page, 200);
  expect(asked(g.requests), "volumes alone").toEqual([]);
  await page.click("#music-toggle");
  await expect(page.locator("#music-toggle")).toHaveText("On");
  await expect
    .poll(() => starts(page).then((s) => s.length))
    .toBeGreaterThan(0);
  expect(await stored(page)).toMatchObject({
    musicEnabled: true,
    musicVolume: 0.3,
    diveVolume: 0.6,
  });

  // M mutes everything, and the button says so.
  await page.keyboard.press("KeyM");
  await expect(page.locator("#sound-mute")).toHaveText("Unmute");
  await expect.poll(() => audioState(page)).toBe("suspended");
  await page.keyboard.press("KeyM");
  await expect.poll(() => audioState(page)).toBe("running");

  // the playing page goes first, or its next track can be asked for after the list is cleared
  await page.goto("about:blank");
  g.requests.length = 0;
  await openDive(page, target);
  await busy(page, 300);
  expect(asked(g.requests), "remembered on, but no click yet").toEqual([]);
  await page.click("#menu-btn");
  await expect(page.locator("#music-toggle")).toHaveText("On");
  await expect(page.locator("#vol-music")).toHaveValue("30");
  await expect(page.locator("#vol-dive")).toHaveValue("60");
  await page.mouse.click(720, 405);
  await expect
    .poll(() => starts(page).then((s) => s.length))
    .toBeGreaterThan(0);
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("tracks cross-fade on the audio clock, the list loops without a gap, and mute holds it", async ({
  page,
}) => {
  await withTracks(page);
  await openDive(page, target);
  await page.click("#menu-btn");
  await page.click("#music-toggle");
  // The first track, and the second already queued behind it.
  await expect.poll(() => starts(page).then((s) => s.length)).toBe(2);

  await page.keyboard.press("KeyM");
  await expect.poll(() => audioState(page)).toBe("suspended");
  const muted = (await starts(page)).length;
  await busy(page, 8000);
  expect((await starts(page)).length, "nothing moves on while muted").toBe(
    muted,
  );
  await page.keyboard.press("KeyM");

  await expect
    .poll(() => starts(page).then((s) => s.length), { timeout: 40_000 })
    .toBeGreaterThanOrEqual(4);
  const s = await starts(page);
  expect(s.slice(0, 4).map((x) => x.secs)).toEqual([5, 6, 5, 6]);
  // Each starts exactly one two-second cross-fade before the one ahead of it ends.
  for (let i = 1; i < 4; i++)
    expect(s[i].when - s[i - 1].when).toBeCloseTo(s[i - 1].secs - 2, 3);
});

test("a track that will not download is passed over quietly", async ({
  page,
}) => {
  await withTracks(page, ["a"]);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openDive(page, target);
  await page.click("#menu-btn");
  await page.click("#music-toggle");
  await expect.poll(() => starts(page).then((s) => s[0]?.secs)).toBe(6);
  expect(errors).toEqual([]);
});

test("when no track downloads, the dive carries on and does not keep asking", async ({
  page,
}) => {
  await withTracks(page, ["a", "b"]);
  const g = guard(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openDive(page, target);
  await page.click("#menu-btn");
  await page.click("#music-toggle");
  await busy(page, 2000);
  expect(asked(g.requests)).toHaveLength(2);
  expect(await starts(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("switching on and off while a track loads never doubles it", async ({
  page,
}) => {
  await withTracks(page);
  await openDive(page, target);
  await page.click("#menu-btn");
  await page.evaluate(() => {
    const b = document.querySelector("#music-toggle") as HTMLElement | null;
    const root = b ?? findDeep("#music-toggle");
    for (let i = 0; i < 3; i++) root.click();
    function findDeep(sel: string): HTMLElement {
      for (const el of document.querySelectorAll("*")) {
        const hit = el.shadowRoot?.querySelector<HTMLElement>(sel);
        if (hit) return hit;
      }
      throw new Error(sel);
    }
  });
  await busy(page, 1000);
  // One track playing, and the next queued one cross-fade before its end: nothing twice over.
  const s = await starts(page);
  expect(s).toHaveLength(2);
  expect(s[1].when - s[0].when).toBeCloseTo(s[0].secs - 2, 3);
});

for (const width of [1440, 390]) {
  test(`sound controls and credits at ${width} wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 810 });
    await withTracks(page);
    await openDive(page, target);
    await page.click("#menu-btn");
    const credits = page.locator("#music-credits");
    await credits.scrollIntoViewIfNeeded();
    await expect(credits).toBeInViewport();
    mkdirSync(KEPT, { recursive: true });
    await page.screenshot({ path: resolve(KEPT, `controls-${width}.png`) });
  });
}
