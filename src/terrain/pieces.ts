// Extensible terrain piece compilers (wall, flat, channel, cave, overhang, sand).
// Adding a new kind of piece only requires its schema in src/config/schema.ts
// and one compiler entry in PIECE_COMPILERS below.
import { hypot2, hypot3 } from "../maths/hypot";
import { clamp, ss } from "../maths/util";

const RAD = Math.PI / 180;

export interface PieceBounds {
  lo: [number, number, number];
  hi: [number, number, number];
}

export interface CompiledPiece {
  type: string;
  bounds: PieceBounds;
  /** True if this piece creates rock geometry (used to check that a site has terrain). */
  solid?: boolean;
  /** Contribution to the rock SDF (negative inside rock), unioned before carving. */
  rock?(x: number, y: number, z: number): number;
  /** Contribution to carved voids (negative inside void), subtracted after noise. */
  carve?(x: number, y: number, z: number): number;
  /** Multiplier in [0, 1] for ledge/crevice noise at (x, y, z). */
  noiseScale?(x: number, y: number, z: number): number;
  /** Optional floor height modifier at (x, z), given the current height. */
  floor?(x: number, z: number, current: number): number;
  /** WGSL expressions for the GPU terrain query (matches CPU). */
  wgsl?: {
    rock?: string;
    carve?: string;
    noiseScale?: string;
    floor?: string;
  };
  /** Optional cross-field validation errors. */
  validate?(sandDepth: number): string[];
}

export interface WallConfig {
  type: "wall";
  position: { x: number; z: number };
  length: number;
  thickness: number;
  crest: { depth: number };
  bottom?: { depth: number };
  bearing: number;
  batter?: number;
}

export interface FlatConfig {
  type: "flat";
  position: { x: number; z: number };
  width: number;
  length: number;
  depth: number;
  bearing?: number;
  edgeSlope?: number;
}

export interface ChannelConfig {
  type: "channel";
  position: { x: number; z: number };
  length: number;
  width: number;
  floorDepth: number;
  wallHeight: number;
  spurWidth?: number;
  bearing: number;
}

export interface CaveConfig {
  type: "cave";
  position: { x: number; z: number };
  length: number;
  width: number;
  height: number;
  floorDepth: number;
  shellThickness?: number;
  bearing: number;
}

export interface OverhangConfig {
  type: "overhang";
  position: { x: number; z: number };
  length: number;
  thickness: number;
  crest: { depth: number };
  floorDepth: number;
  reach: number;
  lipThickness?: number;
  bearing: number;
}

export interface SandConfig {
  type: "sand";
  position: { x: number; z: number };
  width: number;
  length: number;
  depth: number;
  bearing?: number;
  blend?: number;
}

export const PIECE_BLEND = 2.0;
export const CARVE_BLEND = 0.8;
/** Maximum horizontal half-extent (m from site centre) within which solid pieces are drawn in the sampled block. */
export const MAX_PIECE_HALF = 72;

const num = (v: number) => `(${v.toExponential()})`;

function basis(bearingDeg: number) {
  const b = bearingDeg * RAD;
  const sinB = Math.sin(b);
  const cosB = Math.cos(b);
  return {
    rx: cosB,
    rz: sinB,
    fx: sinB,
    fz: -cosB,
  };
}

function orientedBounds(
  px: number,
  pz: number,
  halfR: number,
  halfF: number,
  loY: number,
  hiY: number,
  bearingDeg: number,
): PieceBounds {
  const { rx, rz, fx, fz } = basis(bearingDeg);
  const ex = Math.abs(rx) * halfR + Math.abs(fx) * halfF;
  const ez = Math.abs(rz) * halfR + Math.abs(fz) * halfF;
  return {
    lo: [px - ex, loY, pz - ez],
    hi: [px + ex, hiY, pz + ez],
  };
}

