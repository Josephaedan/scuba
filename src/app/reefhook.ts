// What window.__reef gives the tests.
import type { Growth } from "../growth/place";

export interface ReefHook {
  /** Sponges, black and whip corals and small fans. The prototype's six kinds are in __t.growth. */
  added: Growth[];
  /** The id of the species a piece is. */
  species(o: Growth): string;
  /** How high its species' mesh stands and how far it reaches, in units of the piece's size. */
  reach(o: Growth): { top: number; radius: number };
  /** How open a species' polyps are in the dive's time slot, 0 to 1. */
  open(id: string): number;
  /** Counts of cached coral shadow states, for verifying initialization and convergence. */
  shadowStats(): { total: number; pending: number; settling: number };
  /** How many of each coral shape the graphics card drew at each level, and how many the page reckons. Natural look only. */
  counted?(): Promise<{ card: number[][]; page: number[][] }>;
}
