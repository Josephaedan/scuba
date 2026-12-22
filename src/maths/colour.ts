// Colour helper.

export const hex = (h: string): number[] =>
  [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
