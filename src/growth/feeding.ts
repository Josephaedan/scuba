// When each kind of coral and anemone feeds, which says when its polyps are out. A fact with its source, or a
// guess.

export interface Feeds {
  /** "night": closed by day. "day": withdrawn after dark. "any": out day and night. */
  at: "night" | "day" | "any";
  source?: string;
  guess?: true;
}

const night = (source: string): Feeds => ({ at: "night", source });
const wiki = (page: string) => `https://en.wikipedia.org/wiki/${page}`;

/** Sun and cup corals have no algae to feed them: their tentacles come out after dark. */
export const SUN_CORAL = night(wiki("Tubastraea"));
export const POCILLOPORA = night(wiki("Pocillopora"));
export const MONTIPORA = night(wiki("Montipora"));
export const ACROPORA = night(wiki("Acropora"));
/** "The polyps, with the exception of Pavona explanulata, are only extended at night." */
export const PAVONA = night(wiki("Pavona_(coral)"));
export const PAVONA_EXPLANULATA: Feeds = {
  at: "any",
  source: wiki("Pavona_(coral)"),
};
export const PORITES = night(
  "https://www.mscience.net.au/wp-content/uploads/2015/06/Corals_of_Rottnest_Island_FINAL_PROPER_4_WEB.pdf",
);
/** Tentacle expansion of Favia favus, now Dipsastraea favus. */
export const DIPSASTRAEA = night(
  "Levy et al. 2001, Factors controlling the expansion behavior of Favia favus, Biological Bulletin 200",
);
export const HYDNOPHORA: Feeds = {
  at: "day",
  source:
    "https://eprints.soton.ac.uk/481801/1/1_s2.0_S0025326X23007993_main.pdf (Hydnophora exesa)",
};
/** Anemones with symbiotic algae stay spread in the light. */
export const ANEMONE: Feeds = {
  at: "any",
  source:
    "Sebens & DeRiemer 1977, Marine Biology 43, doi:10.1007/BF00402317: polyps full of symbiotic algae expand in light",
};
export const BY_GUESS: Record<"night" | "day" | "any", Feeds> = {
  night: { at: "night", guess: true },
  day: { at: "day", guess: true },
  /** Octocorals, black corals and hydroids catch what the current brings, whatever the hour. */
  any: { at: "any", guess: true },
};
