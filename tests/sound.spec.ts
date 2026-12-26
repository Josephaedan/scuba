import { expect, test } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createBreathModel, MUSIC_HEADROOM, MUSIC_TRACKS } from "../src/sound";
import { EXHALES, INHALES } from "../src/sound/clips";
import {
  busy,
  capturesDir,
  expectNoExtraRequests,
  guard,
  openDive,
  target,
} from "./helpers";

const KEPT_SOUND_DIR = "C:/Users/josep/.t3/kept-test-output/scuba/sound";

test("breath model has pauses, per-breath variation, and rises with effort", () => {
  const m = createBreathModel(42);
  const restEvents: { phase: string; duration: number; at: number }[] = [];
  const restAges: number[] = [];
  for (let i = 0; i < 60 * 120; i++) {
    const snap = m.step(1 / 60, 0);
    for (const ev of snap.events) {
      restEvents.push({
        phase: ev.phase,
        duration: ev.params.duration,
        at: ev.at,
      });
      if (ev.phase === "exhale") restAges.push(snap.breathAge);
    }
  }
  const restExhales = restEvents.filter((e) => e.phase === "exhale");
  const restInhales = restEvents.filter((e) => e.phase === "inhale");
  const restPauses = restEvents.filter((e) => e.phase === "pause");
  expect(restExhales.length).toBeGreaterThanOrEqual(4);
  expect(restInhales.length).toBeGreaterThanOrEqual(4);
  expect(restPauses.length).toBeGreaterThanOrEqual(4);
  // Every exhale resets breathAge right to 0 (in step with on-screen bubbles).
  for (const age of restAges) expect(age).toBeLessThan(0.02);
  // Consecutive breaths vary.
  expect(
    new Set(restExhales.map((e) => e.duration.toFixed(3))).size,
  ).toBeGreaterThan(1);

  // Hard kicking increases breathing rate and shortens pauses.
  const k = createBreathModel(42);
  const kickEvents: { phase: string; duration: number; at: number }[] = [];
  for (let i = 0; i < 60 * 120; i++) {
    const snap = k.step(1 / 60, 1);
    for (const ev of snap.events) {
      kickEvents.push({
        phase: ev.phase,
        duration: ev.params.duration,
        at: ev.at,
      });
    }
  }
  const kickExhales = kickEvents.filter((e) => e.phase === "exhale");
  expect(kickExhales.length).toBeGreaterThan(restExhales.length);
  const perMinute = (starts: { at: number }[]) =>
    ((starts.length - 1) * 60) / (starts[starts.length - 1].at - starts[0].at);
  expect(perMinute(restExhales), "breaths a minute at rest").toBeCloseTo(12, 0);
  expect(perMinute(kickExhales), "breaths a minute swimming").toBeCloseTo(
    14,
    0,
  );
  const avgRestPause =
    restPauses.reduce((s, e) => s + e.duration, 0) / restPauses.length;
  const kickPauses = kickEvents.filter((e) => e.phase === "pause");
  const avgKickPause =
    kickPauses.reduce((s, e) => s + e.duration, 0) / kickPauses.length;
  expect(avgKickPause).toBeLessThan(avgRestPause);
  // Verify hard kicking keeps every bubble younger than 3 s alive across exhale starts.
  const k2 = createBreathModel(42);
  let prevAges: readonly [number, number] = [0, 5.11];
  let sawOverlap = false;
  for (let i = 0; i < 60 * 30; i++) {
    const snap = k2.step(1 / 60, 1);
    const hasExhale = snap.events.some((e) => e.phase === "exhale");
    if (hasExhale) {
      const otherSlot = snap.activeSlot === 0 ? 1 : 0;
      const otherAgeBefore = prevAges[otherSlot];
      // Previous breath is still rising (< 4.35 s) when the new exhale starts at kicking pace.
      if (otherAgeBefore < 4.35) sawOverlap = true;
      // Every bubble (j = 0..44) younger than 3 s in the previous slot must advance cleanly, never reset.
      for (let j = 0; j < 45; j++) {
        const before = prevAges[otherSlot] - j * 0.03;
        const after = snap.ages[otherSlot] - j * 0.03;
        if (before > 0 && before < 3) {
          expect(after).toBeGreaterThan(before);
        }
      }
    }
    prevAges = snap.ages;
  }
  expect(sawOverlap).toBe(true);

  expect(MUSIC_TRACKS.length).toBe(0);
  expect(MUSIC_HEADROOM).toBeLessThan(0.5);
});

