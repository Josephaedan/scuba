// The slow life of the world chart's sea: soft light, a tide along the coasts, faint animals and a boat or
// two. The site maps (site-motion.ts) share its light, its fish and the way it starts and rests.
// Drawn on one canvas between the ocean's depth bands and the land, so that land, names and pins stay above it.
// The routes and the animals are decoration, not surveyed lanes or sightings.
import { PALETTE } from "../atlas/index";

type Point = readonly [number, number];
export type Pen = CanvasRenderingContext2D;

export interface SeaChart {
  readonly width: number;
  readonly height: number;
  /** The land's outline in chart units, and how far east its second copy stands. */
  readonly landPath: string;
  readonly landRepeat: number;
  readonly project: (lat: number, lon: number) => readonly [number, number];
}

/** Pictures a second. Everything here is slow, so more would only cost battery. */
const RATE = 30;
/** Seconds for the light water along the coasts to widen and narrow again. */
const TIDE = 11;
/** The moment shown to visitors who ask for reduced motion. */
const STILL = 7;

/** Boat routes by sea as latitude, longitude: California to Darwin, and Bali to the Red Sea. */
const ROUTES: readonly { there: number; by: readonly Point[] }[] = [
  {
    there: 60,
    by: [
      [36.5, -122.5],
      [27, -117],
      [14, -105],
      [2.5, -92.8],
    ],
  },
  {
    there: 40,
    by: [
      [-8.6, 115.8],
      [-10.5, 113],
      [-8.5, 103],
      [-1, 95],
      [6.5, 95],
      [9, 97.6],
      [7, 94],
      [4.5, 82],
      [7, 72],
      [12.5, 56],
      [12.2, 46],
      [13.5, 42.6],
      [20, 38.5],
      [27, 34.4],
    ],
  },
];

/** Broad patches of light: middle and reach, in chart units. */
const LIGHT: readonly (readonly [number, number, number])[] = [
  [160, 560, 330],
  [520, 330, 300],
  [640, 690, 340],
  [960, 640, 340],
  [1290, 360, 320],
  [1330, 690, 280],
];

function whale(g: Pen, t: number): void {
  const beat = Math.sin(t * 1.5) * 7;
  g.beginPath();
  g.moveTo(62, 0);
  g.bezierCurveTo(50, -17, 10, -17, -30, -5);
  g.quadraticCurveTo(-48, -1 + beat * 0.3, -60, beat);
  g.lineTo(-76, -13 + beat);
  g.quadraticCurveTo(-69, beat, -76, 13 + beat);
  g.lineTo(-58, 3 + beat);
  g.quadraticCurveTo(-45, 5 + beat * 0.3, -30, 6);
  g.bezierCurveTo(10, 18, 50, 16, 62, 0);
  g.moveTo(22, 10);
  g.quadraticCurveTo(12, 30, -6, 36);
  g.quadraticCurveTo(0, 20, 4, 10);
  g.fill();
}

function manta(g: Pen, t: number): void {
  const wing = Math.sin(t * 2) * 0.25 + 0.9;
  g.beginPath();
  g.moveTo(24, 6);
  g.bezierCurveTo(18, 18, 8, 34 * wing, -10, 52 * wing);
  g.bezierCurveTo(-9, 30 * wing, -14, 16, -22, 3);
  g.lineTo(-66, Math.sin(t * 1.4) * 4);
  g.lineTo(-22, -3);
  g.bezierCurveTo(-14, -16, -9, -30 * wing, -10, -52 * wing);
  g.bezierCurveTo(8, -34 * wing, 18, -18, 24, -6);
  g.lineTo(33, -7);
  g.lineTo(25, -1);
  g.lineTo(25, 1);
  g.lineTo(33, 7);
  g.fill();
}

export function school(g: Pen, t: number): void {
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const x = ((i * 37) % 90) - 45 + 4 * Math.sin(t + i),
      y = ((i * 23) % 52) - 26 + 3 * Math.sin(t * 1.3 + i * 2),
      beat = Math.sin(t * 7 + i) * 2;
    g.moveTo(x + 9, y);
    g.quadraticCurveTo(x, y - 5, x - 7, y);
    g.lineTo(x - 12, y - 4 + beat);
    g.lineTo(x - 12, y + 4 + beat);
    g.lineTo(x - 7, y);
    g.quadraticCurveTo(x, y + 5, x + 9, y);
  }
  g.fill();
}

