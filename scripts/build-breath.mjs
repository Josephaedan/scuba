// Cuts the breathing clips out of two CC0 recordings and writes src/sound/breath.mp3 and src/sound/clips.ts.
// The recordings are not in the repo. Download them first (freesound.org/s/634225 and /490661) as <id>.mp3.
// Usage: npm i --no-save @breezystack/lamejs && node scripts/build-breath.mjs <folder with the two files>
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("usage: build-breath.mjs <folder>");
const { Mp3Encoder } = await import(
  process.env.LAMEJS ?? "@breezystack/lamejs"
);
const RATE = 32000;
/** Silence between clips, so a decoder's own delay (up to 50 ms) never lets one clip into another. */
const GAP = 0.25;

// 634225 has the clean exhales, with the bubbles running out. 490661 has the clear hiss of the inhale.
// Seconds in the recording: start, end. `high` is a high-pass in Hz that takes out boat, water and handling noise.
const CUTS = [
  ["exhale", "634225", 0.95, 4.4, 90],
  ["exhale", "634225", 12.93, 16.9, 90],
  ["exhale", "634225", 42.9, 47.0, 90],
  ["exhale", "634225", 48.5, 52.2, 90],
  ["exhale", "634225", 85.7, 89.6, 90],
  ["inhale", "490661", 6.2, 7.85, 1300],
  ["inhale", "490661", 22.25, 23.75, 1300],
  ["inhale", "490661", 27.85, 29.2, 1300],
  ["inhale", "490661", 34.35, 35.75, 1300],
];

const files = Object.fromEntries(
  [...new Set(CUTS.map((c) => c[1]))].map((id) => [
    id,
    readFileSync(resolve(dir, `${id}.mp3`)).toString("base64"),
  ]),
);
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
const { pcm, clips } = await page.evaluate(
  async ({ files, CUTS, RATE, GAP }) => {
    const decoder = new OfflineAudioContext(1, 1, RATE);
    const source = {};
    for (const [id, data] of Object.entries(files))
      source[id] = await decoder.decodeAudioData(
        Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer,
      );
    const total = CUTS.reduce((t, c) => t + c[3] - c[2] + GAP, GAP);
    const out = new Float32Array(Math.ceil(total * RATE));
    const clips = [];
    let at = GAP;
    for (const [kind, id, from, to, high] of CUTS) {
      const secs = to - from;
      const ctx = new OfflineAudioContext(1, Math.ceil(secs * RATE), RATE);
      const src = ctx.createBufferSource();
      src.buffer = source[id];
      let node = src;
      for (const q of [0.54, 1.31]) {
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = high;
        hp.Q.value = 20 * Math.log10(q);
        node = node.connect(hp);
      }
      node.connect(ctx.destination);
      src.start(0, from, secs);
      const d = (await ctx.startRendering()).getChannelData(0);
      // Every clip equally loud in its loudest 0.4 s, and no peak over 0.9.
      const w = Math.floor(0.4 * RATE);
      let loud = 0,
        peak = 0;
      for (let i = 0; i + w < d.length; i += w >> 2) {
        let e = 0;
        for (let k = i; k < i + w; k++) e += d[k] * d[k];
        loud = Math.max(loud, Math.sqrt(e / w));
      }
      for (const v of d) peak = Math.max(peak, Math.abs(v));
      const gain = Math.min(0.17 / loud, 0.9 / peak);
      const start = Math.round(at * RATE),
        up = 0.03 * RATE,
        down = (kind === "exhale" ? 0.9 : 0.25) * RATE;
      for (let i = 0; i < d.length; i++) {
        const fade = Math.min(1, i / up, (d.length - i) / down);
        out[start + i] = d[i] * gain * Math.sin((fade * Math.PI) / 2) ** 2;
      }
      clips.push({ kind, at: +at.toFixed(3), secs: +secs.toFixed(3) });
      at += secs + GAP;
    }
    return { pcm: Array.from(out, (v) => Math.round(v * 32767)), clips };
  },
  { files, CUTS, RATE, GAP },
);
await browser.close();

const encoder = new Mp3Encoder(1, RATE, 80);
const parts = [];
const samples = Int16Array.from(pcm);
for (let i = 0; i < samples.length; i += 1152)
  parts.push(Buffer.from(encoder.encodeBuffer(samples.subarray(i, i + 1152))));
parts.push(Buffer.from(encoder.flush()));
const mp3 = Buffer.concat(parts);
const here = resolve(import.meta.dirname, "../src/sound");
writeFileSync(resolve(here, "breath.mp3"), mp3);
const list = (kind) =>
  clips
    .filter((c) => c.kind === kind)
    .map((c) => `  { at: ${c.at}, secs: ${c.secs} },\n`)
    .join("");
writeFileSync(
  resolve(here, "clips.ts"),
  `// Written by scripts/build-breath.mjs: where each breath lies in breath.mp3, in seconds.
// Exhales from freesound.org/s/634225 (sbvitug), inhales from freesound.org/s/490661 (davi-sh), both CC0 1.0.

export interface Clip {
  at: number;
  secs: number;
}

export const EXHALES: readonly Clip[] = [
${list("exhale")}];

export const INHALES: readonly Clip[] = [
${list("inhale")}];
`,
);
console.log(`breath.mp3 ${(mp3.length / 1024).toFixed(0)} KB`, clips);
