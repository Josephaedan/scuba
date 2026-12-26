// Lengths, exactly as V8's Math.hypot gives them to the last bit: scaled by the largest side and summed with
// Kahan's correction. The built-in takes any number of sides and is several times slower for it, and a reef asks
// for tens of millions. Every place on a reef hangs on these bits, so a plain square root would move things.

export function hypot2(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  const most = a > b ? a : b;
  if (most === 0) return 0;
  a /= most;
  b /= most;
  return Math.sqrt(a * a + b * b) * most;
}

export function hypot3(a: number, b: number, c: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  c = Math.abs(c);
  const ab = a > b ? a : b,
    most = ab > c ? ab : c;
  if (most === 0) return 0;
  a /= most;
  b /= most;
  c /= most;
  const aa = a * a,
    bb = b * b,
    sum = aa + bb,
    lost = sum - aa - bb;
  return Math.sqrt(sum + (c * c - lost)) * most;
}
