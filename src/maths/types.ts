// Shared maths types.

/** A position, direction or colour: three numbers, x, y, z (or r, g, b). */
export type Vec3 = [number, number, number];

/** Any vector: a three-element array of numbers. Inputs accept any array of numbers, so existing data needs no conversion. */
export type Vec = readonly number[];

/** A function of one number, such as an easing or a curve. */
export type Fn1 = (x: number) => number;

/** A function of a point, such as a signed distance field: negative inside the surface. */
export type Field3 = (p: Vec) => number;

/** A 3x3 rotation or frame: three columns, or three rows, as used by the diver pose. */
export type Mat3 = [Vec3, Vec3, Vec3];
