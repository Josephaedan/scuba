// The list of strokes the GPU paints a coral texture from. A stroke is a tapered round-ended line.

/** Eight floats per stroke: x0, y0, x1, y1 (in texture space, 0 to 1), r0, r1, brightness, whiteness. */
export class Strokes {
  readonly d: number[] = [];
  add(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    r0: number,
    r1: number,
    value: number,
    white = 0,
  ): void {
    this.d.push(x0, y0, x1, y1, r0, r1, value, white);
  }
  dot(x: number, y: number, r: number, value: number, white = 0): void {
    this.add(x, y, x, y, r, r, value, white);
  }
}