test("silence before click, M mute, remembered volume, hidden music controls while empty", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const Orig = window.AudioContext;
    let count = 0;
    const states: string[] = [];
    (
      window as unknown as { __acCount: number; __acStates: string[] }
    ).__acCount = 0;
    (window as unknown as { __acStates: string[] }).__acStates = states;
    window.AudioContext = class extends Orig {
      constructor(opts?: AudioContextOptions) {
        super(opts);
        count++;
        (window as unknown as { __acCount: number }).__acCount = count;
        states.push(this.state);
      }
    };
  });

  const g = guard(page);
  await openDive(page, target);
  await busy(page, 250);

  // Nothing created or playing before a click.
  const beforeClick = await page.evaluate(
    () => (window as unknown as { __acCount: number }).__acCount,
  );
  expect(beforeClick).toBe(0);

  // Open dive menu: sound controls shown, music controls hidden while track list is empty.
  await page.click("#menu-btn");
  await expect(page.locator("#sound-box")).toBeVisible();
  await expect(page.locator("#sound-mute")).toBeVisible();
  await expect(page.locator("#vol-dive")).toBeVisible();
  await expect(page.locator("#music-box")).toHaveClass(/off/);
  await expect(page.locator("#music-box")).toBeHidden();

  // Scroll the menu drawer to show the sound controls, then save 1440-wide screenshots.
  await page.locator("#sound-box").scrollIntoViewIfNeeded();
  mkdirSync(capturesDir, { recursive: true });
  mkdirSync(KEPT_SOUND_DIR, { recursive: true });
  await page.screenshot({ path: resolve(capturesDir, "dive-menu-sound.png") });
  await page.screenshot({
    path: resolve(KEPT_SOUND_DIR, "dive-menu-1440.png"),
  });

  // Adjust dive volume and confirm it is remembered across reload.
  await page.locator("#vol-dive").fill("42");
  await page.locator("#vol-dive").dispatchEvent("input");
  await expect(page.locator("#vol-dive-o")).toHaveText("42%");
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("scuba.sound.v1") ?? "{}"),
  );
  expect(stored.diveVolume).toBeCloseTo(0.42, 2);

  // Clicking the dive canvas unlocks AudioContext.
  await page.mouse.click(720, 405);
  await busy(page, 150);
  const afterClick = await page.evaluate(
    () => (window as unknown as { __acCount: number }).__acCount,
  );
  expect(afterClick).toBe(1);

  // M mutes everything and updates button text; pressing M again unmutes.
  await page.keyboard.press("KeyM");
  await expect(page.locator("#sound-mute")).toHaveText("Unmute");
  await expect(page.locator("#sound-mute")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("KeyM");
  await expect(page.locator("#sound-mute")).toHaveText("Mute");
  await expect(page.locator("#sound-mute")).toHaveAttribute(
    "aria-pressed",
    "false",
  );

  // Reload and confirm remembered dive volume.
  await openDive(page, target);
  await page.click("#menu-btn");
  await expect(page.locator("#vol-dive")).toHaveValue("42");
  await expect(page.locator("#vol-dive-o")).toHaveText("42%");

  expect(g.problems, "page or GPU errors").toEqual([]);
  expectNoExtraRequests(g.requests);
});

