import type { DashboardDTO } from "@/hooks/use-dashboard"

/** Placeholder goal used while the dashboard payload is not loaded. */
export const EMPTY_GOAL: DashboardDTO["goal"] = {
  target: null,
  collected: 0,
  percent: null,
  projected: null,
  daysElapsed: 1,
  daysInMonth: 30,
}

const PERCENT_FORMAT = new Intl.NumberFormat("fr-FR", {
  maximumFractionDigits: 1,
})

/**
 * Convert an euro amount to integer cents.
 *
 * @param euros - Amount in euros.
 * @returns Whole cents; 0 when the amount is not finite.
 */
export function toCents(euros: number): number {
  if (!Number.isFinite(euros)) return 0
  return Math.round(euros * 100) + 0
}

/**
 * Compute target minus projection in integer cents.
 *
 * @param target - Monthly goal in euros.
 * @param projected - Projected month-end revenue in euros.
 * @returns Positive when under target, 0 when equal, negative when above.
 */
export function goalGapCents(target: number, projected: number): number {
  return toCents(target) - toCents(projected)
}

/**
 * Compute the progress bar width, visually capped at 100.
 *
 * @param percent - Real (uncapped) percentage, or null without a goal.
 * @returns A value in [0, 100].
 */
export function goalBarWidth(percent: number | null): number {
  if (percent == null || !Number.isFinite(percent) || percent <= 0) return 0
  return Math.min(percent, 100)
}

/**
 * Format a percentage the French way ("62,5 %").
 *
 * @param percent - Percentage value, or null.
 * @returns The formatted text, or "—" when null or not finite.
 */
export function formatGoalPercent(percent: number | null): string {
  if (percent == null || !Number.isFinite(percent)) return "—"
  return `${PERCENT_FORMAT.format(percent)} %`
}

/**
 * Tell whether the goal is exceeded.
 *
 * @param percent - Real (uncapped) percentage, or null.
 * @returns True when strictly above 100.
 */
export function isGoalReached(percent: number | null): boolean {
  return percent != null && percent > 100
}
