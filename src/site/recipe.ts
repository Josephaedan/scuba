// Site recipe: the written description of Richelieu Rock.

/* ============================ THE RECIPE ============================
   Axes: x east, z south, y up, surface y=0, metres.
   SOURCED (dive guides): horseshoe opening south; crest ~5-6 m; sand ~35 m; steep outer sides,
     gently sloping inner bay; small outcrops around it; satellite pinnacle to the east near 26 m.
   GUESSED: every horizontal distance, and the number and position of the individual peaks. */
/**
 * A crest or pinnacle: [x, z, top, radius at top, radius at base].
 * x and z are horizontal metres. top is the y coordinate of the crest in metres: the surface is 0 and negative is below it.
 */
export type Peak = [
  x: number,
  z: number,
  top: number,
  radiusTop: number,
  radiusBase: number,
];

/** The inner bay: centre x and z, radius and how far the bay floor rises. */
export interface Bay {
  x: number;
  z: number;
  r: number;
  rise: number;
}

/** The whole site: sand level (m), the peaks and the bay. */
export interface SiteRecipe {
  sand: number;
  peaks: Peak[];
  bay: Bay;
}

export const SITE: SiteRecipe = {
  sand: -34.5,
  peaks: [
    [0, -22, -5.5, 4.5, 14],
    [-13, -18, -9, 4, 11],
    [14, -17, -8, 4, 11],
    [-22, -7, -12, 3.2, 9],
    [23, -5, -13.5, 3.2, 9],
    [-24, 7, -19, 2.6, 7.5],
    [25, 9, -20.5, 2.6, 7.5],
    [5, -32, -15, 2.8, 8],
    [45, -3, -25.5, 2.6, 6],
    [-9, 18, -30, 1.2, 3.5],
    [9, 22, -31, 1.4, 4],
    [-39, -15, -27, 1.8, 5],
    [21, -35, -25, 2.2, 6],
    [-2, 6, -27.5, 1, 3],
  ],
  bay: { x: 0, z: -9, r: 23, rise: 9 },
};