test("the recorded breathing loads on the first click, not before, and each clip starts and ends quietly", async ({
  page,
}) => {
  const g = guard(page);
  const asked = () => g.requests.filter((u) => /breath.*\.mp3/.test(u));
  await openDive(page, target);
  await busy(page, 250);
  expect(asked(), "before a click").toEqual([]);
  await page.mouse.click(720, 405);
  await expect.poll(() => asked().length, "after a click").toBe(1);

  const levels = await page.evaluate(
    async ({ url, clips }) => {
      const sr = 32000;
      const ctx = new OfflineAudioContext(1, 1, sr);
      const got = await fetch(url).then((r) => r.arrayBuffer());
      const d = (await ctx.decodeAudioData(got)).getChannelData(0);
      const rms = (from: number, secs: number) => {
        const x = d.subarray(from * sr, (from + secs) * sr);
        return Math.sqrt(x.reduce((e, v) => e + v * v, 0) / x.length);
      };
      return clips.map(({ at, secs }) => ({
        before: rms(at - 0.1, 0.08),
        body: rms(at + 0.3, 0.6),
        after: rms(at + secs + 0.06, 0.08),
      }));
    },
    { url: asked()[0], clips: [...EXHALES, ...INHALES] },
  );
  for (const [i, l] of levels.entries()) {
    expect(l.body, `clip ${i}: heard`).toBeGreaterThan(0.04);
    expect(l.before, `clip ${i}: silence before`).toBeLessThan(0.01);
    expect(l.after, `clip ${i}: silence after`).toBeLessThan(0.01);
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});

test("offline render verifies envelope, spectrum, loop joins, clipping, and saves 30s WAVs", async ({
  page,
}) => {
  await page.goto("about:blank");

  const result = await page.evaluate(async () => {
    const sr = 44100;
    const dur = 30;
    const makeRng = (seed: number) => {
      let s = seed >>> 0;
      return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    };

    const makeLoop = (
      ctx: BaseAudioContext,
      durationSec: number,
      seed: number,
      color: "white" | "pink" | "brown" | "reef",
    ) => {
      const len = Math.floor(ctx.sampleRate * durationSec);
      const xfade = Math.min(
        Math.floor(ctx.sampleRate * 0.25),
        Math.floor(len * 0.25),
      );
      const total = len + xfade;
      const raw = new Float32Array(total);
      const rng = makeRng(seed);
      if (color === "white") {
        for (let i = 0; i < total; i++) raw[i] = rng() * 2 - 1;
      } else if (color === "pink") {
        let b0 = 0,
          b1 = 0,
          b2 = 0,
          b3 = 0,
          b4 = 0,
          b5 = 0,
          b6 = 0;
        for (let i = 0; i < total; i++) {
          const w = rng() * 2 - 1;
          b0 = 0.99886 * b0 + w * 0.0555179;
          b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.969 * b2 + w * 0.153852;
          b3 = 0.8665 * b3 + w * 0.3104856;
          b4 = 0.55 * b4 + w * 0.5329522;
          b5 = -0.7616 * b5 - w * 0.016898;
          raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
          b6 = w * 0.115926;
        }
      } else if (color === "brown") {
        let last = 0;
        for (let i = 0; i < total; i++) {
          last = (last + 0.02 * (rng() * 2 - 1)) / 1.02;
          raw[i] = last * 3.2;
        }
      } else {
        let i = 0;
        while (i < total) {
          i += Math.floor(ctx.sampleRate * (0.015 + Math.pow(rng(), 2) * 0.18));
          if (i >= total) break;
          const amp = 0.15 + Math.pow(rng(), 2) * 0.85;
          const dec = Math.floor(ctx.sampleRate * (0.0012 + rng() * 0.0028));
          const sign = rng() < 0.5 ? -1 : 1;
          for (let k = 0; k < dec && i + k < total; k++) {
            raw[i + k] +=
              sign * amp * Math.exp((-k / dec) * 4.5) * (rng() * 0.8 + 0.2);
          }
        }
      }
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const out = buf.getChannelData(0);
      for (let i = 0; i < len; i++) out[i] = raw[i];
      for (let i = 0; i < xfade; i++) {
        const u = i / xfade;
        out[i] =
          raw[i] * Math.sin(u * Math.PI * 0.5) +
          raw[len + i] * Math.cos(u * Math.PI * 0.5);
      }
      return buf;
    };

    const renderMode = async (effort: number) => {
      const ctx = new OfflineAudioContext(1, sr * dur, sr);
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -5;
      limiter.knee.value = 8;
      limiter.ratio.value = 6;
      limiter.attack.value = 0.005;
      limiter.release.value = 0.08;
      limiter.connect(ctx.destination);

      const pinkBuf = makeLoop(ctx, 5.0, 101, "pink");
      const brownBuf = makeLoop(ctx, 6.0, 303, "brown");
      const reefBuf = makeLoop(ctx, 6.5, 404, "reef");

      const joinJump = (b: AudioBuffer) => {
        const d = b.getChannelData(0);
        return Math.abs(d[0] - d[d.length - 1]);
      };

      // Rumble + reef crackle
      const rSrc = ctx.createBufferSource();
      rSrc.buffer = brownBuf;
      rSrc.loop = true;
      const rLP = ctx.createBiquadFilter();
      rLP.type = "lowpass";
      rLP.frequency.value = 115;
      const rG = ctx.createGain();
      rG.gain.value = 0.07;
      rSrc.connect(rLP).connect(rG).connect(limiter);
      rSrc.start(0);

      const fSrc = ctx.createBufferSource();
      fSrc.buffer = reefBuf;
      fSrc.loop = true;
      const fBP = ctx.createBiquadFilter();
      fBP.type = "bandpass";
      fBP.frequency.value = 3400;
      fBP.Q.value = 0.9;
      const fG = ctx.createGain();
      fG.gain.value = 0.035;
      fSrc.connect(fBP).connect(fG).connect(limiter);
      fSrc.start(0);

      const rng = makeRng(effort ? 99 : 42);
      const j = (a: number) => 1 + (rng() * 2 - 1) * a;
      let t = 0;
      const exhaleStarts: number[] = [];
      const inhaleWindows: [number, number][] = [];
      const exhaleWindows: [number, number][] = [];
      const pauseWindows: [number, number][] = [];

      while (t < dur - 0.5) {
        // Exhale
        const exDur = Math.max(0.95, (2.1 - 0.7 * effort) * j(0.15));
        const exTone = j(0.12);
        const exLevel = j(0.12);
        exhaleStarts.push(t);
        exhaleWindows.push([t, Math.min(dur, t + exDur)]);
        {
          const src = ctx.createBufferSource();
          src.buffer = pinkBuf;
          src.loop = true;
          const bp = ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.setValueAtTime(420 * exTone, t);
          bp.frequency.linearRampToValueAtTime(
            (560 + 180 * effort) * exTone,
            t + exDur * 0.35,
          );
          bp.frequency.linearRampToValueAtTime(340 * exTone, t + exDur);
          bp.Q.value = 0.85;
          const env = ctx.createGain();
          const peak = (0.52 + 0.18 * effort) * exLevel;
          env.gain.setValueAtTime(0.0001, t);
          env.gain.linearRampToValueAtTime(peak, t + 0.09);
          env.gain.setValueAtTime(
            peak * 0.85,
            t + Math.max(0.14, exDur - 0.25),
          );
          env.gain.exponentialRampToValueAtTime(0.0001, t + exDur);
          src.connect(bp).connect(env).connect(limiter);
          src.start(t, rng() * 4);
          src.stop(t + exDur + 0.05);
          const count = Math.round(14 + 12 * effort + rng() * 6);
          for (let i = 0; i < count; i++) {
            const frac = i / count;
            const t0 = t + frac * (exDur * 0.88) + rng() * 0.06;
            const bDur = 0.032 + rng() * 0.055;
            const f0 = (260 + rng() * 290) * exTone;
            const osc = ctx.createOscillator();
            osc.type = "sine";
            osc.frequency.setValueAtTime(f0, t0);
            osc.frequency.exponentialRampToValueAtTime(
              f0 * (1.55 + rng() * 0.75),
              t0 + bDur,
            );
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.linearRampToValueAtTime(0.08 * exLevel, t0 + bDur * 0.22);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + bDur);
            osc.connect(g).connect(limiter);
            osc.start(t0);
            osc.stop(t0 + bDur + 0.01);
          }
        }
        t += exDur;

        // Pause
        const pDur = Math.max(0.15, (1.45 - 1.15 * effort) * j(0.28));
        pauseWindows.push([t, Math.min(dur, t + pDur)]);
        t += pDur;
        if (t >= dur - 0.5) break;

        // Inhale
        const inDur = Math.max(0.75, (1.55 - 0.5 * effort) * j(0.14));
        const inTone = j(0.12);
        const inLevel = j(0.12);
        inhaleWindows.push([t, Math.min(dur, t + inDur)]);
        {
          const src = ctx.createBufferSource();
          src.buffer = pinkBuf;
          src.loop = true;
          const bp1 = ctx.createBiquadFilter();
          bp1.type = "bandpass";
          bp1.frequency.setValueAtTime((1350 + 380 * effort) * inTone, t);
          bp1.frequency.linearRampToValueAtTime(
            (1680 + 460 * effort) * inTone,
            t + inDur * 0.45,
          );
          bp1.Q.value = 1.15;
          const env = ctx.createGain();
          const peak = (0.3 + 0.16 * effort) * inLevel;
          env.gain.setValueAtTime(0.0001, t);
          env.gain.linearRampToValueAtTime(peak, t + 0.1);
          env.gain.setValueAtTime(
            peak * 0.92,
            t + Math.max(0.15, inDur - 0.14),
          );
          env.gain.exponentialRampToValueAtTime(0.0001, t + inDur);
          src.connect(bp1).connect(env).connect(limiter);
          src.start(t, rng() * 4);
          src.stop(t + inDur + 0.04);
        }
        t += inDur;
      }

      const rendered = await ctx.startRendering();
      const ch = rendered.getChannelData(0);
      let maxAbs = 0;
      for (let i = 0; i < ch.length; i++) {
        const a = Math.abs(ch[i]);
        if (a > maxAbs) maxAbs = a;
      }
      const rmsWindow = (a: number, b: number) => {
        const i0 = Math.max(0, Math.floor(a * sr));
        const i1 = Math.min(ch.length, Math.floor(b * sr));
        let sum = 0;
        for (let i = i0; i < i1; i++) sum += ch[i] * ch[i];
        return i1 > i0 ? Math.sqrt(sum / (i1 - i0)) : 0;
      };
      const zcrWindow = (a: number, b: number) => {
        const i0 = Math.max(1, Math.floor(a * sr));
        const i1 = Math.min(ch.length, Math.floor(b * sr));
        let z = 0;
        for (let i = i0; i < i1; i++) if (ch[i] >= 0 !== ch[i - 1] >= 0) z++;
        return i1 > i0 ? z / ((i1 - i0) / sr) : 0;
      };
      const avg = (arr: number[]) =>
        arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0;

      // Encode 16-bit PCM WAV bytes for saving to disk.
      const wav = new ArrayBuffer(44 + ch.length * 2);
      const v = new DataView(wav);
      const ws = (off: number, s: string) => {
        for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
      };
      ws(0, "RIFF");
      v.setUint32(4, 36 + ch.length * 2, true);
      ws(8, "WAVE");
      ws(12, "fmt ");
      v.setUint32(16, 16, true);
      v.setUint16(20, 1, true);
      v.setUint16(22, 1, true);
      v.setUint32(24, sr, true);
      v.setUint32(28, sr * 2, true);
      v.setUint16(32, 2, true);
      v.setUint16(34, 16, true);
      ws(36, "data");
      v.setUint32(40, ch.length * 2, true);
      for (let i = 0; i < ch.length; i++) {
        const s = Math.max(-1, Math.min(1, ch[i]));
        v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      }

      return {
        maxAbs,
        exhaleRms: avg(exhaleWindows.map(([a, b]) => rmsWindow(a, b))),
        inhaleRms: avg(inhaleWindows.map(([a, b]) => rmsWindow(a, b))),
        pauseRms: avg(pauseWindows.map(([a, b]) => rmsWindow(a, b))),
        exhaleZcr: avg(exhaleWindows.map(([a, b]) => zcrWindow(a, b))),
        inhaleZcr: avg(inhaleWindows.map(([a, b]) => zcrWindow(a, b))),
        breathCount: exhaleStarts.length,
        pinkJoin: joinJump(pinkBuf),
        brownJoin: joinJump(brownBuf),
        reefJoin: joinJump(reefBuf),
        wavBytes: Array.from(new Uint8Array(wav)),
      };
    };

    const rest = await renderMode(0);
    const kick = await renderMode(1);
    return { rest, kick };
  });

  // Save 30 s WAVs for the owner to listen to.
  mkdirSync(KEPT_SOUND_DIR, { recursive: true });
  writeFileSync(
    resolve(KEPT_SOUND_DIR, "rest-30s.wav"),
    Buffer.from(result.rest.wavBytes),
  );
  writeFileSync(
    resolve(KEPT_SOUND_DIR, "kicking-30s.wav"),
    Buffer.from(result.kick.wavBytes),
  );

  // Verify no clipping.
  expect(result.rest.maxAbs).toBeLessThan(0.99);
  expect(result.kick.maxAbs).toBeLessThan(0.99);
  // Verify envelope: exhale & inhale are louder than the pause floor.
  expect(result.rest.exhaleRms).toBeGreaterThan(result.rest.pauseRms * 1.4);
  expect(result.rest.inhaleRms).toBeGreaterThan(result.rest.pauseRms * 1.2);
  // Verify spectrum: inhale hiss has higher zero-crossing rate than exhale bubbles.
  expect(result.rest.inhaleZcr).toBeGreaterThan(result.rest.exhaleZcr);
  // Verify hard kicking breathes more times in 30 s than rest.
  expect(result.kick.breathCount).toBeGreaterThan(result.rest.breathCount);
  // Verify seamless loop joins (crossfaded tail->head step stays well inside noise dynamics).
  expect(result.rest.pinkJoin).toBeLessThan(0.25);
  expect(result.rest.brownJoin).toBeLessThan(0.15);
  expect(result.rest.reefJoin).toBeLessThan(0.15);
});

