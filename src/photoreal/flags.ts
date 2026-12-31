// PROTOTYPE (issue #134), never to be merged: which photorealistic techniques the address asks for.
// ?photoreal=water,light,surface,animals,camera (or "all"). Without it the dive is exactly as it was.

export const TECHNIQUES = [
  "water",
  "light",
  "surface",
  "animals",
  "camera",
  // option 4 of the issue: the current look, with only per-pixel shadows, occlusion and the drifting motes
  "best",
] as const;
export type Technique = (typeof TECHNIQUES)[number];
export type Photoreal = Readonly<Record<Technique, boolean>>;

export function parsePhotoreal(text: string | null | undefined): Photoreal {
  const asked = new Set((text ?? "").split(",").map((s) => s.trim()));
  return Object.fromEntries(
    TECHNIQUES.map((t) => [
      t,
      asked.has(t) || (asked.has("all") && t !== "best"),
    ]),
  ) as Record<Technique, boolean>;
}
