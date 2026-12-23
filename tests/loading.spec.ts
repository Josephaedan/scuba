// How a dive loads: what is compiled where and when, and what is left if compiling is cut short or fails.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { DiveBundle } from "../src/species/bundle";
import { entryJson } from "./entries";
import { guard, openDive, target } from "./helpers";
import { held, installProbes, NOTHING } from "./probes";

declare global {
  interface Window {
    /** What was asked of the device, in order. */
    __asked: string[];
  }
}

/** Richelieu Rock with every species it lists. */
const site = JSON.parse(
  readFileSync(
    resolve(import.meta.dirname, "../sites/richelieu-rock.json"),
    "utf8",
  ),
) as { species: { id: string; family?: string }[] };
const rock: DiveBundle = {
  site,
  // a few species wear their family's look, and have no entry
  entries: site.species.flatMap((s) => (s.family ? [] : [entryJson(s.id)])),
};

// The wreck's ground is drawn by another terrain shader, with the hull's coordinates beside its vertices.
for (const [name, url] of [
  ["Richelieu Rock", target],
  ["the Liberty", `${target.split("?")[0]}?site=usat-liberty`],
]) {
  test(`every large pipeline compiles off the graphics thread, the skins first: ${name}`, async ({
    page,
  }) => {
    const g = guard(page);
    await page.addInitScript(() => {
      window.__asked = [];
      const device = GPUDevice.prototype as unknown as Record<
        string,
        (d: never) => unknown
      >;
      for (const name of [
        "createRenderPipeline",
        "createComputePipeline",
        "createRenderPipelineAsync",
        "createComputePipelineAsync",
      ]) {
        const make = device[name];
        device[name] = function (
          this: GPUDevice,
          d: GPURenderPipelineDescriptor & GPUComputePipelineDescriptor,
        ) {
          const module = (d.compute ?? d.vertex).module;
          window.__asked.push(`${name} ${module.label}`);
          return make.call(this, d as never);
        };
      }
      const buffer = GPUDevice.prototype.createBuffer;
      GPUDevice.prototype.createBuffer = function (d) {
        // the first vertex buffer is the reef's
        if (d.usage & 0x20) window.__asked.push("vertices");
        return buffer.call(this, d);
      };
    });
    await openDive(page, url);
    const asked = await page.evaluate(() => window.__asked);

    // Only the two tiny painters of the coral textures are made in place.
    const inPlace = asked.filter((a) => /^create\w+Pipeline /.test(a));
    expect([...new Set(inPlace)].sort()).toEqual([
      "createRenderPipeline coral mips",
      "createRenderPipeline coral paint",
    ]);

    // The ground's and both coral pipelines are among those compiled off the graphics thread.
    expect(asked).toContain("createRenderPipelineAsync terrain");
    expect(asked).toContain("createRenderPipelineAsync soft coral");
    expect(asked).toContain("createRenderPipelineAsync reef growth");

    // The longest compile starts before the reef is built, so that the two run side by side.
    const skins = asked.indexOf("createComputePipelineAsync skins");
    expect(skins).toBeGreaterThanOrEqual(0);
    expect(skins).toBeLessThan(asked.indexOf("vertices"));
    expect(g.problems, "page or GPU errors").toEqual([]);
  });
}

test("a compile that fails or is abandoned leaves nothing behind", async ({
  page,
}) => {
  const g = guard(page);
  await installProbes(page);
  await openDive(page);
  await page.evaluate(() => window.__demo!.dive!.close());

  // One scene or coral pipeline is refused: load() says why.
  for (const label of ["fish", "soft coral", "reef growth"]) {
    const failed = await page.evaluate(
      async ({ bundle, label }) => {
        const real = GPUDevice.prototype.createRenderPipelineAsync;
        GPUDevice.prototype.createRenderPipelineAsync = function (d) {
          return d.label === label
            ? Promise.reject(new Error("no " + label + " pipeline"))
            : real.call(this, d);
        };
        const dive = window.__demo!.createDive(
          document.getElementById("dive")!,
        );
        const out = await dive.load(bundle).then(
          () => "loaded",
          (e: { code: string; message: string }) => `${e.code}: ${e.message}`,
        );
        GPUDevice.prototype.createRenderPipelineAsync = real;
        dive.close();
        return out;
      },
      { bundle: rock, label },
    );
    expect(failed).toBe(`failed: no ${label} pipeline`);
    expect(await held(page)).toEqual(NOTHING);
  }

  // The build fails after the compiles have started, and then they fail too, with nobody waiting for them.
  const early = await page.evaluate(async (bundle) => {
    const real = GPUDevice.prototype.createRenderPipelineAsync;
    const matchMedia = window.matchMedia;
    GPUDevice.prototype.createRenderPipelineAsync = () =>
      Promise.reject(new Error("no pipelines"));
    window.matchMedia = () => {
      throw new Error("late failure");
    };
    const dive = window.__demo!.createDive(document.getElementById("dive")!);
    const out = await dive.load(bundle).then(
      () => "loaded",
      (e: Error) => e.message,
    );
    window.matchMedia = matchMedia;
    GPUDevice.prototype.createRenderPipelineAsync = real;
    await new Promise((r) => setTimeout(r, 300));
    dive.close();
    return out;
  }, rock);
  expect(early).toBe("late failure");
  expect(await held(page)).toEqual(NOTHING);

  // Closed, then loaded again, while the pipelines are still compiling and then fail.
  const abandoned = await page.evaluate(async (bundle) => {
    const real = GPUDevice.prototype.createRenderPipelineAsync;
    let fail = () => {};
    const held = new Promise<never>(
      (_, reject) => (fail = () => reject(new Error("too late"))),
    );
    held.catch(() => {});
    GPUDevice.prototype.createRenderPipelineAsync = () => held;
    const element = document.getElementById("dive")!;
    const dive = window.__demo!.createDive(element);
    const built = async () => {
      while (!window.__surfaces) await new Promise((r) => setTimeout(r, 20));
    };
    const first = dive.load(bundle);
    await built();
    const second = dive.load(bundle);
    await built();
    dive.close();
    fail();
    const results = await Promise.all([first, second]);
    await new Promise((r) => setTimeout(r, 300));
    GPUDevice.prototype.createRenderPipelineAsync = real;
    return { results, children: element.childElementCount };
  }, rock);
  expect(abandoned).toEqual({ results: [null, null], children: 0 });
  expect(await held(page)).toEqual(NOTHING);
  // An unhandled rejection would be among these.
  // The failures the page was meant to report are all it says.
  expect(
    g.problems.filter(
      (p) =>
        !/^console\.error: Could not start: (no (fish|soft coral|reef growth) pipeline|late failure)$/.test(
          p,
        ),
    ),
  ).toEqual([]);
});
