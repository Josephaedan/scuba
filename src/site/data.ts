// Site data: sea temperature, sightings by month, and fixed growth records.

// NOAA Coral Reef Watch, one mid-month day per month, 2025, 9.375N 98.025E
/** A value for each month, January first. */
export type MonthTable<T> = readonly [T, T, T, T, T, T, T, T, T, T, T, T];
/** A fixed growth record: common name, scientific name, and the count the scene places. */
export type FixedRecord = [common: string, scientific: string, count: number];

export const TEMP: MonthTable<number> = [
  28.1, 29.0, 29.8, 30.2, 29.8, 29.5, 29.2, 29.5, 28.5, 29.0, 28.7, 28.3,
];
// iNaturalist observations of all taxa within 3 km, retrieved 2026-12-22
export const SEEN: MonthTable<number> = [
  47, 282, 228, 33, 6, 0, 0, 11, 0, 1, 90, 205,
];
export const MONTHS: MonthTable<string> = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export const FIXED: Record<number, FixedRecord> = {
  0: ["Carnation Coral", "Dendronephthya sp.", 12],
  1: ["Giant Sea Fan", "Annella mollis", 5],
  2: ["Magnificent Sea Anemone", "Radianthus magnifica", 7],
  3: ["Leaf coral", "Pavona explanulata", 2],
  4: ["Black Sun Coral", "Tubastraea micranthus", 4],
};
