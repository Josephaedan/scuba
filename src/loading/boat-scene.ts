// Draws the loading screen: the dive boat on its way, and the way down once the dive is ready.
// It knows nothing of the page, so it runs in a worker, where building the reef cannot hold it up.
import type { DiverView } from "../app/arrival";
import type { TimeSlot } from "../species/schema";
import { buildBoat, buildSea, STRIDE } from "./boat-mesh";
import { BACKGROUND, BOAT, BUBBLES, DIVER, LENS, SEA } from "./boat-shaders";

type V3 = readonly [number, number, number];

/**
 * The way down, in seconds: under the surface to the diver by `met`, and half round them, to where the dive
 * starts, from `turn` to `end`. Each eases in and out, and the turn begins before the sinking has stopped.
 */
export const DOWN = { met: 1.6, turn: 1.3, end: 2.9 };
/** Without a diver to go to, as in the first person view, the way ends in open water. */
const DOWN_ALONE = DOWN.met;
/** Where the diver waits: metres under the surface, and in front of the view as it goes down. */
const DIVER_DEPTH = 9.5;
const DIVER_AHEAD = 6;
/** The lens lies this far ahead of the eye. It is drawn in once under water, to come near the diver. */
const NEAR = 2.5;
const NEAR_BELOW = 0.35;
const CRUISE = 7;
const FAR = 600;
const BUBBLE_COUNT = 34;

interface Look {
  /** From the horizon up. */
  sky: readonly [V3, V3, V3, V3];
  sunAt: V3;
  sun: V3;
  sea: V3;
  boat: V3;
}

const rgb = (h: string): V3 => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
];

const LOOKS: Record<TimeSlot, Look> = {
  earlyMorning: {
    sky: [rgb("#FFF1E2"), rgb("#FBE6D3"), rgb("#FBD8B8"), rgb("#F9C9A2")],
    sunAt: [0.62, 0.2, -0.76],
    sun: rgb("#FFB81C"),
    sea: [1, 1, 1],
    boat: [1, 1, 1],
  },
  afternoon: {
    sky: [rgb("#F3F5E9"), rgb("#D9EDE4"), rgb("#BBE0DB"), rgb("#9ED1D2")],
    sunAt: [0.5, 0.36, -0.76],
    sun: rgb("#FFD36B"),
    sea: [1, 1.03, 1.05],
    boat: [1, 1, 1],
  },
  night: {
    sky: [rgb("#4A6187"), rgb("#354B77"), rgb("#263A66"), rgb("#1B2B55")],
    sunAt: [0.55, 0.3, -0.78],
    sun: rgb("#F7E3DA"),
    sea: [0.42, 0.52, 0.72],
    boat: [0.56, 0.6, 0.82],
  },
};

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The height of the sea at a point beside the boat. The shaders have the same sum. */
function wave(x: number, z: number, time: number, dist: number): number {
  const p = x + dist;
  return (
    Math.exp(-Math.hypot(x, z) * 0.018) *
    (0.16 * Math.sin(p * 0.55 + time * 0.9 + z * 0.2) +
      0.11 * Math.sin(z * 0.8 - time * 1.1 + p * 0.33) +
      0.06 * Math.sin(p * 1.5 - z * 1.1 + time * 1.7))
  );
}

export interface BoatScene {
  resize(width: number, height: number): void;
  /** Draws the view `dt` seconds after the last one. */
  step(dt: number): void;
  /** Slows the boat down and takes the view under the water. */
  sink(): void;
  /** The diver to go down to, and how they look now. */
  diver(vertices: Float32Array): void;
  pose(view: DiverView): void;
  /** True once the way down is over. */
  readonly done: boolean;
}

