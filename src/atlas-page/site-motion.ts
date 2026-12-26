// The slow life of a dive site's map: soft light, now and then the faint shadow of an animal recorded
// there passing over open water, and one pulse where the dive starts. Drawn on one small canvas between
// the seabed and what is written on the chart; its softness comes from being shown larger than drawn.
import {
  CLEAR,
  PALETTE,
  prepareReef,
  type AtlasSiteDetail,
} from "../atlas/index";
import { animate, lightPatches, school, sheet, type Pen } from "./sea-motion";

const W = 1440;
const H = 650;
/** Canvas pixels across: everything on it is soft, so this is plenty even on a very wide screen. */
const WIDEST = 720;
/** Seconds one shadow takes to cross, and from one crossing to the next. */
const PASS = 28;
const EVERY = 42;
/** Seconds for the pulse at the start to spread and go, and then to the next one. */
const PULSE = 6;

/** Seen from above, heading east, as the other animals of the chart's sea are. */
type Animal = (g: Pen, t: number) => void;

function turtle(g: Pen, t: number): void {
  const stroke = Math.sin(t * 1.3) * 0.28;
  g.beginPath();
  g.ellipse(0, 0, 33, 26, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(42, 0, 12, 9, 0, 0, Math.PI * 2);
  g.fill();
  for (const side of [-1, 1]) {
    // the long front flippers beat together, swept back
    g.save();
    g.translate(18, side * 19);
    g.rotate(side * stroke);
    g.beginPath();
    g.moveTo(9, -side * 4);
    g.bezierCurveTo(13, side * 16, -8, side * 29, -40, side * 32);
    g.quadraticCurveTo(-20, side * 17, -12, side * 2);
    g.fill();
    g.restore();
    g.beginPath();
    g.ellipse(-31, side * 19, 13, 6, -side * 0.7, 0, Math.PI * 2);
    g.fill();
  }
}

/** One scalloped hammerhead: the broad notched head, slim body and long upper tail. */
function hammerhead(g: Pen, t: number): void {
  const beat = Math.sin(t * 2.4) * 6;
  g.beginPath();
  g.moveTo(52, -20);
  g.quadraticCurveTo(58, -10, 54, 0); // the notch at the middle of the head
  g.quadraticCurveTo(58, 10, 52, 20);
  g.lineTo(43, 19);
  g.quadraticCurveTo(45, 8, 35, 7);
  g.quadraticCurveTo(24, 9, 18, 9);
  g.lineTo(-2, 30);
  g.quadraticCurveTo(2, 14, -2, 8);
  g.quadraticCurveTo(-30, 5, -48, beat * 0.6 + 2);
  g.lineTo(-74, 12 + beat);
  g.quadraticCurveTo(-62, beat, -58, beat - 2);
  g.lineTo(-68, beat - 9);
  g.lineTo(-48, beat * 0.6 - 2);
  g.quadraticCurveTo(-30, -5, -2, -8);
  g.quadraticCurveTo(2, -14, -2, -30);
  g.lineTo(18, -9);
  g.quadraticCurveTo(24, -9, 35, -7);
  g.quadraticCurveTo(45, -8, 43, -19);
  g.fill();
}

/** A few of them, as they are met at Darwin's Arch. */
function hammerheads(g: Pen, t: number): void {
  for (const [x, y, size] of [
    [20, -8, 1],
    [-95, 42, 0.8],
    [-70, -55, 0.65],
  ]) {
    g.save();
    g.translate(x, y + 4 * Math.sin(t * 0.6 + x));
    g.scale(size, size);
    hammerhead(g, t + x);
    g.restore();
  }
}

function dolphin(g: Pen, t: number): void {
  const beat = Math.sin(t * 2.6) * 5;
  g.beginPath();
  g.moveTo(66, 0);
  g.quadraticCurveTo(52, -3, 45, -7);
  g.bezierCurveTo(25, -17, -5, -13, -48, beat * 0.5 - 3);
  g.quadraticCurveTo(-58, beat - 6, -70, beat - 17);
  g.quadraticCurveTo(-64, beat - 3, -61, beat);
  g.quadraticCurveTo(-64, beat + 3, -70, beat + 17);
  g.quadraticCurveTo(-58, beat + 6, -48, beat * 0.5 + 3);
  g.bezierCurveTo(-5, 13, 25, 17, 45, 7);
  g.quadraticCurveTo(52, 3, 66, 0);
  g.fill();
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(24, side * 11);
    g.quadraticCurveTo(14, side * 30, -2, side * 32);
    g.quadraticCurveTo(10, side * 20, 8, side * 11);
    g.fill();
  }
}