/** Who passes: the drawing, the middle of its path as latitude, longitude, how far it goes each way, and its size. */
const LIFE: readonly (readonly [typeof whale, Point, number, number])[] = [
  [whale, [18, -42], 75, 1.05],
  [manta, [-22, -118], 105, 1],
  [school, [-25, 82], 75, 1.1],
  [whale, [33, -165], 75, 0.8],
  [manta, [12, 150], 80, 0.7],
  [school, [-32, -18], 70, 1],
];

function boat(g: Pen, x: number, y: number, way: number, t: number): void {
  const roll = Math.sin(t * 2.2) * 2;
  g.save();
  g.translate(x, y + roll);
  g.scale(way * 1.35, 1.35);
  g.rotate(roll * 0.03);
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(-9, 0);
  g.lineTo(9, 0);
  g.lineTo(6, 5);
  g.lineTo(-6, 5);
  g.closePath();
  g.moveTo(-5, 0);
  g.lineTo(-5, -5);
  g.lineTo(3, -5);
  g.lineTo(5, 0);
  g.closePath();
  g.strokeStyle = PALETTE.shell;
  g.lineWidth = 3;
  g.stroke();
  g.fillStyle = PALETTE.ink;
  g.fill();
  g.restore();
}

/** A smooth line through all of the points (Catmull-Rom). */
function curve(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[Math.max(0, i - 1)],
      b = points[i],
      c = points[i + 1],
      d = points[Math.min(points.length - 1, i + 2)];
    for (let k = 0; k < 24; k++) {
      const s = k / 24;
      const at = (j: 0 | 1) =>
        0.5 *
        (2 * b[j] +
          (c[j] - a[j]) * s +
          (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * s * s +
          (3 * b[j] - a[j] - 3 * c[j] + d[j]) * s * s * s);
      out.push([at(0), at(1)]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export function sheet(width: number, height: number): [HTMLCanvasElement, Pen] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext("2d")!];
}

/**
 * Broad patches of light (middle and reach, in chart units) that swell and fade nearly in place, with no
 * edge to follow. Returns the function that draws them at time `t`.
 */
export function lightPatches(
  patches: readonly (readonly [number, number, number])[],
): (g: Pen, t: number, strength: number) => void {
  const [glow, light] = sheet(128, 128);
  const fade = light.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 8; i++)
    fade.addColorStop(
      i / 8,
      `rgba(255,248,214,${0.5 + 0.5 * Math.cos((Math.PI * i) / 8)})`,
    );
  light.fillStyle = fade;
  light.fillRect(0, 0, 128, 128);
  return (g, t, strength) => {
    patches.forEach(([x, y, reach], i) => {
      const p = i * 1.7;
      g.save();
      g.globalAlpha = strength * (0.6 + 0.4 * Math.sin(t * 0.28 + p));
      g.translate(
        x + 40 * Math.sin(t * 0.07 + p),
        y + 18 * Math.sin(t * 0.09 + p * 2),
      );
      g.rotate(-0.35);
      g.drawImage(glow, -reach, -reach * 0.55, reach * 2, reach * 1.1);
      g.restore();
    });
  };
}

/** Everything that stays the same from picture to picture, made once. */
function prepare(chart: SeaChart): (g: Pen, t: number) => void {
  const { width, height, project } = chart;
  const land = new Path2D();
  const outline = new Path2D(chart.landPath);
  land.addPath(outline);
  land.addPath(outline, new DOMMatrix().translate(chart.landRepeat, 0));

  // The light water along the coasts at low and high tide. It is all blur, so half size is enough.
  const [low, high] = [
    [5, 4],
    [23.5, 11.5],
  ].map(([reach, blur]) => {
    const [canvas, g] = sheet(width / 2, height / 2);
    g.scale(0.5, 0.5);
    g.lineJoin = "round";
    g.filter = `blur(${blur / 2}px)`;
    g.strokeStyle = "rgb(196,230,214)";
    g.lineWidth = reach * 2;
    g.stroke(land);
    return canvas;
  });

  const light = lightPatches(LIGHT);

  const routes = ROUTES.map(({ there, by }) => {
    const points = curve(by.map(([lat, lon]) => project(lat, lon)));
    const line = new Path2D();
    points.forEach(([x, y], i) => (i ? line.lineTo(x, y) : line.moveTo(x, y)));
    return { there, points, line };
  });
  const life = LIFE.map(
    ([draw, [lat, lon], range, size]) =>
      [draw, project(lat, lon), range, size] as const,
  );

  return (g, t) => {
    g.clearRect(0, 0, width, height);
    light(g, t, 0.1);
    g.fillStyle = PALETTE.ink;
    life.forEach(([draw, [x, y], range, size], i) => {
      const f = (t / 26 + i * 0.37) % 1;
      g.save();
      g.globalAlpha = 0.24 * Math.min(1, f * 5, (1 - f) * 5);
      g.translate(x + (f - 0.5) * 2 * range, y + 12 * Math.sin(t * 0.5 + i));
      g.scale(size, size);
      draw(g, t + i);
      g.restore();
    });
    const tide = 0.5 - 0.5 * Math.cos((t * Math.PI * 2) / TIDE);
    g.globalAlpha = 0.5 * (1 - tide);
    g.drawImage(low, 0, 0, width, height);
    g.globalAlpha = 0.42 * tide;
    g.drawImage(high, 0, 0, width, height);
    for (const { there, points, line } of routes) {
      g.globalAlpha = 0.6;
      g.lineCap = "round";
      g.setLineDash([5, 9]);
      g.lineDashOffset = -t * 8;
      g.strokeStyle = PALETTE.ink;
      g.lineWidth = 3.4;
      g.stroke(line);
      g.strokeStyle = PALETTE.amber;
      g.lineWidth = 1.9;
      g.stroke(line);
      g.setLineDash([]);
      g.globalAlpha = 1;
      // there and back again
      const trip = (t / there) % 2,
        back = trip > 1,
        along = (back ? 2 - trip : trip) * (points.length - 1),
        i = Math.min(points.length - 2, Math.floor(along)),
        [ax, ay] = points[i],
        [bx, by] = points[i + 1];
      boat(
        g,
        ax + (bx - ax) * (along - i),
        ay + (by - ay) * (along - i) - 4,
        bx - ax < 0 === back ? 1 : -1,
        t,
      );
    }
  };
}

/**
 * Brings the water on `canvas` to life once the page has been drawn. It rests while the tab is hidden or the
 * chart is out of view, stands still for visitors who ask for reduced motion, and ends when the chart leaves
 * the page. `stage` carries the class "sea-rest" whenever nothing should move.
 */
export function animate(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  chart: { width: number; height: number },
  prepare: () => (g: Pen, t: number) => void,
  widest = 2560,
): void {
  const g = canvas.getContext("2d");
  if (!g) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  let draw: ((g: Pen, t: number) => void) | undefined,
    seen = true,
    next = 0,
    last = 0,
    time = STILL;

  const picture = () => {
    const wide = Math.min(
      widest,
      Math.round(canvas.clientWidth * devicePixelRatio) || chart.width,
    );
    if (canvas.width !== wide) {
      canvas.width = wide;
      canvas.height = Math.round((wide * chart.height) / chart.width);
    }
    const scale = canvas.width / chart.width;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    draw!(g, time);
    canvas.dataset.pictures = String(+(canvas.dataset.pictures ?? 0) + 1);
  };
  const tick = (now: number) => {
    next = requestAnimationFrame(tick);
    // a hair less than a full step, or a 60 Hz screen would miss every other one
    if (now - last < 1000 / RATE - 4) return;
    time += Math.min(0.1, (now - last) / 1000);
    last = now;
    picture();
  };
  const settle = () => {
    if (!draw) return;
    if (!stage.isConnected) return end();
    const move = seen && !document.hidden && !calm.matches;
    stage.classList.toggle("sea-rest", !move);
    if (move && !next) {
      last = performance.now();
      next = requestAnimationFrame(tick);
    } else if (!move && next) {
      cancelAnimationFrame(next);
      next = 0;
    }
  };
  const watcher = new IntersectionObserver((entries) => {
    seen = entries[entries.length - 1].isIntersecting;
    settle();
  });
  const resized = new ResizeObserver(() => {
    if (draw && !next) picture();
  });
  const end = () => {
    cancelAnimationFrame(next);
    next = 0;
    watcher.disconnect();
    resized.disconnect();
    calm.removeEventListener("change", settle);
    document.removeEventListener("visibilitychange", settle);
  };

  // The chart itself comes first: the sea is made ready when the browser has nothing better to do.
  const begin = () => {
    if (!stage.isConnected) return;
    draw = prepare();
    picture();
    canvas.classList.add("ready");
    watcher.observe(stage);
    resized.observe(canvas);
    calm.addEventListener("change", settle);
    document.addEventListener("visibilitychange", settle);
    settle();
  };
  if ("requestIdleCallback" in window)
    requestIdleCallback(begin, { timeout: 1500 });
  else setTimeout(begin, 200);
}

export function startSea(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  chart: SeaChart,
): void {
  animate(stage, canvas, chart, () => prepare(chart));
}