/** Exact signed distance to an axis-aligned box with rounded edges. */
function roundBox(
  px: number,
  py: number,
  pz: number,
  hx: number,
  hy: number,
  hz: number,
  r: number,
): number {
  const qx = Math.abs(px) - (hx - r);
  const qy = Math.abs(py) - (hy - r);
  const qz = Math.abs(pz) - (hz - r);
  return (
    hypot3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) +
    Math.min(Math.max(qx, qy, qz), 0) -
    r
  );
}

function wgslLocal(
  px: number,
  pz: number,
  b: ReturnType<typeof basis>,
): [string, string] {
  const dx = `(p.x-${num(px)})`;
  const dz = `(p.z-${num(pz)})`;
  return [
    `(${dx}*${num(b.rx)}+${dz}*${num(b.rz)})`,
    `(${dx}*${num(b.fx)}+${dz}*${num(b.fz)})`,
  ];
}

function wgslRoundBox(
  lx: string,
  ly: string,
  lz: string,
  hx: number,
  hy: number,
  hz: number,
  r: number,
): string {
  const q = `vec3f(abs(${lx})-${num(hx - r)},abs(${ly})-${num(hy - r)},abs(${lz})-${num(hz - r)})`;
  return `(length(max(${q},vec3f(0.)))+min(max(${q}.x,max(${q}.y,${q}.z)),0.)-${num(r)})`;
}

function compileWall(w: WallConfig, sandDepth: number): CompiledPiece {
  const b = basis(w.bearing);
  const topY = -w.crest.depth;
  const botDepth = w.bottom?.depth ?? sandDepth;
  const botY = -botDepth;
  const height = Math.max(1, topY - botY);
  const halfLen = w.length * 0.5;
  const thick = w.thickness;
  const batter = Math.tan((w.batter ?? 8) * RAD);
  const r = Math.min(1.6, thick * 0.25, halfLen * 0.12, height * 0.2);

  // Wall face slopes back as y rises above botY.
  const evalD = (x: number, y: number, z: number) => {
    const dx = x - w.position.x;
    const dz = z - w.position.z;
    const lr = dx * b.rx + dz * b.rz;
    const lf = dx * b.fx + dz * b.fz;
    const fy = clamp(y - botY, 0, height);
    const frontShift = fy * batter;
    const effThick = Math.max(1.5, thick - frontShift);
    const midF = -thick * 0.5 - frontShift * 0.5;
    const midY = (topY + botY) * 0.5 - 1;
    const hy = height * 0.5 + 1;
    return roundBox(lr, y - midY, lf - midF, halfLen, hy, effThick * 0.5, r);
  };

  const [lrS, lfS] = wgslLocal(w.position.x, w.position.z, b);
  const fyS = `clamp(p.y-${num(botY)},0.,${num(height)})`;
  const effS = `max(1.5,${num(thick)}-${fyS}*${num(batter)})`;
  const midFS = `(${num(-thick * 0.5)}-${fyS}*${num(batter * 0.5)})`;
  const qS = `vec3f(abs(${lrS})-${num(halfLen - r)},abs(p.y-${num((topY + botY) * 0.5 - 1)})-${num(height * 0.5 + 1 - r)},abs(${lfS}-${midFS})-(${effS}*0.5-${num(r)}))`;
  const wgslRock = `(length(max(${qS},vec3f(0.)))+min(max(${qS}.x,max(${qS}.y,${qS}.z)),0.)-${num(r)})`;

  return {
    type: "wall",
    solid: true,
    bounds: orientedBounds(
      w.position.x - b.fx * thick * 0.5,
      w.position.z - b.fz * thick * 0.5,
      halfLen + 3,
      thick * 0.5 + 3,
      botY - 2,
      topY + 2,
      w.bearing,
    ),
    rock: evalD,
    wgsl: { rock: wgslRock },
    validate: (sd) => {
      const errs: string[] = [];
      if (w.crest.depth >= botDepth)
        errs.push(`crest.depth must be shallower than bottom (${botDepth} m)`);
      if (botDepth > sd + 4)
        errs.push(
          `bottom.depth (${botDepth} m) is buried below sand (${sd} m)`,
        );
      return errs;
    },
  };
}

