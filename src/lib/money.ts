/**
 * Converts an amount in euros to integer cents, rounding half away from zero.
 * @param euros - Amount in euros.
 * @returns Integer number of cents; 0 when the input is not a finite number.
 */
export function toCents(euros: number): number {
  return Number.isFinite(euros) ? Math.round(euros * 100) : 0
}
