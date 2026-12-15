/** Monthly revenue goal block exposed by the dashboard API (amounts in euros). */
export interface RevenueGoal {
  target: number | null
  collected: number
  percent: number | null
  projected: number | null
  daysElapsed: number
  daysInMonth: number
}

/**
 * Converts an amount in euros to integer cents, absorbing float drift.
 *
 * @param euros - Amount in euros (may carry float noise such as 0.1 + 0.2).
 * @returns The amount in integer cents (never -0).
 * @throws {RangeError} When `euros` is NaN or not finite.
 */
export function eurosToCents(euros: number): number {
  if (!Number.isFinite(euros)) {
    throw new RangeError("euros must be a finite number")
  }
  // `+ 0` turns -0 into 0.
  return Math.round(euros * 100) + 0
}

/**
 * Converts integer cents to euros.
 *
 * @param cents - Amount in cents.
 * @returns The amount in euros.
 * @throws {RangeError} When `cents` is NaN or not finite.
 */
export function centsToEuros(cents: number): number {
  if (!Number.isFinite(cents)) {
    throw new RangeError("cents must be a finite number")
  }
  return cents / 100
}

function assertValidDate(date: Date): void {
  if (Number.isNaN(date.getTime())) {
    throw new RangeError("date must be a valid Date")
  }
}

/**
 * Returns the number of days in the UTC calendar month of a date.
 *
 * @param date - Any instant; its UTC month is used.
 * @returns The number of days in that month (28..31).
 * @throws {RangeError} When `date` is an invalid Date.
 */
export function daysInUtcMonth(date: Date): number {
  assertValidDate(date)
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate()
}

/**
 * Returns the UTC day of the month of a date, the current day included.
 *
 * @param date - Any instant; its UTC day is used.
 * @returns The day of the month (1..31).
 * @throws {RangeError} When `date` is an invalid Date.
 */
export function utcDayOfMonth(date: Date): number {
  assertValidDate(date)
  return date.getUTCDate()
}

function isNonNegativeFinite(value: number): boolean {
  return Number.isFinite(value) && value >= 0
}

/**
 * Computes the share of the goal reached, as a percent with one decimal, not capped.
 *
 * @param collectedCents - Amount collected, in integer cents (invalid or negative counts as 0).
 * @param targetCents - Goal in integer cents, or null when there is no goal.
 * @returns The percent (may exceed 100), or null when the target is null, not finite or <= 0.
 */
export function goalPercent(
  collectedCents: number,
  targetCents: number | null,
): number | null {
  if (
    targetCents === null ||
    !Number.isFinite(targetCents) ||
    targetCents <= 0
  ) {
    return null
  }
  const collected = isNonNegativeFinite(collectedCents) ? collectedCents : 0
  return Math.round((collected * 1000) / targetCents) / 10
}

/**
 * Projects the month-end collected amount at the current daily pace.
 *
 * @param collectedCents - Amount collected so far, in integer cents.
 * @param daysElapsed - Days elapsed in the month, current day included (capped to daysInMonth).
 * @param daysInMonth - Total days in the month.
 * @returns The projected cents, rounded; 0 when any input is NaN, infinite or negative, or when daysElapsed <= 0.
 */
export function projectMonthEndCents(
  collectedCents: number,
  daysElapsed: number,
  daysInMonth: number,
): number {
  if (
    !isNonNegativeFinite(collectedCents) ||
    !isNonNegativeFinite(daysElapsed) ||
    !isNonNegativeFinite(daysInMonth) ||
    daysElapsed <= 0 ||
    collectedCents === 0
  ) {
    return 0
  }
  const elapsed = Math.min(daysElapsed, daysInMonth)
  if (elapsed <= 0) return 0
  return Math.round((collectedCents * daysInMonth) / elapsed)
}

/**
 * Builds the dashboard `goal` block from the collected cents and the target.
 *
 * @param input - `now` (reference instant), `collectedCents` (collected this UTC month, integer cents) and `targetEuros` (goal in euros, or null).
 * @returns The goal block in euros; a null or non-positive target gives null target, percent and projected.
 * @throws {RangeError} When `now` is invalid or `collectedCents` is not finite.
 */
export function buildRevenueGoal(input: {
  now: Date
  collectedCents: number
  targetEuros: number | null
}): RevenueGoal {
  const { now, collectedCents, targetEuros } = input
  const daysElapsed = utcDayOfMonth(now)
  const daysInMonth = daysInUtcMonth(now)
  const hasTarget =
    targetEuros !== null && Number.isFinite(targetEuros) && targetEuros > 0
  const targetCents = hasTarget ? eurosToCents(targetEuros) : null

  return {
    target: hasTarget ? targetEuros : null,
    collected: centsToEuros(collectedCents),
    percent: goalPercent(collectedCents, targetCents),
    projected: hasTarget
      ? centsToEuros(
          projectMonthEndCents(collectedCents, daysElapsed, daysInMonth),
        )
      : null,
    daysElapsed,
    daysInMonth,
  }
}