function compileFlat(f: FlatConfig, sandDepth: number): CompiledPiece {
  const bearing = f.bearing ?? 0;
  const b = basis(bearing);
  const topY = -f.depth;
  const botY = -sandDepth - 2;
  const hy = (topY - botY) * 0.5;
  const midY = (topY + botY) * 0.5;
  const hx = f.width * 0.5;
  const hz = f.length * 0.5;
  const edge = f.edgeSlope ?? 2;
  const r = Math.min(edge, hx * 0.25, hz * 0.25, hy * 0.4);

  const evalD = (x: number, y: number, z: number) => {
    const dx = x - f.position.x;
    const dz = z - f.position.z;
    const lr = dx * b.rx + dz * b.rz;
    const lf = dx * b.fx + dz * b.fz;
    return roundBox(lr, y - midY, lf, hx, hy, hz, r);
  };

  const [lrS, lfS] = wgslLocal(f.position.x, f.position.z, b);
  return {
    type: "flat",
    solid: true,
    bounds: orientedBounds(
      f.position.x,
      f.position.z,
      hx + 3,
      hz + 3,
      botY,
      topY + 2,
      bearing,
    ),
    rock: evalD,
    wgsl: { rock: wgslRoundBox(lrS, `(p.y-${num(midY)})`, lfS, hx, hy, hz, r) },
    validate: (sd) =>
      f.depth >= sd ? [`depth must be shallower than sand (${sd} m)`] : [],
  };
}

