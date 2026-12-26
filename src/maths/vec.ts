// Vector helpers on three-element arrays.
import { hypot3 } from "./hypot";
import type { Vec, Vec3 } from "./types";

export const add = (a: Vec, b: Vec, s = 1): Vec3 => [
    a[0] + b[0] * s,
    a[1] + b[1] * s,
    a[2] + b[2] * s,
  ],
  sub = (a: Vec, b: Vec): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len = (a: Vec): number => hypot3(a[0], a[1], a[2]),
  norm = (a: Vec): Vec3 => {
    const l = len(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  cross = (a: Vec, b: Vec): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];

/** Unit view direction from a yaw (turn about y) and a pitch (up and down). */
export const dirOf = (y: number, p: number): Vec3 => [
  Math.sin(y) * Math.cos(p),
  Math.sin(p),
  -Math.cos(y) * Math.cos(p),
];