/** Null when the browser cannot draw it, or only slowly. */
export function createBoatScene(
  canvas: OffscreenCanvas,
  slot: TimeSlot,
  /** The colour of the water at the site: blue, or else green. */
  blue: boolean,
): BoatScene | null {
  const g = canvas.getContext("webgl2", {
    antialias: true,
    alpha: false,
    failIfMajorPerformanceCaveat: true,
    powerPreference: "high-performance",
  });
  if (!g) return null;
  const look = LOOKS[slot];

  function program([vertex, fragment]: readonly [string, string]) {
    const p = g!.createProgram();
    for (const [type, source] of [
      [g!.VERTEX_SHADER, vertex],
      [g!.FRAGMENT_SHADER, fragment],
    ] as const) {
      const s = g!.createShader(type)!;
      g!.shaderSource(s, source);
      g!.compileShader(s);
      g!.attachShader(p, s);
      if (!g!.getShaderParameter(s, g!.COMPILE_STATUS) && !g!.isContextLost())
        throw new Error(g!.getShaderInfoLog(s) ?? "shader");
    }
    g!.linkProgram(p);
    const at = new Map<string, WebGLUniformLocation | null>();
    const of = (name: string) => {
      if (!at.has(name)) at.set(name, g!.getUniformLocation(p, name));
      return at.get(name)!;
    };
    g!.useProgram(p);
    g!.uniform3fv(of("uSky"), look.sky.flat());
    g!.uniform3fv(of("uSunDir"), look.sunAt);
    g!.uniform3fv(of("uSun"), look.sun);
    g!.uniform3fv(of("uSeaTint"), look.sea);
    g!.uniform3fv(of("uBoatTint"), look.boat);
    g!.uniform1f(of("uNight"), slot === "night" ? 1 : 0);
    return { p, of };
  }
  const background = program(BACKGROUND);
  const sea = program(SEA);
  const boat = program(BOAT);
  const diver = program(DIVER);
  const lens = program(LENS);
  const bubbles = program(BUBBLES);

  function vertices(data: Float32Array, sizes: number[]) {
    const array = g!.createVertexArray();
    g!.bindVertexArray(array);
    g!.bindBuffer(g!.ARRAY_BUFFER, g!.createBuffer());
    g!.bufferData(g!.ARRAY_BUFFER, data, g!.STATIC_DRAW);
    const stride = sizes.reduce((a, b) => a + b) * 4;
    let offset = 0;
    sizes.forEach((n, i) => {
      g!.enableVertexAttribArray(i);
      g!.vertexAttribPointer(i, n, g!.FLOAT, false, stride, offset);
      offset += n * 4;
    });
    return array;
  }
  const mesh = buildBoat();
  const grid = buildSea();
  const meshArray = vertices(mesh.data, [3, STRIDE - 3]);
  const gridArray = vertices(grid, [2]);
  const noArray = g.createVertexArray();
  g.enable(g.DEPTH_TEST);
  g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);

  let time = 0;
  let dist = 0;
  /** Seconds since the way down began, or -1. */
  let down = -1;
  let diverArray: WebGLVertexArrayObject | null = null;
  let diverCount = 0;
  let seen: DiverView | null = null;
  /** Puts the site's metres into this sea: a turn about the diver, whose place in both is kept. */
  let place: { from: V3; to: V3; cos: number; sin: number } | null = null;
  const turned = (v: V3, cos: number, sin: number): V3 => [
    v[0] * cos - v[2] * sin,
    v[1],
    v[0] * sin + v[2] * cos,
  ];

  /** The dive's first view, in this sea, turned round the diver by `angle`. */
  function startView(angle: number): { eye: V3; ahead: V3; span: number } {
    const { from, to, cos, sin } = place!;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const put = (v: V3) => turned(turned(v, cos, sin), c, s);
    const e = put(sub(seen!.eye as unknown as V3, from));
    return {
      eye: [to[0] + e[0], to[1] + e[1], to[2] + e[2]],
      ahead: put(seen!.ahead as unknown as V3),
      span: seen!.span,
    };
  }

  /** Finds the diver a place below, facing the view that comes down to them. */
  function meet(eye: V3, ahead: V3): void {
    const look = unit([ahead[0], 0, ahead[2]]);
    const start = unit([seen!.ahead[0]!, 0, seen!.ahead[2]!]);
    // Half a turn from the start, the view must look the way it already does.
    const angle =
      Math.atan2(look[2], look[0]) + Math.PI - Math.atan2(start[2], start[0]);
    place = {
      from: [seen!.at[0]!, seen!.at[1]!, seen!.at[2]!],
      to: [
        eye[0] + look[0] * DIVER_AHEAD,
        -DIVER_DEPTH,
        eye[2] + look[2] * DIVER_AHEAD,
      ],
      cos: Math.cos(angle),
      sin: Math.sin(angle),
    };
  }

  function draw(): void {
    const aspect = canvas.width / canvas.height;
    const speed = down < 0 ? 1 : 1 - ease(0, 0.6, down);
    let near = NEAR;
    let span = 0.376;
    const turn = 0.62 + 0.36 * Math.cos(time * 0.13);
    // A tall screen stands further back, to fit the boat's length.
    const back =
      (13.5 - 2 * ease(0, 6, time)) * Math.min(2.2, Math.max(1, 1.45 / aspect));
    const t = Math.max(0, down);
    /** How far the way down to the diver has come. */
    const u = ease(0, DOWN.met, t);
    const cruise = mix(3.1, 2.1, ease(0, 7, time));
    const above: V3 = [
      Math.cos(turn) * back + 0.5,
      cruise,
      Math.sin(turn) * back,
    ];
    let eye: V3 = [above[0], mix(cruise, -DIVER_DEPTH, u), above[2]];
    // The view stays on the hull until it is overhead, then tips towards the deep.
    const lookAt: V3 = [
      0.4,
      mix(
        mix(1.35, 0.1, ease(0.1, 0.55, t)),
        eye[1] - 1.6,
        ease(0.65, 1.35, t),
      ),
      0,
    ];
    let ahead = unit(sub(lookAt, eye));
    if (seen && diverArray && t > 0) {
      if (!place) meet(above, unit(sub(lookAt, above)));
      const round = ease(DOWN.turn, DOWN.end, t);
      const goal = startView(Math.PI * (1 - round));
      // From the open water's way down over to the diver's, and all the way there when `u` is 1.
      eye = [
        eye[0] + (goal.eye[0] - above[0]) * u,
        eye[1] + (goal.eye[1] + DIVER_DEPTH) * u,
        eye[2] + (goal.eye[2] - above[2]) * u,
      ];
      ahead = unit([
        mix(ahead[0], goal.ahead[0], u),
        mix(ahead[1], goal.ahead[1], u),
        mix(ahead[2], goal.ahead[2], u),
      ]);
      span = mix(span, goal.span, u);
      // Only once the whole lens is under water, or the water line would jump.
      near = mix(NEAR, NEAR_BELOW, ease(0.55, 0.85, u));
    }
    const right = unit(cross(ahead, [0, 1, 0]));
    const up = cross(right, ahead);
    const fy = 1 / span;
    const fx = fy / aspect;
    const a = (FAR + near) / (FAR - near);
    const b = (-2 * FAR * near) / (FAR - near);
    const view = [0, 1, 2].flatMap((i) => [
      fx * right[i]!,
      fy * up[i]!,
      a * ahead[i]!,
      ahead[i]!,
    ]);
    view.push(
      -fx * dot(right, eye),
      -fy * dot(up, eye),
      b - a * dot(ahead, eye),
      -dot(ahead, eye),
    );

    // The boat lies on the waves under its bow, stern and sides, with the bow up at speed.
    const pitch =
      (wave(3, 0, time, dist) - wave(-3, 0, time, dist)) / 6 + 0.055 * speed;
    const roll =
      ((wave(0, 1.4, time, dist) - wave(0, -1.4, time, dist)) / 2.8) * 0.7;
    const along = unit([1, pitch, 0]);
    const upright = unit([-pitch, 1, -roll]);
    const across = cross(along, upright);
    const heave = wave(0, 0, time, dist) + 0.12;
    const model = [...along, 0, ...upright, 0, ...across, 0, 0, heave, 0, 1];

    const use = ({ p, of }: ReturnType<typeof program>) => {
      g!.useProgram(p);
      g!.uniformMatrix4fv(of("uView"), false, view);
      g!.uniform3fv(of("uEye"), eye);
      g!.uniform3fv(of("uRight"), right);
      g!.uniform3fv(of("uUp"), up);
      g!.uniform3fv(of("uAhead"), ahead);
      g!.uniform2f(of("uSpan"), 1 / fx, 1 / fy);
      g!.uniform2f(of("uSize"), canvas.width, canvas.height);
      g!.uniform1f(of("uTime"), time);
      g!.uniform1f(of("uDist"), dist);
      g!.uniform1f(of("uSpeed"), speed);
      // By night there is hardly any light where the dive starts.
      g!.uniform1f(
        of("uDim"),
        slot === "night" ? mix(1, 0.3, ease(0.5, 1.8, down)) : 1,
      );
      g!.uniform1f(of("uNear"), near);
      g!.uniform1f(of("uBlue"), blue ? 1 : 0);
      return of;
    };
    g!.viewport(0, 0, canvas.width, canvas.height);
    g!.depthMask(true);
    g!.clear(g!.COLOR_BUFFER_BIT | g!.DEPTH_BUFFER_BIT);
    g!.depthMask(false);
    use(background);
    g!.bindVertexArray(noArray);
    g!.drawArrays(g!.TRIANGLES, 0, 3);
    g!.depthMask(true);

    use(sea);
    g!.bindVertexArray(gridArray);
    g!.drawArrays(g!.TRIANGLES, 0, grid.length / 2);

    const of = use(boat);
    g!.bindVertexArray(meshArray);
    g!.uniformMatrix4fv(of("uModel"), false, model);
    g!.uniform1f(of("uFar"), 0);
    g!.drawArrays(g!.TRIANGLES, 0, mesh.boat);
    if (eye[1] > NEAR * -0.5) {
      // The islands pass slowly, and start again once they are far behind.
      const drift = 60 - ((dist * 0.09 + 60) % 200);
      g!.uniformMatrix4fv(of("uModel"), false, [
        1,
        0,
        0,
        0,
        0,
        1,
        0,
        0,
        0,
        0,
        1,
        0,
        drift,
        0,
        0,
        1,
      ]);
      g!.uniform1f(of("uFar"), 1);
      g!.drawArrays(g!.TRIANGLES, mesh.boat, mesh.islands);
    }

    if (place && t > 0.35) {
      const { from, to, cos, sin } = place;
      const at = use(diver);
      g!.uniformMatrix4fv(at("uBones"), false, seen!.bones);
      // prettier-ignore
      g!.uniformMatrix4fv(at("uPlace"), false, [
        cos, 0, sin, 0,
        0, 1, 0, 0,
        -sin, 0, cos, 0,
        ...sub(to, turned(from, cos, sin)), 1,
      ]);
      g!.bindVertexArray(diverArray);
      g!.drawArrays(g!.TRIANGLES, 0, diverCount);
    }

    if (down > 0) {
      g!.enable(g!.BLEND);
      g!.disable(g!.DEPTH_TEST);
      g!.bindVertexArray(noArray);
      use(lens);
      g!.drawArrays(g!.TRIANGLES, 0, 3);
      use(bubbles);
      g!.drawArrays(g!.POINTS, 0, BUBBLE_COUNT);
      g!.enable(g!.DEPTH_TEST);
      g!.disable(g!.BLEND);
    }
  }

  return {
    resize(width, height) {
      canvas.width = Math.max(1, Math.round(width));
      canvas.height = Math.max(1, Math.round(height));
    },
    step(dt) {
      time += dt;
      // The diver's mesh comes before the first word of how they are. The way down waits for both.
      if (down >= 0 && (seen || !diverArray)) down += dt;
      dist += dt * CRUISE * (down < 0 ? 1 : 1 - ease(0, 0.6, down));
      draw();
    },
    sink() {
      if (down < 0) down = 0;
    },
    diver(data) {
      diverArray = vertices(data, [3, 3, 3, 4, 2]);
      diverCount = data.length / 15;
    },
    pose(view) {
      seen = view;
    },
    get done() {
      return down >= (place ? DOWN.end : DOWN_ALONE);
    },
  };
}
