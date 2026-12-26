// How the big swimmers turn: the head goes into the new heading first and the bend travels back to the tail, so that
// the body lies along the curve it swims. Each keeps two angles, both in radians, positive towards its right:
//   head  how far the head points ahead of the middle of the body
//   tail  how far the tail still trails behind it
// The vertex shaders (shaders/spine.ts) curve the body by them, and bank it into the turn.
import type { FamilyName } from "../species/schema";
import { clamp } from "../maths/util";

export interface Supple {
  /** The most it can bend from head to tail, radians. */
  flex: number;
  /** The tightest circle it can swim, in body lengths of radius. */
  radius: number;
  /** How far it rolls into a turn, radians for each radian of bend. Below 8. */
  bank: number;
}

export const SUPPLE: Partial<Record<FamilyName, Supple>> = {
  // requiem sharks and hammerheads are very supple
  shark: { flex: 1.15, radius: 0.75, bank: 0.4 },
  hammerhead: { flex: 1.1, radius: 0.8, bank: 0.3 },
  "whale-shark": { flex: 0.6, radius: 1, bank: 0.12 },
  // these bank more than they bend
  dolphin: { flex: 0.45, radius: 1, bank: 1.4 },
  manta: { flex: 0.3, radius: 1, bank: 1.8 },
  turtle: { flex: 0.12, radius: 0.8, bank: 4 },
  seal: { flex: 1, radius: 0.7, bank: 0.5 },
  iguana: { flex: 0.6, radius: 0.7, bank: 0 },
  jack: { flex: 0.6, radius: 0.7, bank: 0.4 },
  billfish: { flex: 0.45, radius: 1, bank: 0.4 },
  barracuda: { flex: 0.45, radius: 0.8, bank: 0.2 },
};

/** A fish shorter than this, in metres, is too small for its turning to show. */
export const SUPPLE_FROM = 0.6;

/** The body swings a little further than the curve of its path, which reads better under water. */
export const SWING = 1.3;

/** Seconds the water takes to pass half the body: how long the tail is behind the middle. */
export const bodyLag = (size: number, speed: number) =>
  clamp((0.5 * size) / Math.max(speed, 0.1), 0.15, 3);

/** Seconds the head takes to reach its angle: well ahead of the tail. */
export const headLag = (lag: number) => 0.1 + 0.15 * lag;

/** The fastest it may turn, radians a second: it has to swim round, not spin. */
export const turnLimit = (size: number, speed: number, radius: number) =>
  Math.max(speed, 0.2) / (radius * size);

/** The difference between two headings, the short way round. */
export const turned = (from: number, to: number) =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));

export interface Bend {
  head: number;
  tail: number;
}

/** Takes a change of heading of `yaw` radians over `dt` seconds into the two angles. */
export function bendStep(
  b: Bend,
  yaw: number,
  dt: number,
  size: number,
  speed: number,
  flex: number,
): void {
  if (dt <= 0) return;
  const lag = bodyLag(size, speed),
    most = flex / 2,
    ahead = SWING * (yaw / dt) * lag;
  b.head = clamp(
    b.head + (ahead - b.head) * (1 - Math.exp(-dt / headLag(lag))),
    -most,
    most,
  );
  b.tail = clamp(b.tail * Math.exp(-dt / lag) + SWING * yaw, -most, most);
}

/** Both angles in one number of the instance row, exact in a 32-bit float; level flight is 0. */
export const packBend = (head: number, tail: number) =>
  Math.round(head * 800) + 4096 * Math.round(tail * 800);
