/** A list of numbers that grows. An ordinary array of millions keeps the garbage collector busy for half a second. */
export class Numbers {
  /** Only the first `length` are in use. Replaced by a longer one as the list grows. */
  a = new Float64Array(1 << 16);
  length = 0;

  /** Makes room for `more` at the end, and gives the place of the first. */
  room(more: number): number {
    const from = this.length;
    this.length += more;
    if (this.length > this.a.length) {
      const longer = new Float64Array(Math.max(this.length, this.a.length * 2));
      longer.set(this.a);
      this.a = longer;
    }
    return from;
  }
  push3(a: number, b: number, c: number): void {
    const at = this.room(3),
      to = this.a;
    to[at] = a;
    to[at + 1] = b;
    to[at + 2] = c;
  }
  /** What is in use, not copied. */
  used(): Float64Array {
    return this.a.subarray(0, this.length);
  }
}
