/**
 * Converts an amount in euros to integer cents, rounding half away from zero.
 * This is the single euros → cents conversion of the app; a non-finite input
 * degrades to 0 instead of throwing so that display and payment code never crash.
 * @param euros - Amount in euros.
 * @returns Integer number of cents (never -0); 0 when the input is not a finite number.
 */
export function toCents(euros: number): number {
  // `+ 0` turns -0 into 0.
  return Number.isFinite(euros) ? Math.round(euros * 100) + 0 : 0
}
