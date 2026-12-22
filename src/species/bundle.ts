// What the module is given: one bundle holding a site and the species entries it needs.

export interface DiveBundle {
  /** The site configuration as data. It is checked before use: see src/config. */
  site: unknown;
  /** Entries for the species the site lists, as data. Each is checked before use: see schema.ts. */
  entries: unknown[];
}