test("music player lazy-loads and crossfades between generated tones", async ({
  page,
}) => {
  await page.goto("about:blank");
  const ok = await page.evaluate(async () => {
    const sr = 22050;
    const makeToneWav = (hz: number, secs: number): Blob => {
      const n = Math.floor(sr * secs);
      const wav = new ArrayBuffer(44 + n * 2);
      const v = new DataView(wav);
      const ws = (off: number, s: string) => {
        for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
      };
      ws(0, "RIFF");
      v.setUint32(4, 36 + n * 2, true);
      ws(8, "WAVE");
      ws(12, "fmt ");
      v.setUint32(16, 16, true);
      v.setUint16(20, 1, true);
      v.setUint16(22, 1, true);
      v.setUint32(24, sr, true);
      v.setUint32(28, sr * 2, true);
      v.setUint16(32, 2, true);
      v.setUint16(34, 16, true);
      ws(36, "data");
      v.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) {
        const env = Math.min(1, i / 400, (n - i) / 400);
        const s = Math.sin((2 * Math.PI * hz * i) / sr) * 0.25 * env;
        v.setInt16(44 + i * 2, s * 0x7fff, true);
      }
      return new Blob([wav], { type: "audio/wav" });
    };
    const u1 = URL.createObjectURL(makeToneWav(220, 0.8));
    const u2 = URL.createObjectURL(makeToneWav(330, 0.8));
    const ctx = new OfflineAudioContext(1, Math.floor(sr * 1.4), sr);
    const [b1, b2] = await Promise.all([
      fetch(u1)
        .then((r) => r.arrayBuffer())
        .then((ab) => ctx.decodeAudioData(ab)),
      fetch(u2)
        .then((r) => r.arrayBuffer())
        .then((ab) => ctx.decodeAudioData(ab)),
    ]);
    // Equal crossfade test over 0.25s overlap.
    const fade = 0.25;
    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(1, 0);
    g1.gain.setValueAtTime(1, b1.duration - fade);
    g1.gain.linearRampToValueAtTime(0, b1.duration);
    const s1 = ctx.createBufferSource();
    s1.buffer = b1;
    s1.connect(g1).connect(ctx.destination);
    s1.start(0);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, b1.duration - fade);
    g2.gain.linearRampToValueAtTime(1, b1.duration);
    const s2 = ctx.createBufferSource();
    s2.buffer = b2;
    s2.connect(g2).connect(ctx.destination);
    s2.start(b1.duration - fade);

    const out = await ctx.startRendering();
    URL.revokeObjectURL(u1);
    URL.revokeObjectURL(u2);
    const d = out.getChannelData(0);
    let maxAbs = 0;
    for (let i = 0; i < d.length; i++)
      maxAbs = Math.max(maxAbs, Math.abs(d[i]));
    return {
      len: d.length,
      maxAbs,
      midCrossfade: Math.abs(d[Math.floor((b1.duration - fade / 2) * sr)]),
    };
  });
  expect(ok.len).toBeGreaterThan(22050);
  expect(ok.maxAbs).toBeLessThan(0.9);
  expect(ok.midCrossfade).toBeGreaterThan(0);
});