function compileChannel(c: ChannelConfig, _sandDepth: number): CompiledPiece {
  const b = basis(c.bearing);
  const halfLen = c.length * 0.5;
  const halfW = c.width * 0.5;
  const spurW = c.spurWidth ?? 4;
  const floorY = -c.floorDepth;
  const topY = floorY + c.wallHeight;
  const midY = (topY + floorY) * 0.5 - 1;
  const hy = c.wallHeight * 0.5 + 1;
  const spurOffset = halfW + spurW * 0.5;
  const rSpur = Math.min(1.4, spurW * 0.35, halfLen * 0.15, hy * 0.3);
  const rCarve = Math.min(1.0, halfW * 0.25);

  const rock = (x: number, y: number, z: number) => {
    const dx = x - c.position.x;
    const dz = z - c.position.z;
    const lr = dx * b.rx + dz * b.rz;
    const lf = dx * b.fx + dz * b.fz;
    const left = roundBox(
      lr + spurOffset,
      y - midY,
      lf,
      spurW * 0.5,
      hy,
      halfLen,
      rSpur,
    );
    const right = roundBox(
      lr - spurOffset,
      y - midY,
      lf,
      spurW * 0.5,
      hy,
      halfLen,
      rSpur,
    );
    return Math.min(left, right);
  };

  // Tall trough open at the top and both ends, carving cleanly through any rock it overlaps.
  const carve = (x: number, y: number, z: number) => {
    const dx = x - c.position.x;
    const dz = z - c.position.z;
    const lr = dx * b.rx + dz * b.rz;
    const lf = dx * b.fx + dz * b.fz;
    const chMidY = floorY + 25;
    return roundBox(lr, y - chMidY, lf, halfW, 25, halfLen + 3, rCarve);
  };

  const noiseScale = (x: number, y: number, z: number) => {
    const dx = x - c.position.x;
    const dz = z - c.position.z;
    const lr = Math.abs(dx * b.rx + dz * b.rz);
    const lf = Math.abs(dx * b.fx + dz * b.fz);
    if (lr > halfW + 2.5 || lf > halfLen + 3 || y < floorY - 1 || y > topY + 2)
      return 1;
    const k = ss(halfW, halfW + 2.5, lr);
    return 0.24 + 0.76 * k;
  };

  const floor = (x: number, z: number, current: number) => {
    const dx = x - c.position.x;
    const dz = z - c.position.z;
    const lr = Math.abs(dx * b.rx + dz * b.rz);
    const lf = Math.abs(dx * b.fx + dz * b.fz);
    const w =
      (1 - ss(halfW, halfW + 2.5, lr)) * (1 - ss(halfLen, halfLen + 3.5, lf));
    return current + (floorY - current) * w;
  };

  const [lrS, lfS] = wgslLocal(c.position.x, c.position.z, b);
  const wgslRock = `min(${wgslRoundBox(`(${lrS}+${num(spurOffset)})`, `(p.y-${num(midY)})`, lfS, spurW * 0.5, hy, halfLen, rSpur)},${wgslRoundBox(`(${lrS}-${num(spurOffset)})`, `(p.y-${num(midY)})`, lfS, spurW * 0.5, hy, halfLen, rSpur)})`;
  const wgslCarve = wgslRoundBox(
    lrS,
    `(p.y-${num(floorY + 25)})`,
    lfS,
    halfW,
    25,
    halfLen + 3,
    rCarve,
  );
  const wgslNoise = `select(1.,0.24+0.76*smoothstep(${num(halfW)},${num(halfW + 2.5)},abs(${lrS})),abs(${lrS})<=${num(halfW + 2.5)}&&abs(${lfS})<=${num(halfLen + 3)}&&p.y>=${num(floorY - 1)}&&p.y<=${num(topY + 2)})`;
  const dxF = `(x-${num(c.position.x)})`;
  const dzF = `(z-${num(c.position.z)})`;
  const lrF = `abs(${dxF}*${num(b.rx)}+${dzF}*${num(b.rz)})`;
  const lfF = `abs(${dxF}*${num(b.fx)}+${dzF}*${num(b.fz)})`;
  const wgslFloor = `mix(fl,${num(floorY)},(1.-smoothstep(${num(halfW)},${num(halfW + 2.5)},${lrF}))*(1.-smoothstep(${num(halfLen)},${num(halfLen + 3.5)},${lfF})))`;

  return {
    type: "channel",
    solid: true,
    bounds: orientedBounds(
      c.position.x,
      c.position.z,
      halfW + spurW + 3,
      halfLen + 3,
      floorY - 2,
      topY + 2,
      c.bearing,
    ),
    rock,
    carve,
    noiseScale,
    floor,
    wgsl: {
      rock: wgslRock,
      carve: wgslCarve,
      noiseScale: wgslNoise,
      floor: wgslFloor,
    },
    validate: () => {
      const errs: string[] = [];
      if (c.width < 3)
        errs.push("width should be at least 3 m so a diver can swim through");
      if (c.floorDepth - c.wallHeight < 1.5)
        errs.push("floorDepth minus wallHeight must stay at least 1.5 m deep");
      return errs;
    },
  };
}

