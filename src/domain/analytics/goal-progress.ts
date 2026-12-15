import { toCents } from "@/lib/money"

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