/** A spotted eagle ray: pointed swept wings, a blunt snout and a whip of a tail. */
function ray(g: Pen, t: number): void {
  const wing = Math.sin(t * 1.6) * 0.18 + 0.92;
  g.beginPath();
  g.moveTo(34, 0);
  g.quadraticCurveTo(33, -9, 20, -10);
  g.quadraticCurveTo(4, -22, -22, -58 * wing);
  g.quadraticCurveTo(-15, -24 * wing, -26, -6);
  g.quadraticCurveTo(-34, -2, -105, Math.sin(t * 1.2) * 5);
  g.quadraticCurveTo(-34, 2, -26, 6);
  g.quadraticCurveTo(-15, 24 * wing, -22, 58 * wing);
  g.quadraticCurveTo(4, 22, 20, 10);
  g.quadraticCurveTo(33, 9, 34, 0);
  g.fill();
}

function seal(g: Pen, t: number): void {
  const sway = Math.sin(t * 2.1) * 6;
  g.beginPath();
  g.moveTo(52, 0);
  g.bezierCurveTo(52, -10, 40, -11, 33, -9);
  g.bezierCurveTo(12, -20, -22, -14, -48, sway * 0.6 - 3);
  g.lineTo(-68, sway - 10);
  g.quadraticCurveTo(-60, sway, -68, sway + 10);
  g.lineTo(-48, sway * 0.6 + 3);
  g.bezierCurveTo(-22, 14, 12, 20, 33, 9);
  g.bezierCurveTo(40, 11, 52, 10, 52, 0);
  g.fill();
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(14, side * 13);
    g.quadraticCurveTo(6, side * 27, -8, side * 27);
    g.quadraticCurveTo(0, side * 18, 0, side * 13);
    g.fill();
  }
}

const ANIMALS = {
  turtle,
  hammerhead: hammerheads,
  dolphin,
  ray,
  seal,
  school: ((g, t) => school(g, t * 0.6)) as Animal,
};

/**
 * Whose shadow passes at each site, with the record behind it. Elsewhere nothing big enough is recorded
 * to draw by name, so a small school of fish goes by.
 */
const SHADOWS: Record<string, keyof typeof ANIMALS> = {
  // Turtles are reported around the wreck (sites/usat-liberty.json: green-turtle, hawksbill-turtle).
  "usat-liberty": "turtle",
  // Sphyrna lewini, in 2 of 6 Reef Life Survey surveys within 2 km.
  "darwin-arch": "hammerhead",
  // Tursiops aduncus, one record at the wreck.
  "ss-thistlegorm": "dolphin",
  // Aetobatus ocellatus, 8 records.
  "ss-yongala": "ray",
  // Phoca vitulina, 205 records.
  "whalers-cove": "seal",
};

interface View {
  s: number;
  u0: number;
  v0: number;
}

/** Draws the wreck or rock in soft-edged cells of the chart, to keep the shadows off it. */
function structure(
  { topo }: AtlasSiteDetail,
  { s, u0, v0 }: View,
): ((g: Pen) => void) | undefined {
  const rise = topo.wreckless && topo.floor ? prepareReef(topo).rise : null;
  if (topo.wreckless && !rise) return;
  const [canvas, g] = sheet(topo.w, topo.h);
  const cells = g.createImageData(topo.w, topo.h);
  for (let k = 0; k < topo.w * topo.h; k++)
    if (rise ? rise[k] > CLEAR : topo.mat[k] >= 3) cells.data[4 * k + 3] = 255;
  g.putImageData(cells, 0, 0);
  const x = (topo.x0 - topo.step / 2 - u0) * s,
    y = (topo.z0 - topo.step / 2 - v0) * s;
  return (g) =>
    g.drawImage(canvas, x, y, topo.w * topo.step * s, topo.h * topo.step * s);
}

