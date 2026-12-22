// Richelieu Rock's species for the demo page. It stands in for the site file, which is not read here yet.
// The order is the order fish are placed in, so changing it moves every fish.
import type { DiveBundle, Station } from "../species/bundle";

const files = import.meta.glob("../../species/*.json", {
  eager: true,
  import: "default",
});

const species = [
  { id: "giant-trevally", records: 29 },
  { id: "longnose-emperor", records: 20 },
  { id: "coral-grouper", records: 18 },
  { id: "white-eyed-moray", records: 15 },
  { id: "indian-lionfish", records: 15 },
  { id: "ocellaris-anemonefish", records: 14 },
  { id: "longfin-batfish", records: 13 },
  { id: "yellow-boxfish", records: 11 },
  { id: "red-saddleback-anemonefish", records: 10 },
  { id: "skunk-anemonefish", records: 10 },
  { id: "blackspotted-puffer", records: 10 },
  { id: "bluering-angelfish", records: 9 },
  { id: "rainbow-runner", records: 8 },
  { id: "emperor-angelfish", records: 7 },
  { id: "moorish-idol", records: 3 },
  { id: "bigeye-snapper", records: 5 },
  { id: "twospot-snapper", records: 12 },
  { id: "regal-demoiselle", records: 4 },
  { id: "bigeye-trevally", records: 3 },
  { id: "pickhandle-barracuda", records: 6 },
  { id: "blacktip-reef-shark", records: 0 },
  { id: "black-marlin", records: 0 },
];

/** Where the schools gather and the loops the big fish swim. */
const stations: Record<string, Station> = {
  "bigeye-snapper": {
    school: [
      [-3, 7, "sin", 0.05],
      [-19, 2, "sin", 0.07],
      [1, 5, "cos", 0.04],
    ],
  },
  "twospot-snapper": {
    school: [
      [17, 3, "sin", 0.06],
      [-23, 1.5, "cos", 0.05],
      [5, 3, "sin", 0.045],
    ],
  },
  "regal-demoiselle": {
    school: [[2, 3, "sin", 0.03], -7.2, [-13, 2, "cos", 0.04]],
  },
  "bigeye-trevally": {
    school: [
      [36, 7, "sin", 0.035],
      [-21, 2, "sin", 0.06],
      [2, 6, "cos", 0.035],
    ],
  },
  "pickhandle-barracuda": {
    school: [
      [-13, 8, "cos", 0.03],
      [-9, 1.5, "sin", 0.05],
      [6, 7, "sin", 0.03],
    ],
  },
  "blacktip-reef-shark": {
    path: { c: [1, -17.6, 4.5], r: [12, 8], rise: 1.0 },
  },
  "black-marlin": { path: { c: [2, -9, 30], r: [27, 15], rise: 4 } },
};

export const richelieuBundle = (): DiveBundle => ({
  species,
  entries: species.map((s) => files[`../../species/${s.id}.json`]),
  stations,
});
