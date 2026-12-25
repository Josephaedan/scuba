// Swimming kinematics (stride-matched tail beats) and panicked escapes from the diver.
import { expect, test } from "@playwright/test";
import {
  DEFAULT_SHYNESS,
  DEFAULT_STRIDE,
  beatHz,
  beatOmega,
  createPanicState,
  panicParams,
  safeStep,
  shynessFor,
  strideFor,
  travelPerBeat,
  updatePanicState,
} from "../src/wildlife/motion";
import { namedStream } from "../src/maths/random";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isMacroFamily } from "../src/species/schema";

const root = join(import.meta.dirname, "..");

test("stride-matched beat keeps travel per beat constant across sizes and speeds", () => {
  for (const [family, stride] of Object.entries(DEFAULT_STRIDE)) {
    expect(stride, `${family} stride`).toBeGreaterThanOrEqual(0.45);
    expect(stride, `${family} stride`).toBeLessThanOrEqual(1.2);
    for (const size of [0.1, 0.5, 2.5, 9]) {
      for (const speed of [0.3, 1.0, 2.4]) {
        const hz = beatHz(speed, size, stride);
        expect(hz, `${family} calm cap`).toBeLessThanOrEqual(3.2);
        const omega = beatOmega(speed, size, stride);
        expect(omega).toBeCloseTo(2 * Math.PI * hz, 5);
        // Below the soft cap, travel per beat matches stride; above it, stride lengthens.
        const tpb = travelPerBeat(speed, size, omega);
        expect(tpb, `${family} min stride`).toBeGreaterThanOrEqual(
          stride * 0.99,
        );
        if (speed / (stride * size) < 0.8) {
          expect(tpb).toBeCloseTo(stride, 1);
        }
      }
    }
    // Small fish burst cap is higher than calm cap, still bounded at 5 Hz.
    expect(beatHz(2.0, 0.15, stride, 1)).toBeLessThanOrEqual(5.0);
    expect(beatHz(2.0, 0.15, stride, 1)).toBeGreaterThan(
      beatHz(2.0, 0.15, stride, 0),
    );
  }
});

test("every swimming species has a sensible stride and big animals beat calmly", () => {
  const dir = join(root, "species");
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  for (const file of files) {
    const entry = JSON.parse(readFileSync(join(dir, file), "utf8")) as {
      id: string;
      family: string;
      size: number;
      shyness?: number;
      behaviour: { movement: string; speed: number | [number, number] };
    };
    if (
      isMacroFamily(entry.family) ||
      entry.behaviour.movement === "rest" ||
      entry.behaviour.movement === "crawl"
    )
      continue;
    const speed = Array.isArray(entry.behaviour.speed)
      ? entry.behaviour.speed[1]
      : entry.behaviour.speed;
    if (speed <= 0) continue;
    const stride = strideFor(entry.family);
    const omega = beatOmega(speed, entry.size, stride);
    const tpb = travelPerBeat(speed, entry.size, omega);
    expect(tpb, entry.id).toBeGreaterThanOrEqual(stride * 0.99);
    if (speed / (stride * entry.size) < 1.2) {
      expect(tpb, entry.id).toBeCloseTo(stride, 1);
    }
    if (entry.size >= 2.5) {
      expect(
        beatHz(speed, entry.size, stride),
        `${entry.id} beats/s`,
      ).toBeLessThan(1.5);
    }
    const shy = shynessFor(entry.family, entry.shyness);
    expect(shy, `${entry.id} shyness`).toBeGreaterThanOrEqual(0);
    expect(shy, `${entry.id} shyness`).toBeLessThanOrEqual(1);
  }
});

test("bold and slow animals never panic", () => {
  for (const family of [
    "whale-shark",
    "manta",
    "turtle",
    "anglerfish",
    "scorpionfish",
  ]) {
    expect(DEFAULT_SHYNESS[family as keyof typeof DEFAULT_SHYNESS]).toBe(0);
    const pp = panicParams(shynessFor(family), 4);
    expect(pp.canPanic, family).toBe(false);
    expect(pp.burstMul, family).toBe(1);
    const st = createPanicState();
    const rng = namedStream(`bold:${family}`);
    expect(
      updatePanicState(st, 0.05, 0.8, 3.0, shynessFor(family), 4, rng),
    ).toBe(0);
  }
});

test("hovering 3 m from a shy reef fish gives no alarm; rushing triggers panic and calms within 10 s", () => {
  const st = createPanicState();
  const rng = namedStream("fusilier:hover-test");
  const shy = shynessFor("fusilier");
  // Hovering 3 m away for 20 seconds (closingSpeed = 0)
  for (let i = 0; i < 400; i++) {
    expect(updatePanicState(st, 0.05, 3.0, 0, shy, 0.25, rng)).toBe(0);
  }
  // Rushing at 1.8 m/s from 3 m triggers panic immediately
  const peak = updatePanicState(st, 0.05, 3.0, 1.8, shy, 0.25, rng);
  expect(peak).toBeGreaterThan(0.5);
  // Stop moving (closingSpeed = 0) and stay 3 m away: calm within ~10 s (200 * 0.05 s)
  for (let i = 0; i < 200; i++) {
    updatePanicState(st, 0.05, 3.0, 0, shy, 0.25, rng);
  }
  expect(st.alarm).toBeLessThan(0.05);
});

test("shy animals panic, hit burst speed, turn deterministically and calm down", () => {
  const run = () => {
    const st = createPanicState();
    const rng = namedStream("hammerhead:panic-test");
    const shy = shynessFor("hammerhead");
    const samples: { alarm: number; bias: number }[] = [];
    // Diver rushes in close
    for (let i = 0; i < 20; i++) {
      updatePanicState(st, 0.05, 2.0, 2.5, shy, 2.5, rng);
      samples.push({ alarm: st.alarm, bias: st.turnBias });
    }
    const peak = Math.max(...samples.map((s) => s.alarm));
    // Diver is now far away: animal calms down
    for (let i = 0; i < 240; i++) {
      updatePanicState(st, 0.05, 30.0, 0, shy, 2.5, rng);
    }
    return { samples, peak, end: st.alarm };
  };
  const a = run();
  const b = run();
  expect(a.peak).toBeGreaterThan(0.8);
  expect(a.end).toBeLessThan(0.05);
  expect(a.samples).toEqual(b.samples);
  const pp = panicParams(shynessFor("hammerhead"), 2.5);
  expect(pp.burstMul).toBeGreaterThan(1.8);
  // Erratic turns differ across frames
  expect(new Set(a.samples.map((s) => s.bias)).size).toBeGreaterThan(1);
});

test("safeStep stops before a thin wall even at burst speed", () => {
  // Thin vertical wall at x = 0.5 of half-thickness 0.05 m
  const wall = (p: number[]) => Math.abs(p[0] - 0.5) - 0.05;
  const end = safeStep([0, -10, 0], [1, 0, 0], 1.5, 0.15, wall, 0.12);
  expect(end[0]).toBeLessThan(0.5);
  expect(wall(end)).toBeGreaterThan(0.1);
});
