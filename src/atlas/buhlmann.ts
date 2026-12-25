// Bühlmann ZH-L16C decompression model (air: 21% O2, 79% N2) for no-stop time (NDL) calculation.
// Source: Bühlmann, A. A. (1995), Tauchmedizin (4th ed., Springer). Parameters for the 16 nitrogen compartments.
// Not for real diving: this is a simplified simulation inside a 3D demo.

const P_SURFACE = 1.01325; // bar (sea level)
const P_WATER_VAPOUR = 0.0627; // bar (alveolar water vapour at 37 °C)
const F_N2 = 0.79; // air nitrogen fraction
const BAR_PER_METRE = 0.1; // standard metric approximation (10 msw ≈ 1 bar)

/** ZH-L16C nitrogen compartment: half-time (minutes), a (bar), b (dimensionless). */
interface Compartment {
  halfTime: number;
  a: number;
  b: number;
}

/**
 * Standard Bühlmann ZH-L16C N2 compartment parameters (no conservatism / GF 1.0).
 * Published in Bühlmann (1995) and widely referenced (e.g. Erik Baker's "Understanding M-Values").
 */
export const ZHL16C: readonly Compartment[] = [
  { halfTime: 4.0, a: 1.2599, b: 0.505 },
  { halfTime: 8.0, a: 1.0, b: 0.6514 },
  { halfTime: 12.5, a: 0.8618, b: 0.7222 },
  { halfTime: 18.5, a: 0.7562, b: 0.7825 },
  { halfTime: 27.0, a: 0.62, b: 0.8126 },
  { halfTime: 38.3, a: 0.5043, b: 0.8434 },
  { halfTime: 54.3, a: 0.441, b: 0.8693 },
  { halfTime: 77.0, a: 0.4, b: 0.891 },
  { halfTime: 109.0, a: 0.375, b: 0.9092 },
  { halfTime: 146.0, a: 0.35, b: 0.9222 },
  { halfTime: 187.0, a: 0.3295, b: 0.9319 },
  { halfTime: 239.0, a: 0.3065, b: 0.9403 },
  { halfTime: 305.0, a: 0.2835, b: 0.9477 },
  { halfTime: 390.0, a: 0.261, b: 0.9544 },
  { halfTime: 498.0, a: 0.248, b: 0.9602 },
  { halfTime: 635.0, a: 0.2327, b: 0.9653 },
];

const LN2 = Math.LN2;

/** Inspired nitrogen partial pressure (bar) at ambient depth (m). */
function inspiredN2(depthM: number): number {
  const ambient = P_SURFACE + Math.max(0, depthM) * BAR_PER_METRE;
  return (ambient - P_WATER_VAPOUR) * F_N2;
}

/** Surface-equilibrium N2 tension in every tissue (bar). */
const P_N2_SURFACE = inspiredN2(0);

/** Maximum tissue N2 tension allowed at surface pressure without a decompression stop (M0). */
const M0: readonly number[] = ZHL16C.map((c) => P_SURFACE / c.b + c.a);

export interface TissueState {
  /** Inert gas (N2) pressure in each of the 16 compartments, bar. */
  pN2: Float64Array;
}

/** Creates a fresh tissue state saturated at sea-level air. */
export function createTissueState(): TissueState {
  const pN2 = new Float64Array(ZHL16C.length);
  pN2.fill(P_N2_SURFACE);
  return { pN2 };
}

/** Advances tissue loading for `minutes` spent at constant `depthM` (Haldane equation). */
export function stepTissues(
  state: TissueState,
  depthM: number,
  minutes: number,
): void {
  if (minutes <= 0) return;
  const pAlv = inspiredN2(depthM);
  for (let i = 0; i < ZHL16C.length; i++) {
    const k = LN2 / ZHL16C[i].halfTime;
    state.pN2[i] = pAlv + (state.pN2[i] - pAlv) * Math.exp(-k * minutes);
  }
}

/**
 * Returns the remaining no-decompression limit (NDL) in minutes at `depthM`,
 * capped at `maxMinutes` (default 99). Returns 0 when already in decompression.
 */
export function noStopMinutes(
  state: TissueState,
  depthM: number,
  maxMinutes = 99,
): number {
  const pAlv = inspiredN2(depthM);
  let minNdl = maxMinutes;
  for (let i = 0; i < ZHL16C.length; i++) {
    const p0 = state.pN2[i];
    const m0 = M0[i];
    if (p0 >= m0) return 0;
    if (pAlv <= m0) continue; // Even at infinite time this tissue stays under M0.
    const k = LN2 / ZHL16C[i].halfTime;
    const t = -Math.log((pAlv - m0) / (pAlv - p0)) / k;
    if (t < minNdl) minNdl = t;
  }
  return Math.max(0, Math.floor(minNdl));
}

/** Formats an NDL value for the dive computer display. */
export function formatNoStop(minutes: number): string {
  if (minutes >= 99) return "99+ min";
  if (minutes <= 0) return "DECO";
  return `${minutes} min`;
}

/**
 * Convenience: computes the ZH-L16C no-stop limit for a fresh square dive at `depthM`
 * after `bottomMinutes` (default 0).
 */
export function squareDiveNdl(depthM: number, bottomMinutes = 0): number {
  const s = createTissueState();
  if (bottomMinutes > 0) stepTissues(s, depthM, bottomMinutes);
  return noStopMinutes(s, depthM, 999);
}
