// The dive boat of the loading screen: a small mesh built from boxes, tubes and one curved hull, in flat colours.
// x points to the bow, y up and z to the side. The water line is near y = 0.

type P = [number, number, number];

const hex = (h: string) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as P;

const INK = hex("#1B2D5C");
const KEEL = hex("#101B3A");
const CORAL = hex("#FF6A4D");
const SHELL = hex("#F7E3DA");
const WHITE = hex("#FFFFFF");
const AMBER = hex("#FFB81C");
const GLASS = hex("#3A8E80");
const DECK = hex("#E9C9A8");
const HILL = hex("#E9A88C");

/** Numbers per vertex: position, then colour. */
export const STRIDE = 6;
/** The z of a flag vertex is FLAG_Z plus its distance from the pole; the shader waves it. */
export const FLAG_Z = 1000;

export interface BoatMesh {
  data: Float32Array;
  /** Vertices of the boat and its flag. The islands follow. */
  boat: number;
  islands: number;
}

/** One rib of the hull, from the keel up to the rail, at `t` from the stern (0) to the bow (1). */
function rib(t: number): P[] {
  const x = -4.4 + 9.2 * t;
  const u = t * t * t;
  const w =
    1.55 *
    (t < 0.45
      ? 0.94 + (0.06 * t) / 0.45
      : Math.pow(Math.max(0, 1 - Math.pow((t - 0.45) / 0.55, 2.3)), 0.8));
  return [
    [x - 0.9 * u, -0.75 + 0.75 * u, 0],
    [x - 0.7 * u, -0.25 + 0.35 * u, 0.78 * w],
    [x - 0.35 * u, 0.42 + 0.3 * u, 0.93 * w],
    [x - 0.2 * u, 0.78 + 0.45 * u, 0.97 * w],
    [x, 1.08 + 0.75 * u, w],
  ];
}