/** How far a shadow goes in one crossing, in chart units. */
const RUN = 640;

type Lane = readonly [x: number, y: number];

/**
 * The middles of the two crossings with the most open water, between the title and the foot of the chart.
 */
function lanes(cover?: (g: Pen) => void): readonly [Lane, Lane] {
  if (!cover)
    return [
      [620, 300],
      [820, 430],
    ];
  const [, g] = sheet(W / 10, H / 10);
  g.scale(0.1, 0.1);
  cover(g);
  const alpha = g.getImageData(0, 0, W / 10, H / 10).data;
  const open: { at: Lane; covered: number }[] = [];
  for (let y = 250; y <= 510; y += 20)
    for (let x = 380; x <= 1060; x += 40) {
      let covered = 0;
      for (let row = y / 10 - 5; row < y / 10 + 5; row++)
        for (let k = (x - RUN / 2) / 10; k < (x + RUN / 2) / 10; k++)
          covered += alpha[4 * (row * (W / 10) + k) + 3];
      open.push({ at: [x, y], covered });
    }
  open.sort((a, b) => a.covered - b.covered);
  const [x, y] = open[0].at;
  const other = open.find(
    ({ at }) => Math.abs(at[0] - x) >= 400 || Math.abs(at[1] - y) >= 120,
  )!;
  return [open[0].at, other.at];
}

/** Starts the water of a site's map; `start` is where the dive begins, in chart units. */
export function startSiteSea(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  detail: AtlasSiteDetail,
  view: View,
  start: readonly [number, number],
): void {
  const who = SHADOWS[detail.id] ?? "school";
  canvas.dataset.life = who;
  const prepare = () => {
    const light = lightPatches([
      [240, 430, 360],
      [700, 200, 320],
      [930, 500, 380],
      [1280, 290, 330],
    ]);
    const cover = structure(detail, view);
    const paths = lanes(cover);
    // The shadow has its own sheet, so that the wreck or rock can be cut out of it and nothing else.
    const [shade, pen] = sheet(W / 2, H / 2);
    const size = who === "school" ? 1.7 : 1.25;

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    // Dark water swallows a shadow, so it has to be a little stronger there to be seen at all.
    const strength = stage.parentElement?.classList.contains("deep")
      ? 0.34
      : 0.2;

    return (g: Pen, t: number) => {
      g.clearRect(0, 0, W, H);
      // The time of day is the chart's own tint over all of this, and less of it at night (atlas.css).
      light(g, t, 0.12);

      // The first one is already under way when the page opens.
      const since = t + 2,
        pass = Math.floor(since / EVERY),
        f = (since - pass * EVERY) / PASS;
      if (f < 1) {
        const way = pass % 2 ? -1 : 1;
        pen.setTransform(0.5, 0, 0, 0.5, 0, 0);
        pen.clearRect(0, 0, W, H);
        pen.save();
        const [x, y] = paths[pass % 2];
        pen.translate(x + way * (f - 0.5) * RUN, y + 18 * Math.sin(t * 0.3));
        pen.scale(way * size, size);
        pen.filter = "blur(3px)";
        pen.fillStyle = PALETTE.ink;
        ANIMALS[who](pen, t);
        pen.restore();
        if (cover) {
          pen.globalCompositeOperation = "destination-out";
          cover(pen);
          pen.globalCompositeOperation = "source-over";
        }
        g.globalAlpha = strength * Math.min(1, f * 5, (1 - f) * 5);
        g.drawImage(shade, 0, 0, W, H);
      }

      const out = (t % PULSE) / (PULSE * 0.7);
      // A ring stopped half way out would only look like a mark on the chart.
      if (out < 1 && !calm.matches) {
        g.globalAlpha = 0.55 * Math.sin(Math.PI * out);
        g.strokeStyle = PALETTE.amber;
        g.lineWidth = 5;
        g.beginPath();
        g.arc(start[0], start[1], 13 + out * 30, 0, Math.PI * 2);
        g.stroke();
      }
      g.globalAlpha = 1;
    };
  };
  animate(stage, canvas, { width: W, height: H }, prepare, WIDEST);
}