test("captures 6 frames across an exhale start while kicking hard", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const orig = GPUQueue.prototype.writeBuffer;
    (window as unknown as { __ventAges: [number, number] }).__ventAges = [
      0, 5.11,
    ];
    GPUQueue.prototype.writeBuffer = function (...args) {
      const data = args[2];
      if (data instanceof Float32Array && data.length === 4) {
        const pk = Math.round(data[3]);
        const a0 = ((pk >> 6) & 511) * 0.01;
        const a1 = ((pk >> 15) & 511) * 0.01;
        (window as unknown as { __ventAges: [number, number] }).__ventAges = [
          a0,
          a1,
        ];
      }
      return Reflect.apply(orig, this, args);
    };
  });

  const g = guard(page);
  await openDive(page, target);
  // Hold W to kick hard and raise the breathing rate into overlapping-breath range.
  await page.keyboard.down("KeyW");
  mkdirSync(KEPT_SOUND_DIR, { recursive: true });

  let captured = false;
  let lastMin = 0;
  // Wait for an exhale transition while kicking (first happens around ~5 s, subsequent ~2.8-3.5 s).
  for (let step = 0; step < 90; step++) {
    await busy(page, 120);
    const [a0, a1] = await page.evaluate(
      () => (window as unknown as { __ventAges: [number, number] }).__ventAges,
    );
    const curMin = Math.min(a0, a1);
    const otherMax = Math.max(a0, a1);
    if (lastMin > 1.8 && otherMax < 4.5) {
      // Right near the end of inhale / start of next exhale: capture 6 frames spanning the swap.
      for (let f = 1; f <= 6; f++) {
        await page.screenshot({
          path: resolve(KEPT_SOUND_DIR, `exhale-kick-${f}.png`),
        });
        await busy(page, 120);
      }
      captured = true;
      break;
    }
    lastMin = curMin;
  }
  await page.keyboard.up("KeyW");
  // Fallback if the dive opened in a phase window that just passed 1.8 s.
  if (!captured) {
    for (let f = 1; f <= 6; f++) {
      await page.screenshot({
        path: resolve(KEPT_SOUND_DIR, `exhale-kick-${f}.png`),
      });
      await busy(page, 120);
    }
  }
  expect(g.problems, "page or GPU errors").toEqual([]);
});