function compileCave(c: CaveConfig, _sandDepth: number): CompiledPiece {
  const b = basis(c.bearing);
  const halfLen = c.length * 0.5;
  const halfW = c.width * 0.5;
  const halfH = c.height * 0.5;
  const shell = c.shellThickness ?? 4.5;
  const floorY = -c.floorDepth;
  const midY = floorY + halfH;
  const outerW = halfW + shell;
  const outerTop = floorY + c.height + shell;
  const outerBot = floorY - 2.5;
  const outerMidY = (outerTop + outerBot) * 0.5;
  const outerHY = (outerTop - outerBot) * 0.5;
  const rOuter = Math.min(3.5, shell * 0.7, outerW * 0.35, outerHY * 0.35);
  const rBore = Math.min(halfW * 0.86, halfH * 0.92);

  const rock = (x: number, y: number, z: number) => {
    const dx = x - c.position.x;
    const dz = z - c.position.z;
    const lr = dx * b.rx + dz * b.rz;
    const lf = dx * b.fx + dz * b.fz;
    return roundBox(lr, y - outerMidY, lf, outerW, outerHY, halfLen, rOuter);
  };

  // Extends past both portals so entrances are always completely open.
  const carve = (x: number, y: number, z: number) => {
    const dx = x - c.position.x;
    const dz = z - c.position.z;
    const lr = dx * b.rx + dz * b.rz;
    const lf = dx * b.fx + dz * b.fz;
    return roundBox(lr, y - midY, lf, halfW, halfH, halfLen + 4, rBore);
  };

  // Damp ledge noise inside the carved bore so it keeps natural rock texture without snagging or piercing the shell.
  const noiseScale = (x: number, y: number, z: number) => {
    const d = carve(x, y, z);
    if (d > 2.2) return 1;
    return 0.26 + 0.74 * ss(-0.5, 2.2, d);
  };

  const [lrS, lfS] = wgslLocal(c.position.x, c.position.z, b);
  const wgslRock = wgslRoundBox(
    lrS,
    `(p.y-${num(outerMidY)})`,
    lfS,
    outerW,
    outerHY,
    halfLen,
    rOuter,
  );
  const wgslCarve = wgslRoundBox(
    lrS,
    `(p.y-${num(midY)})`,
    lfS,
    halfW,
    halfH,
    halfLen + 4,
    rBore,
  );
  const wgslNoise = `(0.26+0.74*smoothstep(-0.5,2.2,${wgslCarve}))`;

  return {
    type: "cave",
    solid: true,
    bounds: orientedBounds(
      c.position.x,
      c.position.z,
      outerW + 3,
      halfLen + 4,
      outerBot,
      outerTop + 2,
      c.bearing,
    ),
    rock,
    carve,
    noiseScale,
    wgsl: {
      rock: wgslRock,
      carve: wgslCarve,
      noiseScale: wgslNoise,
    },
    validate: () => {
      const errs: string[] = [];
      if (shell < 2.5)
        errs.push(
          "shellThickness must be at least 2.5 m so rock stays solid around the tunnel",
        );
      if (c.width < 3.5)
        errs.push("width must be at least 3.5 m for snag-free swimming");
      if (c.height < 3.0)
        errs.push("height must be at least 3.0 m for snag-free swimming");
      if (c.floorDepth - c.height - shell < 1.5)
        errs.push("cave roof comes too close to the water surface");
      return errs;
    },
  };
}