export function buildBoat(): BoatMesh {
  const v: number[] = [];
  const tri = (a: P, b: P, c: P, k: P) => {
    for (const p of [a, b, c]) v.push(...p, ...k);
  };
  const quad = (a: P, b: P, c: P, d: P, k: P) => {
    tri(a, b, c, k);
    tri(a, c, d, k);
  };
  /** A box, with the front and back of its top moved along by `front` and `back`. */
  const box = (
    [x0, x1]: [number, number],
    [y0, y1]: [number, number],
    [z0, z1]: [number, number],
    k: P,
    front = 0,
    back = 0,
  ) => {
    const side = (z: number): [P, P, P, P] => [
      [x0, y0, z],
      [x1, y0, z],
      [x1 + front, y1, z],
      [x0 + back, y1, z],
    ];
    const [a, b, c, d] = side(z0);
    const [e, f, g, h] = side(z1);
    quad(a, b, c, d, k);
    quad(e, f, g, h, k);
    quad(a, e, h, d, k);
    quad(b, f, g, c, k);
    quad(d, c, g, h, k);
    quad(a, b, f, e, k);
  };
  const post = (x: number, z: number, y0: number, y1: number, r: number) =>
    box([x - r, x + r], [y0, y1], [z - r, z + r], INK);
  const tube = (
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    k: P,
  ) => {
    const n = 12;
    for (let i = 0; i < n; i++) {
      const at = (j: number, R: number, Y: number): P => {
        const a = (j / n) * 2 * Math.PI;
        return [x + Math.cos(a) * R, Y, z + Math.sin(a) * R];
      };
      quad(
        at(i, r, y),
        at(i + 1, r, y),
        at(i + 1, r, y + h),
        at(i, r, y + h),
        k,
      );
      const top = y + h + r;
      quad(
        at(i, r, y + h),
        at(i + 1, r, y + h),
        at(i + 1, r * 0.4, top),
        at(i, r * 0.4, top),
        k,
      );
    }
  };

  // Hull: four strips of colour a side, closed at the stern, with a deck.
  const strips = [KEEL, INK, CORAL, SHELL];
  const ribs = 26;
  const deck = (i: number, s: number): P => {
    const [x, y, z] = rib(i / ribs)[4]!;
    return [x, Math.min(y, 0.72 + 0.75 * (i / ribs) ** 3), s * z * 0.96];
  };
  const mirrored = ([x, y, z]: P): P => [x, y, -z];
  for (let i = 0; i < ribs; i++) {
    const a = rib(i / ribs);
    const b = rib((i + 1) / ribs);
    strips.forEach((k, j) => {
      quad(a[j]!, b[j]!, b[j + 1]!, a[j + 1]!, k);
      quad(
        mirrored(a[j]!),
        mirrored(b[j]!),
        mirrored(b[j + 1]!),
        mirrored(a[j + 1]!),
        k,
      );
    });
    quad(deck(i, -1), deck(i + 1, -1), deck(i + 1, 1), deck(i, 1), DECK);
  }
  const stern = rib(0);
  strips.forEach((k, j) =>
    quad(
      stern[j]!,
      stern[j + 1]!,
      mirrored(stern[j + 1]!),
      mirrored(stern[j]!),
      k,
    ),
  );

  // Cabin, windows and their frames.
  box([-0.2, 2], [0.7, 1.55], [-1.05, 1.05], WHITE);
  box([-0.2, 2], [1.55, 2.3], [-1.05, 1.05], GLASS, -0.55);
  for (const z of [-1.07, 1.07])
    for (const x of [-0.2, 0.62, 1.36]) {
      const lean = x > 1 ? -0.4 : 0;
      box([x, x + 0.1], [1.5, 2.32], [z - 0.03, z + 0.03], WHITE, lean, lean);
    }
  for (const z of [-0.36, 0.36])
    box([1.98, 2.03], [1.52, 2.32], [z - 0.05, z + 0.05], WHITE, -0.55, -0.55);

  // Roof, radar, flag pole and engines.
  box([-3.7, 1.75], [2.32, 2.48], [-1.3, 1.3], CORAL);
  box([-3.55, 1.6], [2.48, 2.54], [-1.15, 1.15], SHELL);
  for (const x of [-3.5, -1.9])
    for (const z of [-1.18, 1.18]) post(x, z, 0.9, 2.34, 0.05);
  box([0.1, 0.9], [2.54, 2.8], [-0.35, 0.35], WHITE);
  post(0.5, 0, 2.8, 3.3, 0.04);
  box([0.38, 0.62], [3.3, 3.4], [-0.6, 0.6], INK);
  post(-2.99, 0, 2.5, 4.3, 0.03);
  for (const s of [-1, 1])
    box([-4.75, -4.3], [0.1, 1.35], [s * 0.5 - 0.25, s * 0.5 + 0.25], INK);

  // Two rows of tanks, each on a bench.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const x = -3.2 + i * 0.38;
      tube(x, 0.86, s * 0.98, 0.13, 0.72, [AMBER, CORAL, SHELL][i % 3]!);
      tube(x, 1.7, s * 0.98, 0.045, 0.12, INK);
    }
    box([-3.4, -0.7], [0.72, 0.88], [s * 0.98 - 0.2, s * 0.98 + 0.2], WHITE);
  }

  // Rail around the bow.
  for (const s of [-1, 1]) {
    let last: P | null = null;
    for (let i = 0; i <= 6; i++) {
      const [x, y, z] = rib(0.68 + i * 0.052)[4]!;
      const top: P = [x, y + 0.55, z * s * 0.92];
      post(x, top[2], y - 0.05, y + 0.55, 0.025);
      if (last)
        for (const [dy, dz] of [
          [0.05, 0],
          [0, 0.05],
        ] as const)
          quad(
            last,
            top,
            [top[0], top[1] + dy, top[2] + dz],
            [last[0], last[1] + dy, last[2] + dz],
            INK,
          );
      last = top;
    }
  }

  // The dive flag: red with a white stripe. The shader colours and waves it.
  const cloth = (s: number, y: number): P => [-3 - s, 3.55 + y, FLAG_Z + s];
  for (let i = 0; i < 9; i++) {
    const s = i * 0.14;
    quad(
      cloth(s, 0),
      cloth(s + 0.14, 0),
      cloth(s + 0.14, 0.7),
      cloth(s, 0.7),
      CORAL,
    );
  }
  const boat = v.length / STRIDE;

  for (const [x, z, r, h] of [
    [60, -150, 42, 22],
    [100, -160, 36, 33],
    [-40, -165, 50, 17],
    [150, -90, 40, 20],
    [160, 10, 36, 16],
  ] as const) {
    const n = 7;
    const foot = (j: number): P => {
      const a = ((j % n) / n) * 2 * Math.PI;
      const wide = r * (1 + 0.2 * Math.sin((j % n) * 2.4));
      return [x + Math.cos(a) * wide, -1, z + Math.sin(a) * r];
    };
    for (let i = 0; i < n; i++)
      tri(foot(i), foot(i + 1), [x + r * 0.1, h, z], HILL);
  }
  return {
    data: new Float32Array(v),
    boat,
    islands: v.length / STRIDE - boat,
  };
}

/** The sea's grid: fine near the boat and wide far away, as pairs of x and z. */
export function buildSea(): Float32Array {
  const n = 130;
  const at = (i: number) => {
    const u = (i / n) * 2 - 1;
    return Math.sign(u) * (Math.abs(u) * 14 + u ** 4 * 230);
  };
  const out: number[] = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const [a, b, c, d] = [at(i), at(i + 1), at(j), at(j + 1)];
      out.push(a, c, b, c, b, d, a, c, b, d, a, d);
    }
  return new Float32Array(out);
}
