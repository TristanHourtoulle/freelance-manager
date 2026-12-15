function toCents(euros: number): number {
  return Number.isFinite(euros) ? Math.round(euros * 100) : 0
}

/**
 * Computes the share of the monthly goal reached, from integer cents.
 * @param paid - Amount collected in the month, in euros.
 * @param goalTarget - Monthly goal in euros, or null when none is set.
 * @returns Percentage with one decimal, NOT capped at 100; null when the goal is missing or not positive; 0 when paid is not a positive finite number.
 */
export function goalPercent(
  paid: number,
  goalTarget: number | null,
): number | null {
  if (goalTarget === null) return null
  const goalCents = toCents(goalTarget)
  if (goalCents <= 0) return null
  const paidCents = Math.max(0, toCents(paid))
  if (paidCents === 0) return 0
  return Math.round((paidCents * 1000) / goalCents) / 10
}

/**
 * Tells whether a month's collected amount reaches the goal, compared in integer cents.
 * @param paid - Amount collected in the month, in euros.
 * @param goalTarget - Monthly goal in euros, or null when none is set.
 * @returns True when a goal exists and paid is at least the goal.
 */
export function reachedGoal(paid: number, goalTarget: number | null): boolean {
  if (goalTarget === null) return false
  const goalCents = toCents(goalTarget)
  const paidCents = toCents(paid)
  return goalCents > 0 && paidCents >= goalCents
}