function compileOverhang(o: OverhangConfig, _sandDepth: number): CompiledPiece {
  const b = basis(o.bearing);
  const halfLen = o.length * 0.5;
  const thick = o.thickness;
  const topY = -o.crest.depth;
  const floorY = -o.floorDepth;
  const lip = o.lipThickness ?? 3;
  const reach = o.reach;
  const lipBotY = topY - lip;
  const backMidF = -thick * 0.5;
  const backMidY = (topY + floorY) * 0.5 - 1;
  const backHY = (topY - floorY) * 0.5 + 1;
  const rBack = Math.min(1.6, thick * 0.25, halfLen * 0.12, backHY * 0.2);

  // Shelf extends forward from inside the backing wall out to +reach.
  const shelfBack = -Math.min(thick * 0.5, 2.5);
  const shelfHalfF = (reach - shelfBack) * 0.5;
  const shelfMidY = (topY + lipBotY) * 0.5;
  const shelfHY = lip * 0.5;
  const rShelf = Math.min(
    1.4,
    shelfHY * 0.45,
    shelfHalfF * 0.35,
    halfLen * 0.15,
  );
  const k = 1.4;

  const smin = (a: number, c: number) => {
    const h = clamp(0.5 + (0.5 * (c - a)) / k, 0, 1);
    return c + (a - c) * h - k * h * (1 - h);
  };

  const rock = (x: number, y: number, z: number) => {
    const dx = x - o.position.x;
    const dz = z - o.position.z;
    const lr = dx * b.rx + dz * b.rz;
    const lf = dx * b.fx + dz * b.fz;
    const tL = clamp(lr / halfLen, -1, 1);
    const bulge = 1 - 0.35 * tL * tL;
    const wall = roundBox(
      lr,
      y - backMidY,
      lf - backMidF,
      halfLen,
      backHY,
      thick * 0.5,
      rBack,
    );
    const shelf = roundBox(
      lr,
      y - (shelfMidY + 0.4 * tL * tL),
      lf - (shelfBack + shelfHalfF * bulge),
      halfLen,
      shelfHY + 0.35 * tL * tL,
      shelfHalfF * bulge,
      rShelf,
    );
    return smin(wall, shelf);
  };

  // Lightly damp ledge noise directly beneath the lip so the ceiling stays craggy without closing the recess.
  const noiseScale = (x: number, y: number, z: number) => {
    const dx = x - o.position.x;
    const dz = z - o.position.z;
    const lr = Math.abs(dx * b.rx + dz * b.rz);
    const lf = dx * b.fx + dz * b.fz;
    if (
      lr > halfLen + 2 ||
      lf < -1 ||
      lf > reach + 2 ||
      y < floorY - 1 ||
      y > topY + 1
    )
      return 1;
    const under = ss(0.5, 3.5, Math.abs(y - (lipBotY - 1)));
    return 0.65 + 0.35 * under;
  };

  const [lrS, lfS] = wgslLocal(o.position.x, o.position.z, b);
  const tLS = `clamp(${lrS}/${num(halfLen)},-1.,1.)`;
  const tL2 = `(${tLS}*${tLS})`;
  const bulgeS = `(1.-0.35*${tL2})`;
  const wgslWall = wgslRoundBox(
    lrS,
    `(p.y-${num(backMidY)})`,
    `(${lfS}-${num(backMidF)})`,
    halfLen,
    backHY,
    thick * 0.5,
    rBack,
  );
  const qShelf = `vec3f(abs(${lrS})-${num(halfLen - rShelf)},abs(p.y-(${num(shelfMidY)}+0.4*${tL2}))-(${num(shelfHY)}+0.35*${tL2}-${num(rShelf)}),abs(${lfS}-(${num(shelfBack)}+${num(shelfHalfF)}*${bulgeS}))-(${num(shelfHalfF)}*${bulgeS}-${num(rShelf)}))`;
  const wgslShelf = `(length(max(${qShelf},vec3f(0.)))+min(max(${qShelf}.x,max(${qShelf}.y,${qShelf}.z)),0.)-${num(rShelf)})`;
  const hS = `clamp(0.5+0.5*(${wgslShelf}-${wgslWall})/${num(k)},0.,1.)`;
  const wgslRock = `(mix(${wgslShelf},${wgslWall},${hS})-${num(k)}*${hS}*(1.-${hS}))`;
  const wgslNoise = `select(1.,0.65+0.35*smoothstep(0.5,3.5,abs(p.y-${num(lipBotY - 1)})),abs(${lrS})<=${num(halfLen + 2)}&&${lfS}>=-1.&&${lfS}<=${num(reach + 2)}&&p.y>=${num(floorY - 1)}&&p.y<=${num(topY + 1)})`;

  const midF = (reach - thick) * 0.5;
  const halfF = (reach + thick) * 0.5;
  return {
    type: "overhang",
    solid: true,
    bounds: orientedBounds(
      o.position.x + b.fx * midF,
      o.position.z + b.fz * midF,
      halfLen + 3,
      halfF + 3,
      floorY - 2,
      topY + 2,
      o.bearing,
    ),
    rock,
    noiseScale,
    wgsl: {
      rock: wgslRock,
      noiseScale: wgslNoise,
    },
    validate: () => {
      const errs: string[] = [];
      if (o.crest.depth >= o.floorDepth)
        errs.push(
          `crest.depth must be shallower than floorDepth (${o.floorDepth} m)`,
        );
      if (reach < 2)
        errs.push("reach must be at least 2 m to form a clear overhang");
      if (lip < 1.5)
        errs.push("lipThickness must be at least 1.5 m for solid rock");
      if (o.floorDepth - o.crest.depth - lip < 2.5)
        errs.push(
          "clearance under the overhang must be at least 2.5 m so a diver can swim beneath it",
        );
      return errs;
    },
  };
}

function compileSand(s: SandConfig, _sandDepth: number): CompiledPiece {
  const bearing = s.bearing ?? 0;
  const b = basis(bearing);
  const hx = s.width * 0.5;
  const hz = s.length * 0.5;
  const blend = s.blend ?? 4;
  const targetY = -s.depth;

  const floor = (x: number, z: number, current: number) => {
    const dx = x - s.position.x;
    const dz = z - s.position.z;
    const lr = Math.abs(dx * b.rx + dz * b.rz);
    const lf = Math.abs(dx * b.fx + dz * b.fz);
    const dist = hypot2(Math.max(lr - hx, 0), Math.max(lf - hz, 0));
    if (dist >= blend) return current;
    const w = 1 - ss(0, blend, dist);
    return current + (targetY - current) * w;
  };

  const dxF = `(x-${num(s.position.x)})`;
  const dzF = `(z-${num(s.position.z)})`;
  const lrF = `abs(${dxF}*${num(b.rx)}+${dzF}*${num(b.rz)})`;
  const lfF = `abs(${dxF}*${num(b.fx)}+${dzF}*${num(b.fz)})`;
  const distF = `length(vec2f(max(${lrF}-${num(hx)},0.),max(${lfF}-${num(hz)},0.)))`;
  const wgslFloor = `mix(fl,${num(targetY)},1.-smoothstep(0.,${num(blend)},${distF}))`;

  return {
    type: "sand",
    solid: false,
    bounds: orientedBounds(
      s.position.x,
      s.position.z,
      hx + blend,
      hz + blend,
      targetY - 1,
      targetY + 1,
      bearing,
    ),
    floor,
    wgsl: { floor: wgslFloor },
  };
}

/**
 * Registry of extensible terrain pieces.
 * To add a new piece kind: add its zod shape to src/config/schema.ts and register its compiler here.
 */
export const PIECE_COMPILERS: Record<
  string,
  (piece: never, sandDepth: number) => CompiledPiece
> = {
  wall: compileWall as (piece: never, sandDepth: number) => CompiledPiece,
  flat: compileFlat as (piece: never, sandDepth: number) => CompiledPiece,
  channel: compileChannel as (piece: never, sandDepth: number) => CompiledPiece,
  cave: compileCave as (piece: never, sandDepth: number) => CompiledPiece,
  overhang: compileOverhang as (
    piece: never,
    sandDepth: number,
  ) => CompiledPiece,
  sand: compileSand as (piece: never, sandDepth: number) => CompiledPiece,
};

export function compilePieces(
  pieces: readonly { type: string }[],
  sandDepth: number,
): CompiledPiece[] {
  const out: CompiledPiece[] = [];
  for (const p of pieces) {
    const fn = PIECE_COMPILERS[p.type];
    if (fn) out.push(fn(p as never, sandDepth));
  }
  return out;
}

export function isRegisteredSolidPiece(
  piece: { type: string },
  sandDepth: number,
): boolean {
  const fn = PIECE_COMPILERS[piece.type];
  return fn ? !!fn(piece as never, sandDepth).solid : false;
}

export function validateRegisteredPiece(
  piece: { type: string },
  sandDepth: number,
): string[] {
  const fn = PIECE_COMPILERS[piece.type];
  if (!fn) return [];
  const compiled = fn(piece as never, sandDepth);
  const errs = [...(compiled.validate?.(sandDepth) ?? [])];
  if (compiled.solid) {
    const { lo, hi } = compiled.bounds;
    if (
      lo[0] < -MAX_PIECE_HALF ||
      hi[0] > MAX_PIECE_HALF ||
      lo[2] < -MAX_PIECE_HALF ||
      hi[2] > MAX_PIECE_HALF
    ) {
      errs.push(
        `extends past the ±${MAX_PIECE_HALF} m drawn limit (bounds x [${lo[0].toFixed(1)}, ${hi[0].toFixed(1)}], z [${lo[2].toFixed(1)}, ${hi[2].toFixed(1)}])`,
      );
    }
  }
  return errs;
}
